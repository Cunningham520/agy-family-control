# Security Policy

## Optional direct LAN HTTP

The [self-hosted LAN option](./docs/lan-http.md) gives up server authentication, transport confidentiality and response integrity. IP filtering cannot identify a user. A modified page can capture keys and plaintext. Enrollment codes, administrative tokens and login proofs may be intercepted. In `v0.8.2`, `lan-policy.mjs` also blocks TLS-only dashboard routes (chat, grants, web handoff, device actions) over cleartext HTTP, and `lan-http/crypto.mjs` uses full RFC 5958/5915 ASN.1 DER parsing for cross-browser P-256 keys. Restrict this option to isolated tests with disposable credentials. Use HTTPS for production, DNS names or reverse proxies.

## 1. Supported Versions & Platform Scope

The current documentation covers [v0.8.2](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.8.2). Use the [latest stable release](https://github.com/Cunningham520/agy-family-control/releases/latest) for new installations.

`agy-family-control` is a **cross-platform** Antigravity plugin targeting **Windows 10 (21H2+) / Windows 11**, **macOS**, and **Linux** running **Node.js 22.5+** and **Antigravity 2.38+** (CLI `>= 1.5.28`), paired with an optional self-hosted **Cloudflare Workers + SQLite Durable Objects + D1** hub or **Docker / Node 22 SQLite** self-hosted server (`packages/server-node`).

| Version | Supported | Security Updates |
| :--- | :---: | :--- |
| `0.8.x` | Yes | Active (OS-keyring local switch isolation, dynamic elastic shares, concurrent calibration guard, LAN HTTP dashboard enforcement, durable Node refresh jobs, `0001`–`0008` migrations) |
| `0.7.x` | No | Upgrade to `0.8.x` |
| `0.5.x` | No | Upgrade to `0.8.x` |
| `0.4.x` | No | Upgrade to `0.8.x` |
| `< 0.4.0` | No | Unsupported |

---

## 2. Reporting a Vulnerability (Private Disclosure Only)

Please **DO NOT** report security vulnerabilities through public GitHub Issues, Pull Requests, or Discussions.

1. Use **GitHub Private Vulnerability Reporting (Security Advisories)** in this repository (`Security` tab -> `Report a vulnerability`) to open an encrypted private advisory directly with the maintainers.
2. **Never attach real secrets or personal artifacts** in any report:
   - Redact or replace real domain names with `agy.example.com` / `agy-api.example.com` and emails with `user@example.com`.
   - Never upload real `transcript.jsonl` logs, `conversations/*.db` files, OS keychain/DPAPI blobs, `Family Passkey` or `Owner Admin Key` strings, `DASHBOARD_ADMIN_TOKEN`, webhook tokens, enrollment codes, or OAuth tokens.
3. Expected response timeline:
   - **Acknowledgement**: within 72 hours of submission.
   - **Triage & reproduction assessment**: within 7 calendar days.
   - **Coordinated fix & advisory publication**: within 30 days for high/critical findings.

---

## 3. Threat Model & Trust Boundaries

### 3.1 User-Space Cooperative Guardrail & Hardened Passive-CDP Disclosure
- **100% Native Zero-CDP Core Plugin**: The core plugin (`MCP App`, `Monitor Sidecar`, `6 Lifecycle Hooks`, `Unified CLI`, and `local LS Connect RPC`) runs strictly under the interactive logged-in user account (`LeastPrivilege`). It installs zero privileged OS services, zero network filter drivers, zero `.lnk` shortcut patches, zero V8 debuggers, and zero TLS interception certificates. It never reads browser cookies and never exports, proxies, transmits over any network, or writes plaintext Google OAuth tokens to disk; optional local multi-account switching (`v0.8.1+`) stores per-account backups strictly inside the native OS Keyring (Windows Credential Manager / macOS Keychain / Linux Secret Service) and swaps credentials locally only after draining `Antigravity` and `language_server` processes.
- **Hardened Optional Passive Loopback CDP Enhancement (`sidecars/monitor/composer-hud-bridge.mjs`)**:
  - Strictly optional UI enhancement layer that attaches **ONLY** to verified Antigravity workbench targets (`vscode-file://vscode-app/...` workbench HTML or `antigravity://workbench|app|jetski`) over a verified loopback debugger WebSocket (`127.0.0.1` / `[::1]`). `http(s)://localhost:*`, `http(s)://127.0.0.1:*`, `vscode-webview://`, external web origins, and title-substring wildcards are **strictly rejected**.
  - All `accountProfiles[].email` fields are masked with prefix-3 redaction (`abc***@domain`) **before** entering CDP payloads — raw plaintext emails never enter the renderer DOM.
  - Renderer-to-bridge callbacks do **not** expose a global `window.__agyFcSend` function; each session binds a random unguessable CDP binding name that is captured into a private closure and immediately deleted from `window`, paired with a 128-bit per-session closure token verified via `timingSafeEqual` and closed per-action schema validation.
  - Sidecar fallback HTTP mode strictly requires the `X-Sidecar-Token` header (never `?token=` query parameters) and enforces loopback `Origin` / `Sec-Fetch-Site` CSRF validation on all `POST` endpoints.

### 3.2 6-Layer Anti-Tamper Integrity & Honest Local Seal Scope
`agy-family-control` combines client-side defense-in-depth with server-side statistical forensics (`0004`, `0006`–`0008`):

- **L1 — Build Integrity Manifest (`integrity-manifest.json`)**: `pnpm build` computes per-file SHA-256 hashes and a canonical `clientBuildHash` across all 13 runtime files (minified, zero `.map` sourcemaps).
- **L2 — Local State HMAC Seals (`K_seal`) — Honest Scope Disclosure**: `quota-state.json` (including `mode`, `activeAccountBlindId`, `buckets`, `aiCredits.unexpectedPromptCreditDrop`, `zeroCreditBurnEnabled`, `zeroCreditBurnLocked`, and `myBucketBudgets`), `active-identity.json`, and `config.json` are HMAC-SHA256 sealed and verified in `<0.3ms` on hook invocation. **Honest threat-model boundary**: because hooks run under the same OS user account as the developer, a local OS-user-level attacker with full shell access could read local seal material or bypass local hooks; therefore, local L2 seals defend against accidental corruption and casual edits, while intentional client tampering or hook bypass is caught **server-side** by Layers L4–L6 and Zero-PII forensics.
- **L3 — Roster Precedence & Fair Restricted-Admin Enforcement**: Enrolled `knownFamilyAccountBlindIds` strictly override `personalAccountBlindIds`. Restricted accounts (including a `restricted` admin) cannot downgrade synchronously via unauthenticated `app_storage.json` edits and require verified sealed LS identity probes; any violation records an immutable `policy_violation_alerts` entry visible to all members.
- **L4 — Server Challenge-Response (`attestReplyNonce`), `hooksConfigHash` & Monotonic `hookSeq`**: `FamilyHubDO` verifies every `attestReplyNonce` against the issued challenge, validates `hooksConfigHash` against `expected_hooks_hashes_json`, enforces `expected_client_hashes_json` without allowing omitted `clientIntegrity` bypasses, and enforces admin-configured `minClientVersion` via HTTP `426 Upgrade Required` with per-device recovery tracking (`device_version_recovery`).
- **L5 — Server-Side Zero-PII Statistical Forensics (`0006_v7_hardening_forensics.sql`)**: Even against a modified client, the server enforces monotonic `MAX()` bucket high-water marks (`usage_bucket_high_water`, raising `bucket.rollback`), anonymous `K_blind`-salted per-session watermarks (`session_watermarks` -> `session.wipe`), `payload.anomaly` heuristics, `lock.bypassed` post-lock consumption checks, 14-day multi-drop intersection scoring (`forensics_drop_snapshots`), and 30-day solo-active-window `$/1%` peer calibration (`forensics_solo_samples`) to detect proportional under-reporting — all with **0 PII**.
- **L6 — Trusted Client Build Hash Whitelist**: Admins manage `expected_client_hashes_json` in the Web Console to distinguish outdated official builds from modified clients.

### 3.3 Cryptographic, Authentication & Transport Hardening
- **Client-Side Dual-Key Zero-Knowledge Hierarchy & Cross-OS Vault**:
  - The 256-bit `Family Passkey` never leaves the member's machine. Secrets and device `Ed25519` private keys are sealed using OS-native vaults: **Windows CurrentUser DPAPI** (`stdin`-only transfer + CredMan `agy-family-control:vault:<familyId>`), **macOS Keychain** (`security`), or **Linux Secret Service (`secret-tool`) / `0600` encrypted keyfile fallback**. Decrypted `CryptoKey` handles are cached non-extractably in process memory (eliminating per-message DPAPI subprocess freezes).
  - `PBKDF2-HMAC-SHA256` (600,000 iterations) + `HKDF-SHA256` derive domain-separated `K_blind`, `K_e2ee` (`AES-256-GCM` with 96-bit random IVs and strict AAD), and `K_sess`.
  - Only the family owner holds the asymmetric **ECDH P-256 Admin Key (`s1.*` Sealed-Box)** for decrypting multi-device per-account model usage (`owner_sealed_model_usage_v2`).
- **Auth-Gated Key Envelope (`wrappedDataKeyBlob`) & Forward-Secret Epoch Rotation (`0005` + `0006`)**:
  - `wrappedDataKeyBlob` is **never** returned on unauthenticated endpoints (`/api/v1/dashboard/family-info` or `/api/v1/agent/enrollment-key`), eliminating offline `FamilyPasskey` cracking oracles. It is delivered strictly post-authentication (`GET /api/v1/dashboard/summary`, `/api/v1/dashboard/family-keys`, and `POST /api/v1/agent/enroll`).
  - **Epoch Forward Secrecy (`family_key_epochs`, `POST /api/v1/dashboard/keys/rotate-epoch`)**: On member revocation, admins can mint a fresh cryptographic epoch key (wrapping the previous epoch key for retained history while preventing revoked members from decrypting any future ciphertexts).
- **Per-Member ECDH Chat Rooms & Rekey Recovery**:
  - Private chat rooms wrap random AES-256-GCM keys per member (`chat_room_key_wraps`) and expose `POST /api/v1/dashboard/chat/rooms/:roomId/rekey` (`op: "rekey"`) so membership removals or device replacements cleanly distribute the next `key_version` without stranding rooms.
- **Transport Security, CSWSH Defense, Health Probes & Session Revocation**:
  - Worker `fetch()` enforces HTTPS (redirecting/rejecting cleartext HTTP on non-loopback hosts unless explicitly approved for isolated LAN test mode) and emits `Strict-Transport-Security` on both Dashboard and Agent API responses. Unauthenticated `GET /health` and `GET /healthz` return strictly minimal liveness metadata (`ok`, `status`, `version`, `mode`, `serverTimeMs`) with zero family, member, or private state.
  - WebSocket upgrade on `/api/v1/dashboard/ws` enforces **exact `Origin` validation** (defending against Cross-Site WebSocket Hijacking under Cloudflare Access Edge).
  - `FamilyHubDO` tags sockets with `acct:<blindId>`, `policy:`, and expiry, revokes hibernating **Agent WebSockets** immediately upon restrict/pause/expire, and excludes `dashboard:` WebSockets from `pluginInstalled` liveness status.
  - `families` enforces a database-level singleton guard (`idx_families_singleton`); Member PIN lockout counters increment atomically in SQL (`pin_lockouts`) to prevent TOCTOU races; `POST /api/v1/dashboard/member-pin` logs to `admin_audit_events` and revokes active sessions.
- **Strict CSP, Zero-`innerHTML` & CSV DDE Neutralization**:
  - The Web Console maintains **0 `innerHTML` / `eval`** calls under `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'`. CSV exports neutralize leading `=`, `+`, `-`, `@`, `\t`, and `\r` formula-injection prefixes.
  - The MCP App single-file bundle embeds a defense-in-depth `<meta http-equiv="Content-Security-Policy">` header alongside empty host CSP domains.
- **SSRF-Guarded Zero-PII Webhooks (6 Channels)**:
  - Supports `generic`, `telegram`, `feishu`, `dingtalk`, `wecom`, and `discord` with HTTPS-only URLs, strict IPv4/IPv6 SSRF blocking (including NAT64 `64:ff9b::`, 6to4 `2002::`, loopback, RFC1918, metadata, and self-host targets), masked webhook URLs/tokens in list APIs, explicit `AbortSignal.timeout`, JSON response error-code verification, and an 8 KiB response read cap.
- **LLM Data Isolation & Complete Self-Erase (`0001`–`0008`)**:
  - Model-visible MCP tools strip local account aliases/emails and approved LAN HTTP origins completely so remote LLMs never receive local account profiles or private network endpoints. App-only `ui_explain_usage_change` runs strict zero-PII key scrubbing before returning breakdown cards.
  - `DELETE /api/v1/agent/self-erase` atomically purges device/member contributions across all `0001`–`0008` D1/SQLite tables (including `device_refresh_jobs`) and `FamilyHubDO` live state; local vault keys are preserved if remote erasure fails unless explicitly forced (`forceLocalOnly`).

---

## 4. Supply Chain Integrity & SLSA Build Provenance

1. **Automated Reproducible CI Releases**: Official release bundles (`agy-family-control-win-x64.zip`), standalone installers (`install-from-release.ps1`, `install.sh`), and `SHA256SUMS.txt` are built and signed inside public GitHub Actions runners from tagged commits after passing both Windows (`windows-latest`) and cross-OS (`ubuntu-latest`, `macos-latest`) verification matrices plus `pnpm version:check` and `pnpm check:oss`.
2. **Strict SHA-256 Checksums & SLSA Attestations**: Every release publishes `SHA256SUMS.txt` covering the zip archive AND standalone installer scripts alongside cryptographic **GitHub Artifact Attestations** (`actions/attest-build-provenance`, SLSA Build Level 2+). Both `install-from-release.ps1` and `install.sh` verify SHA-256 digests strictly before extracting and defend against path traversal.
3. **Manual Verification**: Before installing a downloaded archive or installer script, verify both its SLSA provenance and SHA-256 hash:

   ```powershell
   gh attestation verify agy-family-control-win-x64.zip --owner Cunningham520
   Get-FileHash -Algorithm SHA256 .\agy-family-control-win-x64.zip, .\install-from-release.ps1
   ```
