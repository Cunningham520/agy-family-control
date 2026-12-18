# Contributing to `agy-family-control`

Thank you for helping improve `agy-family-control`! This guide explains the workspace architecture, local verification commands, and non-negotiable privacy/compliance boundaries.

---

Review the [maintenance map](./AI-MAINTENANCE.md) and [issue history](./docs/07-问题记录与排查.md) before changing behavior or guides.

## 1. Prerequisites

- **Node.js `>= 22.5.0`** (Node 24 LTS recommended — uses built-in `node:sqlite` and WebCrypto with zero native C++ addons)
- **pnpm `>= 10`** (CI pins `12.4.1`)
- **Git** (optional for end-users, required for contributors)
- Supported OS: **Windows 10/11**, **macOS**, and **Linux**

---

## 2. Workspace Layout

| Package / Directory | Purpose |
| :--- | :--- |
| `packages/core` | Core TypeScript runtime, local LS Connect RPC client, multi-surface SQLite/JSONL scanner, PBKDF2/HKDF/AES-GCM/ECDH E2EE crypto, cross-OS secret vault, 6-tier quota engine, and Health Doctor. |
| `packages/hooks` | 6-event Antigravity lifecycle hooks (`hook-runner.mjs`, `sync-detached.mjs`) plus 0-token `/fc` chat command interception. |
| `packages/mcp-app` | Local stdio MCP server (`fc` with model-visible and app-private tools) and single-file zero-CDN MCP App (`dist/mcp-app/app.html`). |
| `packages/cf-hub` | Self-hosted Cloudflare Workers + SQLite Durable Object (`FamilyHubDO`) + D1 migrations (`0001`–`0008`) + zero-`innerHTML` Web Console. |
| `packages/server-node` | Self-hosted Node 22 `node:sqlite` + Docker hub runtime (no Cloudflare account required). |
| `packages/cli` | Zero-dependency Node 22 ESM unified cross-OS CLI (`agy-family-control`). |
| `sidecars/monitor` | Lightweight auxiliary pane sidecar, native cross-OS notifications (WinRT/WinForms, `osascript`, `notify-send`), and optional hardened passive-CDP Composer HUD. |
| `scripts/` | Cross-OS installers (`install.ps1`, `uninstall.ps1`, `scripts/install.sh`, `scripts/install-from-release.ps1`), Cloudflare & D1 ops (`setup-cloudflare.ps1`, `backup-d1.ps1`, `verify-backup.mjs`), version sync (`sync-version.mjs`), integrity manifest generator, and the 6-rule OSS cleanliness gate (`check-oss-clean.mjs`). |

---

## 3. Local Development & Required Checks

Before opening a pull request, run the full local quality gate:

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm version:check
pnpm test
pnpm check:oss
```

Key notes:
- **Version Sync**: Never bump versions manually in a single file. Run `pnpm version:sync` (or `node ./scripts/sync-version.mjs --sync <x.y.z>`) and verify with `pnpm version:check`.
- **Integrity Manifest**: `pnpm build` automatically regenerates `integrity-manifest.json` (`clientBuildHash` + per-file SHA-256). Always commit regenerated artifacts only if required by release policy; keep `dist/` and `integrity-manifest.json` consistent.
- **Strict Plugin Schema**: `plugin.json` MUST pass `agy plugin validate . --strict` with **0 errors and 0 warnings**. Never add non-standard top-level keys to `plugin.json`.
- **OSS Cleanliness Gate**: `pnpm check:oss` enforces zero developer user paths, zero non-example emails (`@example.com` / `@example.org` only), zero private domains, zero secret/token literals, and zero non-zero `database_id` / `CF_ACCESS_AUD` values in public files.

---

## 4. Non-Negotiable Security & Compliance Invariants

Pull requests that violate any of the following will not be accepted:

1. **Zero OAuth / Cookie Exfiltration**: Never export, proxy, transmit over any network, write plaintext to disk, or cloud-host Google OAuth tokens, refresh tokens, or browser cookies. Local account switching must stay strictly inside native OS keyrings with process-drained swaps.
2. **Zero PII in Cloud Storage or Webhooks**: D1/SQLite hub tables and external webhook payloads must NEVER store or emit plaintext emails, plaintext masked emails, IP addresses, geolocation, prompts, code snippets, or local file paths.
3. **Zero DOM XSS Sinks in Web Console & HUD**: `packages/cf-hub/src/web-assets.ts` and `sidecars/monitor/composer-hud-client.js` must maintain **0 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval`** calls and 100% `zh-CN` / `en` i18n key parity.
4. **Zero Internal Antigravity SQLite Writes**: Only read Antigravity `conversations/*.db` via read-only/snapshot paths; never mutate Antigravity's internal databases.
5. **No Silent Model Auto-Downgrades or Remote Session Killing**: Guardrails warn, escalate (`force_ask`), or pause cleanly at turn boundaries — never silently swap models or terminate another member's active run.
6. **Zero `systemMessage.metadata` in Hooks**: Keep hook `systemMessage` payloads free of `metadata` objects to avoid Antigravity protobuf map-walker panics.

---

## 5. Submitting Changes

1. Fork the repository and create a focused branch (`feat/...` or `fix/...`).
2. Add or update unit tests covering your changes (`node:test`).
3. Update `CHANGELOG.md` under the appropriate section when adding user-visible changes.
4. Ensure all CI checks (`windows-verify` and `cross-os-verify` on `ubuntu-latest` & `macos-latest`) pass cleanly.

For security issues, please **do not** open a public issue — follow private disclosure in [SECURITY.md](./SECURITY.md).
