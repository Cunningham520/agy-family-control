# Third-Party Notices

`agy-family-control` is licensed under the [MIT License](./LICENSE). This document provides attribution and license notices for upstream open-source designs, algorithmic references, and runtime dependencies incorporated or adapted in this repository.

---

## 1. Algorithmic & Architectural Attributions (MIT License)

### 1.1 CC Switch (`farion1231/cc-switch`)
- **Upstream Reference Commit**: `51fce968bca807aeee93be9420c651afb582c2c8`
- **License**: MIT License
- **Scope of Adaptation**: Read-only local session discovery principles and non-intrusive Protobuf wire-type field extraction concepts for local token accounting, cleanly re-implemented from scratch in TypeScript / Node.js ESM (`packages/core`) without Tauri, proxy, or UI components.

```text
MIT License
Copyright (c) CC Switch Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.
```

---

### 1.2 `agy-family-monitor` (v0.4.0 Baseline)
- **License**: MIT License
- **Scope of Adaptation**: Domain-separated big-endian length-prefixed `HMAC-SHA256` idempotent event identifier construction (`agy-event-v2\0 || u64be(len) || id || u64be(step)`) and exact integer micro-dollar (`BigInt`) token pricing concepts, redesigned in TypeScript with four-layer zero-knowledge client-side key derivation and `AES-256-GCM` E2EE.

```text
MIT License
Copyright (c) agy-family-monitor Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.
```

---

### 1.3 `agy-powertools` (v2.20.0–v2.20.8 Pure Algorithmic Patterns & Local Interop)
- **License**: MIT License
- **Scope of Adaptation**: Pure mathematical and file-safety design concepts—specifically `hasRemoteGap` remote peer consumption isolation, `likelyReset` immutable pre-reset quota snapshot handling, `weeklyPaceSummary` 7-day linear burn pace calculation, `canRecordQuota` account-transition guard semantics, Windows SQLite `immutable=1` / `%TEMP%` read-only WAL snapshot isolation, Windows non-ASCII filesystem retry primitives, and optional one-way local snapshot interop—re-implemented natively in TypeScript (`packages/core`). `packages/core` uses zero CDP remote-debugging or `.lnk` shortcut modification (the strictly optional Composer HUD in `sidecars/monitor` uses a hardened passive loopback CDP observer disclosed in `SECURITY.md` and `PRIVACY.md`).

```text
MIT License
Copyright (c) agy-powertools Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.
```

---

## 2. Direct Open-Source Dependencies

| Package | License | Usage |
| :--- | :--- | :--- |
| `zod` | MIT | Strict closed-schema (`z.strictObject`) outbound & inbound payload validation |
| `@modelcontextprotocol/sdk` | MIT | Local stdio MCP Server protocol implementation (`packages/mcp-app`) |
| `@modelcontextprotocol/ext-apps` | MIT | Native host-themed MCP App embedded UI bridge (`packages/mcp-app`) |
| `esbuild` | MIT | Build-time single-file ESM bundling for `<20ms` lifecycle hook startup |
| `typescript` | Apache-2.0 | Build-time strict static type checking |
| `@cloudflare/workers-types` | MIT / BSD-3-Clause | Build-time type definitions for Cloudflare Workers, Durable Objects, and D1 |
| fflate | MIT | Read verified plugin update archives |

### Optional LAN dashboard

The optional browser module uses `@noble/hashes`, `@noble/ciphers` and `@noble/curves` (MIT), bundled locally by esbuild (MIT). The generated script includes the license notices from all three Noble packages. Versions and integrity hashes are pinned in [the optional lockfile](./packages/server-node/lan-http/package-lock.json).

### fflate

MIT License

Copyright (c) 2023 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.