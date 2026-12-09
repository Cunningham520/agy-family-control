# Security Policy

## 1. Supported Versions & Platform Scope

`agy-family-control` targets **Windows 10 (21H2+) and Windows 11 (x64)** running **Node.js 22.5+** and **Antigravity 2.38+**, paired with an optional self-hosted Cloudflare Workers + Durable Objects + D1 backend.

| Version | Supported | Security Updates |
| :--- | :---: | :--- |
| `0.1.x` | Yes | Active |
| `< 0.1.0` | No | Unsupported pre-release drafts |

---

## 2. Reporting a Vulnerability (Private Disclosure Only)

Please **DO NOT** report security vulnerabilities through public GitHub Issues, Pull Requests, or Discussions.

1. Use **GitHub Private Vulnerability Reporting (Security Advisories)** in this repository (`Security` tab -> `Report a vulnerability`) to open an encrypted private advisory directly with the maintainers.
2. **Never attach real secrets or personal artifacts** in any report:
   - Redact or replace real domain names with `agy.example.com` / `agy-api.example.com` and emails with `user@example.com`.
   - Never upload real `transcript.jsonl` logs, `conversations/*.db` files, Windows Credential Manager / DPAPI blobs, `Family Passkey` strings, enrollment codes, or OAuth tokens.
3. Expected response timeline:
   - **Acknowledgement**: within 72 hours of submission.
   - **Triage & reproduction assessment**: within 7 calendar days.
   - **Coordinated fix & advisory publication**: within 30 days for high/critical findings.

---

## 3. Threat Model & Trust Boundaries

### 3.1 User-Space Cooperative Guardrail (Not Kernel DRM / Bossware)
- **Least-Privilege Execution**: The Windows client runs strictly under the interactive logged-in Windows user account (`LeastPrivilege`). It installs zero `NT AUTHORITY\SYSTEM` background services, zero Windows Filtering Platform (WFP) network filter drivers, zero `.lnk` shortcut patches, zero Chromium CDP debug hooks, and zero TLS interception certificates.
- **Voluntary Budget Enforcement + Server Reconciliation**: Local `PreInvocation` and `PreToolUse` hooks follow Antigravity's Fail-Open (`exit 0`) architecture to prevent IDE lockups. They protect mutually trusted family members and consenting small teams from accidental quota exhaustion, `/swarm` fan-out collisions, and unintended paid AI Credits deductions. Intentional local bypass by an unenrolled or tampered device on a shared account is detected non-intrusively via server-side pool drop reconciliation (`Shadow Drain Detection`).

### 3.2 Cryptographic & Authentication Controls
- **Client-Side Zero-Knowledge Key Hierarchy**: The 256-bit `Family Passkey` never leaves the member's machine. On Windows, derived master secrets and device `Ed25519` private keys are sealed via **CurrentUser DPAPI** (`CryptProtectData` with `CRYPTPROTECT_UI_FORBIDDEN` and application entropy `"agy-fc-dpapi-v1:" + familyId`) inside Win32 Credential Manager (`agy-family-control:vault:<familyId>`).
- **Domain-Separated Subkeys & Authenticated Encryption**: `PBKDF2-HMAC-SHA256` (600,000 iterations) + `HKDF-SHA256` derive independent 256-bit keys for identity blinding (`K_blind`), payload encryption (`K_e2ee` using `AES-256-GCM` with fresh 96-bit random IVs and 6-category strict AAD binding), and device session pseudonymization (`K_sess`).
- **Zero-Shared-Secret Request Signing & Replay Defense**: Enrolled devices authenticate using asymmetric `Ed25519` signatures over a 7-line canonical request string binding HTTP method, path, `X-Agy-Device-Id`, `X-Agy-Timestamp` (`±60s` skew window), `X-Agy-Nonce` (`120s` TTL deduplication in `FamilyHubDO`), and `SHA-256` body digest. All client HTTP requests enforce `https://` (except `127.0.0.1` in local tests) and `redirect: "error"`.
- **Dual-Layer Dashboard Zero Trust**: The self-hosted web dashboard (`agy.example.com`) requires Cloudflare Access at the edge plus in-Worker RS256 `Cf-Access-Jwt-Assertion` signature/audience verification, `Host` header physical route isolation from `agy-api.example.com`, same-origin `Origin` checks on state-changing requests, `workers_dev: false`, `preview_urls: false`, and constant-time digest comparisons (`timingSafeEqual`).

---

## 4. Supply Chain Integrity & SLSA Build Provenance

To protect users against tampered release archives without requiring intrusive system-level drivers:

1. **Automated Reproducible CI Releases**: Official release bundles are built exclusively inside public GitHub Actions runners from tagged commits—never uploaded from a maintainer's local workstation.
2. **Checksums & GitHub Artifact Attestations (SLSA)**: Every release publishes `SHA256SUMS.txt` alongside cryptographic **GitHub Artifact Attestations** (`actions/attest-build-provenance`, SLSA Build Level 2+).
3. **Consumer Verification**: Before running `install.ps1` from a downloaded release archive, verify its provenance using the GitHub CLI:

   ```powershell
   gh attestation verify agy-family-control-win-x64.zip --owner <github-org-or-owner>
   Get-FileHash -Algorithm SHA256 .\agy-family-control-win-x64.zip
   ```
