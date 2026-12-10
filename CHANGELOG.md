# Changelog

## v0.5.1

- Preserve encrypted records, account identifiers and the analytics key pair across dashboard credential rotation.
- Require per-member keys in private chats. Persist device keys and track the encryption version of each new message.
- Enforce device bindings for realtime subscriptions and disconnect revoked dashboard sessions.
- Keep the vault inactivity timer tied to user input. Surface failed dashboard refreshes.
- Validate staged Windows upgrades and reject non-plugin target directories.


All notable changes to `agy-family-control` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.5.0] - 2026-12-10

Zero-friction real-time account switch isolation, pre-enrolled E2EE family roster with 3-char masked emails & permissions/tags across Web & Plugin, usage-linked uninstalled-plugin alerts, fair restricted-admin enforcement, streamlined button-first UI, and 6-layer anti-tamper integrity.

### Added
- **Dual-Probe Real-Time Account Switch Watcher & Zero Cross-Account Attribution**: Added `startIdentityWatcher()` (`fs.watch` on `%APPDATA%\Antigravity\app_storage.json` + lightweight 2s active / 5s idle local LS `GetUserStatus` probe with 0 outbound network traffic) writing atomic `${PLUGIN_DATA}/active-identity.json`. On account switch, immediately flushes completed steps for the prior family account, writes a pessimistic `local_bypass` boundary at `min(appStorageMtimeMs, nowMs)`, and drops WebSocket sync on non-family accounts.
- **Pre-Enrolled E2EE Family Roster (`e2ee_profile_blob` v2) & Real-Time Web + Plugin Visibility**: Admins can pre-enroll family members before plugin installation with `maskEmailPrefix3(email)` (`ale***@example.com`, short-local-part safe), structured permissions (`Antigravity AI`, `Google One`, `YouTube Premium`, `Gemini Pro / Ultra`, `Play Family`), and up to 8 custom shared tags—still 100% E2EE encrypted with Family Shared Key (0 plaintext email and 0 plaintext masked email in D1). Added `GET /api/v1/agent/roster`, `ui_get_roster`, DO `ROSTER_UPDATED` / `VIOLATION_ALERT` WebSocket pushes, and a real-time **「家庭成员与权限」** view in both Web Console and MCP App showing live plugin status (`installed_online` / `installed_idle` / `installed_offline` / `not_installed`), integrity badges, and usage.
- **Usage-Linked "Authorized Yet Uninstalled" Reconciliation Engine**: Upgraded `FamilyHubDO.computeReconciliationStatuses()` to combine official pool drops, reported usage sums, Antigravity permissions, and live install/online/integrity status—showing a calm pending-install notice when untouched, and an explicit masked member list + quantitative breakdown (`officialUsed% / reported% / unattributed%`) whenever unattributed consumption occurs.
- **Absolute Fairness — Restricted Admin Decoupling & Public Violation Ledger (`0004_v5_roster_integrity_fairness.sql`)**: Decoupled admin role (`role = 'admin'`) from Antigravity permission (`access_policy`) so admins can set themselves to `restricted` (0% quota, excluded from override-vote denominators) without losing Web Dashboard admin access or `access_login_hash`. Added append-only D1 table `policy_violation_alerts`, `POST /api/v1/agent/violation`, and read-only `GET /api/v1/dashboard/violations` so restricted usage attempts or recorded usage by restricted admins and members alike trigger identical 0-token blocking and transparent family-wide alerts.
- **6-Layer Anti-Tamper & Integrity Hardening (`<0.3ms` Hook Overhead)**:
  - **L1 Build Integrity Manifest**: Added `scripts/generate-integrity-manifest.mjs` generating `integrity-manifest.json` (`clientBuildHash` + per-file SHA-256) during `pnpm build`, bundled by `install.ps1`, with minified zero-sourcemap builds and cached async `verifyPluginIntegrity()`.
  - **L2 DPAPI-HMAC Local State Seals**: Sealed critical security fields in `quota-state.json` and `config.json` with `K_seal` HMAC-SHA256 verified in `<0.3ms` inside `hook-runner.mjs`; tampering forces authoritative refresh and emits `state_tamper_detected`.
  - **L3 Roster Precedence & Bypass Removal**: `knownFamilyAccountBlindIds` strictly overrides `personalAccountBlindIds`; removed member-side `reportingPaused` silent escape toggle for enrolled family accounts.
  - **L4 Server `attestNonce` & Monotonic `hookSeq` Liveness**: Piggybacked `clientIntegrity` onto `POST /api/v1/sync/pulse` to detect disabled/truncated hooks (`hook_bypass_suspect`) alongside L5 honest-peer reconciliation.
  - **L6 Self-Hosted Build Hash Whitelist**: Added `GET|PUT /api/v1/dashboard/integrity-hashes` and Web Console whitelist controls (`expected_client_hashes_json`) to cleanly distinguish outdated versions from modified plugin files.

### Changed
- **Streamlined Button-First Plugin UI (MCP App & Sidecar HUD)**: Completely removed redundant switch-preflight essays, active-conversation blockers, `120s` switch cooldowns, Tier 1/2/3 explanatory cards, "Request Tier 3 Unlock" button, and Sidecar HUD 4-check blocking modal. Consolidated MCP App into 5 clear tabs (`配额` / `家庭成员` / `账号` / `群聊投票` / `绑定与安全`) with concise verb+object buttons and a collapsible low-frequency tools drawer.

### Fixed
- **False `presence/*.lock` 24h Blockers & `lsReachable` False Offline**: Removed the 24-hour mtime fallback on Antigravity's persistent 0-byte `presence/*.lock` files and fixed `lsReachable` to reflect real Language Server `GetUserStatus` / `RetrieveUserQuotaSummary` / `/healthz` reachability (including `httpsPort` fallback) instead of failing when `ListConversations` differs on LS `v2.39+`.
- **Mid-Conversation Compaction Misattribution**: Fixed `transcript-scanner.ts` background compaction delta attribution to resolve the active account at `nowMs` via `account_timeline` (dropping tokens when in `local_bypass`) instead of attributing compaction to step 0's prior family account.

---

## [0.4.0] - 2026-12-10

Major Windows-native stabilization, security hardening, accounting accuracy, cooperative governance, and family lifecycle release.

### Security
- **Device↔Seat Principal Binding (`B-01`)**: Added `device_bound_accounts` in D1 (`0003_v4_family_upgrade.sql`) so every `Ed25519`-authenticated Agent request enforces device-to-account ownership (`403 device_account_mismatch` on cross-seat spoofing), lease ownership checks (`403 lease_ownership_conflict`), `resetAtMs <= now + 8d` bounds, and `sentAtMs` ±60s validation.
- **Per-Member ECDH Chat & Room Authorization (`B-02`, `B-03`)**: Restricted chat room membership mutations to family admins or room creators; added `chat_room_key_wraps` for per-member ECDH-wrapped random AES-256-GCM room keys with `key_version` rotation on member removal; added `acct:<blindId>` and `policy:<authorized|restricted>` DO WebSocket tag filtering.
- **PIN Hardening, Dashboard Rate Limiting & Complete Nonce Coverage (`B-04`)**: Upgraded 6-digit Member PIN verification to `PBKDF2-HMAC-SHA256` (100k iterations, legacy auto-upgrade) with 5-attempt 15-minute lockouts (`pin_lockouts`); bound `RL_DASHBOARD` and per-device `AGENT_RATE_LIMITER` across all routes; closed remaining Agent POST nonce gaps; added optional `REQUIRE_CLOUDFLARE_ACCESS_EDGE=true` enforcement.
- **Windows DPAPI Stdin Transfer (`B-31`)**: Eliminated secret exposure via child-process environment variables (PEB) by piping secrets strictly over `stdin` and caching non-extractable `CryptoKey` handles in memory.
- **LLM Data Isolation (`B-28`)**: Stripped `accountProfiles` from model-visible `panel` structured content while keeping UI-private `ui_*` tool payloads intact via `toAppViewToolResult`.
- **Complete Self-Erase (`B-19`)**: Extended `DELETE /api/v1/agent/self-erase` across all `0001`–`0003` tables and prevented local vault destruction on remote erasure failure unless explicitly confirmed (`forceLocalOnly`).
- **SSRF-Guarded Zero-PII Webhooks**: Enforced HTTPS-only URLs, blocked loopback/private/link-local/metadata IPs (including IPv6 literals), and enforced per-event cooldown deduplication.
- **Honest Passive-CDP Disclosure (`U02`)**: Removed absolute "zero CDP" wording from docs/scripts and clearly distinguished the 100% zero-CDP native core plugin from the optional passive loopback `DevToolsActivePort` Composer HUD enhancement.

### Fixed
- **MCP App Contract Mismatches (`B-05`, `U04`)**: Removed unsafe `as unknown as RuntimeAdapter` cast, fixing `ui_vote_grant` runtime crash, `ui_web_handoff` silent no-op (`url` vs `dashboardUrl`), and `ui_list_grants` missing decrypted reasons (`reasonText`), plus Web `#handoff=` session preservation across key unlock.
- **Web E2EE Chat Decryption & Dashboard WS (`B-06`, `B-07`)**: Fixed `chat_msg` and `lease_hint` AAD `timeScope: "0"` drift (with legacy decrypt fallback) and echoed `Sec-WebSocket-Protocol: agy-fc-dash-v2` on `101` responses with exponential backoff reconnection.
- **Personal Account Switch Recovery & Zero-Telemetry Probe (`B-08`, `B-18`)**: Added zero-telemetry `POST /api/v1/agent/identity-probe` so unenrolled personal accounts emit zero quota pulses and switching back to a family account recovers cleanly from `personal_bypass`.
- **Protobuf Tag 5 Over-Billing (`B-11`)**: Fixed `decodeGenMetadataBlob` so `tag 5` maps to `cacheReadTokens` (never `thinkingTokens`), eliminating `32×–80×` cache-read over-charging.
- **Dual-Bucket Reporting, Dynamic Calibration & 2026-12 Pricing (`B-12`, `D-05`)**: Emitted dual 5h + weekly outbound events without double-counting local rollups; wired rolling-median dynamic `pool_calibrations` (6–30 samples, `>20%` outlier rejection, `>10%` cross-device conflict pause); synced 2026-12 official `price_catalog` (Opus 5.5, Sonnet 5.5, Gemini 3.8 Flash, Gemini 4 Carbon/Hydrogen/Argon/Neon, o3, o4-mini) with local `provisional_priced` repricing.
- **Reset Jitter, Reconciliation Grace & Chunked Drain (`B-13`, `B-14a`)**: Normalized 5-minute reset jitter, added 10-minute / 2-round reconciliation grace period with auto-heal on delayed uploads, and chunked outbound batches strictly `<= 52 KiB`.
- **Unconditional Hard-Lock & Restricted Enforcement (`B-14c`, `B-22`)**: Restored `availablePromptCredits` / `monthlyPromptCredits` tracking (Flow Credits excluded) and enforced `ZERO_CREDIT_BURN_HARD_LOCK` and `RESTRICTED_ZERO_QUOTA_ACCOUNT` on any `invocationNum >= 0`.
- **Safe Notifications, HUD Performance & Cross-Surface Alignment (`U01`, `U03`, `U06`–`U09`, `U11`, `U14`)**: Moved Win32 fallback vote popup default focus to `CancelButton` (`稍后处理`) with DPI scaling and auto-close; kept pending-vote red badge after snoozing (`10m` vs session); removed `MutationObserver` `characterData: true` streaming lag; disambiguated right-pane titles (`配额简栏` vs `家庭配额控制`); unified `50/70/85/95/100%` 6-tier labels across every surface; fixed `install.ps1` Node `>=22.5.0` discovery and `setup-cloudflare.ps1` deploy-before-secrets ordering.

### Added
- **E2EE Family Lifecycle Ledger & Soft-Governance Suite**: Member lifecycle (`active | paused | expired` soft-removal, last-admin guard, two-step owner transfer, `family_key_versions` rotation), E2EE member join-date → **12-month Google Play cross-family cooldown** tracker with pre-removal warning, renewal & cost-splitting ledger with `T-7 / T-3 / T-1` reminders, E2EE Family Covenant card, `"private-first, group-second"` bilingual soft-diplomacy templates, and One-Click Zero-PII Status Card copy.
- **Zero-PII External Notifications**: Self-hosted Cloudflare Worker/DO async notifications strictly supporting **Generic Webhook (`generic`)** and **Telegram Bot (`telegram`)** for votes, outcomes, pool thresholds, reconciliation/burn-rate alerts, **Quota Window Reset ("回血")**, and renewal reminders.
- **Non-Focus-Stealing Windows Toast & DND**: Added `sidecars/monitor/win32-toast.mjs` with quiet-hours DND, 1-hour focus mute, and per-bucket/lease reminder bells.
- **6th Native Hook (`PostToolUse`), `force_ask`, Slot Queue & `rules/AGENTS.md`**: Activated live 180s cooperative lease `acquire`/`renew`/`release`, added `schedule` to `PreToolUse` with `force_ask` bypass-Always-Allow confirmations, added `FamilyHubDO` `slot_queue` reservations with polite grace handoffs, and shipped `< 500 bytes` `rules/AGENTS.md` plus a reviewable `/automation` weekly report schedule template.
- **Burn-Rate ETA, Swarm Tree View, Health Doctor & Native MCP Tools**: Added EWMA burn-rate & runway ETA, binding bucket highlighting, 10-min spike detection, Gemini fallback hints, `family-control://quota/current` MCP Resource, `budget_preflight` / `swarm_cost_summary` / `lease_manage` tools, `app.sendMessage()` `/compact` & background weekly report actions, pure-SVG Swarm tree breakdown, local 429 / safety-classifier attribution, cache savings (`$` / `¥`), Health Doctor with redacted diagnostics export, and reversible `>30d` conversation archiving.
- **Zero-Build Windows Packaging, D1 Ops Scripts & Bilingual Docs**: Added `scripts/install-from-release.ps1` (SHA-256 verified release installer), `scripts/backup-d1.ps1` & `scripts/verify-backup.mjs` (in-memory SQLite integrity/FK verification), dual-mode `setup-cloudflare.ps1` (`lightweight` / `enterprise`), `install.ps1` best-effort `RefreshMcpServers` hot-reload & `preview-*.png` exclusion, fixed CI release publishing (`contents: write` + `upload-artifact@v4` + `gh release`), refactored SHA-256 + local blocklist `check-oss-clean.mjs`, and added flagship `README.en.md` and `CHANGELOG.md`.

---

## [0.3.0] - 2026-12-09

"Slate Instrument" visual refresh and interactive collaboration milestone.

### Added
- **Slate Instrument UI System**: Dark and high-contrast light themes with segmented gauges (`28` Web / `20` MCP App / `16` HUD), zero-CDN CSP (`default-src 'none'`), CNC dual-ring SVG logo (`assets/logo.svg`), and instant `中文 / EN` bilingual toggle.
- **Dual-Key Zero-Knowledge Web Console (`0002_v2_family_upgrade.sql`)**: Separated Family Passkey shared view from Owner Admin ECDH P-256 Sealed-Box model insights; added 6-seat permissions × plugin installation matrix and anti-pooling reconciliation ruler.
- **Majority Democratic Override Voting & 6-Person E2EE Chat**: Introduced 1-member-1-vote single-window override approvals, Web/MCP/Win32 voting sync, 6-member encrypted chat rooms, and 5-minute Web handoff tokens + 6-digit optional Member PINs.
- **Optional Composer HUD & Account Switcher**: Added inline composer quota readout, 16-segment popover, `agy-powertools` compact coexistence, and zero-credential bottom-left account switcher with 4-point preflight checks.

### Changed
- **Product Policy Alignment**: Excluded Flow Credits from quota calculations and permanently removed `overwrite.model` automatic model downgrading from `PreToolUse`.

---

## [0.2.0] - 2026-12-07

Native Antigravity MCP App & Sidecar architecture milestone.

### Added
- **Three-Mode Native MCP App (`packages/mcp-app`)**: Single-file zero-CDN HTML bundle supporting `global` full-screen view, right-hand `aux_pane`, and inline chat cards with `visibility: ["app"]` UI-private tool isolation.
- **Monitor Sidecar (`sidecars/monitor`)**: Lightweight live quota monitor with dynamic `setTabTitle` updates.
- **Expanded Local Core**: Unified bilingual bucket labels (`bucket-labels.ts`), zero-credential local account profiles (`account-profiles.ts`), and local session telemetry (`local-session-telemetry.ts`).

---

## [0.1.0] - 2026-12-05

Initial Windows-native zero-knowledge Antigravity plugin release.

### Added
- **Core Zero-Knowledge Engine (`packages/core`)**: `<15ms` local Language Server Connect RPC discovery, safe newline-boundary incremental JSONL + read-only lock-free SQLite dual-track scanner, PBKDF2/HKDF + AES-256-GCM AAD cryptography, Ed25519 request signing, Win32 CurrentUser DPAPI vault, Tier 1–3 compliant account switching guide, and `outbound-audit.jsonl` single-egress auditor.
- **Lifecycle Hooks (`packages/hooks`)**: Fail-Open (`exit 0`) `SessionStart`, `PreInvocation`, `PreToolUse`, `PostInvocation`, and `Stop` hooks.
- **Self-Hosted Cloudflare Hub (`packages/cf-hub`)**: Dual-subdomain isolated Worker (`DASHBOARD_HOST` + `AGENT_API_HOST`), `FamilyHubDO` SQLite Durable Object with 5-minute `alarm()` daily rollup aggregation (`<1%` Free Tier), and D1 initial schema (`0001_init.sql`).
- **Windows Ops & OSS Hygiene**: Zero-privilege `install.ps1` / `uninstall.ps1`, `scripts/setup-cloudflare.ps1`, 6-rule `scripts/check-oss-clean.mjs`, and GitHub Actions CI + SLSA build provenance.
