<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Emblem" width="76" height="76" />
  <h1>agy-family-control</h1>
  <p><strong>Zero-Knowledge Antigravity Family Quota Plugin &amp; Self-Hosted Dashboard</strong></p>
  <p><em>Track dynamic elastic shares and whole-pool balances across 5-hour and weekly windows, switch accounts in one click via the native OS keyring, coordinate heavy runs, and boost quotas fairly — with zero chat, code, or OAuth telemetry.</em></p>

  <p>
    <a href="https://github.com/Cunningham520/agy-family-control/releases/latest"><img src="https://img.shields.io/github/v/release/Cunningham520/agy-family-control?style=flat-square&amp;label=Release&amp;color=10B981" alt="Latest Release" /></a>
    <a href="#1-required-devices-software--hosting"><img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat-square" alt="Platform Windows macOS Linux" /></a>
    <a href="#2-features--live-v084-screenshots"><img src="https://img.shields.io/badge/Antigravity-2.38%2B%20%7C%202.42%20Ready-0EA5E9?style=flat-square" alt="Antigravity 2.38+ and 2.42 Ready" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge E2EE" /></a>
    <a href="#3-administrator-guide-step-by-step"><img src="https://img.shields.io/badge/Self--Host-Cloudflare%20%7C%20Docker%20%7C%20Node%2022-F38020?style=flat-square" alt="Self-Host Cloudflare Docker Node 22" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="License MIT" /></a>
    <a href="./README.zh-CN.md"><img src="https://img.shields.io/badge/Docs-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-2563EB?style=flat-square" alt="Simplified Chinese Documentation" /></a>
  </p>

  <p>
    <strong>English (Default)</strong> ·
    <a href="./README.zh-CN.md">简体中文</a> ·
    <a href="#1-required-devices-software--hosting">Requirements</a> ·
    <a href="#2-features--live-v084-screenshots">Features &amp; Screenshots</a> ·
    <a href="#3-administrator-guide-step-by-step">Admin Guide</a> ·
    <a href="#4-user-guide-step-by-step">User Guide</a> ·
    <a href="#5-faq--troubleshooting">FAQ</a> ·
    <a href="https://github.com/Cunningham520/agy-family-control/releases/latest">Download v0.9.4</a>
  </p>
</div>

---

### What's New in [v0.9.4](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.4)

On Windows, the plugin asks the desktop shell to start the hidden account switch worker so it can finish after Antigravity exits. It keeps the existing hidden Node path when the desktop interface is unavailable. Each worker checks its request ID before acting. Save your work before switching and verify the account when the app reopens. [Troubleshooting](./docs/07-问题记录与排查.md#windows-切号后窗口关闭但没有自动重开)

### What's New in [v0.9.3](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.3)

- Multi-family sites restrict global price changes to site administrators. Re-enrolling a device replaces its account bindings within its own family.
- Pending identity checks pause usage scanning. The 5-hour and weekly windows evaluate idle devices separately. Official readings may still arrive late.
- Updates recover stale locks and defer if conversation status is uncertain. Node applies migration 0011 on startup. D1 operators should apply the pending migration during upgrade. [Release notes](./CHANGELOG.md)

### What's New in [v0.9.2](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.2)

- **Personal usage estimates ([Q52](./docs/07-问题记录与排查.md#q52-同窗重算与个人限额)).** The Hub starts from the personal usage already shown for each pool and window. New work adds only to that member’s pending estimate. When a delayed official reading arrives, the Hub allocates the newly attributable usage among pending estimates. Another member’s activity no longer redistributes settled usage across the entire window. If the pool briefly appears nearly full, the Hub preserves settled usage while it checks for a refill.
- **Weekly resets ([Q51](./docs/07-问题记录与排查.md#q51-周用量异常回落)).** An implausibly distant reset time on a usage event can no longer start a new week early and displace the current weekly total.
- **Account switching ([A06](./docs/07-问题记录与排查.md#a06-头像行和切号)).** The avatar row returns when the sidebar is rebuilt. Background refreshes preserve the confirmation button and focus. Windows launches the switch worker in the background. Save your work first because switching restarts Antigravity.

Upgrade the **Hub** for quota accounting and the **plugin** for account switching. The official meter reports a shared balance. Individual usage remains an estimate.

---

### Previous Highlights ([v0.9.1](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.1))

- **Single-Hub Multi-Family Hosting (`0010_multi_family.sql`)**: Host **one or multiple isolated families** on a single domain, single container, and single SQLite/D1 database (each family keeps its own E2EE keys and dedicated `FamilyHubDO` actor database). Replaces the unconditional singleton index with a partial bootstrap guard (`WHERE singleton_key = 1`) and adds `family_v2_keys` auth-hash indexes while keeping unauthenticated `/family-info` zero-enumeration.
- **Self-Contained Single-String Keys & Smart Auto-Detect Login**: Newly generated keys (`agy-fam-v2-<uuidB64>.<entropy>` and `agy-own-v3-<uuidB64>.<entropy>`) embed the family ID locally — users simply paste **one key string** on the unified site and the browser automatically detects the family and Member vs. Owner role with zero extra fields (and 100% compatibility with existing `v0.9.0` plugins). Existing legacy keys can also be exported as rotation-free single-string keys (`agy-fam-s1-…` / `agy-own-s1-…`) right from the Keyring.
- **Site-Admin Multi-Family Switcher, Browser-Local Labels & Merged-Hub Pepper Fallback**: Signing in with `DASHBOARD_ADMIN_TOKEN` unlocks the **Multi-Family Site Admin** bar (`GET/POST /api/v1/dashboard/admin/families` + `X-Agy-Family-Id`, strictly forbidden `403` for per-family keys) with 1-click switch pills, local-only browser aliases, and inline **+ New Family** creation. Optional `LEGACY_SERVER_ACCESS_PEPPERS` lets operators merge previously separate single-family Hubs into one unified site without forcing members to rotate keys or re-enroll devices.
- **Upgrade Note**: Adds strictly additive migration `0010_multi_family.sql` (Node 22 / Docker applies automatically on startup; Cloudflare D1 runs `wrangler d1 migrations apply`). 100% wire-compatible with `v0.8.2`–`v0.9.0` clients.

---

### Previous Highlights ([v0.9.0](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.0))

- **Idle-Resume Boundary Precision & Verified `CANCELED` Step Billing (`Q50`, [#11](https://github.com/Cunningham520/agy-family-control/issues/11), thanks `@Dvanis` — 2026-12-26 same-version revision)**: Eliminates `>10m` idle-resume first-step drops caused by hook/probe startup latency and whole-second JSONL truncation while keeping the Q25–Q27 zero-personal-leakage guard 100% intact (signed `"hook-trigger"` HMAC handoff, pre-probe timestamp capture, `.db` `tag 1` + strict `tag 8` bounded same-seat rescue, and fail-closed `env_headless`/non-Desktop clamps), and bills verified `CANCELED`/`CANCELLED` steps with real upstream usage in disjoint `#cxN`/`#cpcxN` slots.
- **`FamilyHubDO` SQLite Covering/Retention/Nonce Indexes & O(1) Existence Checks (`P21`, [#12](https://github.com/Cunningham520/agy-family-control/issues/12), thanks `@Dvanis` — 2026-12-26 same-version revision)**: Adds `idx_ingested_events_window_cover` (covering both high-water SUM and refill `sumWindowCost` while dropping superseded `events_by_pool_reset` to protect Cloudflare DO's `100K rows_written/day` cap), `idx_ingested_events_ingested_at` (eliminating 5-minute 90-day retention full scans), `idx_seen_nonces_expires_at` + PK-first 0-write replay rejection + 60s clock-safe cleanup throttling, `idx_calibration_samples_bucket_source_time`, and O(1) `LIMIT 1` alarm/existence checks — preventing Cloudflare Workers Free Tier `5M rows_read/day` exhaustion.
- **T3 Code / Orca / Hosted `antigravity-acp` & Remote-SSH Unification, Loopback `SSH_CONNECTION` Guard & Surface Parity (`A30`, [#10](https://github.com/Cunningham520/agy-family-control/pull/10), thanks `@youngestdriver`)**: Redirects surface-scoped `PLUGIN_DATA` paths across Desktop, CLI, IDE, hosted `antigravity-acp`, Remote-SSH (`antigravity-remote`), T3 Code (`<T3CODE_HOME|~/.t3>/{userdata|dev}/providers/antigravity/<64-hex>/antigravity-acp`), and Orca (`agy-sessions/<32-hex>` + Windows cross-drive `.gemini/sessions/<32-hex>`) to the unified canonical OS state dir (with symlink-safe pre-v0.9.0 enrollment fallback & copy-migration), ignores T3 Code's synthetic port-0 loopback `SSH_CONNECTION` (`127.0.0.1 0 127.0.0.1 0`), preserves `AGY_FC_ORIGINAL_PLUGIN_DATA` across detached worker spawns, prevents stale closed-Desktop `app_storage.json` mtime bumps from falsely downgrading active `env_headless` / hosted ACP hooks, and adds `T3CODE_HOME` `~` expansion + multi-hop symlink/junction hardening.
- **Desktop `safeToSwitch` Isolation on `env` Connections & Diagnostics / Cleanup / HUD ACP Parity (`U32`, [#10](https://github.com/Cunningham520/agy-family-control/pull/10))**: Scopes `inspectActiveConversationsAndSwarmTree` CLI/ACP/Orca scanning on `source === "env"` strictly to active explicit CLI/ACP surfaces when Desktop is closed (preventing stale CLI/ACP rows from blocking Desktop auto-updates), and extends `agy-family-control doctor`, `uninstall.ps1`, `scripts/install.sh`, `composer-hud-bridge.mjs`, and `safety-logs.ts` with `antigravity-acp`, `antigravity-remote`, and `GEMINI_HOME` parity.
- **Upgrade Note**: **Zero new D1 / main database migrations** and 100% wire-compatible with `v0.8.2`–`v0.9.0` self-hosted Hubs (the new `FamilyHubDO` SQLite indexes apply automatically and non-destructively on first wake). **Cloudflare Workers Free Tier and self-hosted Hub admins are recommended to redeploy the Hub** for `P21` (`#12`) DO `rows_read` relief; existing clients can upgrade to the same-version `v0.9.0` revision via **Check → Update now** or the release installers.

---

### Previous Highlights ([v0.8.9](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.8.9))

- **JSONL `/compact` (`CHECKPOINT`) Billing, Protobuf `tag 9`/`tag 10` Fix & Anti-Spoofing Model Resolution (`Q47`, [#8](https://github.com/Cunningham520/agy-family-control/issues/8), [#9](https://github.com/Cunningham520/agy-family-control/pull/9), thanks `@youngestdriver`)**: Bills finalized `CHECKPOINT` (`step_type=23`) compactions under a disjoint `${stepIdx}#cp${cpRev}` namespace (preventing `v0.8.8 -> v0.8.9` full-rescan collisions), separates protobuf `tag 9` (`thinkingTokens`) from `tag 10` (`responseTokens`), eliminates `!direct && gen` double-counting, and hardens 3-tier model resolution against prompt-text model spoofing.
- **5h Boundary Completion Timestamps, Helium / Image-Model Catalog & Hardened Provisional Reclassification (`Q48`, [#8](https://github.com/Cunningham520/agy-family-control/issues/8), [#9](https://github.com/Cunningham520/agy-family-control/pull/9))**: Decodes step completion timestamps (`steps.metadata` `tag 8 ?? tag 7`) so 5h boundary-crossing steps attribute to the reset window where they finished (with window-scoped Hub `lateMinutesByBucket` retraction), adds `gemini-helium` (`1556`/`1557`) and `imagen`/`nano-banana`/`image-generator` (`gemini` bucket), and migrates provisional bucket reclassifications (`3p -> gemini`) cleanly with anti-laundering target-window bounds.
- **No-Op Pricing Sync Guard, Multi-Device Small Ceiling Refill & `preserveSamples` Reset (`Q49`, [#8](https://github.com/Cunningham520/agy-family-control/issues/8), [#9](https://github.com/Cunningham520/agy-family-control/pull/9))**: Stops daily no-op `models.dev` ETag refreshes from bumping `price_catalog_version` and wiping `calibration_samples_buffer`, adds multi-device safe `Q43` small sustained ceiling refill detection (`>= +2%` back to `>= 995,000 ppm` with 5m cross-device hold), and adds opt-in `preserveSamples?: boolean` on `pool-calibration` `op: "reset"`.
- **Node 22 Self-Hosted DO FIFO Actor Gate (`U31`, [#9](https://github.com/Cunningham520/agy-family-control/pull/9))**: Adds per-DO `runExclusive` serialization in `packages/server-node/src/do-sqlite.mjs` (matching Cloudflare Durable Object actor semantics, draining `waitUntils` outside the gate, and flushing cleanly on `SIGTERM`).

---

### Why `agy-family-control`?

Google One AI Pro / Ultra family groups share **one 5-hour rolling pool + one 7-day weekly pool** inside Antigravity. Sharing without visibility typically causes five recurring problems:

1. **Opaque Shared Pools**: One heavy run can drain the 5-hour pool or lock the weekly pool for days with no visibility into individual shares.
2. **`/swarm` & `/goal` Collisions**: Parallel multi-agent sessions and long runs collide and trigger rate limits.
3. **Accidental Paid Credit Burn**: Once the base pool hits 0%, unattended loops can silently burn paid Prompt Credits if overages are enabled.
4. **Personal Privacy Boundaries**: Members want fair coordination without exposing personal accounts, emails, paths, code, or chat history.
5. **12-Month Cooldown & Cost Sharing**: Removing a seat without tracking join dates risks Google Play's 12-month family cooldown, while shared billing lives in scattered notes.

---

## 1. Required Devices, Software & Hosting

`agy-family-control` runs in standard user space (**zero administrator/root privileges required** on member machines). What you need depends on whether you are a **Family Member** or the **Family Administrator**.

### 1.1 Hardware, OS & Account Matrix

| Role / Component | Required Device & OS | Required Software & Versions | Account / Network Requirement |
| :--- | :--- | :--- | :--- |
| **Family Member PC** *(Required for each user)* | **Windows 10 (21H2+) / 11**, **macOS**, or **Linux** (x64 / arm64 desktop; Linux Remote-SSH supported with host LS auth) | **Antigravity `2.38+`** (full `2.42.0+` Linux `antigravity-app`, `2.x` standalone IDE coexistence & CLI `agy >= 1.5.28`) + **Node.js `>= 22.5.0`** (Node 24 LTS recommended) | Own **independent Google account** in a Google One AI Pro / Ultra family group (max 6 seats; sharing one email across people is unsupported); outbound HTTPS (`443`) to your Family Hub (authenticated HTTP/HTTPS proxy supported) |
| **Native OS Keyring** *(Optional — for 1-click account switching)* | Desktop session on Windows, macOS, or Linux GUI | Built-in **Windows Credential Manager**, **macOS Keychain**, or **Linux Secret Service** (`secret-tool` / Python3 PyGObject fallback) | No extra cloud account; headless Linux / Remote-SSH gracefully falls back to host sign-in guidance and `0600` encrypted local keyfiles |
| **Administrator Browser** *(1 admin per family)* | Any desktop or mobile device (Windows / macOS / Linux / iOS / Android) | Modern browser with WebCrypto (**Chrome, Edge, Safari, or Firefox**) | Unlocks E2EE dashboard locally in RAM (`Family Passkey` / `Owner Admin Key` never leave the browser) |
| **Self-Hosted Family Hub** *(Optional — pick **ONE** option; one Hub can host 1 or multiple families)* | **Option A:** Cloudflare Free Tier *(no hardware needed)*<br>**Option B:** VPS / Home Server / NAS / Mini-PC (`1 vCPU`, `512 MB–1 GB RAM`, `~1 GB disk`)<br>**Option C:** None *(standalone local-only mode)* | **Option A:** Cloudflare account + `wrangler`<br>**Option B:** Docker Engine / Compose **or** Node.js `>= 22.5.0` (`node:sqlite`, zero external DB) + HTTPS reverse proxy (Caddy / Nginx / Cloudflare Tunnel)<br>**Option C:** Plugin only | **1 Hub can host 1 or multiple isolated family groups** (`v0.9.1+` self-contained single-string keys + per-family DO isolation). HTTPS is default; [Direct LAN HTTP](./docs/lan-http.md) is restricted to isolated test networks only |

### 1.2 Choosing Your Deployment Mode

| Mode | Hardware Cost | Real-Time WebSocket | Multi-Member Sync, Votes & E2EE Chat | Best For |
| :--- | :---: | :---: | :---: | :--- |
| **Cloudflare Workers + D1 + Durable Objects** *(Custom Domain or Free `*.workers.dev`)* | **$0** *(Free Tier)* | Yes | Yes | Most families — zero server maintenance, instant live push |
| **Docker / Node.js 22 SQLite** *(VPS / NAS / Home Server)* | Existing VPS / NAS | HTTP polling + durable 5-state remote refresh | Yes | Full data sovereignty on your own server without a Cloudflare account |
| **Standalone Local-Only Mode** *(No Hub)* | **$0** | N/A | Local only (**0 outbound sync bytes**) | Individual users who only want local gauges, Paid Credit guard, 1-click switching, `/fc`, and Composer HUD |

> **Important Boundaries**
> - **Resource footprint**: Event-driven user-space hooks (< 100 MB RAM, no GPU, negligible CPU).
> - **Tracks Antigravity limits & paid Prompt Credits only**: Excludes Flow credits and **never automatically switches or downgrades your model**.
> - **Offline behavior**: If the Hub is temporarily unreachable, local quotas, 1-click account switching, `/fc`, and confirmed hard locks still work; pending usage events queue locally with backoff.

---

## 2. Features & Live `v0.8.4` Screenshots

> All screenshots below are **real `v0.8.4` Cloud & Tide UI captures in English** rendered with synthetic zero-PII demo data (`agy.example.com`). Every screen supports instant `EN / 中文` switching and **Starry Dark / Daylight Light** themes with zero audio distractions. For the full Chinese UI gallery, see **[简体中文文档](./README.zh-CN.md)**.

### 2.1 Overall Quotas Astrolabe, 4-Window Comparison & Dual-Metric Member Stacks

- **4 Windows Compared at Once**: Displays Gemini and Claude / GPT **5-hour** and **Weekly** usage on one unified scale with elapsed-time pace markers, unattributed-gap hatching, 6-tier status badges, and burn-rate ETA. Untouched 100%-full pools render clearly as **`Unused (Full)`** instead of blank dashes.
- **v0.8.4 Overall Pool Split & Explicit Reconciliation**: Top of the Members panel summarizes pool split (`5 seats = 100% · burst 40% · Baseline`), each member row splits **`Pool X%`** vs **`Self Y% / cap`** clearly, and a reconciliation footer states `Reported + Gap = Official`.

| Web Console · Starry Dark Theme (`v0.8.4`) | Web Console · Daylight Light Theme (`v0.8.4`) |
| :---: | :---: |
| ![Web Console Dark Overview v0.8.4](./assets/preview-en-web-dark.png) | ![Web Console Light Overview v0.8.4](./assets/preview-en-web-light.png) |
| *Starry Dark overview: 4-window comparative ruler, linked astrolabe, 7d/30d trends, Overall Pool Split summary strip, dual-metric `Pool% / Self%` member bars & explicit reconciliation equation* | *Daylight Light theme: one-click toggle with crisp readability and high information density* |

---

### 2.2 Precision Model Gauges, Paid Credit Guard, Smart Calibration & Gap Isolation

- **Dynamic 3-Stage Elastic Quotas**: Admins can customize per-seat or batch thresholds in the Web Console and sync live to plugins:
  1. **Guaranteed Base Share** (default **`25%`**) — floor share enforced whenever the shared pool runs tight (`Elastic Frozen`).
  2. **Normal Elastic Ceiling** (default **`35%`**) — unlocks automatically when official pool remaining is **`>= 60%`**.
  3. **Tail-Window Release** (default **`40%`**) — unlocks during the pre-reset tail (`<= 45m` left in `5h`, or `<= 24h` left in `weekly`) when pool remaining is **`> 50%`** to avoid wasting unused quota.
- **Smart `Ultra 20x` Calibration & Unattributed Gap Isolation**: Auto-calibration supports up to **`$5,000`** full-pool capacity (`$800` weekly / `$200` 5h initial baselines), protects against concurrent multi-device under-calibration (`Q37`), supports full-family `full_coverage_verified` learning and manual Admin USD baseline pinning/reset. The **Unattributed Gap** tracks official usage that the Hub cannot match to member estimates.
- **Paid AI Credits Guard**: Tracks Paid Prompt Credits separately and activates a hard-lock when free pools hit `<= 1%` or credits drop unexpectedly.

![Model Quotas, Paid Credit Guard and Usage Reconciliation v0.8.4](./assets/preview-en-web-reconciliation.png)
*Left: 28-segment precision gauges for Gemini and Claude / GPT plus Paid AI Credits hard-lock guard. Right: Full-pool calibration baseline, official vs. plugin-reported reconciliation ruler, and unattributed gap isolation*

---

### 2.3 Antigravity Native Plugin (`Quota` Matrix) & Optional 1-Line Composer HUD

- **Plugin `Quota` Tab (`v0.8.4`)**: Features the Cloud & Tide astrolabe, 180s peer heavy-task lease alert, unattributed gap indicator, and the new **`Overall Quotas (4 Windows)`** matrix contrasting whole-pool balance vs. your personal share side by side — plus zero-PII 4-factor **`Explain this change`** breakdown and one-click status card copy.
- **Optional 1-Line Composer HUD & Detail Popover**: Shows current-model readiness in one line (`Gemini ready · 60% left`, distinguishing exact-limit `Share reached` vs `<100%` rounded `Near limit`, plus local context `%` and live `tok/s`). Clicking expands the prioritized popover with the active limiting window on top, peer lease notice, and quick actions.

| Antigravity Native Plugin — `Quota` Tab (`v0.8.4`) | Optional Composer Click-to-Expand Popover (`v0.8.4`) |
| :---: | :---: |
| ![MCP App Quota Tab v0.8.4](./assets/preview-en-mcp-app.png) | ![Composer Popover Detail v0.8.4](./assets/preview-en-composer-popover.png) |
| *`v0.8.4` side panel: Cloud & Tide astrolabe, peer 180s lease banner, and unified 4-window `Overall Quotas` matrix* | *Real `v0.8.4` Composer HUD popover inside Antigravity 2.42: active window on top, elastic ceiling, peer lease warning, and local speed/context* |

---

### 2.4 Cross-OS 1-Click Keyring Switching, Personal Isolation & Safety Guardrails

- **Native OS Keyring 1-Click Switching (`Windows` / `macOS` / `Linux`)**: Save and switch accounts in one click or via **`+ Add Account`** using Windows Credential Manager, macOS Keychain, or Linux Secret Service (`secret-tool` + PyGObject fallback). Waits cleanly for `Antigravity` / `antigravity-app` and `language_server` to exit before swapping credentials locally (zero plaintext emails or OAuth tokens on disk, compatible with `agy-powertools`, local Base64 avatars with one-click privacy blur, `Ultra 20x / 5x / Pro` badges).
- **Strict Personal Account Isolation**: Switching to any non-family account immediately clears previous family banners and enters **`personal_bypass`** — displaying live local quotas with **0 bytes uploaded to any Family Hub**.
- **Guardrails & Privacy Self-Check**: Toggle Paid Credit hard-lock, `/swarm` low-quota advisories, Composer HUD, local session stats, floating account switcher, and vote popups inside **`Sync & Safety`**, and audit local integrity hashes anytime.

| Plugin `Accounts` Tab · Live Family/Personal Isolation | Composer Bar & Left-Bottom Account Switcher (`v0.8.4`) |
| :---: | :---: |
| ![Plugin Accounts Tab v0.8.4](./assets/preview-en-mcp-personal.png) | ![Composer HUD & Floating Account Switcher v0.8.4](./assets/preview-en-composer-hud.png) |
| *Clear `Family Shared` vs `Personal Solo` separation, `Switch Now` via OS keyring, and elapsed-reset `≈100%` indicators* | *1-line Composer HUD (`Gemini ready · 60% left · 34.8% · 184.6 tok/s`) paired with the floating left-bottom account switcher (`Ultra 20x / 5x / Personal`)* |

![Plugin Sync & Safety Guardrails and Privacy Status v0.8.4](./assets/preview-en-mcp-safety.png)
*Plugin `Sync & Safety` tab: `v0.8.4` build hash verification, all safety/HUD toggles, encrypted cloud sync status, and `Join another family` enrollment entry*

---

### 2.5 0-Token `/fc` Chat Commands & Per-Pool Independent Guardrail

- **0-Token Instant Commands**: Type `/fc`, `/fc status`, `/fc leases`, `/fc doctor`, `/fc open`, or `/fc help` directly in Antigravity chat to get immediate local replies using **0 LLM tokens**.
- **Per-Pool Independent Lock**: When only Claude / GPT hits its limit, only Claude / GPT is gently intercepted — **Gemini remains completely open** so you can switch models and keep working immediately.

![0-Token /fc Chat Commands and Per-Pool Guardrail v0.8.4](./assets/preview-en-fc-commands.png)
*Local 0-token `/fc` responses (`v0.8.4`): instant whole-pool + personal quota summary, active peer leases, health check, and polite per-pool intercept*

---

### 2.6 4-State 5h Self-Boost, Weekly Override Votes & 6-Member E2EE Chat

- **5-Hour Self-Boost (4-State Receipt)**: Once per model pool per 5-hour window (shared across a member's devices), boost your personal ceiling to **50%** (works across 25% / 35% / 40% elastic seats). Clear 4-state receipts separate **`Usable now`** (`[Return to chat]`), **`Weekly quota also exhausted`** (`[Request weekly boost]`), **`Accepted, pending readback`** (`[Recheck]`), and **`Sample stale (>15m)`** (`boostConsumed: false` — never wastes your boost, `[Refresh quota]`).
- **Weekly Override Voting**: Weekly quota boosts require democratic majority approval (with live requester usage shown before voting and optional Owner fast-track approval). Approved grants apply strictly to that window.
- **6-Member E2EE Group Chat**: Main family room plus custom private ECDH-encrypted rooms, synced live between Web Console and Plugin with one-click redacted quota cards.

| Web Console · Democratic Override Voting | Web Console · 6-Member E2EE Group Chat |
| :---: | :---: |
| ![Web Democratic Override Voting v0.8.4](./assets/preview-en-web-votes.png) | ![Web E2EE Family Group Chat v0.8.4](./assets/preview-en-web-chat.png) |
| *Majority quorum bar, requester usage context, encrypted reason, Approve / Reject / Withdraw / Owner Approve* | *Multi-room AES-256-GCM / ECDH encrypted chat synced live with the desktop plugin* |

![Plugin Chat & Votes Tab v0.8.4](./assets/preview-en-mcp-votes-chat.png)
*Submit boost requests, vote for teammates, open a 5-minute PIN-less Web Dashboard handoff link, and chat end-to-end encrypted without leaving Antigravity*

---

### 2.7 180s Heavy-Task Leases, Public Integrity Log & 1-Click Device Invitations

- **180-Second Leases & Slot Queue**: Anonymously broadcasts active `/swarm` or `/goal` runs with countdowns, burn rates, upcoming reservations, and polite handover requests.
- **Public Read-Only Integrity & Violations Log**: Transparent to all members (even admins cannot silently delete entries). In `v0.8.4`, false Hook alarms are eliminated while real rollbacks, tampering, and unauthorized attempts include plain-language explanations.
- **Per-Device Invitations**: Issue one-time `agy-join://v1/...` invitations (`15m / 1h / 24h` TTL) with live 5–6 seat auto-split preview; share the `Family Passkey` separately.

![Task Leases, Violations Feed and Add Device Panel v0.8.4](./assets/preview-en-web-leases.png)
*Overview bottom strip: 180s heavy-task lease & slot queue (left), public tamper-evident integrity log (center), and one-time device invitation issuer with 5–6 seat split preview (right)*

---

### 2.8 6-Seat Matrix, Member Drilldown, Cooldown Ledger, Alerts & Owner Insights

- **5–6 Seat Exact Integer-PPM Matrix & Drilldown**: Manage up to 6 seats with 5 Google Family service flags, custom tags, **`auto / fixed / 0% excluded`** modes (exact `1,000,000 ppm` largest-remainder allocation — e.g., 6 equal seats = `4×166,667 + 2×166,666`), **Preview share changes**, `Next window` / `Immediate` rollout, `Synced X/Y devices` receipts, offline device retirement, and clickable 3-column member drilldown.
- **Plugin `Family` Tab (`v0.8.4`)**: Adds a 4-window Family Pool Overview across both your active family and any saved read-only families, plus per-member online status, integrity badges, and uninstalled-seat alerts.

![6-Seat Permissions Matrix and Member Drilldown v0.8.4](./assets/preview-en-web-seats-drilldown.png)
*Web `Seats` tab with 3-column member drilldown: 4-window policies & frozen-to-base state (left), 24h/7d activity cadence & bound devices (center), and solo calibration & owner-only model distribution (right)*

![Plugin Family Tab v0.8.4](./assets/preview-en-mcp-family.png)
*Plugin `Family` tab (`v0.8.4`): 4-window pool summary, member permissions & verified `v0.8.4` status, uninstalled-seat alerts, and fairness feed*

<details>
<summary><strong>Click to expand 4 more v0.8.4 Admin screens: Cooldown Ledger & Charter · 6-Channel Alerts · Owner Insights · Local Keyring & 3-Step Bootstrap</strong></summary>

#### 12-Month Google Play Cooldown Ledger, Cost Sharing & Family Charter
Tracks join dates, automatic 12-month cooldown countdowns, monthly/annual cost splits (`Settled` / `Due`), customizable Family Covenant, and neutral "DM first" reminder templates.

![Cooldown Ledger, Shared Covenant and Gentle Templates v0.8.4](./assets/preview-en-web-governance.png)

#### 6-Channel Zero-PII Offline Notifications & Quiet Hours
Supports **Telegram, Discord, Feishu, DingTalk, WeCom, and generic HTTPS Webhooks** (status enums & percentages only — zero emails, names, or chat text), plus browser desktop alerts, quiet hours, and 1-hour focus mute.

![6-Channel External Notifications and Quiet Hours v0.8.4](./assets/preview-en-web-notify.png)

#### Owner-Only Insights, 30-Day Trends & CSV/JSON Export
Unlocked exclusively with the Owner Admin Key (`ECDH P-256 s1.*` Sealed-Box): per-member model breakdown, 24h/7d/30d trends, 30-day member comparison, filterable usage log, idempotent historical adjustments, and DDE-safe CSV/JSON exports.

![Owner Insights Model Breakdown and Trends v0.8.4](./assets/preview-en-web-owner.png)

#### Local In-Memory Keyring, Dual-Key Rotation & 3-Step First-Time Bootstrap
Keys stay strictly in browser RAM with `15m / 30m / 60m` auto-lock, dual-key rotation, forward-secret epoch isolation on member removal, and a guided 3-step initial setup with offline demo mode.

| Local In-Memory Keyring & Dual-Key Security | First-Time 3-Step Bootstrap & Unlock |
| :---: | :---: |
| ![Local Keyring and Dual-Key Management v0.8.4](./assets/preview-en-web-keyring.png) | ![First-Time 3-Step Setup Bootstrap v0.8.4](./assets/preview-en-web-bootstrap.png) |

</details>

---

### 2.9 Unified 6-Tier Quota Alert Scale

Personal share notifications trigger monotonically once per window at **80%, 95%, and 100%** (never spamming again after a boost). All bars across Web, Plugin, and Composer HUD use the same 6-tier color scale:

| Tier | Used Ratio | Color | Behavior |
| :---: | :---: | :---: | :--- |
| **`L1 Plenty`** | `0% – 49%` | Emerald (`#10B981`) | Normal operation; shows 7-day daily pace guidance & cache savings |
| **`L2 Normal`** | `50% – 69%` | Sky (`#0EA5E9`) | Steady usage |
| **`L3 Notice`** | `70% – 84%` | Amber (`#EAB308`) | Highlights binding window (`5h` vs `weekly`) and projected exhaustion ETA |
| **`L4 Warning`** | `85% – 94%` | Orange (`#F97316`) | Gentle one-time in-chat advisory + optional Gemini availability suggestion |
| **`L5 Critical`** | `95% – 99%` | Red (`#EF4444`) | Near exhaustion (`<= 1%` triggers Paid AI Credits hard-lock); heavy-task confirmation |
| **`L6 Locked`** | `100%` | Crimson (`#BE123C`) | 0-token intercept for the locked family pool only — offers switch to open pool, boost, or personal account |

---

## 3. Administrator Guide (Step-by-Step)

> **Security First**: Only the Family Administrator needs to deploy a Hub and hold the **`Owner Admin Key`** / **`DASHBOARD_ADMIN_TOKEN`**. **Never send your `Owner Admin Key` or `DASHBOARD_ADMIN_TOKEN` to family members.**

### Step 1 — Deploy Your Self-Hosted Family Hub (Pick One Option)

> **1 Hub = 1 Family Group**: The database enforces a single-family constraint (`idx_families_singleton`). To manage multiple independent family groups, deploy separate Hub instances with separate databases and secrets.

#### Option A: Cloudflare Workers + D1 + Durable Objects (Recommended · Free Tier)

1. **With Your Own Custom Domain (Dual-Subdomain Isolation — Best Security)**
   - Prerequisites: A Cloudflare account, a domain on Cloudflare DNS, Node.js `>= 22.5.0`, and `pnpm`.
   - Clone this repository, log in to Wrangler (`npx wrangler login`), and run the interactive wizard:
     ```powershell
     git clone https://github.com/Cunningham520/agy-family-control.git
     cd agy-family-control
     pnpm install
     powershell -ExecutionPolicy Bypass -File .\scripts\setup-cloudflare.ps1
     ```
   - The wizard automatically creates your D1 database, applies migrations `0001`–`0008`, configures `DASHBOARD_HOST` (e.g. `agy.example.com`) and `AGENT_API_HOST` (e.g. `agy-api.example.com`), deploys the Worker, and injects random 256-bit secrets (`SERVER_ACCESS_PEPPER`, `EPHEMERAL_RL_SECRET`, `DASHBOARD_ADMIN_TOKEN`) via `wrangler secret put`.
   - **Important**: Save the printed `DASHBOARD_ADMIN_TOKEN` in a password manager.

2. **Without a Custom Domain (Free `*.workers.dev` Single-Origin Mode)**
   - Copy `packages/cf-hub/wrangler.workers-dev.jsonc.example` to `packages/cf-hub/wrangler.jsonc` (git-ignored).
   - Create and migrate your D1 database, put your `database_id` into `wrangler.jsonc`, deploy, then set secrets:
     ```bash
     cd packages/cf-hub
     npx wrangler d1 create agy-family-control-db
     npx wrangler d1 migrations apply agy-family-control-db --remote
     npx wrangler deploy
     npx wrangler secret put SERVER_ACCESS_PEPPER
     npx wrangler secret put EPHEMERAL_RL_SECRET
     npx wrangler secret put DASHBOARD_ADMIN_TOKEN
     ```

#### Option B: Docker / Node.js 22+ SQLite (VPS / NAS / Home Server)

- Prerequisites: Any Linux/macOS/Windows server with Docker Compose (or Node.js `>= 22.5.0`), `1 vCPU / 512 MB+ RAM`, and an HTTPS reverse proxy (e.g., Caddy, Nginx, or Cloudflare Tunnel) forwarding `443` to `127.0.0.1:8787`.
- Create a `.env` file in the repository root with high-entropy random secrets (`>= 32` chars; never commit `.env`):
  ```env
  DASHBOARD_ADMIN_TOKEN=<random-48-hex-secret>
  SERVER_ACCESS_PEPPER=<random-64-hex-secret>
  EPHEMERAL_RL_SECRET=<random-64-hex-secret>
  WEBHOOK_ENCRYPTION_KEY=<random-64-hex-secret>
  PUBLIC_HOST=agy.example.com
  SINGLE_ORIGIN_MODE=true
  REALTIME_DISABLED=true
  TRUST_PROXY=true
  ```
- Start the hardened container (`--cap-drop ALL`, `no-new-privileges`, built-in `node:sqlite`, automatic `0001`–`0008` migrations):
  ```bash
  docker compose up -d --build
  ```
- Verify health (zero-PII public liveness probe):
  ```bash
  curl -fsS https://agy.example.com/healthz
  # Expected: {"ok":true,"status":"ok","version":"0.8.4",...}
  ```

---

### Step 2 — First-Time 3-Step Web Console Bootstrap

1. Open your deployed Web Console URL (e.g., `https://agy.example.com`) in a modern browser. You will see the **First-Time Setup · 3 Steps** screen (or click **Open Offline Demo** first to explore safely).
2. Select the **Deploy Admin Token** tab, paste your `DASHBOARD_ADMIN_TOKEN`, and click **Unlock Dashboard**.
3. Complete the **Initialize Family** form:
   - Enter a family display name and your Admin Google email (hashed locally via `HMAC-SHA256` before leaving the browser — **plaintext email is never stored in D1/SQLite**).
   - Generate your **`Family Passkey`** (shared with family members) and **`Owner Admin Key`** (strictly for you alone).
4. **Immediately back up both keys offline** (download the Offline Zero-Knowledge Key Backup Card in **Keyring** or store them in a password manager). Because the server is zero-knowledge, lost keys cannot be recovered by the server.
5. Open **Keyring** → confirm both web login keys are saved and set your preferred **Auto-Lock** timer (`15m / 30m / 60m`).

---

### Step 3 — Add Family Seats & Configure Dynamic Elastic Quotas

1. Navigate to **Seats** → click **`+ Add / Edit Seat`** to pre-register up to **6 family members**:
   - Enter each member's display nickname, their **independent Google email** (hashed locally to `accountBlindId` + E2EE-masked for display), role (`Admin` or `Member`), and access policy (`Authorized` for Antigravity AI users, or `Restricted` for Google One/YouTube-only family members who should be blocked from Antigravity).
   - Toggle the 5 service badges (`Antigravity`, `Google One`, `YouTube`, `Gemini Pro`, `Play Family`) and optional custom tags.
2. Configure **Dynamic Quota Policies** per seat or click **Batch Family Quota Policy**:
   - Choose each seat's allocation mode:
     - **`auto`**: Fair equal split across remaining seats using exact integer `1,000,000 ppm` largest-remainder math (e.g., 5 seats = `20%` each; 6 seats = `4×166,667 + 2×166,666 ppm`).
     - **`fixed`**: Lock a custom base share (e.g., `30%`).
     - **`0% excluded`**: Exclude a non-AI seat (or non-consuming admin seat) from the share denominator cleanly.
   - Tune the 3-stage thresholds if desired (defaults: **Base `25%`**, **Elastic `35%`** when pool `>= 60%`, **Tail `40%`** when pool `> 50%` in the last `45m` of `5h` / `24h` of `weekly`).
3. Click **Preview share changes** to verify the before/after table and check for any immediate restriction warnings.
4. Choose effective timing (**`Next window`** recommended to avoid disrupting active work, or **`Immediate`**), click **Save**, and verify the receipt: **`Policy saved · Synced X/Y devices`**.

---

### Step 4 — Issue One-Time Device Invitations (Two Separate Channels!)

1. Go to **Overview** → **Add a device** (bottom right).
2. Expand **Expiry, quantity and member** to select the target member (optional binding check) and expiry (`15m`, `1h`, or **`24h`** default).
3. Click **Create invitation** and copy the generated **`agy-join://v1/...`** string.
   - **1 device = 1 unique invitation** (each code can only be consumed once). If a member has both a laptop and a desktop, generate **two** invitations.
4. **Send credentials via two separate channels**:
   - Channel A (e.g., chat message): Send the **`agy-join://v1/...`** Device Invitation.
   - Channel B (e.g., SMS, phone, or in person): Send the **`Family Passkey`**.
   - **Never share** your `Owner Admin Key` or `DASHBOARD_ADMIN_TOKEN`.

---

### Step 5 — Routine Admin Operations, Calibration & Safe Upgrades

- **Weekly Boost Votes**: Open **Votes** (or receive instant Telegram/Discord/Feishu/DingTalk/WeCom alerts) to review requester usage and click **Approve** / **Reject** (or **Owner Approve** for urgent deadlines).
- **Usage Reconciliation & Full-Pool Calibration**: Open **Overview → Usage Reconciliation**:
  - For a persistent **Unattributed Gap**, check whether all authorized devices have installed the plugin and synced recently.
  - On high-tier plans (e.g. `Google AI Ultra 20x`), auto-calibration converges automatically after `>= 4` clean solo or `full_coverage_verified` samples (up to `$5,000`), or click **Calibrate Pool ($)** to manually pin/reset a full-pool USD reference baseline anytime.
- **Device Lifecycle & Remote Refresh**: Expand any member row under **Seats** to check each device's version (`Verified · v0.8.4`) and last sync time. Use **Refresh** to trigger a remote quota update (works via WebSocket on Cloudflare **and** via durable 5-state `device_refresh_jobs` on Node/Docker) or **Retire** long-offline devices without losing historical ledger data.
- **Notifications, Ledger & Security**:
  - **Alerts**: Configure up to 6 zero-PII webhook channels + browser quiet hours.
  - **Ledger**: Record each member's Google Family join date (auto-tracks 12-month Play cooldown) and cost-split settlement status.
  - **Insights / Keyring**: Set optional `minClientVersion` or trusted `clientBuildHash` whitelist; run **Rotate Epoch** if you ever revoke a member so they cannot decrypt future messages.
- **Upgrading a Self-Hosted Hub Safely**:
  1. Stop writes / take a **consistent backup of BOTH your main database (`agy-family-control.db` or D1 export) AND the sibling `do-state` family ledger** before upgrading.
  2. Pull the latest release (`git pull`), apply any new D1 migrations (`wrangler d1 migrations apply ... --remote`) or rebuild Docker (`docker compose up -d --build` applies SQLite migrations automatically).
  3. Verify `GET /healthz` returns the new version (`0.8.4`).

---

## 4. User Guide (Step-by-Step)

> **What you need from your Administrator before starting**:
> 1. Your unique **`agy-join://v1/...`** Device Invitation (1 per computer).
> 2. The **`Family Passkey`** (sent through a separate channel).
> *(Note: You can also skip Step 4 to run in standalone local-only mode with 0 cloud sync!)*

### Step 1 — Check Your Device Prerequisites

- **OS**: Windows 10/11, macOS, or Linux.
- **Antigravity**: `v2.38+` installed and signed in with your Google account.
- **Node.js `>= 22.5.0`** (Node 24 LTS recommended):
  ```bash
  node -v
  # Need v22.5.0 or higher. Install if missing:
  # Windows: winget install OpenJS.NodeJS.LTS
  # macOS:   brew install node
  ```

---

### Step 2 — Install the Plugin (One-Line SHA-256 Verified Installer)

No Git or manual build required — both installers verify SHA-256 checksums against `SHA256SUMS.txt` before extracting:

**Windows (PowerShell):**
```powershell
$base = "https://github.com/Cunningham520/agy-family-control/releases/latest/download"
Invoke-WebRequest -Uri "$base/install-from-release.ps1" -OutFile .\install-from-release.ps1
Invoke-WebRequest -Uri "$base/SHA256SUMS.txt" -OutFile .\SHA256SUMS.txt

# Verify installer hash, then install:
(Get-FileHash -LiteralPath .\install-from-release.ps1 -Algorithm SHA256).Hash.ToLowerInvariant()
Select-String -Pattern "install-from-release\.ps1" -Path .\SHA256SUMS.txt
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Force
```

**macOS / Linux (Bash):**
```bash
BASE="https://github.com/Cunningham520/agy-family-control/releases/latest/download"
curl -fsSLO "$BASE/install.sh" && curl -fsSLO "$BASE/SHA256SUMS.txt"

grep "install.sh" SHA256SUMS.txt && (sha256sum install.sh 2>/dev/null || shasum -a 256 install.sh)
bash ./install.sh --from-release --force
```

---

### Step 3 — Verify the Plugin Is Enabled in Antigravity

1. Open Antigravity (restart if it was already open during first install).
2. Click **Plugins → Installed** in the left sidebar.
3. Find **Family Control (`agy-family-control`)** and click its three-dot menu (`⋮`):
   - If you see **Disable**, the plugin is **already enabled** — leave it on!
   - Click **Enable** only if **Enable** is shown.

![Antigravity Plugins Installed and Enable Verification](./docs/guides/antigravity-en.png)

---

### Step 4 — Enroll Your Device into the Family Group

1. Make sure Antigravity is signed into your **family Google account**.
2. Open the **Family Quota Control** panel from the Antigravity sidebar and switch to the **`Sync & Safety`** tab.
3. In the **Join Family Hub** section:
   - Paste the complete **`agy-join://v1/...`** Device Invitation from your administrator (it already contains the sync URL, Family ID, and one-time code).
   - Enter the **`Family Passkey`** you received through a separate channel. *(Your passkey is stored strictly in your native OS keyring and never leaves your PC.)*
   - Optionally expand **Device name and connection test** if you need to test proxy/network connectivity first.
4. Click **Enroll Device** once.
5. Switch to the **`Quota`** tab and click **Refresh Quota**. Verify that the top badge shows **`Family Shared`** and both the official sample timestamp and your seat limits appear.

*(CLI alternative: `node ./packages/cli/bin/agy-family-control.mjs join "agy-join://v1/..."`)*

---

### Step 5 — Everyday Usage Essentials

1. **Check Quotas Instantly (3 Ways)**:
   - **Plugin Panel (`Quota` tab)**: View the Cloud & Tide astrolabe and the **`Overall Quotas (4 Windows)`** matrix (whole-pool remaining vs. your personal share).
   - **Composer 1-Line HUD**: Glance right beside your model selector (`Gemini ready · 60% left · 34.8% · 184.6 tok/s`); click it to inspect all 4 pools or live local session stats (steps, tokens, TTFT, tok/s, subagents).
   - **0-Token Chat Commands**: Type `/fc`, `/fc leases`, `/fc doctor`, `/fc open`, or `/fc help` right in chat (**0 LLM tokens spent**).
2. **Switch Between Family & Personal Accounts Safely**:
   - Open the **`Accounts`** tab (or click the left-bottom floating account switcher).
   - Click **`+ Add Account`** to back up your current session and sign into another Google account (stored strictly inside your OS keyring — zero plaintext emails or tokens on disk).
   - Click **`Switch Now`** on any saved account card: the plugin drains `Antigravity` / `language_server`, swaps your local keyring slot cleanly, and relaunches.
   - Switching to a **personal account** immediately enters **`personal_bypass`** (live local quotas, **0 bytes sent to the Family Hub**). Switching back restores your family seat automatically.
   - If Antigravity closes on Windows and stays closed for two minutes, keep the [latest switch receipt](./docs/07-问题记录与排查.md#windows-切号后窗口关闭但没有自动重开) before retrying. Open Antigravity manually and check the active account. Sign in through the app's account menu if needed, then refresh the plugin.
3. **When Your Personal Quota Runs Low**:
   - **5-Hour Limit Reached**: Click **Raise to 50% (1× per 5h window)** in the `Quota` tab or Composer popover. Read the clear 4-state receipt (`Usable now`, `Weekly quota also exhausted`, `Accepted, pending readback`, or `Sample stale — refresh first, boost not spent`).
   - **Weekly Limit Reached**: Open **`Chat & Votes` → Request Quota Boost**, pick the target pool & amount, add an optional encrypted reason, and submit for family majority vote.
   - **Single-Pool Lock**: If Claude / GPT is locked while Gemini still has room, simply switch your model selector to Gemini — **no waiting required**.
4. **Coordinate Heavy `/swarm` or `/goal` Runs**:
   - Run `/fc leases` or glance at the `Peer Heavy Task Running` card before starting heavy multi-agent work. Use **Heavy Task Slot Queue** to reserve a slot or click **Remind Free** / **Polite Handover**.
5. **Understand Usage Changes**:
   - Click **`Explain this change`** on any personal budget bar to inspect a zero-PII 4-factor breakdown (new steps, fork dedup, pricing/calibration updates, pool reconciliation).

---

### Step 6 — One-Click Safe Plugin Upgrades

When a new release arrives (the plugin checks GitHub Releases every 6 hours and receives hints from your Family Hub during sync):

1. Open **Family Quota Control** → click **`Check`** next to the version badge → click **`Update now`**.
2. Let your active conversation finish. The plugin verifies SHA-256 digests, installs cleanly when idle, and **preserves your enrollment, settings, and OS-keyring account backups**.
3. Reopen the panel to confirm the new version (`v0.8.4`) and click **Refresh Quota**.
   - *If the host did not hot-reload automatically*: open **Plugins → Installed → Family Control (`⋮`)**, click **Disable**, wait 3 seconds, then click **Enable** (never uninstall just to reload).

---

## 5. FAQ & Troubleshooting

<details open>
<summary><strong>A. Devices, Platforms & Installation</strong></summary>

- **Q: Which Antigravity versions and operating systems are supported?**
  - Windows 10 (21H2+)/11, macOS, and Linux running **Node.js `>= 22.5.0`** and **Antigravity `2.38+`**. `v0.8.3+` includes full Linux Antigravity `2.42.0` (`antigravity-app`) support, Antigravity `2.x` standalone IDE `state.vscdb` coexistence, and CLI `agy >= 1.5.28` checks.
- **Q: Can I use this plugin without setting up any server?**
  - **Yes.** Skip device enrollment and it runs in **Standalone Local-Only Mode** (0 outbound sync bytes): you still get local 4-window gauges, Paid AI Credits guard, 1-click OS-keyring account switching, 0-token `/fc` commands, and local Composer HUD + speed/context stats.
- **Q: Does it work over Linux Remote-SSH? What if `/fc doctor` reports `remote_ls_auth_missing`?**
  - Remote-SSH requires the host to provide `ANTIGRAVITY_LS_ADDRESS` and `ANTIGRAVITY_CSRF_TOKEN` (or a valid local connection record) to the remote session. Reconnect from a signed-in Antigravity window and run `/fc doctor` on the remote host. See [Remote-SSH & Install Checksum Troubleshooting (ZH)](./docs/07-问题记录与排查.md#linux-remote-ssh-与安装校验).
- **Q: My network uses an authenticated corporate/school proxy (`HTTP 407`). Is it supported?**
  - **Yes.** Outbound Hub sync supports Basic HTTP CONNECT proxy authentication, respects `NO_PROXY` (including multi-wildcard `*.`, `.example.*`, `:port`, and `[ipv6]`), and local `127.0.0.1` LS/CDP probes connect directly (`agent: false`) so leaked `HTTP_PROXY` / `NODE_USE_ENV_PROXY` environment variables cannot hijack loopback calls.
- **Q: Why does a single Hub only host one family group?**
  - The database enforces a singleton family table (`idx_families_singleton`) for clean isolation. To host multiple families on one VPS, run isolated containers with separate `/data` volumes, secrets, and domains.

</details>

<details open>
<summary><strong>B. Privacy, Security & Account Compliance</strong></summary>

- **Q: Does this plugin read or upload my prompts, source code, file paths, or plaintext emails?**
  - **Never.** Closed `z.strictObject()` schemas on both client and server enforce a **12-category zero-exfiltration denylist** (prompts, AI responses, code/diffs, paths, Git info, plaintext emails, OAuth tokens, cookies, OS usernames/hostnames, IPs, raw session UUIDs, and personal account activity). Every outbound byte is auditable locally in `outbound-audit.jsonl`. See [PRIVACY.md](./PRIVACY.md).
- **Q: Could this risk my Google account or steal OAuth tokens?**
  - **No.** The plugin enforces 5 strict code-level redlines: it never extracts, proxies, or transmits Google OAuth tokens or cookies over any network, never writes plaintext tokens to disk, never modifies Antigravity's internal SQLite conversation DB, never sends empty auto-wakeup pings, and never runs unattended multi-account pools. Local 1-click switching stores backups strictly inside your OS native keyring (`CredMan` / `Keychain` / `Secret Service`).
- **Q: Will installing this affect my personal Google account?**
  - **No.** Family policies apply **only** to enrolled family accounts. Switching to a personal account immediately triggers **`personal_bypass`**: live local quotas still display, while **0 bytes** of personal usage leave your machine.
- **Q: Does the plugin use CDP or modify my Antigravity shortcuts?**
  - The core plugin (MCP App, Sidecar, 6 Hooks, LS RPC, CLI, Keyring switcher) is **100% native zero-CDP** and never touches `.lnk` / `.desktop` shortcuts. Only the **optional** Composer HUD passively attaches to verified loopback Antigravity workbench targets (`127.0.0.1`) with prefix-3 masked emails; you can toggle it off anytime in `Sync & Safety` with zero core functionality loss.

</details>

<details open>
<summary><strong>C. Quota Math, Calibration & Display</strong></summary>

- **Q: Why is my Personal % different from the Family Pool %?**
  - They have different denominators. For example, if your active personal ceiling is **`25%`** of the family pool and you have consumed **`7.5%`** of the whole pool, your **Personal progress** is `7.5% ÷ 25% = 30%`, while the **Whole Family Pool** might still have `80%+` remaining. In `v0.8.4`, both the Web Console (`Pool X%` / `Self Y%`) and Plugin (`Overall Quotas` matrix) display both side by side.
- **Q: Why does a window say `Unused (Full)` instead of showing a countdown?**
  - Before any member uses a model pool in a new cycle, Antigravity reports `100%` remaining with no active reset timestamp yet (`window_reset_at_ms = 0`). `v0.8.4` displays **`Unused (Full)`** so you know the full pool is ready rather than mistaking a blank `—` for missing data.
- **Q: What is `Unattributed Gap`, and do I get penalized if another member doesn't install the plugin?**
  - The Hub caps your usage at your own estimate. Any excess official consumption stays in the **Unattributed Gap**. Delayed readings can still settle earlier work, and the shared balance limits everyone.
- **Q: Why did a pool show `Sync pending, est.` (`provisional`)?**
  - When another active device in the same pool hasn't finished syncing recent steps yet, `v0.8.2+` temporarily defers provisional personal locks to prevent false lockouts (while keeping confirmed exhaustion, restricted-seat locks, whole-pool zero locks, and Paid Credits protection active). Once devices sync (fixed permanently in `v0.8.4` `Q41`), status returns to `Verified`.
- **Q: How does full-pool USD calibration work on `Google AI Ultra 20x`?**
  - Because Antigravity does not publish fixed dollar caps per pool, the Hub calibrates reference full-pool USD capacity automatically from clean solo or `full_coverage_verified` pool drops (initial baselines: `$800` weekly / `$200` 5h; auto-calibration ceiling up to `$5,000`; `>= 4` clean samples). Admins can also manually pin or reset a pool's reference USD baseline anytime under **Overview → Usage Reconciliation → Calibrate Pool ($)**.
- **Q: Why did my 7d/30d token totals look lower after upgrading to `v0.8.4`?**
  - Prior to `v0.8.4`, steps counted in both `5h` and `weekly` twin buckets of the same pool were summed twice (`2×`) in summary/trend charts (`Q40`). `v0.8.4` deduplicates twin buckets so trends now show true **`1×`** totals.

</details>

<details open>
<summary><strong>D. Boosts, Locks, Switching, HUD & Alerts</strong></summary>

- **Q: What is the difference between 5-Hour Self-Boost and Weekly Override Voting?**
  - **5-Hour Self-Boost**: Instant, no vote needed — raises your 5h ceiling to **50%** once per model pool per 5h window (shared across all your devices).
  - **Weekly Boost**: Always requires family majority approval via **Votes** (or Owner approval). Both grants expire automatically when that window resets.
- **Q: Why did 5-Hour Self-Boost say `Sample stale` or `Weekly quota also exhausted`?**
  - **`Sample stale (>15m)`**: Your official quota reading is older than 15 minutes — your 1× boost opportunity was **not spent** (`boostConsumed: false`). Click **Refresh Quota** and retry.
  - **`Weekly quota also exhausted`**: Raising the 5h cap wouldn't let you send messages while your weekly share is at 100%, so the plugin directs you straight to **Request Weekly Boost** instead of wasting your 5h boost.
- **Q: If Claude / GPT is locked, can I still use Gemini? Will the plugin auto-switch models?**
  - **Yes, Gemini stays completely open.** Locks are enforced per pool, and the plugin **never** switches or downgrades your selected model automatically — it only advises when the other pool is fresh and plentiful.
- **Q: Why didn't the Composer HUD appear on the Settings page or before opening a chat?**
  - By design, the HUD only attaches to verified conversation editor toolbars (never inside Settings, dialogs, or dropdowns). Open or start a chat (`Ctrl+N` / `Cmd+N`) and wait ~3 seconds; check `/fc doctor` if needed. Remember the percentage next to the ring icon (`34.8%`) is your **local conversation context window**, separate from your **account quota %**.
- **Q: I got `HTTP 409` when clicking Enroll Device, or `Local state check failed` / `Hook anomaly` alerts.**
  - **`HTTP 409` on enroll**: Each `agy-join://v1/...` invitation is single-use. Refresh first to check if this PC actually enrolled; if not, ask your admin for a fresh invitation.
  - **`Local state check failed` / `Update Incomplete`**: Hosts with corporate transparent file encryption / DLP minifilter drivers (`+4096`-byte `statSync` headers) are fully supported in **`v0.8.6+`** (`U29`, [#4](https://github.com/Cunningham520/agy-family-control/pull/4)). If an in-app update was interrupted (`v0.8.5+`), the panel shows an amber **`Update Incomplete`** badge (never a false tampering alert to family members) — click **Retry Update** (or restart Antigravity and retry). For older versions or persistent mismatches, reinstall the official ZIP with `-Force` / `--force` (keeping your data!), re-enable the plugin, then open **Sync & Safety → Verify & clear false-positive flag** and refresh quota. Never delete databases or keys to troubleshoot.
  - **Composer HUD missing after account-switch restart**: Fixed in **`v0.8.5`** (`U27`, [#3](https://github.com/Cunningham520/agy-family-control/issues/3)) via cross-OS process-identity checks, 60s lock heartbeat TTL, and automatic `composer-hud.lock` cleanup on relaunch.
  - **`Hook anomaly` spam or `Synced 0/N devices` stuck**: Both were fixed in **`v0.8.4`** (`A21` & `Q42`). Upgrade both the Hub and client plugins to `v0.8.6`.
- **Q: How do I uninstall cleanly or erase my cloud data?**
  - **Cloud self-erase**: In `Sync & Safety` (or via signed `DELETE /api/v1/agent/self-erase`), atomically delete your device's records from the Hub.
  - **Windows uninstall**: `powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1"` *(add `-PurgeData -PurgeCredentials` to remove local state & scoped `agy-family-control:*` keyring entries; never touches Antigravity's own login)*.
  - **macOS / Linux uninstall**: `bash ./scripts/install.sh --uninstall` *(add `--purge-data` to wipe local plugin state)*.

</details>

> **Quota Refill & Calibration Behavior (`v0.8.7`):** The hub isolates usage after a confirmed same-reset refill (`Q43`), recovers misaligned five-hour windows (`Q44`), tolerates `±60m` weekly cross-device reset drift (`Q45`), and defers automatic downward pool recalibrations until the next window (`Q37`). See the [v0.8.7 verification notes](./docs/07-问题记录与排查.md#v087-同窗回满隔离远期重置恢复与校准防漂移加固).
>
> Missing the avatar row? Expand the sidebar and check the account switcher setting. Switching restarts Antigravity, so save work first. Inactive account details can change after sign-in. See [A06, sidebar and switching](./docs/07-问题记录与排查.md#a06-头像行和切号).
>
> The personal mode badge describes access. Check the meter for the actual quota. Your pending family usage may settle after you stop working if an official reading arrives late. See [Q52, changing shares](./docs/07-问题记录与排查.md#q52-同窗重算与个人限额).
>
> If weekly usage drops after repricing while the official pool has not reset, compare the device clock and the event’s weekly reset time. See [Q51, unexpected weekly usage drops](./docs/07-问题记录与排查.md#q51-周用量异常回落).
>
> Need deeper diagnostics? See the full **[Troubleshooting & Incident History](./docs/07-问题记录与排查.md)**, **[Operations Manual](./docs/04-操作手册-功能介绍与已知限制.md)**, and **[Illustrated Member Guide PDF](./docs/guides/member-en.pdf)**.

---

## 6. Architecture, CLI & Developer Reference

### 6.1 Transparency Matrix

| Layer | How It Runs | Uses CDP? | Touches Shortcuts / OAuth? | Offline Behavior |
| :--- | :--- | :---: | :---: | :--- |
| **Core Plugin** (MCP App · Sidecar · 6 Hooks · Local LS RPC · OS-Keyring Switcher · CLI) | Standard user space (0 root/admin), event-driven; online status inferred from reported steps in last 30 min | **No (100% Zero-CDP)** | **Never modifies shortcuts; local switching swaps OS keyring only after process exit** | Local quotas, `/fc`, and local switching keep working; family sync/votes/chat require network |
| **Optional Composer HUD** (`sidecars/monitor/composer-hud-bridge.mjs`) | Passively attaches only to verified local loopback Antigravity workbench targets; prefix-3 masked emails | **Yes (loopback only)** | **No (never modifies shortcuts or reads cookies/OAuth)** | Toggle off anytime in `Sync & Safety`; zero core loss |

<details>
<summary><strong>Click to expand: System Architecture Diagram, Monorepo Map & Developer Commands</strong></summary>

```mermaid
flowchart TB
    subgraph LocalUser["Windows / macOS / Linux User Space (Zero Admin · Event-Driven)"]
        subgraph AgyHost["Antigravity Desktop / IDE / CLI (v2.38+ / v2.42+)"]
            LS["Local Language Server (Read-Only Quotas & Paid Credits)"]
            Logs["Local Logs & Read-Only Session Snapshots"]
            NativeUI["Native Panels · MCP App 5-Tab Cockpit · Monitor Sidecar"]
            OptHUD["Optional Layer · Composer Inline HUD (Toggleable)"]
        end

        subgraph Plugin["agy-family-control Native Plugin"]
            Hooks["6 Lifecycle Hooks + 0-Token /fc + Per-Pool Guardrails"]
            Core["Core Engine (packages/core) · Isolation · Elastic Quotas · Dedup · Doctor"]
            Sidecar["Monitor Sidecar · OS Notifications & Vote Popups"]
            Crypto["E2EE & 12-Category Denylist · OS Keyring · outbound-audit.jsonl"]
            MCP["Local MCP Server (fc) · Model & App-Only Tools"]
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

    subgraph BypassGate["Family / Personal Isolation Boundary"]
        Probe{"Matches Enrolled Family Seat?"}
        Silent["Personal / Local-Only Mode · 0 Family Sync Bytes"]
    end

    Crypto --> Probe
    Probe -->|"No"| Silent

    subgraph CloudHub["Optional Self-Hosted Hub (Cloudflare Workers Free Tier / Docker / Node 22)"]
        SubUI["Web Console (agy.example.com) · In-Browser E2EE · Strict CSP"]
        SubAPI["Agent Sync API (agy-api.example.com) · Ed25519 Signed + Rate-Limited"]
        DO["Real-Time Coordinator · WebSocket / Refresh Jobs · 180s Leases · Votes & Chat"]
        DB[("Cloudflare D1 or Node 22 SQLite · 0 Plaintext Emails · 0 IPs")]
        Notify["Zero-PII External Alerts · 6 Channels (Telegram/Discord/Feishu/DingTalk/WeCom/Webhook)"]
    end

    Probe -->|"Yes"| SubAPI
    SubUI --> DO
    SubAPI --> DO
    DO <--> DB
    DO --> Notify
```

| Path | Responsibility |
| :--- | :--- |
| `packages/core` | Core runtime, E2EE, multi-surface scanner (`7/3/5/5` dedup), OS-keyring switcher, elastic quotas, calibration, health doctor |
| `packages/hooks` → `dist/hooks/` | 6 native Lifecycle Hooks (`hook-runner.mjs`, `sync-detached.mjs`), strict family-only guardrails, 0-token `/fc` |
| `packages/mcp-app` → `dist/mcp-app/` | Local MCP server (`fc`) and zero-external-resource single-file 5-tab panel (`app.html`) |
| `packages/cf-hub` | Cloudflare Workers + Durable Objects + D1 hub & Cloud & Tide dual-theme Web Console |
| `packages/server-node` | Zero-dependency Node 22 `node:sqlite` + Docker self-hosted server (no Cloudflare account required) |
| `packages/cli` | Cross-platform unified CLI (`status` / `doctor` / `join` / `deploy` / `open` / `host` / `install`) |
| `sidecars/monitor` | Cross-platform monitor sidecar, native notifications, vote popups, and optional Composer HUD |
| `rules/` & `skills/` | Installed plugin rule `rules/AGENTS.md` and bilingual skill `skills/family-control/SKILL.md` |
| `scripts/` | Integrity manifest, version sync, release installers, Cloudflare wizard, backup verification, OSS privacy gate |

**Unified CLI & Developer Build Commands:**

```bash
# Unified CLI
node ./packages/cli/bin/agy-family-control.mjs status    # Quota mode, pool balances & sync health
node ./packages/cli/bin/agy-family-control.mjs doctor    # Full environment & 13-file integrity check
node ./packages/cli/bin/agy-family-control.mjs join "agy-join://v1/..."
node ./packages/cli/bin/agy-family-control.mjs open      # Open current family Web Console

# Build, typecheck, version check, test & OSS privacy gate
pnpm install && pnpm build && pnpm typecheck && pnpm version:check && pnpm test && pnpm check:oss
```

</details>

---

## 7. Documentation Index

| Document | Description |
| :--- | :--- |
| [README.zh-CN.md](./README.zh-CN.md) | Complete Simplified Chinese documentation & full Chinese `v0.8.4` screenshot gallery (简体中文完整文档) |
| [docs/guides/member-en.pdf](./docs/guides/member-en.pdf) · [member-zh-CN.pdf](./docs/guides/member-zh-CN.pdf) | Illustrated member onboarding guides (PDF · EN & ZH; full Admin Handbook is available after admin sign-in on your dashboard) |
| [docs/04-操作手册-功能介绍与已知限制.md](./docs/04-操作手册-功能介绍与已知限制.md) | Detailed operations manual, upgrade procedures & known limits (ZH) |
| [docs/05-切号与多家庭只读查询.md](./docs/05-切号与多家庭只读查询.md) | Cross-OS account switching, multi-family read-only views & Node remote refresh (ZH) |
| [docs/07-问题记录与排查.md](./docs/07-问题记录与排查.md) | Full troubleshooting index & incident verification history (`v0.7.6`–`v0.8.6`, ZH) |
| [docs/lan-http.md](./docs/lan-http.md) | Optional direct LAN HTTP deployment & revocation guide (isolated test networks only, EN + ZH) |
| [docs/06-ui.md](./docs/06-ui.md) | Cloud & Tide UI specification & responsive build checks (ZH) |
| [CHANGELOG.md](./CHANGELOG.md) | Full semantic version release history |
| [PRIVACY.md](./PRIVACY.md) | Zero-Knowledge Privacy Whitepaper, 12-category denylist & self-erase specification |
| [SECURITY.md](./SECURITY.md) | Threat model, 6-layer anti-tamper architecture, SLSA provenance & private disclosure |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Contributor workflow & CI verification gates |

---

## 8. Compliance Redlines & Disclaimer

> **Code-Level Zero-Touch Compliance Redlines**
> 1. Never extracts, exports, distributes across machines, or cloud-hosts Google OAuth Tokens, Refresh Tokens, or browser cookies.
> 2. Never builds reverse-proxy gateways, commercial account-sharing pools, or unattended multi-account rotation schedulers.
> 3. Never mutates Antigravity's internal SQLite conversation databases.
> 4. Never implements scheduled empty-message auto-wakeup pings to game 5-hour resets.
> 5. Never remotely kills another member's active conversation and never automatically downgrades your chosen model.

- Community-built independent open-source project under the **MIT License**, not affiliated with or endorsed by Google LLC or Cloudflare, Inc.
- Intended strictly for legitimate Google One family groups (up to 6 members, each with their own independent Google email; sharing one email across multiple people is not supported).
- Equivalent cost estimates, cache savings, depletion ETAs, and reset projections are advisory estimates only and do not represent official billing statements.
