# Security Policy

## 1. Supported Versions & Platform Scope

`agy-family-control` is a **Windows-native** Antigravity plugin targeting **Windows 10 (21H2+) and Windows 11 (x64)** running **Node.js 22.5+** and **Antigravity 2.38+**, paired with an optional self-hosted Cloudflare Workers + SQLite Durable Objects + D1 backend.

| Version | Supported | Security Updates |
| :--- | :---: | :--- |
| `0.4.x` | Yes | Active |
| `0.3.x` | No | Upgrade to `0.4.x` (includes `B-01`–`B-04` security hardening) |
| `< 0.3.0` | No | Unsupported |

---

## 2. Reporting a Vulnerability (Private Disclosure Only)

Please **DO NOT** report security vulnerabilities through public GitHub Issues, Pull Requests, or Discussions.

1. Use **GitHub Private Vulnerability Reporting (Security Advisories)** in this repository (`Security` tab -> `Report a vulnerability`) to open an encrypted private advisory directly with the maintainers.
2. **Never attach real secrets or personal artifacts** in any report:
   - Redact or replace real domain names with `agy.example.com` / `agy-api.example.com` and emails with `user@example.com`.
   - Never upload real `transcript.jsonl` logs, `conversations/*.db` files, Windows Credential Manager / DPAPI blobs, `Family Passkey` or `Owner Admin Key` strings, `DASHBOARD_ADMIN_TOKEN`, Telegram Bot tokens, enrollment codes, or OAuth tokens.
3. Expected response timeline:
   - **Acknowledgement**: within 72 hours of submission.
   - **Triage & reproduction assessment**: within 7 calendar days.
   - **Coordinated fix & advisory publication**: within 30 days for high/critical findings.

---

## 3. Threat Model & Trust Boundaries

### 3.1 User-Space Cooperative Guardrail & Honest Passive-CDP Disclosure
- **100% Native Zero-CDP Core Plugin**: The core plugin (`MCP App`, `Monitor Sidecar`, `6 Lifecycle Hooks`, and `local LS Connect RPC`) runs strictly under the interactive logged-in Windows user account (`LeastPrivilege`). It installs zero `NT AUTHORITY\SYSTEM` background services, zero Windows Filtering Platform (WFP) network filter drivers, zero `.lnk` shortcut patches, zero V8 debuggers, zero TLS interception certificates, and never reads or handles Google OAuth tokens or browser cookies.
- **Optional Passive Loopback CDP Enhancement (`sidecars/monitor/composer-hud-bridge.mjs`)**: The inline Composer HUD overlay is strictly an optional UI enhancement layer. When enabled and an already-open local loopback `DevToolsActivePort` is detected, it passively attaches solely to inject the local HUD overlay widget—never modifying `.lnk` shortcuts, never attaching V8 debuggers, and never accessing credentials or cookies. Live `isAttached` status is exposed in the Sidecar and Health Doctor, with an explicit disable toggle. Every core capability (quota monitoring, guardrails, voting, chat, ledger, switch preflight, webhooks, privacy audit) works 100% natively without it.
- **Voluntary Budget Enforcement + Server Reconciliation**: Local hooks follow Antigravity's Fail-Open (`exit 0`) architecture to prevent IDE lockups, while enforcing `ZERO_CREDIT_BURN_HARD_LOCK` and `RESTRICTED_ZERO_QUOTA_ACCOUNT` across all `invocationNum >= 0` (`B-14c`). Intentional bypass by an unenrolled device on a shared family pool is detected non-intrusively via server-side reconciliation (`Shadow Drain Detection` with a 10-minute / 2-round delayed-upload grace period).

### 3.2 v0.4.0 Cryptographic, Authentication & Authorization Hardening (`B-01`–`B-04`)
- **Client-Side Dual-Key Zero-Knowledge Hierarchy**:
  - The 256-bit `Family Passkey` never leaves the member's machine. On Windows, derived secrets and device `Ed25519` private keys are sealed via **CurrentUser DPAPI** (`CryptProtectData` with `CRYPTPROTECT_UI_FORBIDDEN` and application entropy `"agy-fc-dpapi-v1:" + familyId`) inside Win32 Credential Manager (`agy-family-control:vault:<familyId>`). Secrets are transferred to the DPAPI helper strictly over `stdin` (never via environment variables / PEB), and decrypted `CryptoKey` handles are cached non-extractably in process memory.
  - `PBKDF2-HMAC-SHA256` (600,000 iterations) + `HKDF-SHA256` derive independent keys for identity blinding (`K_blind`), payload encryption (`K_e2ee` using `AES-256-GCM` with fresh 96-bit random IVs and strict AAD binding), and device session pseudonymization (`K_sess`).
  - Only the family owner holds the asymmetric **ECDH P-256 Admin Key (`s1.*` Sealed-Box)** used to locally decrypt multi-device per-account model usage summaries (`owner_sealed_model_usage_v2`).
- **Per-Member ECDH Room Keys & Filtered WebSockets (`B-02`, `B-03`)**:
  - Private E2EE chat rooms generate random per-room AES-256-GCM keys wrapped individually per member via ECDH (`chat_room_key_wraps`).
  - Adding/removing room members is strictly restricted to family admins or the room creator (regular members may only remove themselves). Removing a member rotates `key_version`.
  - `FamilyHubDO` WebSockets tag every connection with `acct:<blindId>` and `policy:<authorized|restricted>` and enforce RFC 6455 subprotocol negotiation (`agy-fc-ws-v1` / `agy-fc-dash-v2`). Room messages broadcast strictly to room members; voting and slot-queue frames broadcast strictly to authorized/admin connections.
- **Device↔Seat Principal Binding & Replay Defense (`B-01`, `B-04`)**:
  - Enrolled devices authenticate via asymmetric `Ed25519` signatures over a 7-line canonical string binding HTTP method, path, `X-Agy-Device-Id`, `X-Agy-Timestamp` (`±60s` window with automatic `401 clock_skew` calibration), `X-Agy-Nonce` (`120s` TTL deduplication in `FamilyHubDO` enforced on all Agent POST write routes), and `SHA-256` body digest.
  - `device_bound_accounts` enforces server-side binding between each enrolled `deviceId` and its authorized `accountBlindId` (`403 device_account_mismatch` on cross-seat impersonation). Active leases verify original `deviceId` ownership (`403 lease_ownership_conflict`), `resetAtMs` is bounded to `<= now + 8d`, and chat `sentAtMs` drift is bounded to `±60s`.
- **Dashboard Authentication, PIN Lockout & Edge Rate Limiting (`B-04`, `B-46`)**:
  - Supports two deployment modes: **(A) Lightweight** (Dual-Key E2EE + high-entropy `DASHBOARD_ADMIN_TOKEN`) and **(B) Enterprise Dual-Layer Zero Trust** (`REQUIRE_CLOUDFLARE_ACCESS_EDGE=true`, enforcing mandatory Cloudflare Access Edge OIDC/OTP + in-Worker RS256 `Cf-Access-Jwt-Assertion` validation).
  - Six-digit Member PIN verification uses **`PBKDF2-HMAC-SHA256` (100,000 iterations)** with per-`(familyId, accountBlindId)` brute-force lockout (`pin_lockouts`: 5 consecutive failures trigger a 15-minute `429 pin_locked` cooldown).
  - Three Cloudflare Rate Limiters (`AGENT_RATE_LIMITER` keyed per `dev:<id>`, `ENROLL_RATE_LIMITER`, and `RL_DASHBOARD`) protect both subdomains alongside physical `Host` header isolation, same-origin CSRF checks, `workers_dev: false`, `preview_urls: false`, `default-src 'none'` CSP, and `timingSafeEqual` comparisons.
- **SSRF-Guarded Zero-PII External Webhooks**:
  - External notifications are strictly limited to **Generic Webhook (`generic`)** and **Telegram Bot (`telegram`)**.
  - Destination URLs must use `https://` and pass strict SSRF filtering rejecting loopback, RFC 1918 private networks, link-local, carrier-grade NAT, cloud metadata endpoints, and IPv6 private/literal addresses, with per-event cooldown deduplication and zero-PII payloads.
- **LLM Data Isolation & Complete Self-Erase (`B-19`, `B-28`)**:
  - Model-visible MCP tools strip local account aliases/emails completely so remote LLMs never see local account profiles.
  - `DELETE /api/v1/agent/self-erase` atomically purges device contributions across all `0001`–`0003` D1 tables and `FamilyHubDO` state; local vault keys are preserved if remote erasure fails unless explicitly forced (`forceLocalOnly`).

---

## 4. Supply Chain Integrity & SLSA Build Provenance

To protect users against tampered release archives without intrusive system drivers:

1. **Automated Reproducible CI Releases**: Official Windows release archives (`agy-family-control-win-x64.zip`) are built exclusively inside public GitHub Actions runners from tagged commits—never uploaded from a maintainer's workstation.
2. **Strict SHA-256 Checksums & SLSA Attestations**: Every release publishes `SHA256SUMS.txt` alongside cryptographic **GitHub Artifact Attestations** (`actions/attest-build-provenance`, SLSA Build Level 2+). `scripts/install-from-release.ps1` verifies the SHA-256 digest before extracting and protects against Zip Slip path traversal.
3. **Manual Verification**: Before installing a downloaded archive, verify both its SLSA provenance and SHA-256 hash:

   ```powershell
   gh attestation verify agy-family-control-win-x64.zip --owner Cunningham520
   Get-FileHash -Algorithm SHA256 .\agy-family-control-win-x64.zip
   ```
