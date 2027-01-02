# Changelog

All notable changes to `agy-family-control` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.9.4] - 2027-01-02

- Fix a Windows account switch failure where Antigravity closed and the restart worker exited with the host. The desktop shell can start the hidden worker independently. A failed preflight retains the original hidden Node path.
- Bind each Windows worker to its own request. Block a second switch while the first is active and report worker timeouts and failed launches. A new switch never replays an interrupted request.
- The fix runs locally. No new Hub migration is required.

## [0.9.3] - 2026-12-30

Thanks to [@youngestdriver](https://github.com/youngestdriver) for [#13](https://github.com/Cunningham520/agy-family-control/pull/13). This release integrates selected changes with additional fixes and regression coverage.

- Scope enrollment and device bindings to one family. Restrict global price writes on shared sites to site admins and propagate changes to all affected families.
- Evaluate dormant devices per quota window. Bound ledger export batches and retry unacknowledged usage. Correct the event minute, hour and reset window together for clock skew.
- Keep explicit CLI profiles isolated and hold usage cursors during transient identity checks. Preserve quota guards for oversized hook input and recheck identity after tools run.
- Recover stale update locks, handle empty idle sessions and defer on unknown conversation states. Improve graceful shutdown and database health checks.
- Node automatically applies migration 0011 (eight new indexes). D1 administrators should apply pending migrations. No bundled CLI or automatic OAuth credential copy is required.

---

## [0.9.2] - 2026-12-30

### Changed

- **Member usage estimates (Q52).** The Hub takes the visible amounts for the current pool and window as its starting point. Each member’s additional estimated cost enters a pending batch. A delayed official reading allocates newly attributable usage across that batch without redistributing previously settled usage. Reports for the same official sample can adjust that batch. The Hub preserves earlier records while verifying a possible refill near full capacity. Individual consumption remains an estimate.

### Fixed

- **Personal quota display.** Personal mode no longer shows a fixed 100% badge or falls back to family reconciliation and roster reset times in the four-window overview.

- **Weekly usage (Q51).** Guard the active weekly ledger against events with implausibly distant reset times, including corrections to previously reported costs.
- **Account switching (A06).** Restore the avatar row after sidebar changes and keep confirmation controls stable across unrelated refreshes. Label saved accounts as cached and start the Windows switch worker in the background.

Update the Hub for Q51 and Q52, and the local plugin for A06. See the [troubleshooting notes](./docs/07-问题记录与排查.md#v092-个人用量核对周窗口和切号).

---

## [0.9.1] - 2026-12-27

### Added (Single-Hub Multi-Family Hosting, Self-Contained Single-String Keys & Site-Admin Console)
- **Single-Hub Multi-Family Hosting (`0010_multi_family.sql`)**:
  - Replaced the unconditional `idx_families_singleton` index with a partial unique index `idx_families_bootstrap_singleton ON families (singleton_key) WHERE singleton_key = 1`, preserving the atomic `P1-13` concurrent `/bootstrap` race guard while allowing unlimited isolated families (`singleton_key IS NULL`) to coexist on a single self-hosted Hub (one domain, one container, one SQLite/D1 database, separate `FamilyHubDO` actor DBs per `family_id`).
  - Added `idx_family_v2_keys_member_auth` and `idx_family_v2_keys_owner_auth` lookup indexes for fast O(1) multi-family zero-knowledge proof verification.
  - Added site-operator-only (`DASHBOARD_ADMIN_TOKEN` strictly required; per-family `owner_key` / `family_key` fail-closed `403`) endpoints `GET /api/v1/dashboard/admin/families` and `POST /api/v1/dashboard/admin/families`, plus `X-Agy-Family-Id` family targeting for `admin_token` requests and WebSocket subprotocol handshakes (`f`). Unauthenticated `/api/v1/dashboard/family-info` continues to hide the family directory (`familyId: null, requiresFamilyId: true`) and now exposes `singleOriginMode` so join packages default cleanly to the unified origin.
- **Self-Contained Single-String Keys & Smart Zero-Friction Web Login**:
  - Added compact 22-char base64url UUID key codecs (`uuidToCompactB64Url`, `compactB64UrlToUuid`, `parseSelfContainedKey`, `wrapKeyWithFamilyId`) identically across `@agy-family-control/core` (`packages/core/src/crypto-e2ee.ts`) and the Web Dashboard SPA (`packages/cf-hub/src/web-assets.ts`).
  - Newly provisioned keys embed the family UUID (`agy-fam-v2-<uuidB64>.<entropy>` and `agy-own-v3-<uuidB64>.<entropy>`) while hashing the full string via PBKDF2 so existing `v0.9.0` clients work out of the box without requiring an immediate plugin update. Existing legacy keys (`agy-fam-v1-…` / `agy-own-v2-…`) can also be wrapped into rotation-free portable single-string keys (`agy-fam-s1-…` / `agy-own-s1-…`) directly in the Keyring ("Copy single-string login key").
  - Upgraded the Web Dashboard login screen to auto-detect both target family and Member vs. Owner role from a single pasted key string (keeping the Family ID input hidden unless a legacy bare key is pasted on a multi-family Hub).
- **Site-Admin Multi-Family Switcher, Browser-Local Aliases & Merged-Hub Legacy Pepper Compatibility**:
  - Added the `admin_token`-only **Multi-Family Site Admin** bar at the top of the Web Dashboard with 1-click family switch pills, dropdown selector, browser-only local family labels (`localStorage`, never uploaded), and an inline **+ New Family** creation modal.
  - Added optional `LEGACY_SERVER_ACCESS_PEPPERS` (comma-separated read-only verification fallback in `access-jwt.ts` and `packages/server-node/src/server.mjs`) so operators consolidating multiple previously separate single-family Hubs into one unified Hub retain uninterrupted dual-key login for all merged families without forced key rotation.

### Compatibility
- Strictly additive migration `0010_multi_family.sql` (Node 22 / Docker self-hosted servers apply automatically and idempotently on startup; Cloudflare D1 users run `wrangler d1 migrations apply`).
- 100% wire-compatible with `v0.8.2`–`v0.9.0` clients and existing enrolled Ed25519 devices (including reverse-proxy forwarding of legacy API hostnames to a single unified Hub).

---

## [0.9.0] - 2026-12-26

### Same-Version Revision (2026-12-26 — Idle-Resume Boundary & Verified `CANCELED` Billing, `FamilyHubDO` SQLite Indexing — Issues #11 & #12)
- **Idle-Resume `identity_gaps` Latency/Second-Truncation Rescue (Zero Personal-Leakage Preserved) & Verified `CANCELED` Step Billing (`Q50`, [#11](https://github.com/Cunningham520/agy-family-control/issues/11), thanks `@Dvanis`)**:
  - Preserved the Q25–Q27 zero-personal-leakage guard (`storage !== latest.storage_ms && storage > confirmed` on unobserved `>10m` gaps stays intact so `Family A -> Personal/Family B -> Family A` switches remain strictly isolated), passed `storage_ms = 0` on `env_headless` / `remote` surfaces instead of borrowing unrelated Desktop `app_storage.json` mtimes, and added nullable `identity_gaps.same_seat_account` so cross-seat, legacy `NULL`, pre-enrollment, and `Personal -> Family` boundaries stay `0ms` fail-closed.
  - Added signed `"hook-trigger"` HMAC-SHA256 handoff (`packages/core/src/crypto-e2ee.ts`, `packages/hooks/src/hook-runner.ts`, `packages/hooks/src/sync-detached.ts`) emitted strictly on non-switched `authorized_family` spawns, and captured `probeStartedAtMs` at the top of `FamilyControlRuntime.refreshNow()` before LS discovery & DPAPI (`<= 5s` trigger lag, `<= 10s` backdate, `<= 30s` sleep guard, fail-closed non-Desktop clamp when identity mtime `> probeStartedAtMs`).
  - Split `.db` `tag 1` creation timestamps (`decodeStepCreatedTimestampMs`, strictly prioritized by `resolveDbStepCreatedAtMs` on schema-minimal DB-only scans so `tag 7`/`tag 8` can never impersonate `createdAtMs`) from strict `tag 8` completion timestamps (`decodeStepStrictCompletionTimestampMs`, never `tag 7` `updated_at`), enabling bounded same-seat boundary rescue ONLY when all overlapping gaps belong to the same seat and either whole-second JSONL truncation (`ts % 1_000 === 0`, `< 1s`) or verified `tag 8 >= end_ms` (`<= 3s`) holds with zero intervening account switch.
  - Enabled verified `CANCELED` / `CANCELLED` JSONL step billing in `packages/core/src/transcript-scanner.ts` strictly when concrete upstream billing proof exists (provider `request_id`/`response_id`/`message_id`/`generation_id` across top-level/`usage`/`metadata` with matching `"strong"` fingerprints + `totalTokens > 0`, or `outputTokens > 0` with `input + cacheRead + cacheWrite > 0`), isolated in disjoint `#cxN` / `#cpcxN` slot namespaces (preserving `v0.9.0` upgrade `eventId`s and preventing false `<10s` merges with retried `DONE` steps while still amending identical `explicitRequestId`s in place).
- **`FamilyHubDO` SQLite Covering/Retention/Nonce Indexes & O(1) Existence Checks (`P21`, [#12](https://github.com/Cunningham520/agy-family-control/issues/12), thanks `@Dvanis`)**:
  - Added `idx_ingested_events_window_cover(account_blind_id, bucket_id, window_reset_at_ms, occurred_minute_ms, total_tokens, cost_micro_usd)` (`USING COVERING INDEX` for both per-pulse high-water SUM and refill/rollover `sumWindowCost`) and `idx_ingested_events_ingested_at(ingested_at_ms)` (eliminating full table scans during 5-minute `alarm()` 90-day retention purges), and dropped superseded `events_by_pool_reset` (`DROP INDEX IF EXISTS`) so net `ingested_events` index growth is only `+1` — protecting Cloudflare Workers DO Free Tier's `100,000 rows_written/day` limit alongside `5,000,000 rows_read/day`.
  - Added `idx_seen_nonces_expires_at(expires_at_ms)` and hardened `checkAndRecordNonceSync` to check the primary key FIRST (replays reject with `409` in 1 PK read, 0 writes, and 0 `DELETE`s) and throttle expired-nonce `DELETE`s to `60s` while warm (guarded against backwards test clocks, committed post-transaction, and unconditionally cleaned & synced in `alarm()`).
  - Added low-write-rate index `idx_calibration_samples_bucket_source_time(bucket_id, sample_source, sampled_at_ms DESC)` (removing redundant `COALESCE` on `NOT NULL` `sample_source` to eliminate 11 `SCAN`s and temp B-tree sorts) while keeping tiny high-write tables unindexed, and converted `scheduleNextAlarmIfNeeded` (`pending_d1_flush` / `pending_rollup_breakdowns` / `pending_d1_rollup_adjustments`), `ensureSchema`, and `active_leases` expiry existence checks from `SELECT COUNT(*)` to O(1) `SELECT 1 ... LIMIT 1` (zero write amplification).

### Fixed & Hardened (T3 Code / Orca / Hosted `antigravity-acp` & Remote-SSH Unification, Synthetic Loopback SSH Guard & Cross-Surface Parity — PR #10)
- **T3 Code / Orca / Hosted `antigravity-acp` & Remote-SSH `PLUGIN_DATA` Unification, Loopback `SSH_CONNECTION` Guard & Surface Parity (`A30`, [#10](https://github.com/Cunningham520/agy-family-control/pull/10), thanks `@youngestdriver`)**:
  - Unified `SURFACE_SCOPED_PLUGIN_DATA_RE` across all 4 entrypoints (`packages/hooks/src/hook-runner.ts`, `packages/mcp-app/src/runtime-adapter.ts`, `packages/cli/src/state.mjs`, `sidecars/monitor/main.mjs`) and `@agy-family-control/core` to redirect Desktop (`antigravity`), CLI (`antigravity-cli`), IDE (`antigravity-ide`), hosted ACP (`antigravity-acp`), Remote-SSH (`antigravity-remote`), T3 Code (`<T3CODE_HOME|~/.t3>/{userdata|dev}/providers/antigravity/<64-hex>/antigravity-acp`), and Orca (`agy-sessions/<32-hex>` + Windows cross-drive `.gemini/sessions/<32-hex>`) `plugin_data/agy-family-control` paths into the canonical OS state directory while normalizing custom paths with `path.resolve()`.
  - Added symlink-safe legacy enrollment preservation & one-time copy-migration (`resolveRuntimeDirectories` / `migrateLegacyPluginDataIfCanonicalEmpty` + read-only entrypoint fallback) so existing pre-v0.9.0 `antigravity-remote`, T3 Code, Orca, or custom-`GEMINI_HOME` enrollments are never orphaned on upgrade when the canonical state directory is empty (while preserving `~/.gemini/antigravity/plugin_data/agy-family-control` default legacy precedence and rejecting symlinks/junctions).
  - Fixed live-reproduced T3 Code `oauth-personal` false `remote_ls_auth_missing` by ignoring synthetic loopback port-0 `SSH_CONNECTION` values (`127.0.0.1 0 127.0.0.1 0` / `::1 0 ::1 0`) in `isRemoteHost()` (`ls-client.ts`) and `local-account-switcher.ts` while keeping real OpenSSH `SSH_CONNECTION`, `SSH_CLIENT`, and `SSH_TTY` detection intact.
  - Preserved the incoming surface-scoped `PLUGIN_DATA` / `AGY_FC_PLUGIN_DATA` in `AGY_FC_ORIGINAL_PLUGIN_DATA` across `hook-runner -> sync-detached`, `sidecars/monitor/main.mjs`, and `composer-hud-bridge.mjs` child spawns so redirected workers retain `hasExplicitCliOrAcpEnvHints()` (`env_headless`) identity, and prevented stale closed-Desktop `app_storage.json` / IDE `state.vscdb` mtime bumps from falsely downgrading active `env_headless` / hosted ACP `authorized_family` hooks to `personal_bypass` (while still spawning `identity-probe`, preserving alive-Desktop `hub_*.json` takeover precedence, and keeping `restricted_family` fail-closed).
  - Extended `app-storage-fast.ts`, `ls-client.ts`, `transcript-scanner.ts`, `local-session-telemetry.ts`, and `sync-detached.ts` for full T3 Code / Orca / `antigravity-acp` parity: `T3CODE_HOME` leading `~` expansion with strict `path.isAbsolute()` validation, multi-hop `lstatSync` symlink/junction rejection across `<64-hex>` slots, `antigravity-acp`, `daemon`, and token/`cli-server.json` files, `GEMINI_HOME` anti-doubling when ending in `antigravity-{cli,acp}`, consistent `"cli"` surface detection ahead of `preferIde` in `readAppStorageAccountInfoFastSync`, `env_headless` `account-profiles.json` updates in `refreshLocalAccountProfileFromLs`, and `env.HOME`/`USERPROFILE` fallback + fast missing-dir short-circuiting in `collectLocalSessionTelemetry`.
- **Desktop `safeToSwitch` Isolation on `env` Connections & Cleanup / Diagnostics / HUD / Safety-Log ACP Parity (`U32`, [#10](https://github.com/Cunningham520/agy-family-control/pull/10))**:
  - Scoped `inspectActiveConversationsAndSwarmTree` (`ls-client.ts`) CLI/ACP/Orca `conversation_summaries.db` scanning on `source === "env"` strictly to active explicit CLI/ACP surfaces when no Desktop `hub_*.json` is alive (with Windows case-insensitive root deduplication), preventing stale CLI/ACP `not_fully_idle` rows from blocking Desktop/IDE auto-updates (`updater.ts:safeToSwitch()`).
  - Added `antigravity-acp` and `antigravity-remote` legacy `plugin_data` awareness to `packages/cli/src/state.mjs` (`resolveLegacyPluginDataDirs`), `uninstall.ps1`, and `scripts/install.sh` (preserving custom `-DataDir`/`--data-dir` isolation), added `antigravity-{cli,acp}/daemon/cli-server.json` + `GEMINI_HOME` probing to `agy-family-control doctor` (`packages/cli/src/commands.mjs`), and added `antigravity-acp` + `GEMINI_HOME` support to `sidecars/monitor/composer-hud-bridge.mjs` (`visibleDatabaseStamp`, `probeConversationActivityStamp`) and `packages/core/src/safety-logs.ts`.

### Compatibility
- **Zero new D1 / main database migrations** (reuses `v0.8.8` migration `0009_forensics_watermark_dedup.sql`; client `local-state.db` adds nullable `identity_gaps.same_seat_account` and `FamilyHubDO` SQLite creates the new indexes via `CREATE INDEX IF NOT EXISTS` / drops `events_by_pool_reset` non-destructively on first wake, verified in `~21 ms` on a 30,000-row WAL DB across Cloudflare DO SQLite and Node 22 `node:sqlite`).
- 100% wire-compatible with `v0.8.2`–`v0.9.0` clients and self-hosted Hubs. **Cloudflare Workers Free Tier and self-hosted Hub administrators are recommended to redeploy `cf-hub` / `server-node`** to pick up `P21` (`#12`) DO SQLite `rows_read` relief; clients pick up this same-version `v0.9.0` revision cleanly via **Check → Update now** (`SHA256SUMS.txt` / `integrity-manifest.json` build metadata) or the release installers.

---

## [0.8.9] - 2026-12-26

### Fixed & Hardened (`CHECKPOINT` Compaction Billing, 5h Completion Boundary & Helium Catalog, No-Op Pricing Sync Guard, Multi-Device Ceiling Refill & Node DO Actor Gate — Issue #8, PR #9)
- **JSONL `/compact` (`CHECKPOINT`) Billing, Protobuf `tag 9`/`tag 10` Fix & Anti-Spoofing Model Resolution (`Q47`, [#8](https://github.com/Cunningham520/agy-family-control/issues/8), [#9](https://github.com/Cunningham520/agy-family-control/pull/9), thanks `@youngestdriver`)**:
  - Enabled finalized `CHECKPOINT` compaction billing in `packages/core/src/transcript-scanner.ts` using a disjoint `${stepIdx}#cp${cpRev}` slot & eventId namespace (preventing `v0.8.8 -> v0.8.9` `fullRescanned` rev-0 collisions), pre/post `checkpointEpoch` barriers, `isCompaction` tracking, and `local_hourly_rollups.compaction_tokens`.
  - Fixed `decodeStepDirectUsageMetadata` (`protobuf-lite.ts`) to separate `tag 9` (`thinkingTokens`) from `tag 10` (`responseTokens`), standardized exact `isThinkingAlreadyInOutput` math across `gen_metadata` and `direct` paths, preferred `step_type = 23` `tag 9` direct usage with `consumedGenIndices` isolation, and gated legacy `compactionTokensTotal` accumulation under `!(isBilledStatus && (direct || gen))` to eliminate double-counting (`sqlite-calibrator.ts`).
  - Hardened 3-tier model resolution (`extractModelSelectionFromUserInput`) against prompt-text model spoofing: prefers `.db` `tierBModel` and structured `row.model`/`row.system_note`, restricts prose extraction to strictly anchored top-level `<USER_SETTINGS_CHANGE>` or whole-message standalone `Model Selection changed to <model>` validated against known catalog models, and blocks untrusted price downgrades.
- **5h Boundary Completion Timestamps, Helium / Image-Model Catalog & Hardened Provisional Reclassification (`Q48`, [#8](https://github.com/Cunningham520/agy-family-control/issues/8), [#9](https://github.com/Cunningham520/agy-family-control/pull/9))**:
  - Decoded step completion timestamps (`steps.metadata` `tag 8 ?? tag 7`) via `decodeStepCompletionTimestampMs`, deriving `occurredMinuteMs`, `hourKeyMs`, and `windowResetAtMs` consistently from `billingInstantMs` across JSONL and `.db` scans (preserving `createdAtMs` for streaming amendments and `oldDig.occurredMinuteMs` on same-window upgrades) and scoping Hub `lateMinutesByBucket` sample retractions to each sample's `window_reset_at_ms`.
  - Added `gemini-helium` (`$1.50/$7.50/$0.075`), protobuf enums `1556`/`1557` (`Gemini Helium (High/Medium)`), balanced-paren `tryDecodeModelString`, `ORCHESTRATOR_CODENAME_RE` `helium` support, and `gemini` bucket classification for `helium`/`imagen`/`nano-banana`/`image-generator` (keeping `unknown` on `3p`) across both `pricing-catalog.ts` and `pricing-sync.ts`.
  - Updated `repriceProvisionalRecords` (`transcript-scanner.ts` / `runtime.ts`) to migrate `local_hourly_rollups`, `outbound_events_queue.bucket_id`, and target-bucket `windowResetAtMs` (`Math.max(occurredMinuteMs, createdAtMs ?? 0)`) when provisional records reclassify across buckets (e.g., `3p -> gemini`), paired with Hub `provisional_bucket_reclassified` handling in `family-hub-do.ts` hardened with strict target-window bounds so past/future window laundering still fires `monotonic_floor_breach`.
- **No-Op `models.dev` ETag Sync Guard, Multi-Device Safe Small Ceiling Refill & Opt-In `preserveSamples` Reset (`Q49`, [#8](https://github.com/Cunningham520/agy-family-control/issues/8), [#9](https://github.com/Cunningham520/agy-family-control/pull/9))**:
  - Added row-diff detection in `syncPricingCatalogWithD1` (`pricing-sync.ts`) so daily `models.dev` ETag changes with zero effective catalog diffs (`notModified: changedToUpsert.length === 0`) no longer bump `families.price_catalog_version` or wipe `calibration_samples_buffer`.
  - Extended `Q43` same-reset refill detection (`family-hub-do.ts`) to recognize small sustained ceiling refills (`>= +2%` returning to `>= 995_000 ppm` from `> 850_000 ppm`) with multi-device safety guards (`official_device_id` / `pre_device_id` + 5-minute cross-device hold against stale waking peers).
  - Added opt-in `preserveSamples?: boolean` on `POST /api/v1/dashboard/pool-calibration` `op: "reset"` (`index.ts`, `types.ts`, `family-hub-do.ts`) to clear `manual_override` and immediately re-evaluate valid buffered samples (preserving `last_verified_through_at_ms` and returning exact filtered `sampleCount`) while keeping default `false` hard-reset semantics intact.
- **Self-Hosted Node 22 DO Actor Serialization Gate & Deterministic Cross-Process Coalesce Test (`U31`, [#9](https://github.com/Cunningham520/agy-family-control/pull/9))**:
  - Added per-DO FIFO async `runExclusive` serialization in `packages/server-node/src/do-sqlite.mjs` matching Cloudflare Durable Object actor semantics (self-cleaning `waitUntils` Set drained outside the gate so external I/O never stalls sync pulses, plus `force = true` `SIGTERM` shutdown flush barrier).
  - Eliminated the `macos-latest` CI timing flake in `packages/core/test/cli-daemon-identity.test.ts` by synchronizing `.sync-pulse.lock` release deterministically after the post-quota `GetUserStatus` RPC.

### Compatibility
- Zero new main/D1 database migrations (reuses `v0.8.8` migration `0009_forensics_watermark_dedup.sql`; DO ledger tables auto-add `window_reset_at_ms`, `pre_device_id`, and `official_device_id` non-destructively on first wake); 100% wire-compatible with `v0.8.2`–`v0.8.8` clients and self-hosted Hubs.

---

## [0.8.8] - 2026-12-26

### Fixed & Hardened (Headless CLI Identity & Multi-ACP Concurrency, Nonce Convergence & Alert Separation, Rewind/`/compact` Step Accounting & Forensics Dedup — PR #6, PR #7, Issue #5)
- **Headless / Desktop-Closed `agy` CLI Identity, Fail-Closed Guards, Ephemeral Probe Lock & Multi-ACP Concurrency Dedup (`A29`, [#5](https://github.com/Cunningham520/agy-family-control/issues/5), [#6](https://github.com/Cunningham520/agy-family-control/pull/6), thanks `@youngestdriver` & `@kimminjeong-win`)**:
  - Added hardened `cli_daemon` discovery (`~/.gemini/antigravity-cli/daemon/cli-server.json`, POSIX `O_RDONLY | O_NOFOLLOW | O_NONBLOCK` + `fstatSync` ownership/permission checks + CSRF-authenticated `GetUserStatus` reachability) and verified loopback CSRF `env` Language Server fallback when Antigravity Desktop is closed, plus `statSync`-only `antigravity-oauth-token-unified` surface detection and `antigravity-cli` watcher/conversation inspection — while preserving fail-closed conflict detection whenever a live Desktop `hub_*.json` process exists (`hasAliveDesktopHubFileSync`) and zero-upload `personal_bypass` isolation.
  - Replaced static `AGY_FC_INTERNAL_PROBE=1` env bypass with an ephemeral `.cli-probe.lock` + `AGY_FC_CLI_PROBE_TOKEN` (`32`-hex `timingSafeEqual`, live PID, bounded `<= 20s` TTL, always cleaned in `finally`) strictly scoped to suppressing recursive detached sync spawns during unenrolled (`!cfg.enrolled`) `SessionStart` only — zero guardrail bypass in enrolled family mode.
  - Fixed `runtime-adapter.ts` wiping `activeProfileKey` on verified CLI sessions, `hook-runner.ts` stale closed-Desktop mtime false-downgrades, and redundant per-pulse LS re-discovery; eliminated multi-ACP sync storms by coalescing `SessionStart`, passing `leaseOp: "none"` on lease-less `Stop` (+ `3s` debounce), coordinating `identityProbeOnly()` with `sync-detached.lock`, raising `SYNC_PULSE_LOCK_MAX_WAIT_MS` to `10s` with cross-process duplicate-pulse coalescing, and attaching `clientIntegrity` with rolling `nextAttestNonce` handoff on every chunk of multi-chunk sync pulses (`sync-client.ts`).
- **Concurrent Attestation Nonce Convergence & Separating Nonce Mismatch from File-Tamper Alerts (`F2`, [#5](https://github.com/Cunningham520/agy-family-control/issues/5), [#6](https://github.com/Cunningham520/agy-family-control/pull/6))**:
  - Converged overlapping in-flight sync pulses sharing `prev_attest_nonce` within the `60s` grace window (freezing `prev_attest_nonce` / `last_attest_issued_ms` via SQL `CASE` and gating on `hooksMatchesTrustedPrev`, non-`hook_suspect` clean state, and unmodified older-client compatibility) while protecting out-of-order concurrent `hookSeq` updates via `!preserveActiveNonce` + `MAX(...)`.
  - Separated `attest_nonce_mismatch` / `nonce_missing` / `nonce_wrong` from "Local File Modified" (`插件文件被修改`) across Hub (`nonce_mismatch_streak`: single isolated mismatch with verified intact manifest & hooks logs warning without flipping `devices.integrity_status` to `mismatch`; `>= 2` consecutive mismatches escalate), Web Dashboard (`pill--warn`), MCP App panel, and Zero-PII Webhooks.
- **Transcript Scanner Rewind, Retry & `/compact` `step_index` Reuse Accounting (`Q46`, [#7](https://github.com/Cunningham520/agy-family-control/pull/7), thanks `@youngestdriver`)**:
  - Preserved finalized `PLANNER_RESPONSE` rows in exact file order and allocated revision slots (`${stepIdx}#r${rev}`) and deterministic event IDs (`${seed}#r${rev}`) across rewind, retry, and `/compact` (`CHECKPOINT`) barriers (`scanner_checkpoints` additive `rewind_barrier_epoch` / `last_step_index` columns) with exact-fingerprint owner release.
  - Hardened streaming amendment matching strictly on JSONL token counters (preventing Tier-B `.db` dropouts from false-forking `#r1`), preserved legacy `v0.8.7` checkpoint continuity via `occurredMinuteMs` (`±60s` tip tolerance), preserved duplicate-blob step fingerprints/ordinals and `thinkingTokens` across `fullRescanned`, and added lazy `.db` staleness sanity checks for rewound slots.
- **Forensics Watermark & Bucket-Floor Dedup, Cost-Tampering Closure & Drop-Snapshot Dedup (`F3`, [#7](https://github.com/Cunningham520/agy-family-control/pull/7))**:
  - Added strictly additive migration `0009_forensics_watermark_dedup.sql` (`session_watermarks.last_seen_tokens`, `usage_bucket_high_water.last_seen_tokens` / `last_seen_cost_micro_usd`, with idempotent backfill and graceful unmigrated fallback) so repeated pulses on an already-recorded rollback plateau never re-spam `session.wipe` or `bucket.rollback`, while subsequent deeper drops or post-peak re-drops still trigger accurately.
  - Split `monotonic_floor_breach` (tokens) from `cost_floor_breach` (micro-USD) to eliminate misleading `metric_num = 0` rollback events, closed Case 3 amended-event cost-tampering / cross-window / multi-account laundering via per-`(accountBlindId, bucketId, windowResetAtMs)` `touchedWindowBuckets` + `event_cost_shrunk` (preserving legitimate `provisional_priced -> priced` downward revaluations and `Q43`/`Q44`/`Q45`/`F1`), and deduplicated `forensics_drop_snapshots` so `drop <= 0%`, stuck cooldown pulses, and above-floor oscillations never flood the table while onset transitions and `>= 2%` new floor drops still record.

### Compatibility
- Adds strictly additive, zero-PII migration `0009_forensics_watermark_dedup.sql` (applied automatically and idempotently on startup by `packages/server-node` / Docker; Cloudflare D1 self-hosters run `wrangler d1 migrations apply`; runtime falls back gracefully before migration completes). 100% wire-compatible with `v0.8.2`–`v0.8.7` clients and self-hosted Hubs.

---

## [0.8.7] - 2026-12-25

### Fixed (Same-Reset Refill Isolation, Stale 5h Reset Recovery, Concurrent Calibration Guardrails & Reset-Drift Resilience)
- **Same-Reset Quota Refill Cost Isolation & `quota_reset` Alignment (`Q43`)**:
  - Added two-step confirmation (`pool_refills`) in `packages/cf-hub/src/family-hub-do.ts` for official quota refills that return to `>= 98%` (`>= +15%` jump) without advancing `window_reset_at_ms` (preventing pre-refill historical spend from misallocating post-refill usage proportionally across idle members).
  - Supports idle gaps `> 10m`, immediate post-refill consumption (`> 2%` drop before confirmation while remaining `>= 90%` and `>= +10%` above pre-refill), brief peer-cache skew (`<= 5m`), and transient single-pulse spike rejection without tainting `pool_coverage_watermarks`.
  - Upon confirmation, rebuilds live per-member window costs strictly from events with `occurred_minute_ms >= cutoff_ms` (preserving pre-refill events for daily/30d rollups and preventing late pre-refill backfills/amendments from clearing post-refill watermarks), resets reconciliation state, and aligns `quotaRebounded` so confirmed same-reset refills emit the `quota_reset` Zero-PII webhook cleanly.
- **Corrupted Far-Future 5h Reset Rejection & Recovery (`Q44`)**:
  - Ignores impossible `*-5h` reset timestamps more than `5h + 15m` beyond `sampledAtMinuteMs` (accommodating minute flooring, clock skew, and legacy 5-minute reset rounding), recovers legacy poisoned far-future 5h rows (including cost-only displaced rows and untouched 100% null-reset windows) when valid fresher samples arrive, and restores already-ingested events for the recovered window without double-counting while protecting plausible newer 5h windows against stale rollbacks.
- **Hardened Concurrent Auto-Calibration, Heavy-Lease Cooldown, Deferred Downward Re-Estimation & Cross-Peer Solo Fence (`Q37`)**:
  - Raised `full_coverage_verified` minimum clean sample threshold from `2` to `4` (30-day freshness window, independent 30-sample retention per source so `solo_verified` and `full_coverage_verified` never cross-evict each other), blocked same-member multi-device concurrent `solo_verified` halving, prevented stale solo buffers from overwriting newer full-coverage baselines, and gated solo ingestion on complete `syncCoverage` + `!reportingPaused`.
  - Added `calibration_holds` pausing automatic calibration during active `heavy_swarm` / `heavy_goal` leases plus a 2-minute post-expiry/release cooldown, and added `pool_device_spend_clock` + per-`(bucket_id, device_id)` `solo_checkpoint_clears` so a member's first solo sample bridging a peer's recent spend (even `> 30m` after the peer went offline without a heavy lease) is skipped once to advance the local checkpoint before solo learning resumes.
  - Retracts closed `full_coverage_verified` samples whose interval spans newly arrived late/amended costs and resets watermarks cleanly.
  - Stages automatic **downward** pool baseline reductions in `deferred_calibrations` whenever the active window already has recorded usage (surfacing pending adjustments in `/internal/live-state`), adopting them at the next window rollover or confirmed refill before new samples arrive while preserving immediate manual admin overrides (and protecting concurrent admin overrides across async D1 writes).
- **Weekly Cross-Device Reset Drift Tolerance (`Q45`) & High-Water Reset-Jitter False `bucket.rollback` Fix (`F1`)**:
  - Introduced bucket-aware hysteresis `quotaWindowHysteresisMs(bucketId)` (`±60m` `WEEKLY_RESET_ROLLOVER_HYSTERESIS_MS` for `*-weekly` / `*-7d` buckets vs strict `±150s` `RESET_ROLLOVER_HYSTERESIS_MS` for `*-5h` buckets) across both `@agy-family-control/core` and `packages/cf-hub`, eliminating permanent `alert_ghost_drop` loops when members' weekly reset timestamps drift by 10–30 minutes across devices while keeping 5h rollover detection strict.
  - Fixed `F1` high-water `ingested_events` aggregation in `packages/cf-hub/src/family-hub-do.ts` to match `upsertBucketHighWaterMonotonic`'s reset hysteresis range (`BETWEEN reset - tol AND reset + tol`), eliminating false high-severity `bucket.rollback (monotonic_floor_breach)` forensics alerts triggered by routine `±52s` provider reset jitter while keeping genuine `event_tokens_shrunk` rollback detection intact.

### Compatibility
- Zero new main/D1 database migrations (reuses `v0.8.2` migration `0008`; Durable Object / Node `do-state` SQLite tables `pool_refills`, `calibration_holds`, `deferred_calibrations`, `pool_device_spend_clock`, and `solo_checkpoint_clears` are created and seeded non-destructively on first wake); 100% wire-compatible with `v0.8.2`–`v0.8.6` Hubs and clients.

---

## [0.8.6] - 2026-12-23

### Fixed (Cross-OS Transparent Encryption / DLP Filter-Driver Compatibility & Bounded State Read Hardening — GitHub PR #4)
- **Eliminated `local_seal_key_missing` False Alarms & Bounded State File Read Failures on Transparent Encryption / DLP Hosts (`Windows` / `Linux` / `macOS`, `U29`, [#4](https://github.com/Cunningham520/agy-family-control/pull/4), thanks `@JunZengz`)**:
  - Added descriptor-based bounded UTF-8 file readers (`readBoundedUtf8FileSync`, `readBoundedUtf8FileWithMetaSync`, async `readBoundedUtf8File`, and `hasSubstantialDecodedBytesSync`) in `packages/core/src/win32-fs-safe.ts`. Instead of checking path-based `fs.statSync(path).size > maxBytes` (which includes `+4096`-byte transparent-encryption / DLP minifilter headers on corporate Windows hosts and FUSE/eCryptfs layers, e.g., reporting `4161 > 256` for a `65`-byte `local-seal.key`), state reads now open the file descriptor with `O_RDONLY | O_NONBLOCK` on POSIX plus device/named-pipe path guards (`isBlockedWindowsSpecialPath`) on Windows, validate `fstatSync(fd).isFile()`, and enforce `maxBytes` strictly on **actual decoded bytes read** (`EINTR`-safe bounded `readSync` / `fh.read` capped at `maxBytes + 1`, chunked above `64 KiB` to avoid multi-MiB heap spikes, and tolerant of drivers that retain headers on both `statSync` and `fstatSync` until read).
  - Extended bounded fd-based reads and `[5, 10]ms` Windows transient sharing-violation retry across all client state, identity, keyring-profile, lock, and heartbeat readers: `packages/core/src/integrity.ts` (`readLocalSealKeySync`, `readLocalTamperStateSync`, `readHookHeartbeatSync`, `readUpdateTransactionStateSync`, `sealUnsignedLegacyStateFilesSync`), `packages/core/src/app-storage-fast.ts` (`readActiveIdentityFastSync`, `readAppStorageAccountInfoFastSync`), `packages/core/src/account-profiles.ts`, `packages/core/src/local-account-switcher.ts`, `packages/core/src/ls-client.ts` (`isPresenceLockAlive` fixing `<= 4096` PID lock detection under `+4096` DLP headers, `hub_*.json` discovery, `members.json`, Linux `remote-ls.json`), `packages/hooks/src/hook-runner.ts` (including async `defaultReadStateFileAsync` and `readNotifiedStore`), `packages/hooks/src/sync-detached.ts`, `packages/mcp-app/src/server.ts`, `sidecars/monitor/composer-hud-bridge.mjs` & `main.mjs`, and `packages/cli`.
- **DLP-Safe Incremental JSONL Transcript Checkpoints & Safety Log Cursors (`Windows` / `Linux` / `macOS`, `U29`)**:
  - Added non-destructive `logical_eof` tracking and 1-byte decoded EOF / truncation probes in `packages/core/src/transcript-scanner.ts` (`scanner_checkpoints`) so `+4096` `statSync().size` filter headers no longer break O(1) historical `.jsonl` checkpoint skipping, falsely trigger `tailCapped` (`scan_incomplete = 1`) near `maxTailBytes`, or mask `>4 KiB` prefix truncations.
  - Updated `parseSafetyClassifierLogs` (`packages/core/src/safety-logs.ts`) to inspect opened descriptors and advance cursors by actual decoded bytes read rather than path-based `statSync().size`, preventing post-EOF seeks from dropping incremental `429` / classifier lines.
- **Transient Windows Lock Protection & Salvage Seal Continuity in `loadOrCreateConfig()` (`U29`)**:
  - Hardened `FamilyControlRuntime.loadOrCreateConfig()` and `readStoredSnapshot()` (`packages/core/src/runtime.ts`) with Windows retry backoff so transient `EBUSY` / `EPERM` locks from Windows Defender, DLP minifilters, or concurrent atomic renames never trigger corrupt-config salvage or replace an enrolled `deviceId` / `familyId`, and ensured salvaged configs are automatically HMAC-sealed when `local-seal.key` is present.
- **Windows In-Panel One-Click Updater PowerShell Detached-Console Fix (`U30`)**:
  - Fixed a `v0.8.5` Windows regression in `packages/mcp-app/src/updater.ts` (`applyRelease`) where spawning `pwsh.exe` / `powershell.exe` directly with `detached: true` + `windowsHide: true` passed Win32 `DETACHED_PROCESS` (no console), causing PowerShell `ConsoleHost` to exit `0` in ~150ms without running `install.ps1` and triggering a false `"Verification failed. Installation stopped."` (`更新包校验失败，已停止安装`) error. `applyRelease` now trampolines through a detached Node.js process that invokes PowerShell with `windowsHide: true` (`CREATE_NO_WINDOW` hidden console) while preserving parent-restart survival, ensures the active Node.js directory is on `PATH` across Windows/macOS/Linux, and reports no-op installer exits as retryable `install` failures instead of `integrity` errors. *(Windows users currently on `v0.8.5` should run `install-from-release.ps1 -Force` once to upgrade to this `v0.8.6` build; in-panel one-click updates work cleanly for all subsequent upgrades.)*

### Compatibility
- Zero new Hub database migrations (reuses `v0.8.2` migration `0008`; client `state.sqlite` adds nullable `logical_eof` automatically on startup); 100% wire-compatible with `v0.8.2`–`v0.8.5` Hubs and clients.

---

## [0.8.5] - 2026-12-21

### Fixed (Cross-OS HUD Lock Anti-PID-Reuse & Transactional One-Click Updater — GitHub Issue #3)
- **Cross-OS `composer-hud.lock` Anti-PID-Reuse & Heartbeat TTL (`Windows` / `macOS` / `Linux`, `U27`)**:
  - Upgraded `composer-hud.lock` in `sidecars/monitor/composer-hud-bridge.mjs` to store a lock ownership token, process creation start timestamp/token (`Win32_Process.CreationDate` / Linux `boot_id:starttime` / macOS `lstart`), and a chained-`setTimeout` `heartbeatMs` refreshed every 20s with a **60s staleness TTL** (zero `setInterval` loops).
  - Replaced bare `process.kill(pid, 0)` liveness checks with cross-OS owner identity verification (`evaluateHudLockOwner` + Windows `Win32_Process`/`.NET Process`, Linux zero-subprocess `/proc/<pid>`, macOS `LC_ALL=C /bin/ps`) so a force-killed sidecar PID reused by an unrelated process (e.g., Windows `svchost.exe`, another Node script, a zombie process, or a different user/session) is reclaimed automatically instead of leaving the Composer HUD stuck on `waiting_for_previous_sidecar`.
  - Updated `runRelaunchWorkerJob` (`packages/core/src/local-account-switcher.ts`) to clear stale `composer-hud.lock` files right after draining Antigravity and `language_server` across Windows, Linux, and macOS.
- **Transactional One-Click Updates, Complete Rollback & Zero False Tampering Alarms (`Windows` / `macOS` / `Linux`, `U28`)**:
  - Hardened Windows `install.ps1` fallback in-place upgrades (used whenever the live sidecar holds its working directory inside `sidecars/monitor`) to commit payload files **first** (`dist/*`, `sidecars/*`, etc.) and `integrity-manifest.json` / `plugin.json` **last** (preventing host plugin watchers from killing the installer mid-copy), wrap every file replacement/prune in `Invoke-FsWithRetry`, isolate per-entry reverse rollback errors so all modified files roll back cleanly on failure, and clean up both `.agy-stage-*` and `.agy-previous-*` directories in `finally` (plus stale `>15m` plugin remnants in `install.ps1` and `scripts/install-from-release.ps1`).
  - Hardened macOS/Linux `scripts/install.sh` to shield its atomic directory swap against `SIGHUP`/`SIGTERM`/`SIGINT`, always clean up `STAGE_DIR` and `BACKUP_DIR` on success or failure, and prune stale `.agy-stage-*` / `.agy-prev-*` / `.agy-previous-*` remnants.
  - Updated `applyRelease()` in `packages/mcp-app/src/updater.ts` to launch the OS installer detached so a host-triggered MCP reload cannot abort the installer mid-flight.
  - Added an HMAC-sealed `update-state.json` transaction marker (`packages/core/src/integrity.ts`) verified cryptographically against both official `fromFiles` and `targetFiles` SHA-256 maps: an interrupted update is displayed as an amber **"Update Incomplete" / "更新未完成"** notice with one-click **Retry Update** and automatic idle recovery instead of broadcasting a false **"Local File Changes Detected"** (`integrity_mismatch`) tampering alert to family members, while any unrecognized file modification remains strictly flagged as tampering.

### Compatibility
- Zero new database migrations (reuses `v0.8.2` migration `0008`); 100% wire-compatible with `v0.8.2`–`v0.8.4` self-hosted Hubs (client-side upgrade works immediately with existing `v0.8.4` Hubs).

---

## [0.8.4] - 2026-12-20

### Fixed (Alerts, Accuracy, Calibration, Sync & CLI Dedup)
- **Hook Bypass False-Positive Elimination (`A21`)**: Eliminated repeated false `events_without_hook_advance` alarms during legitimate multi-step agent turns, batched queue drains, and trailing WAL flushes (now requires fresh usage >15m past last hook heartbeat across >=3 consecutive pulses, or `hookSeq === 0` across >=2 pulses) and stopped `hook_seq_stagnant_on_drop` from blaming idle installed devices when an authorized family seat has not installed the plugin; `hook_seq_rollback` remains immediate and real bypasses continue to be flagged.
- **2× Daily/Trend Rollup Double-Counting Fix (`Q40`)**: Added `dedupeRollupWindowTwins` in `d1-storage.ts`, `usagePreview`, and frontend `aggregateCadenceSeries` so `5h` and `weekly` twin buckets of the same model pool are deduplicated (`Math.max`) instead of summed twice across summary, 7d/30d trends, member usage, and overview cards.
- **Detached Hook Scan Coverage & Calibration Convergence (`Q41`)**: Enabled full incremental brain-directory scan (`includeFullDirectoryScan: true`) in `runDetachedSync` so hook-triggered syncs report `scanCompleted: true` and continuously advance `usageThroughAtMs` (resolving permanent `scan_incomplete = 1` that deferred provisional locks and blocked `full_coverage_verified` pool calibration); preserved prior `scan_incomplete` when `syncCoverage` is omitted and widened full-coverage calibration outlier tolerance to `±55%` for real cache-hit variance.
- **CLI Compact vs. Full Transcript Path Dedup (`Q41`)**: Canonicalized single-file hook scans targeting `transcript.jsonl` to sibling `transcript_full.jsonl` when present so differing `tool_calls` payloads never transiently double-count un-flushed steps before SQLite blob fingerprints commit.
- **Policy Sync Receipt Self-Healing (`Q42`)**: Added a 60s lightweight `policy_revision` freshness check in `FamilyHubDO.loadPolicySnapshot` and notified all family DOs after scheduled pricing-catalog updates so `策略已保存，已同步 X/Y 台设备` converges cleanly instead of sticking at `0/N`.
- **Untouched 100%-Full Window Preservation (`U15`)**: Preserved untouched 100%-full windows (`window_reset_at_ms = 0, official_rem_ppm = 1,000,000`) in `/internal/live-state`, `/api/v1/dashboard/summary` (admin & non-admin), and `/api/v1/agent/roster?windows=1` with `untouched: true` so untouched pools render as `未使用（满额）` / `Unused (Full)` instead of blank `—` dashes.

### Changed (Overall Quota Clarity — Web Console & Plugin Panel)
- **Web Dashboard Clarity**: Added an Overall Pool Allocation & Calibration Baseline summary strip (`整体分配 · 弹性/尾盘上限 · 核算基数` + quick jump) inside `家庭成员`, replaced ambiguous mixed-denominator percentages with explicit dual-metric stacks (`总池 X%` + `个人 Y% (限Z%)`, plus `不占份额 0%` for excluded seats), added an explicit reconciliation equation row (`账实核对：成员回传合计 X% + 未归因 Y% = 官方整池已用 Z%`), fixed chamber card seat fallback away from `0%` admins, and added plain-language zh-CN/en explanations on violation alerts.
- **Plugin MCP Panel Clarity**: Added a unified 4-window **Overall Quotas Matrix** (`整体限额总览`) at the top of the Quota tab (official whole-pool remaining/used/gap vs. personal share of pool & reset times), added a 4-window **Family Pool Overview** grid at the top of the Family tab for both active and read-only saved families (`getReadOnlyFamilies().poolQuotas`), and added plain-language violation explanations while keeping single-file `dist/mcp-app/app.html` lean (`293.0 KiB < 300 KiB`).

### Compatibility
- Zero new database migrations (reuses `v0.8.2` migration `0008`); 100% wire-compatible with `v0.8.2`/`v0.8.3`. Recommended to upgrade both the self-hosted Hub and client plugins together to eliminate Hook false alarms and `scan_incomplete` calibration stalls.

---

## [0.8.3] - 2026-12-18

### Fixed & Adapted (Antigravity 2.42.0 & Cross-OS Hardening)
- **Linux Antigravity 2.42.0 `antigravity-app` Adaptation**: Updated `resolveAntigravityExecutable`, `validateRelaunchWorkerJob`, `buildPosixProcessMatchers`, and `resolveAgyCliExecutable` to discover, verify, drain, and relaunch Linux Antigravity 2.42.0's renamed `antigravity-app` binary (as well as versioned `Antigravity-*.AppImage` and `ANTIGRAVITY_AGENTAPI_EXE` across 3-level `resources/bin/` and 4-level `resources/app/bin/` layouts) while keeping legacy `antigravity` fallbacks. (Because `agy-family-control` never patches `.desktop` / `.lnk` launchers and runs hooks via standalone `node`, it is natively unaffected by the `.desktop` entry rename and stale Electron hook paths.)
- **Cross-Platform Desktop Workbench Verification & POSIX File Previews**: Extended optional passive HUD `verifyDesktopWorkbench` beyond Windows to support Linux (`antigravity-app` / `antigravity` via pure `/proc` loopback socket-inode ownership verification, zero shell) and macOS (`Antigravity.app` via `lsof`/`ps` ownership verification), and allowed POSIX encoded local file preview tabs (`file:///...`) alongside Windows drive paths while keeping strict traversal and scheme guards.
- **Invalid Semver Comparison Guards (Update & Dashboard)**: Hardened version comparisons across Web Console SPA (`compareSemverBasic` / `isSemverLessThan` + fixed template-literal regex escaping in `resolveCurrentHubReleaseVersion`), backend `parseSemverTuple` (rejecting leading-zero components like `01.2.3`), monitor sidecar (`compareStrictSemver` in `verifiedSidecarUpgrade`, closing the `0 <= NaN` bypass on non-semver current versions), and MCP App updater (`compareStableVersions`) so invalid version strings return `null` / fail closed and never invert ordering.
- **Linux Secret Service Charset Fallback**: Added locale-independent (`LC_MESSAGES=C`) `secret-tool` lookup and automatic PyGObject (`gi.repository.Secret`) raw-byte fallback when `secret-tool` fails on non-UTF-8 / charset decoding errors while keeping D-Bus unavailability errors fast-fail.
- **Loopback Env-Proxy Immunity & Proxy Rule Hardening**: Switched local loopback HTTP LS RPC (`packages/core/src/ls-client.ts`) and passive CDP `/json/list` discovery (`sidecars/monitor/composer-hud-bridge.mjs`) to direct `node:http` (`agent: false`) so leaked `NODE_USE_ENV_PROXY=1` / `NODE_OPTIONS=--use-env-proxy` + `HTTP_PROXY` cannot hijack `127.0.0.1`; upgraded `isBypassedByNoProxy` to support multi-wildcard `*.`, leading-dot `.example.*`, `:port`, and `[ipv6]` bypass rules; hardened HTTP CONNECT `tls.connect` abort/error cleanup in `outbound-auditor.ts`.
- **Included Post-v0.8.2 Ops Hardening**: Ships custom `-DataDir` / `--data-dir` isolation for `uninstall.ps1` and `scripts/install.sh --uninstall --purge-data` (never touching default user state when targeting a custom path) and matched `Host` header preference over `X-Forwarded-Host` in `packages/server-node/src/server.mjs` behind reverse proxies.

---

## [0.8.2] - 2026-12-18

### Added
- **Optional Direct LAN HTTP (PR #2 + Security Enforcement)**: Added [Direct LAN HTTP](./docs/lan-http.md) for explicitly approved private-address Node and Docker test deployments with per-family desktop enrollment, signed sync, and reconnection (HTTPS remains the default). Hardened `lan-policy.mjs` to block TLS-only dashboard routes (chat, grants, web handoff, device actions) over HTTP, replaced the fixed 138-byte PKCS#8 check in `packages/server-node/lan-http/crypto.mjs` with a full RFC 5958/5915 ASN.1 DER parser (Chromium/Node 138B, Firefox 150B, Safari 67B), and added Node 22.5–22.17 loader fallback in `scripts/lan-http.mjs`.
- **4-State Self-Boost Receipt & "Boosted vs Usable Now" UX**: Separated boost confirmation from immediate usability across Core, Hub, MCP App, and Composer HUD (`usable_now`, `weekly_exhausted`, `pending_readback`, `sample_stale`, `pool_exhausted`, `restricted`, `unavailable`) with one clear primary CTA (`[返回对话]` / `[申请周提额]` / `[重新核对]` / `[刷新配额]`). Added pre-click weekly exhaustion guard prioritizing `[申请周提额]` when the paired weekly share is exhausted, and fixed `409 sample_stale` (`>15m` sample) so the one-shot 5h boost is never consumed prematurely (`boostConsumed: false`).
- **1-Line Composer HUD Status, Prioritized Popover & Non-Spammy Monotonic Alerts**: Upgraded the Composer HUD pill to answer current-model usability directly in plain language (including exact-limit `本轮份额已用完` vs `<100%` rounded `接近用完`, `elastic_frozen`, boosted recovery, and neutral peer-sync deferral with zero teammate names), put the active limiting window (`5h` vs `weekly`) first in the popover with one clear CTA, enforced monotonic `80 -> 95 -> 100` alerts per `(accountBlindId, bucketId, windowResetAtMs)` with post-delivery persistence (Q24), auto-cleared expired banners on recovery, purged all transient UI state on account switches, and hardened bidirectional `3p <-> gemini` safe fallback hints (never recommending stale or unverified pools).
- **5–6 Seat Integer-PPM Allocation Preview, Effective Timing & Sync Receipt (`0008` Migration, Q38)**: Added largest-remainder integer-ppm seat allocation (`resolveSeatAllocationsPpm`, e.g., 6 equal seats = `4×166,667 + 2×166,666 = 1,000,000 ppm`) preserving `fixed` and `0%` excluded seats, `POST /api/v1/dashboard/policies/preview` with before/after diff and restriction warnings, `effectiveMode: "next_window" | "immediate"` staging + rollover promotion, and per-device `confirmedPolicyRevision` tracking (`策略已保存，已同步 X/Y 台设备`).
- **Concurrent Multi-Device Calibration Guard, Per-Pool Sync Verification & Prior-Cycle Baselines (Q37)**: Rejected single-device calibration samples during concurrent multi-device activity, learned multi-device baselines only from full-family verified coverage watermarks (`full_coverage_verified`), retained `prior_cycle_usd_per_pct` across weekly rollovers, healed live `used_estimated_ppm` immediately on calibration updates, computed independent per-pool `verificationState` (`verified` / `partial_pending` / `stale_official`), deferred provisional personal locks while peers in the same pool lag sync (while keeping independent hard locks strictly enforced), and added manual offline-device retirement (`action: "retire"`, preserving historical ledger).
- **Order-Invariant `7/3/5/5` Fork & Cross-Endpoint Dedup, `"核对这次变化"` & Idempotent Historical Adjustments (Q05)**: Added raw `steps.metadata` SHA-256 step-fingerprinting (`step_fingerprint_owners`), bounded 64 KiB chunked streaming JSONL scanning (P17), `step_type = 23` compaction billing, cross-surface Desktop/IDE/CLI deterministic sorting (Linux `birthtimeMs === 0` safe), read-only `0 -wal/-shm` cold DB reads (`busy_timeout = 5000`), app-only `ui_explain_usage_change` (`核对这次变化` zero-PII 4-factor breakdown), member-card USD hiding, and owner `POST /api/v1/dashboard/adjustments/{preview,apply}` separating `fork_dedup` vs `pricing_revaluation` with idempotent `adjustmentBatchId` + `previewHash`.
- **Durable Node Self-Hosted Remote Refresh Lifecycle (`REALTIME_DISABLED="true"`)**: Replaced the manual-only dead-end on Node/Docker hubs with durable `device_refresh_jobs` (`queued -> running -> completed | failed | expired`), `POST /api/v1/agent/refresh-jobs/{claim,finish}`, chained-`setTimeout` background polling in the sidecar (`25s` strictly gated to authorized family mode with 0 cloud bytes in `personal_bypass`), and 5-state Web Console polling with localized failure reasons.
- **Expanded Model Pricing & Antigravity 2.x IDE / Cross-OS Hardening (Q39)**: Added `gemini-3.1-pro` (+14 models including `Orchestrator (Neon/Carbon/Argon/Hydrogen)` / `M537/M667/M668/M669`), updated official cache-read rates and `pricingSource` badges (`official_table` / `hub_catalog` / `provisional_fallback`), added read-only Antigravity 2.x standalone IDE `state.vscdb` coexistence, read-only CLI keyring fallback (`gemini:antigravity-unified` / `gemini:antigravity`), strict `agy >= 1.5.28` CLI version guard, hook-safe synchronous external URL launch (`rundll32` on Windows), stale empty `.agy-stage-*` cleanup, and headless Linux / macOS BSD improvements in `scripts/install.sh`.

### Fixed
- **Self-Boost Confirmation on Elastic 35%/40% Seats & V12 Weekly Window Fallback**: Fixed client self-boost confirmation checking `effectiveCeilingPpm >= 500_000` with 5-minute reset hysteresis instead of `allocatedPpm + approvedExtraPpm >= 500_000`, and fixed weekly fallback window calculation (`+7d` instead of `+5h`).
- **Live Sync & Diagnostics Reliability**: Exposed unauthenticated zero-PII `GET /health` & `GET /healthz` across both dual-domain and single-origin hubs (fixing `cloud_connectivity` 404), serialized concurrent sync pulses via `.sync-pulse.lock` + `attest-nonce.json` atomic cache + `<= 5s` rapid-overlap `nonce_missing` grace, reconciled lagging `RetrieveUserQuotaSummary` 5h readings with fresher `GetUserStatus`, added local-only stale (`>10m`) `personal_bypass` quota refresh (0 cloud bytes), deduplicated `54s` weekly reset rounding jitter via `150s` rollover hysteresis (`Q12`), downgraded single-chat deletion forensics noise to `info`, preserved verified integrity status across `>24h` idle devices, and hardened CF Workers `OPTIONS`/null-body/`503` responses.

---

## [0.8.1] - 2026-12-16

### Added
- **Cross-OS Native Keyring One-Click Account Switching (`Windows` / `macOS` / `Linux`)**: Added native OS-keyring multi-account backup, one-click switching, and `+ Add Account` redirect sign-in across Windows Credential Manager (`agy-family-control:account:<profileKey>`), macOS Keychain (`security`, `service: agy-family-control-account`), and Linux Secret Service (`secret-tool`), with graceful localized guidance on headless Linux / Remote-SSH hosts.
- **Process-Safe Relaunch, Anti-Chimera Guard & `agy-powertools` Interop**: Detached relaunch worker waits for `Antigravity` and `language_server` processes to exit cleanly on Windows and POSIX (`pgrep` / graceful close) before swapping `gemini:antigravity`, verifies deterministic profile ownership and `refreshHash` non-collision, clears scoped token caches, updates Antigravity `2.41.1` Account page detection, and imports co-installed `agy-powertools` snapshots/backups one-way locally with zero plaintext emails or tokens written to disk.
- **Local Base64 Avatars, `Ultra 20x` / `Ultra 5x` Badges & All-Account Quotas**: Rendered circular `data:image/*;base64` profile avatars from local LS `GetUserStatus` (zero external image requests, respecting one-click privacy blur), distinguished `Ultra 20x` vs `Ultra 5x` vs `Pro` subscription badges, fused live local quotas in `personal_bypass` mode (0 outbound bytes), and promoted elapsed reset windows on saved inactive accounts to `≈100%` / `100%` full bars.
- **Dynamic Web-Admin Elastic Family Quota & Real-Time Plugin Sync (`0007` Migration)**: Replaced static `25%` fixed-share clamping on `-5h` and `-weekly` pools with a 100% admin-configurable 3-stage elastic budget engine synced in real time to Web Console, MCP App, and Composer HUD (`POLICY_UPDATED` WebSocket push + ~60s active-workbench HTTP sync for WebSocket-disabled Node/Docker hubs):
  - **Initial Defaults**: `25%` guaranteed base share (`allocatedPpm`) -> `35%` normal elastic ceiling (`burstMaxPpm`) when official family pool remaining `>= 60%` (`elasticFreezeFloorPpm`) -> `40%` tail-window waste-prevention release (`tailBurstMaxPpm`) during the pre-reset tail window (`<= 45m` for `5h` pools, `<= 24h` for `weekly` pools) when pool remaining `> 50%` (`tailPoolFloorPpm`), snapping back to `25%` base (`+ approvedExtraPpm`) whenever pool drops below threshold.
  - **Per-Seat & Batch Web Admin Controls**: Family admins can customize every threshold (`allocatedPct`, `burstMaxPct`, `elasticFreezeFloorPct`, `tailBurstMaxPct`, `tailPoolFloorPct`, `tailWindowMinutes`, `hardBlockEnabled`) per member/bucket or batch-apply across all authorized seats; non-destructive migration `0007` upgrades untouched legacy `25%/25%/20%` default rows automatically.
- **Upgraded Smart Pool Calibration (`Ultra 20x` Ready) & Unattributed Gap Isolation**:
  - Raised auto-calibration ceiling from `$500` to `$5,000` (`5,000,000,000` micro-USD) with `$800` weekly / `$200` 5h initial baselines, lowered eligible single-member calibration drop thresholds to `0.5%` (`5,000 PPM`) weekly and `1.5%` (`15,000 PPM`) 5h across both Client and Server, widened cache-variance outlier tolerance to `35%` (`>= 4` clean samples), dynamically re-estimated live window `used_estimated_ppm` from `used_cost_micro_usd`, and added manual Admin full-pool USD baseline pin/reset controls in the Web Console.
  - Isolated unattributed official pool drops (`unattributed_ppm`) from unmonitored, uninstalled, or offline seats so reporting plugin users are never over-charged for unexplained pool drops or jittered by 7-day rolling window rebounds.

### Fixed
- **Multi-Device Integrity Attribution & Legacy Version Disambiguation**: Distinguished the current machine from secondary devices on Family Roster cards (`本机已校验 · 其他设备待更新/异常` / `This device verified · Another device needs update/check`), stopped classifying older unmodified client versions or pre-`0.8.0` Linux CRLF builds as `插件被修改` (`mismatch`), added a 60-second dual-nonce grace window for overlapping same-device sync pulses, and rendered accurate multi-device online/idle counts on roster cards.

---

## [0.8.0] - 2026-12-16

- Detect newer builds of the same stable release, verify their checksums and core files, then request an idle MCP and monitor reload. Older version-only clients need a one-time reinstall for equal tags.
- Separate stale member reports and local state issues from modified core files across Windows, macOS and Linux. Keep the reported device and version together.
- Diagnose missing authenticated Linux Remote SSH connections and fix portable installer checksum parsing.

## [0.7.9] - 2026-12-16

### 本次更新

- 统计卡按当前对话与子代理分别显示数据，单列合计 Token 和 API 参考费。修正桌面版轮次、工具计时、压缩用量、响应速度与近期均速。首次生成和最近一次生成的 TTFT 分开显示。
- 修复长任务中步骤、Token 和速度长期停在旧值的问题。即使看不到停止按钮，插件也会检查当前可见会话的本机写入。统计卡显示读取时间，等待新输出时保留累计值。
- 同版补丁修复切换对话、调整窗口大小、隐藏后恢复时统计栏与切号入口消失的问题。支持已保存对话中的本机文件预览与同会话任务标签。工作台短暂消失后会自动重新查找。已装旧包的用户请覆盖安装并重新启用插件。
- 修订包补充桌面版已有对话的工作台连接，保留空白对话和项目切换支持。
- 输入框能提示对话正在运行。个人直通和家庭模式都可查看本地上下文与速度。宿主尚未写出数据时显示等待状态。
- 切号卡随余额和重置时间更新。设置页和模型列表不再重复挂载配额栏。账号切换仍需本人在 Antigravity 中完成。
- 配额重置后等待官方采样。整池剩余和个人份额分开显示。差额提示可在当前面板收起或恢复，账本与其他设备保持不变。
- 恢复时隔离长时间中断且身份存疑的步骤，按发生时间分别计算 5 小时与周窗口。保留旧设备的本机记录，避免清库重绑。

已有用户可打开「家庭配额控制」→「检查更新」→「一键更新」。如工作台仍显示旧版，等对话结束后在插件管理器重新启用插件。[修复证据与待验收项目](https://github.com/Cunningham520/agy-family-control/blob/main/docs/07-问题记录与排查.md#v079-修复与验证)

### English

See when a conversation is running, refresh account cards in place and wait for an official reading after a reset. Recovery isolates uncertain identity gaps and calculates weekly and five-hour windows independently. Hiding an alert affects only the current panel. Family-wide dismissal and per-device disable confirmations are not included.

---

## [0.7.8] - 2026-12-16

[Release](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.7.8) · [Verification and remaining scenarios](./docs/07-问题记录与排查.md#v078-核查结果)

- Split rejected uploads, defer large optional reports and retain events after HTTP 400/413. Preserve confirmations for missing pools and handle duplicate readings and the 7d alias consistently.
- Apply event changes, daily totals and hourly totals together. Retain superseded payload hashes to ignore old retries while allowing new downward corrections. Resume pending Node SQLite work on restart and retry failed alarms independently.
- Require a real reset time for grant requests. Serialize concurrent pending requests, enforce exclusive expiry, recount pending votes after member removal and check active heavy leases before advancing reservations.
- Fetch aggregate-only previews, pause hidden views, discard superseded chat replies and limit vote reads to pending proposals.
- Upgrade self-hosted services separately after backing up both databases. Existing historical discrepancies are not automatically rewritten.

### Included from the v0.7.7 candidate

- Verify a newer installed build and refresh a stale MCP session after two idle checks. Retry up to three times, then offer **Reload** without downloading the package again.
- Request a supervised sidecar restart after validating the installed build and confirming the host is idle. The resident sidecar checks the version and its own files before releasing the HUD.
- Recognize verified desktop workbenches with a single project selector. The composer HUD and account shortcut were checked on 2.41.1.
- Refresh the local identity when the window becomes visible and clear stale account data. Sign-in stays in the host account menu.
- Tighten dashboard and adapter response headers, stop printing temporary credentials, and remove dynamic style evaluation from the build.

## [0.7.6] - 2026-12-16

[Release](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.7.6) · [Current guides](./docs/README.md) · [Reported issues and regression cases](./docs/07-问题记录与排查.md)

- Check both the desktop reading and the family ledger for the same quota window. Preserve separate weekly and five-hour shares, including previously confirmed limits during a sampling outage.
- Request a background refresh even on blocked turns. After 15 minutes without an official sample, cost estimates alone cannot start a new personal lock. Explicit zero allocations, restrictions and credit protection remain active.
- Recheck JSONL and SQLite checkpoints before committing usage. Parallel scans of one step now count once. Separate sessions still count independently.
- Restore the HUD when a workbench reopens on the same port and use the reconciled meter for personal alerts. Reduce redundant heartbeat writes.

## [0.7.5] - 2026-12-15

- Show each member’s estimated use relative to their own allocation, with the family pool shown separately. Limit same-window estimates to the observed pool consumption and avoid charging pending reservations or unexplained drops to members.
- Warn once at 80%, 95% and exhaustion of each personal allowance. A member can raise their own five-hour ceiling to 50% once per model pool and provider window, shared across devices. Weekly increases require voting. A five-hour refresh preserves the weekly allowance and usage.
- Show current member usage when considering a vote. Simplify joining with a single invitation and a separate family passphrase, reduce panel redraws, and keep handbook links clear of navigation.
- Reconcile verified local state after enrollment, support authenticated HTTP CONNECT proxies, and discover authenticated Language Server sessions on remote hosts.
- Use normal authenticated sync responses to prompt a fresh check for official updates, including on VPS servers without WebSockets. An open panel shows a verified release on its next identity check. The updater uses the configured proxy and retries suppressed notifications. Updates still require user action.
- Detect the Windows Antigravity 2.41 desktop and restore the account switcher above Settings. Retry attachment while the previous plugin instance exits.

## [0.7.4] - 2026-12-15

- Added illustrated member guides in English and Simplified Chinese, including the Antigravity plugin manager, device enrollment and sign-in troubleshooting.
- Added guide links to the plugin and dashboard. The dashboard checks administrator authorization before serving the full handbook and disables caching of private downloads.
- Self-hosted Node deployments can supply admin-en.pdf and admin-zh-CN.pdf in the private admin-guides directory beside the database. Workers can use a private ADMIN_GUIDES object binding with the same keys.

## [0.7.3] - 2026-12-15

- Added native release notices and a one-click update in the Family Control panel. Only stable GitHub releases are offered. After verification, the plugin waits for idle conversations and requests a plugin-only reload.
- Account switching now restores separately enrolled families. The active account determines reporting, quota and policy. Other authorized families appear as read-only member and usage cards.
- Clarified web login setup for existing families and checked the original profile before unlocking the vault.

## [0.7.2] - 2026-12-15

- Fixed a false local state warning on first enrollment. The plugin verifies the old quota snapshot before signing it with the family key. Existing warnings can be checked under **Binding & Security**. Refresh quota and members after verification.
- Online status now reflects conversation steps during the past 30 minutes. An open app without recent conversation activity appears idle. Visible member lists refresh every 30 minutes without extra device heartbeats.
- Each device now has its own copy button for batched invitations. Reusing a one-time code shows how to recover from HTTP 409.

## [0.7.1] - 2026-12-13

Cloud & Tide ("云海星衡") visual redesign, unified comparative quota charts, simplified plain-language copy across Web & Plugin, silent audio-free UI, multi-family read-only viewing, and refreshed bilingual documentation.

### Changed
- **Cloud & Tide Visual Console & High-Density Layout**: Rebuilt the Web Console, MCP App, and Composer HUD with vector textures, optional starry-sky motion, unified 4-window comparative bars (with elapsed-time markers, burn-rate ETA, 6-tier pips, and unattributed gap stripes), member policy bars with guaranteed floor / burst-cap ticks, smooth Bézier trend curves with period-average lines, and unified cross-member model breakdowns.
- **Plain-Language UI Copy & Silent Experience**: Simplified verbose technical/cryptographic jargon across Web Console and MCP App (`zh-CN` & `en`) into concise user-oriented descriptions, and removed interface audio/chimes from both Web and Plugin.
- **Multi-Family Read-Only Viewing & Identity Hardening**: Added scoped read-only cross-family viewing (`docs/05-切号与多家庭只读查询.md`) and tightened account-switching isolation boundaries across Core, CLI, Sidecar, and Hub.
- **Fresh Bilingual Feature Gallery**: Replaced all legacy screenshots with 40 fresh Cloud & Tide `zh-CN` / `en` captures covering every Web, Plugin, IDE HUD, and `/fc` feature.

---

## [0.7.0] - 2026-12-11

Major security hardening, cross-platform (`Windows / macOS / Linux`) & self-hosting expansion, Zero-PII server forensics, Hook/MCP/Web UX overhaul, unified CLI, and zero-Git onboarding fixes.

### Security
- **CDP Bridge Hardening (`P0-6`)**: Locked `sidecars/monitor/composer-hud-bridge.mjs` target attachment strictly to verified Antigravity workbench URLs (`vscode-file://vscode-app/...` / `antigravity://workbench|app|jetski`) over loopback debugger sockets — removed `http(s)://localhost:*`, `http(s)://127.0.0.1:*`, and title-substring wildcards completely. Masked `accountProfiles[].email` with `maskEmailPrefix3` before CDP push, replaced global `window.__agyFcSend` with a per-session non-enumerable closure token + closed schema validation (`validateClientBridgeEnvelope`), and hardened fallback HTTP mode (`X-Sidecar-Token` header only, dropped `?token=`, loopback `Origin`/`Sec-Fetch-Site` CSRF defense on all `POST` endpoints).
- **Auth-Gated Key Envelope & Forward-Secret Epochs (`0006_v7_hardening_forensics.sql`)**: Removed `wrappedDataKeyBlob` from unauthenticated `/dashboard/family-info` and `/agent/enrollment-key` endpoints (eliminating offline `FamilyPasskey` cracking oracles); added forward-secret `family_key_epochs` (`POST /api/v1/dashboard/keys/rotate-epoch`) and private chat room `rekey` (`POST /api/v1/dashboard/chat/rooms/:roomId/rekey`) so member removal/device switches never brick rooms.
- **Transport, WebSocket CSWSH & Session Hardening**: Enforced HTTPS redirect/rejection + HSTS on both Dashboard and Agent API responses; enforced exact `Origin` validation on `/api/v1/dashboard/ws`; revoked hibernating Agent WebSockets on restrict/pause/expire; excluded `dashboard:` WSs from `pluginInstalled`; enforced DB-level singleton family guard, atomic SQL PIN lockout increments, and audited `member-pin` session revocation.
- **Anti-Tamper Verification & Expanded State Seals**: Enforced server-side `attestReplyNonce` and `hooksConfigHash` verification, blocked omitted `clientIntegrity` bypasses when `expectedClientHashes` is active, included `buckets`, `aiCredits.unexpectedPromptCreditDrop`, and `zeroCreditBurnLocked` in `extractQuotaStateSecurityFields`, and documented honest local L2 seal boundaries in `SECURITY.md`.
- **Restricted Account Bypass Fix & CSV DDE Protection**: Prevented synchronous downgrade of `restricted_family` locks from unauthenticated `app_storage.json` mtime edits (requiring sealed LS identity verification); neutralized Excel/Sheets formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) in Web Console CSV exports.

### Added
- **Zero-PII Server Forensics & `minClientVersion` HTTP `426` Gate (`0006_v7_hardening_forensics.sql`)**: Added monotonic `MAX()` bucket high-water marks (`usage_bucket_high_water` / `bucket.rollback`), anonymous `K_blind`-salted session watermarks (`session_watermarks` / `session.wipe`), `payload.anomaly`, `lock.bypassed`, 14-day multi-drop intersection snapshots (`forensics_drop_snapshots`), 30-day solo-active-window `$/1%` peer calibration (`forensics_solo_samples`), per-pool `lockedBuckets`, `minClientVersion` HTTP `426` gate with recovery tracking (`device_version_recovery`), and 3-tier ETag live pricing sync (`models.dev`/`litellm` + Cron).
- **6-Channel Zero-PII Webhooks**: Expanded SSRF-guarded Zero-PII external notifications to `generic`, `telegram`, `feishu`, `dingtalk`, `wecom`, and `discord` with masked token listings, explicit fetch timeouts, JSON error-code verification, and an 8 KiB response read cap.
- **Unified Cross-OS CLI (`packages/cli`, `@agy-family-control/cli`)**: Zero-dependency Node 22 ESM CLI (`agy-family-control`) supporting `status`, `doctor`, `join <agy-join://v1/...>`, `deploy` (Cloudflare Workers / Docker SQLite / Node 22), `open`, `host [ls|add|use|rm]`, `install`, `--version`, and `--help`.
- **0-Token `/fc` Slash Command & Cross-OS Support**: Added 0-token `/fc` chat command interception in `PreInvocation`; added macOS & Linux secret vault providers, native cross-OS notifications (`osascript` on macOS, `notify-send` on Linux, absolute `SystemRoot` `powershell.exe` on Windows), `scripts/install.sh`, `ubuntu-latest` + `macos-latest` CI matrix, optional `workers.dev` single-origin profile, and self-hosted Docker / Node 22 SQLite server (`packages/server-node`).
- **Web Dashboard Member Drill-Down, Touch Charts & Navigation**: Grouped left rail into Daily Telemetry vs Admin & Settings with Focused Tabs / All Views switcher + `IntersectionObserver` scroll-spy; added 3-column Member Detail Drill-Down (`GET /api/v1/dashboard/members/:blindId/detail`), `24h / 7d / 30d` touch-friendly SVG trends charts, modal `Tab` focus trap & focus restoration, and 3-step unbootstrapped onboarding wizard.
- **Automated Version Sync & Contributor Governance**: Added `scripts/sync-version.mjs` (`pnpm version:sync` / `pnpm version:check`), `CONTRIBUTING.md`, and dynamic `0001..latest` migration discovery in `setup-cloudflare.ps1`, `verify-backup.mjs`, and `test-ops.test.mjs`.

### Fixed
- **Strict Family-Bound Enforcement Only (Zero Personal/Offline Throttling)**: Unenrolled (`local_only`), `signed_out`, and `personal_bypass` accounts are now strictly exempt from all quota throttling, `/goal` / `/swarm` preflight blocking, and `PreToolUse` prompts across `evaluateTurnGuardrail` and all 6 lifecycle hooks — family limits apply **only** to accounts bound to an enrolled family group (`authorized_family` / `restricted_family`).
- **Once-Per-Conversation Alert Deduplication & Pure Event-Driven Zero Polling**: Persisted per-conversation deduplication (`<artifactDir>/scratch/.agy-fc-notified.json` with `<stateDir>/notified-conversations.json` fallback) ensures `HEAVY_TASK_LOW_QUOTA_PREFLIGHT` and soft quota/lease banners fire **at most once per conversation**, eliminating repeated banner spam and context bloat. Replaced all continuous background `setInterval` polling loops in `core/runtime`, `sidecars/monitor/main.mjs`, `composer-hud-bridge.mjs`, and `mcp-app/server.ts` with pure event-driven `fs.watch`, `visibilitychange`, and live PID checks.
- **Live False Positives (`stateTamperDetected` & LS v2.39.0 `drift_detected`)**: Added v0.4→v0.5 seal migration grace & non-sticky tamper recovery; added 16 missing protobuf model enums and LS v2.39.0 additive wire tags (`[1, 7, 8, 11, 12]`) so `drift_detected` triggers strictly on actual decode fallbacks (`fallbackStreak`), restoring Health Doctor to green.
- **Hook Panic, Cold-Start Latency & Multi-Surface Scanning**: Removed `systemMessage.metadata` across advisory hooks to prevent Antigravity protobuf map-walker panics; stripped `node:sqlite`/`node:net` and pre-eval `fsyncSync` from `hook-runner.mjs`; paired every surface root (`antigravity`, `antigravity-cli`, `antigravity-ide`, Orca, T3 Code, ACP) with its own `conversations/*.db` + direct DB scan & `status = 5` retention; reconciled `claude-opus-4-5/4-6` (3×) and `o3` (5×) offline/online pricing.
- **3-Way Attribution & Pre-Enrollment History Isolation**: Separated `"personal_bypass"` vs `"local_only"` vs enrolled `<accountBlindId>` so offline `swarm_cost_summary` / `local_hourly_rollups` work with 0 outbound packets while pre-enrollment personal steps never leak on enrollment; unified canonical state directory (`%LOCALAPPDATA%\agy-family-control\state` / OS app state dir) eliminating Desktop vs CLI split-brain.
- **Sidecar, Win32 HiDPI & Installer Reliability**: Replaced raw `process.execPath` spawns with standalone `node` resolver (`resolveSafeNodeExecutable`); replaced unconditional 8s idle `refresh-telemetry` loop with mtime-gated adaptive idle backoff (`>= 45s`); batched `persistSettingsPatch` into a single atomic retried RMW write; fixed Win32 Vote Popup HiDPI bottom-right clipping (`Add_Shown` post-DPI placement) and Windows Light/High-Contrast theming; fixed Composer HUD Light-theme WCAG AA `--agyfc-tier-l*-ink` contrast (`>= 4.5:1`), `prefers-reduced-motion`, and clickable `Local Only` enrollment banner; fixed all 14 undefined v0.5.0 Web CSS variables; fixed MCP App offline dead-ends, focus/IME/scroll loss on re-render, and `lease_manage` offline honesty; fixed `install.ps1` locked-upgrade stale-file pruning + `-JoinPackage` + `win32-toast.mjs` precheck, `uninstall.ps1` `Antigravity.exe` / PID-file detection & multi-surface `-PurgeData`, and published `install-from-release.ps1` + `install.sh` directly to GitHub Releases with SHA-256 checksums.
- **Backend Correctness**: Fixed inverted Zero-Credit-Burn unlock on delayed resets, DO pre-flush rollup double-deduction, `leaseHijack` partial commit, per-account `prompt_credits_drop`, sync queue poison-pill quarantine, private chat DPAPI key caching (eliminating N+1 event-loop freezes), and periodic SQLite WAL checkpointing.

---

## [0.5.1] - 2026-12-10

- Preserve encrypted records, account identifiers and the analytics key pair across dashboard credential rotation (`0005_key_continuity.sql`).
- Require per-member keys in private chats. Persist device keys and track the encryption version of each new message.
- Enforce device bindings for realtime subscriptions and disconnect revoked dashboard sessions.
- Keep the vault inactivity timer tied to user input. Surface failed dashboard refreshes.
- Validate staged Windows upgrades and reject non-plugin target directories.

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
