/**
 * Externalized zero-inline Web SPA assets served from `DASHBOARD_HOST`:
 *   - `/` -> `DASHBOARD_HTML` (byte-identical to `packages/cf-hub/web/index.html`)
 *   - `/app.css` -> `DASHBOARD_CSS`
 *   - `/app.js` -> `DASHBOARD_JS`
 *
 * Compatible with strict locked-down CSP without `'unsafe-inline'`:
 *   `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'`
 */

export const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>Family Quota &amp; Guardrail Hub · Zero-Knowledge Console</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230b1220'/%3E%3Ccircle cx='32' cy='32' r='20' fill='none' stroke='%2338bdf8' stroke-width='5' stroke-dasharray='96 32'/%3E%3Ccircle cx='32' cy='32' r='11' fill='none' stroke='%2334d399' stroke-width='5' stroke-dasharray='52 18'/%3E%3C/svg%3E" />
  <link rel="stylesheet" href="/app.css" />
  <script type="module" src="/app.js"></script>
</head>
<body>
  <header class="topbar">
    <div class="topbar__brand">
      <svg class="brand-glyph" viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
        <rect x="2" y="2" width="32" height="32" rx="9" fill="none" stroke="currentColor" stroke-width="2" />
        <circle cx="18" cy="18" r="10" fill="none" stroke="#38bdf8" stroke-width="2.75" stroke-dasharray="47 16" />
        <circle cx="18" cy="18" r="5" fill="#34d399" />
      </svg>
      <div>
        <h1 class="topbar__title">agy-family-control</h1>
        <p class="topbar__subtitle">Zero-Knowledge Family &amp; Small-Team Quota Hub</p>
      </div>
    </div>
    <div class="topbar__actions">
      <span id="mode-badge" class="pill pill--muted">Connecting…</span>
      <span id="vault-badge" class="pill pill--warn">Vault Locked (Ciphertext View)</span>
      <button id="btn-clear-admin-token" type="button" class="btn btn--ghost is-hidden">Sign Out Token</button>
      <button id="btn-toggle-demo" type="button" class="btn btn--ghost">Demo Preview</button>
      <button id="btn-toggle-theme" type="button" class="btn btn--ghost" aria-label="Toggle color theme">Theme</button>
      <button id="btn-refresh" type="button" class="btn btn--secondary">Refresh</button>
    </div>
  </header>

  <main class="shell">
    <section id="status-banner" class="banner is-hidden" role="status" aria-live="polite"></section>

    <!-- Self-Hosted Admin Access Token Unlock Card (sessionStorage-only, zero cookies/URL query) -->
    <section id="admin-auth-card" class="card card--accent is-hidden" aria-labelledby="admin-auth-heading">
      <div class="card__header">
        <div>
          <h2 id="admin-auth-heading" class="card__title">Admin Access Token Unlock (Dual-Mode Zero-Trust)</h2>
          <p class="card__desc">Cloudflare Access edge JWT was not detected on this request. Enter your self-hosted <code>DASHBOARD_ADMIN_TOKEN</code> (kept strictly in tab <code>sessionStorage</code>, never in cookies or URL query) or explore the offline interactive demo.</p>
        </div>
        <button id="btn-auth-open-demo" type="button" class="btn btn--secondary">Open Offline Demo (?demo=1)</button>
      </div>
      <form id="form-admin-token" class="keyring-form" autocomplete="off">
        <label class="field field--grow">
          <span class="field__label">Dashboard Admin Token (<code>X-Agy-Admin-Token</code>)</span>
          <input id="input-admin-token" type="password" class="input input--mono" placeholder="Paste high-entropy DASHBOARD_ADMIN_TOKEN…" autocomplete="off" spellcheck="false" />
        </label>
        <div class="keyring-form__btns">
          <button id="btn-toggle-admin-token-vis" type="button" class="btn btn--ghost">Show</button>
          <button type="submit" class="btn btn--primary">Unlock Dashboard</button>
        </div>
      </form>
    </section>

    <section id="drift-banner" class="banner banner--warn is-hidden" role="alert">
      <strong>Unattributed Shared-Pool Drift Notice:</strong>
      <span>Official shared-pool remaining fraction dropped across 2+ consecutive 5-minute windows with &lt;25% attributed device usage. Verify whether a family member added a new computer without enrolling the plugin or whether upstream settlement was delayed.</span>
    </section>

    <!-- Zero-Knowledge E2EE Keyring Bar (Memory-Only WebCrypto) -->
    <section class="card keyring-card" aria-labelledby="keyring-heading">
      <div class="card__header">
        <div>
          <h2 id="keyring-heading" class="card__title">Local WebCrypto E2EE Keyring (RAM-Only · Never Transmitted)</h2>
          <p class="card__desc">PBKDF2-HMAC-SHA256 (600,000 iter) → HKDF-SHA256 → AES-256-GCM with 6-category AAD binding. Your Family Passkey never leaves browser memory.</p>
        </div>
        <div class="btn-row">
          <button id="btn-generate-passkey" type="button" class="btn btn--ghost">Generate New 256-bit Passkey</button>
          <button id="btn-lock-vault" type="button" class="btn btn--ghost is-hidden">Lock &amp; Zeroize RAM</button>
        </div>
      </div>
      <form id="form-unlock-vault" class="keyring-form" autocomplete="off">
        <label class="field">
          <span class="field__label">Family ID</span>
          <input id="input-family-id" type="text" class="input input--mono" placeholder="00000000-0000-0000-0000-000000000000" spellcheck="false" />
        </label>
        <label class="field field--grow">
          <span class="field__label">Family Passkey</span>
          <input id="input-passkey" type="password" class="input input--mono" placeholder="agy-fam-v1-…" autocomplete="off" spellcheck="false" />
        </label>
        <div class="keyring-form__btns">
          <button id="btn-toggle-passkey-vis" type="button" class="btn btn--ghost">Show</button>
          <button id="btn-unlock-vault" type="submit" class="btn btn--primary">Derive Keys &amp; Decrypt</button>
        </div>
      </form>
    </section>

    <!-- Initial First-Run Admin Bootstrap Card -->
    <section id="bootstrap-card" class="card card--accent is-hidden" aria-labelledby="bootstrap-heading">
      <div class="card__header">
        <div>
          <h2 id="bootstrap-heading" class="card__title">First-Run Self-Hosted Hub Initialization</h2>
          <p class="card__desc">No family group exists in D1 yet. Initialize your zero-knowledge family group using your locally derived blind ID.</p>
        </div>
      </div>
      <form id="form-bootstrap" class="grid-form">
        <label class="field">
          <span class="field__label">Your Antigravity Account Email (hashed locally with K_blind, never sent)</span>
          <input id="boot-admin-email" type="email" class="input" placeholder="admin@example.com" required />
        </label>
        <label class="field">
          <span class="field__label">Admin Display Nickname (E2EE encrypted locally)</span>
          <input id="boot-admin-nickname" type="text" class="input" placeholder="Admin (Lead)" maxlength="48" required />
        </label>
        <label class="field">
          <span class="field__label">Privacy Mode</span>
          <select id="boot-privacy-mode" class="input">
            <option value="e2ee_strict">E2EE Strict (Recommended · Encrypted model &amp; member metadata)</option>
            <option value="pseudonymous_standard">Pseudonymous Standard (Small-team aggregate model reporting)</option>
          </select>
        </label>
        <div class="field field--end">
          <button type="submit" class="btn btn--primary">Bootstrap Family Hub</button>
        </div>
      </form>
    </section>

    <!-- Multi-Bucket Live Gauges + Active Cooperative Leases -->
    <section class="grid-two">
      <article class="card" aria-labelledby="buckets-heading">
        <div class="card__header">
          <div>
            <h2 id="buckets-heading" class="card__title">Shared Pool Multi-Bucket Telemetry</h2>
            <p class="card__desc">Dynamic 5h &amp; 7d bucket remaining fractions, elastic freeze status (&lt;20%), and today's pre-aggregated usage.</p>
          </div>
          <span id="policy-rev-pill" class="pill pill--muted">Policy rev #1</span>
        </div>
        <div id="bucket-gauges" class="gauge-grid"></div>
      </article>

      <article class="card" aria-labelledby="leases-heading">
        <div class="card__header">
          <div>
            <h2 id="leases-heading" class="card__title">180s Cooperative Swarm &amp; Goal Leases</h2>
            <p class="card__desc">Self-healing anti-collision leases. Account IDs and start times are omitted by protocol to preserve intra-family privacy.</p>
          </div>
          <span id="leases-count-pill" class="pill pill--ok">0 Active</span>
        </div>
        <div id="leases-list" class="stack-list"></div>

        <div class="divider"></div>
        <div class="enroll-box">
          <div>
            <h3 class="subhead">15-Minute One-Time Device Enrollment Code</h3>
            <p class="muted-small">Server stores SHA-256 only. Device binds via Ed25519 SPKI public key with zero shared secrets.</p>
          </div>
          <button id="btn-issue-enroll" type="button" class="btn btn--primary">Generate 15m Code</button>
        </div>
        <div id="enroll-output" class="code-callout is-hidden">
          <code id="enroll-code-text" class="mono-code"></code>
          <div class="code-callout__meta">
            <span id="enroll-expiry-text"></span>
            <button id="btn-copy-enroll" type="button" class="btn btn--ghost btn--sm">Copy Code</button>
          </div>
        </div>
      </article>
    </section>

    <!-- Temporary Quota Override Grants (1-Click Approval -> <100ms WebSocket Unblock) -->
    <section class="card" aria-labelledby="grants-heading">
      <div class="card__header">
        <div>
          <h2 id="grants-heading" class="card__title">Window-Scoped Temporary Quota Grants</h2>
          <p class="card__desc">Grants apply strictly to a single official <code>windowResetAtMs</code> cycle and push <code>POLICY_UPDATED</code> over hibernated WebSockets immediately.</p>
        </div>
        <button id="btn-open-grant-form" type="button" class="btn btn--secondary">+ New Grant Request</button>
      </div>

      <form id="form-request-grant" class="grid-form subpanel is-hidden">
        <label class="field">
          <span class="field__label">Member Blind ID (64-hex)</span>
          <input id="grant-blind-id" type="text" class="input input--mono" placeholder="Select or paste 64-hex blind ID" required />
        </label>
        <label class="field">
          <span class="field__label">Bucket ID</span>
          <input id="grant-bucket-id" type="text" class="input input--mono" value="3p-5h" required />
        </label>
        <label class="field">
          <span class="field__label">Window Reset UTC ms</span>
          <input id="grant-reset-ms" type="number" class="input input--mono" required />
        </label>
        <label class="field">
          <span class="field__label">Extra Quota (%)</span>
          <input id="grant-extra-pct" type="number" min="1" max="100" value="15" class="input" required />
        </label>
        <label class="field field--span2">
          <span class="field__label">Reason Note (E2EE encrypted with grant_note AAD)</span>
          <input id="grant-reason-note" type="text" class="input" placeholder="Finishing release PR verification tests" maxlength="120" />
        </label>
        <div class="field field--end">
          <button type="submit" class="btn btn--primary">Submit Grant</button>
        </div>
      </form>

      <div id="grants-list" class="stack-list"></div>
    </section>

    <!-- "6-Choose-N" Blind Members, Guaranteed Floor + Elastic Pool Policies & Enrolled Devices -->
    <section class="card" aria-labelledby="members-heading">
      <div class="card__header">
        <div>
          <h2 id="members-heading" class="card__title">“6-Choose-N” Blind Member Authorization &amp; Elastic Pool Policies</h2>
          <p class="card__desc">Configure guaranteed floors, shared elastic burst ceilings, and 0-PPM restricted slots without storing a single email address in D1.</p>
        </div>
        <button id="btn-toggle-add-member" type="button" class="btn btn--secondary">+ Authorize / Restrict Slot</button>
      </div>

      <form id="form-add-member" class="grid-form subpanel is-hidden">
        <label class="field">
          <span class="field__label">Member Email (hashed locally in browser via K_blind → 64-hex blind ID)</span>
          <input id="member-email-local" type="email" class="input" placeholder="member@example.com" />
        </label>
        <label class="field">
          <span class="field__label">Or Pre-Computed 64-Hex Blind ID</span>
          <input id="member-blind-id" type="text" class="input input--mono" placeholder="Auto-filled from email when vault unlocked" />
        </label>
        <label class="field">
          <span class="field__label">Nickname (E2EE member_profile AAD)</span>
          <input id="member-nickname" type="text" class="input" placeholder="Member Nickname" maxlength="48" />
        </label>
        <label class="field">
          <span class="field__label">Access Policy</span>
          <select id="member-access-policy" class="input">
            <option value="authorized">Authorized (Guaranteed Floor + Elastic Burst)</option>
            <option value="restricted">Restricted (0 PPM · PreInvocation 0-Token Block)</option>
          </select>
        </label>
        <label class="field">
          <span class="field__label">Role</span>
          <select id="member-role" class="input">
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label class="field">
          <span class="field__label">Allocated Floor (%) / Burst Max (%) for 3p-5h</span>
          <div class="inline-pair">
            <input id="member-alloc-pct" type="number" min="0" max="100" value="25" class="input" />
            <input id="member-burst-pct" type="number" min="0" max="100" value="50" class="input" />
          </div>
        </label>
        <div class="field field--end">
          <button type="submit" class="btn btn--primary">Save Member &amp; Policy</button>
        </div>
      </form>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Member (E2EE Decrypted / Blind ID)</th>
              <th>Role &amp; Policy</th>
              <th>Bucket Floors &amp; Burst Ceilings</th>
              <th>Today Pre-Aggregated Usage</th>
              <th>Quick Policy Tune</th>
            </tr>
          </thead>
          <tbody id="members-tbody"></tbody>
        </table>
      </div>

      <div class="divider"></div>
      <h3 class="subhead">Enrolled Ed25519 Devices (Zero Hostnames · Zero IPs)</h3>
      <div id="devices-list" class="chip-grid"></div>
    </section>

    <!-- 30-Day Pre-Aggregated Rollup Trends & Decrypted Model Breakdown -->
    <section class="grid-two">
      <article class="card" aria-labelledby="trends-heading">
        <div class="card__header">
          <div>
            <h2 id="trends-heading" class="card__title">30-Day Daily Rollup Trend (<code>usage_rollups_daily</code>)</h2>
            <p class="card__desc">100% read from pre-aggregated daily rollups (&lt;1,000 D1 rows_read budget; 0 full-table event scans).</p>
          </div>
          <span id="trends-total-pill" class="pill pill--muted">$0.00 · 0 steps</span>
        </div>
        <div id="trends-chart-host" class="svg-chart-host"></div>
      </article>

      <article class="card" aria-labelledby="models-heading">
        <div class="card__header">
          <div>
            <h2 id="models-heading" class="card__title">E2EE Model Breakdown &amp; 30-Day Member Share</h2>
            <p class="card__desc">Decrypted locally in browser RAM using <code>rollup_detail</code> AAD binding (<code>account_blind_id:bucket_id | YYYY-MM-DD</code>).</p>
          </div>
        </div>
        <div id="models-breakdown-host" class="stack-list"></div>
      </article>
    </section>
  </main>

  <footer class="footer">
    <span>agy-family-control · Zero-Knowledge Self-Hosted Hub · Strict CSP (<code>default-src 'none'</code>, zero third-party requests)</span>
  </footer>
</body>
</html>
`;

export const DASHBOARD_CSS = `:root,
html[data-theme="dark"] {
  --bg: #070c16;
  --bg-elevated: #0e1626;
  --bg-subpanel: #131e33;
  --border: #1e2d47;
  --border-strong: #2d4268;
  --text: #e6eefc;
  --text-muted: #8ca0c2;
  --accent: #38bdf8;
  --accent-strong: #0284c7;
  --ok: #34d399;
  --ok-bg: rgba(52, 211, 153, 0.14);
  --warn: #fbbf24;
  --warn-bg: rgba(251, 191, 36, 0.14);
  --danger: #f87171;
  --danger-bg: rgba(248, 113, 113, 0.15);
  --shadow: 0 12px 32px rgba(2, 6, 18, 0.45);
}

html[data-theme="light"] {
  --bg: #f4f7fb;
  --bg-elevated: #ffffff;
  --bg-subpanel: #eef3fa;
  --border: #d7e1ef;
  --border-strong: #b6c7df;
  --text: #0f172a;
  --text-muted: #51627d;
  --accent: #0284c7;
  --accent-strong: #0369a1;
  --ok: #059669;
  --ok-bg: rgba(5, 150, 105, 0.12);
  --warn: #b45309;
  --warn-bg: rgba(217, 119, 6, 0.12);
  --danger: #dc2626;
  --danger-bg: rgba(220, 38, 38, 0.12);
  --shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: "Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
}

code,
.mono-code,
.input--mono {
  font-family: "Cascadia Mono", "Consolas", ui-monospace, SFMono-Regular, monospace;
}

.is-hidden {
  display: none !important;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 24px;
  background: var(--bg-elevated);
  border-bottom: 1px solid var(--border);
}

.topbar__brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-glyph {
  color: var(--accent);
  flex-shrink: 0;
}

.topbar__title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.topbar__subtitle {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
}

.topbar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.shell {
  max-width: 1320px;
  margin: 0 auto;
  padding: 20px 24px 36px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.grid-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}

@media (max-width: 980px) {
  .grid-two {
    grid-template-columns: 1fr;
  }
}

.card {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 18px 20px;
  box-shadow: var(--shadow);
}

.card--accent {
  border-color: var(--accent);
}

.card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.card__title {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}

.card__desc {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: var(--text-muted);
}

.subhead {
  margin: 0 0 4px;
  font-size: 13.5px;
  font-weight: 600;
}

.muted-small {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
}

.divider {
  height: 1px;
  background: var(--border);
  margin: 16px 0;
}

.banner {
  padding: 11px 16px;
  border-radius: 10px;
  border: 1px solid var(--border-strong);
  background: var(--bg-subpanel);
  font-size: 13px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.banner--warn {
  border-color: var(--warn);
  background: var(--warn-bg);
}

.banner--ok {
  border-color: var(--ok);
  background: var(--ok-bg);
}

.banner--danger {
  border-color: var(--danger);
  background: var(--danger-bg);
}

.pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid var(--border);
  white-space: nowrap;
}

.pill--ok {
  color: var(--ok);
  background: var(--ok-bg);
  border-color: transparent;
}

.pill--warn {
  color: var(--warn);
  background: var(--warn-bg);
  border-color: transparent;
}

.pill--danger {
  color: var(--danger);
  background: var(--danger-bg);
  border-color: transparent;
}

.pill--muted {
  color: var(--text-muted);
  background: var(--bg-subpanel);
}

.btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn {
  appearance: none;
  border: 1px solid var(--border-strong);
  background: var(--bg-subpanel);
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  padding: 7px 13px;
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.15s ease, opacity 0.15s ease;
}

.btn:hover {
  border-color: var(--accent);
}

.btn--primary {
  background: var(--accent-strong);
  border-color: var(--accent);
  color: #ffffff;
}

.btn--secondary {
  background: var(--bg-subpanel);
  border-color: var(--border-strong);
}

.btn--ghost {
  background: transparent;
  border-color: var(--border);
}

.btn--danger {
  background: var(--danger-bg);
  border-color: var(--danger);
  color: var(--danger);
}

.btn--sm {
  padding: 4px 9px;
  font-size: 11.5px;
}

.keyring-form {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: flex-end;
}

.keyring-form__btns {
  display: flex;
  gap: 8px;
}

.grid-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  align-items: end;
}

.subpanel {
  background: var(--bg-subpanel);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px;
  margin-bottom: 14px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 190px;
}

.field--grow {
  flex: 1 1 280px;
}

.field--span2 {
  grid-column: span 2;
}

@media (max-width: 640px) {
  .field--span2 {
    grid-column: span 1;
  }
}

.field--end {
  display: flex;
  justify-content: flex-end;
}

.field__label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-muted);
}

.input {
  width: 100%;
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid var(--border-strong);
  background: var(--bg);
  color: var(--text);
  font-size: 13px;
}

.input:focus {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.inline-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.gauge-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
  gap: 12px;
}

.gauge-tile {
  background: var(--bg-subpanel);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.gauge-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.gauge-title {
  font-weight: 700;
  font-size: 13.5px;
}

.gauge-sub {
  font-size: 11.5px;
  color: var(--text-muted);
}

.stack-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.list-item {
  background: var(--bg-subpanel);
  border: 1px solid var(--border);
  border-radius: 9px;
  padding: 10px 13px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.list-item__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.enroll-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.code-callout {
  margin-top: 10px;
  padding: 11px 13px;
  border-radius: 9px;
  background: var(--bg);
  border: 1px dashed var(--accent);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.code-callout__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-muted);
}

.mono-code {
  font-size: 12.5px;
  word-break: break-all;
  color: var(--accent);
}

.table-wrap {
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.data-table th,
.data-table td {
  text-align: left;
  padding: 10px 10px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

.data-table th {
  font-size: 11.5px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.device-chip {
  background: var(--bg-subpanel);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 7px 11px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.svg-chart-host {
  width: 100%;
  min-height: 210px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.empty-hint {
  color: var(--text-muted);
  font-size: 12.5px;
  padding: 14px 4px;
}

.footer {
  text-align: center;
  padding: 16px 24px 28px;
  color: var(--text-muted);
  font-size: 12px;
}
`;

export const DASHBOARD_JS = `// ============================================================================
// agy-family-control Zero-Knowledge Browser SPA (/app.js)
// 100% Native WebCrypto (PBKDF2-600k -> HKDF-SHA256 -> AES-256-GCM + 6-AAD)
// Zero external requests, zero inline styles/scripts, built-in ?demo=1 preview
// ============================================================================

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Volatile RAM-only E2EE keyring — never written to localStorage/cookies! */
let vaultState = {
  unlocked: false,
  familyId: "",
  kBlind: null,
  kE2ee: null,
  kSess: null,
};

const ADMIN_TOKEN_SESSION_KEY = "agy_fc_admin_token";

function readSessionAdminToken() {
  try {
    return typeof sessionStorage !== "undefined"
      ? (sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY) || "").trim()
      : "";
  } catch {
    return "";
  }
}

function writeSessionAdminToken(token) {
  try {
    if (typeof sessionStorage === "undefined") return;
    const clean = String(token || "").trim();
    if (clean) {
      sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, clean);
    } else {
      sessionStorage.removeItem(ADMIN_TOKEN_SESSION_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

let appState = {
  isDemo: new URLSearchParams(typeof window !== "undefined" ? window.location.search : "").get("demo") === "1",
  needsAdminAuth: false,
  needsBootstrap: false,
  summary: null,
  trends: null,
  membersData: null,
  grants: [],
};

// ----------------------------------------------------------------------------
// Base64URL & Hex Helpers
// ----------------------------------------------------------------------------
function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function bytesToBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(b64url) {
  const std = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = (4 - (std.length % 4)) % 4;
  const bin = atob(std + "=".repeat(pad));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

// ----------------------------------------------------------------------------
// Exact docs/03 §4.1 WebCrypto Key Hierarchy & 6-Category AAD Binding
// ----------------------------------------------------------------------------
export function generateFamilyPasskey() {
  const entropy = new Uint8Array(32);
  crypto.getRandomValues(entropy);
  return "agy-fam-v1-" + bytesToBase64Url(entropy);
}

export async function deriveFamilyKeys(passkey, familyId, iterations = 600000) {
  const normalizedFamilyId = String(familyId).trim().toLowerCase();
  const trimmedPasskey = String(passkey).trim();
  const saltDigest = await crypto.subtle.digest(
    "SHA-256",
    enc.encode("agy-fc-salt-v1:" + normalizedFamilyId)
  );
  const saltBytes = new Uint8Array(saltDigest);

  const pbkdf2Base = await crypto.subtle.importKey(
    "raw",
    enc.encode(trimmedPasskey),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const masterBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: saltBytes,
      iterations,
    },
    pbkdf2Base,
    256
  );

  const hkdfBase = await crypto.subtle.importKey(
    "raw",
    masterBits,
    "HKDF",
    false,
    ["deriveKey"]
  );

  const [kBlind, kE2ee, kSess] = await Promise.all([
    crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: saltBytes,
        info: enc.encode("agy-fc/v1/account-blind"),
      },
      hkdfBase,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign"]
    ),
    crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: saltBytes,
        info: enc.encode("agy-fc/v1/aes-256-gcm"),
      },
      hkdfBase,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    ),
    crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: saltBytes,
        info: enc.encode("agy-fc/v1/session-domain"),
      },
      hkdfBase,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign"]
    ),
  ]);

  return { kBlind, kE2ee, kSess };
}

export async function computeAccountBlindId(kBlind, email) {
  const normalized = email.trim().toLowerCase();
  const sig = await crypto.subtle.sign("HMAC", kBlind, enc.encode(normalized));
  return bytesToHex(new Uint8Array(sig));
}

/**
 * Unified 6-Category AAD Constructor (docs/03 §4.1):
 *   UTF8("agy-fc-e2ee-v1|" + family_id + "|" + record_type + "|" + subject_id + "|" + time_scope)
 */
export function buildE2eeAad(familyId, recordType, subjectId, timeScope) {
  return enc.encode(
    "agy-fc-e2ee-v1|" + String(familyId).trim().toLowerCase() + "|" + recordType + "|" + subjectId + "|" + timeScope
  );
}

export const AAD_BUILDERS = {
  memberProfile: (familyId, accountBlindId) =>
    buildE2eeAad(familyId, "member_profile", String(accountBlindId).toLowerCase(), "0"),
  deviceLabel: (familyId, deviceId) =>
    buildE2eeAad(familyId, "device_label", String(deviceId).toLowerCase(), "0"),
  eventDetail: (familyId, accountBlindId, eventId, occurredMinuteMs) =>
    buildE2eeAad(familyId, "event_detail", String(accountBlindId).toLowerCase() + ":" + String(eventId).toLowerCase(), String(occurredMinuteMs)),
  rollupDetail: (familyId, accountBlindId, bucketId, dayKey) =>
    buildE2eeAad(familyId, "rollup_detail", String(accountBlindId).toLowerCase() + ":" + bucketId, dayKey),
  leaseHint: (familyId, leaseId, bucketId, expiresAtMs) =>
    buildE2eeAad(familyId, "lease_hint", String(leaseId).toLowerCase() + ":" + bucketId, String(expiresAtMs)),
  grantNote: (familyId, grantId, accountBlindId, windowResetAtMs) =>
    buildE2eeAad(familyId, "grant_note", String(grantId).toLowerCase() + ":" + String(accountBlindId).toLowerCase(), String(windowResetAtMs)),
};

export async function encryptE2eeObject(kE2ee, aadBytes, payloadObj) {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = enc.encode(JSON.stringify(payloadObj));
  const ctBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 },
    kE2ee,
    plaintext
  );
  return "v1." + bytesToBase64Url(iv) + "." + bytesToBase64Url(new Uint8Array(ctBuf));
}

export async function decryptE2eeObject(kE2ee, aadBytes, blob) {
  if (!kE2ee || typeof blob !== "string" || !blob.startsWith("v1.")) {
    return null;
  }
  const parts = blob.split(".");
  if (parts.length !== 3) return null;
  try {
    const iv = base64UrlToBytes(parts[1]);
    const ct = base64UrlToBytes(parts[2]);
    if (iv.byteLength !== 12 || ct.byteLength < 16) return null;
    const ptBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 },
      kE2ee,
      ct
    );
    return JSON.parse(dec.decode(new Uint8Array(ptBuf)));
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// Safe DOM Utilities (Zero innerHTML!)
// ----------------------------------------------------------------------------
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text === "string") node.textContent = text;
  return node;
}

function svgEl(tag, attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function clearChildren(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function shortHex(h) {
  if (!h || h.length < 16) return h || "";
  return h.slice(0, 8) + "…" + h.slice(-6);
}

function formatUsdFromMicro(micro) {
  return "$" + (Number(micro || 0) / 1_000_000).toFixed(2);
}

function formatPctFromPpm(ppm) {
  return (Number(ppm || 0) / 10_000).toFixed(1) + "%";
}

function formatRelativeMs(targetMs, nowMs = Date.now()) {
  if (!targetMs || targetMs <= nowMs) return "resetting soon";
  const mins = Math.max(1, Math.round((targetMs - nowMs) / 60000));
  if (mins < 60) return "in " + mins + "m";
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (hrs < 48) return "in " + hrs + "h " + remM + "m";
  return "in " + (hrs / 24).toFixed(1) + "d";
}

function showBanner(message, tone = "ok") {
  const banner = document.getElementById("status-banner");
  if (!banner) return;
  banner.className = "banner banner--" + tone;
  banner.textContent = message;
}

// ----------------------------------------------------------------------------
// API Client (Stateless Same-Origin + CSRF Custom Header + Dual-Mode Admin Token)
// ----------------------------------------------------------------------------
async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  const sessionToken = readSessionAdminToken();
  if (sessionToken) {
    headers.set("X-Agy-Admin-Token", sessionToken);
  }
  if (options.method && options.method !== "GET") {
    headers.set("X-Requested-With", "agy-fc-dashboard");
    headers.set("Content-Type", "application/json");
  }
  const resp = await fetch(path, {
    ...options,
    redirect: "error",
    headers,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error || ("HTTP " + resp.status));
    err.status = resp.status;
    err.errorCode = data.error || "";
    throw err;
  }
  return data;
}

// ----------------------------------------------------------------------------
// Built-in Offline Interactive ?demo=1 Synthesis (Real WebCrypto E2EE!)
// ----------------------------------------------------------------------------
async function buildOfflineDemoDataset() {
  const demoFamilyId = "00000000-0000-4000-8000-000000000001";
  const demoPasskey = "agy-fam-v1-ZGVtb19mYW1pbHlfcGFzc2tleV8yNTZiaXRfZW50cm9weQ";
  const keys = await deriveFamilyKeys(demoPasskey, demoFamilyId, 600000);

  vaultState = {
    unlocked: true,
    familyId: demoFamilyId,
    ...keys,
  };

  const famInput = document.getElementById("input-family-id");
  const passInput = document.getElementById("input-passkey");
  if (famInput) famInput.value = demoFamilyId;
  if (passInput) passInput.value = demoPasskey;

  const nowMs = Date.now();
  const reset5hMs = nowMs + 142 * 60_000;
  const resetWeeklyMs = nowMs + 4.3 * 86_400_000;

  const [aliceId, bobId, chloeId, restrictedSlotId] = await Promise.all([
    computeAccountBlindId(keys.kBlind, "alice@example.com"),
    computeAccountBlindId(keys.kBlind, "bob@example.com"),
    computeAccountBlindId(keys.kBlind, "chloe@example.com"),
    computeAccountBlindId(keys.kBlind, "guest-slot4@example.com"),
  ]);

  const [aliceBlob, bobBlob, chloeBlob, slotBlob] = await Promise.all([
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, aliceId), {
      nickname: "Alice (Lead Architect)",
      note: "Primary desktop + laptop",
    }),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, bobId), {
      nickname: "Bob (Systems Dev)",
      note: "Evening swarm workloads",
    }),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, chloeId), {
      nickname: "Chloe (Frontend & Design)",
      note: "UI & MCP App work",
    }),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, restrictedSlotId), {
      nickname: "Family Slot #4 (Non-Coding)",
      note: "0 PPM guardrail active",
    }),
  ]);

  const dev1Id = "10000000-0000-4000-8000-000000000011";
  const dev2Id = "10000000-0000-4000-8000-000000000022";
  const [dev1Blob, dev2Blob] = await Promise.all([
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.deviceLabel(demoFamilyId, dev1Id), {
      label: "Alice Win11 Workstation",
    }),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.deviceLabel(demoFamilyId, dev2Id), {
      label: "Bob Study PC",
    }),
  ]);

  const leaseId = "20000000-0000-4000-8000-000000000099";
  const leaseExpMs = nowMs + 135_000;
  const leaseBlob = await encryptE2eeObject(
    keys.kE2ee,
    AAD_BUILDERS.leaseHint(demoFamilyId, leaseId, "3p-5h", leaseExpMs),
    { hint: "Running 3-worker /swarm test verification" }
  );

  const grantId = "30000000-0000-4000-8000-000000000077";
  const grantBlob = await encryptE2eeObject(
    keys.kE2ee,
    AAD_BUILDERS.grantNote(demoFamilyId, grantId, bobId, reset5hMs),
    { reason: "Need +15% burst on 3p-5h to finish typecheck & release packaging" }
  );

  const dailySeries = [];
  const rollups = [];
  for (let d = 13; d >= 0; d--) {
    const dayMs = nowMs - d * 86_400_000;
    const dayKey = new Date(dayMs).toISOString().slice(0, 10);
    const wave = 1 + ((13 - d) % 5) * 0.28;
    const cost3p = Math.round(920_000 * wave);
    const costGem = Math.round(310_000 * wave);
    const steps = Math.round(42 * wave);
    const tokens = Math.round(680_000 * wave);
    dailySeries.push({
      dayKey,
      stepsCount: steps,
      totalTokens: tokens,
      costMicroUsd: cost3p + costGem,
      provisionalCount: d === 0 ? 1 : 0,
      byBucket: {
        "3p-5h": { stepsCount: Math.round(steps * 0.65), totalTokens: Math.round(tokens * 0.6), costMicroUsd: cost3p },
        "gemini-5h": { stepsCount: Math.round(steps * 0.35), totalTokens: Math.round(tokens * 0.4), costMicroUsd: costGem },
      },
    });

    if (d < 4) {
      const breakdownBlob = await encryptE2eeObject(
        keys.kE2ee,
        AAD_BUILDERS.rollupDetail(demoFamilyId, aliceId, "3p-5h", dayKey),
        {
          models: {
            "claude-sonnet-4-6": Math.round(cost3p * 0.58),
            "claude-opus-4-6": Math.round(cost3p * 0.32),
            "gemini-2.5-pro": costGem,
          },
        }
      );
      rollups.push({
        dayKey,
        accountBlindId: aliceId,
        bucketId: "3p-5h",
        stepsCount: steps,
        totalTokens: tokens,
        costMicroUsd: cost3p + costGem,
        provisionalCount: 0,
        e2eeModelBreakdown: breakdownBlob,
      });
    }
  }

  appState.needsBootstrap = false;
  appState.summary = {
    family: {
      familyId: demoFamilyId,
      privacyMode: "e2ee_strict",
      policyRevision: 7,
      createdAtMs: nowMs - 14 * 86_400_000,
    },
    viewer: { accountBlindId: aliceId, role: "admin" },
    todayTotals: {
      stepsCount: 64,
      totalTokens: 1_140_000,
      costMicroUsd: 1_680_000,
    },
    calibrations: [
      { bucketId: "3p-5h", medianFullPoolMicroUsd: 5_400_000, sampleCount: 18, unattributedDriftStreak: 0, unattributedDriftAlert: false },
      { bucketId: "gemini-5h", medianFullPoolMicroUsd: 6_200_000, sampleCount: 15, unattributedDriftStreak: 0, unattributedDriftAlert: false },
    ],
    liveState: {
      liveLedger: [
        { accountBlindId: aliceId, bucketId: "3p-5h", windowResetAtMs: reset5hMs, usedEstimatedPpm: 180_000, officialRemPpm: 640_000, updatedAtMs: nowMs },
        { accountBlindId: aliceId, bucketId: "3p-weekly", windowResetAtMs: resetWeeklyMs, usedEstimatedPpm: 210_000, officialRemPpm: 710_000, updatedAtMs: nowMs },
        { accountBlindId: aliceId, bucketId: "gemini-5h", windowResetAtMs: reset5hMs + 1800_000, usedEstimatedPpm: 80_000, officialRemPpm: 910_000, updatedAtMs: nowMs },
        { accountBlindId: aliceId, bucketId: "gemini-weekly", windowResetAtMs: resetWeeklyMs, usedEstimatedPpm: 95_000, officialRemPpm: 880_000, updatedAtMs: nowMs },
      ],
      activeLeases: [
        {
          leaseId,
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm",
          estBurnPpmPerMin: 7500,
          expiresAtMs: leaseExpMs,
          e2eeHintBlob: leaseBlob,
        },
      ],
    },
  };

  appState.grants = [
    {
      grantId,
      accountBlindId: bobId,
      bucketId: "3p-5h",
      windowResetAtMs: reset5hMs,
      extraPpm: 150_000,
      status: "pending",
      e2eeReasonBlob: grantBlob,
      createdAtMs: nowMs - 180_000,
    },
  ];

  appState.membersData = {
    members: [
      {
        accountBlindId: aliceId,
        role: "admin",
        accessPolicy: "authorized",
        hasWebLogin: true,
        e2eeProfileBlob: aliceBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm: 250_000, burstMaxPpm: 500_000, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 31, totalTokens: 540_000, costMicroUsd: 820_000 },
      },
      {
        accountBlindId: bobId,
        role: "member",
        accessPolicy: "authorized",
        hasWebLogin: true,
        e2eeProfileBlob: bobBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm: 250_000, burstMaxPpm: 500_000, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 22, totalTokens: 410_000, costMicroUsd: 610_000 },
      },
      {
        accountBlindId: chloeId,
        role: "member",
        accessPolicy: "authorized",
        hasWebLogin: false,
        e2eeProfileBlob: chloeBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm: 250_000, burstMaxPpm: 500_000, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 11, totalTokens: 190_000, costMicroUsd: 250_000 },
      },
      {
        accountBlindId: restrictedSlotId,
        role: "member",
        accessPolicy: "restricted",
        hasWebLogin: false,
        e2eeProfileBlob: slotBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm: 0, burstMaxPpm: 0, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 },
      },
    ],
    devices: [
      { deviceId: dev1Id, e2eeDeviceLabel: dev1Blob, status: "active", lastFlushedAtMs: nowMs - 120_000 },
      { deviceId: dev2Id, e2eeDeviceLabel: dev2Blob, status: "active", lastFlushedAtMs: nowMs - 340_000 },
    ],
  };

  appState.trends = {
    dailySeries,
    rollups,
    memberRankings: [
      { accountBlindId: aliceId, stepsCount: 290, totalTokens: 5_100_000, costMicroUsd: 7_950_000 },
      { accountBlindId: bobId, stepsCount: 215, totalTokens: 3_840_000, costMicroUsd: 5_620_000 },
      { accountBlindId: chloeId, stepsCount: 134, totalTokens: 2_210_000, costMicroUsd: 3_180_000 },
    ],
  };
}

// ----------------------------------------------------------------------------
// Rendering Pipeline (100% Inline-Style-Free SVG & CSS Classes)
// ----------------------------------------------------------------------------
function updateHeaderBadges() {
  const modeBadge = document.getElementById("mode-badge");
  const vaultBadge = document.getElementById("vault-badge");
  const lockBtn = document.getElementById("btn-lock-vault");
  const clearTokBtn = document.getElementById("btn-clear-admin-token");
  const authCard = document.getElementById("admin-auth-card");
  const hasSessionTok = Boolean(readSessionAdminToken());

  clearTokBtn?.classList.toggle("is-hidden", !hasSessionTok || appState.isDemo);
  authCard?.classList.toggle("is-hidden", !appState.needsAdminAuth || appState.isDemo);

  if (modeBadge) {
    if (appState.isDemo) {
      modeBadge.className = "pill pill--warn";
      modeBadge.textContent = "Offline Demo Mode (?demo=1)";
    } else if (appState.needsAdminAuth) {
      modeBadge.className = "pill pill--warn";
      modeBadge.textContent = "Admin Token Required";
    } else if (appState.needsBootstrap) {
      modeBadge.className = "pill pill--warn";
      modeBadge.textContent = "Awaiting Initial Bootstrap";
    } else {
      modeBadge.className = "pill pill--ok";
      modeBadge.textContent = hasSessionTok ? "Admin Token Verified" : "Cloudflare Access Verified";
    }
  }

  if (vaultBadge) {
    if (vaultState.unlocked) {
      vaultBadge.className = "pill pill--ok";
      vaultBadge.textContent = "E2EE Unlocked in RAM";
      lockBtn?.classList.remove("is-hidden");
    } else {
      vaultBadge.className = "pill pill--warn";
      vaultBadge.textContent = "Vault Locked (Ciphertext View)";
      lockBtn?.classList.add("is-hidden");
    }
  }
}

function renderBucketGaugeSvg(remPpm) {
  const pct = Math.max(0, Math.min(1, Number(remPpm || 0) / 1_000_000));
  const r = 23;
  const circ = 2 * Math.PI * r;
  const dash = (circ * pct).toFixed(2);
  const strokeColor = pct < 0.2 ? "#f87171" : pct < 0.4 ? "#fbbf24" : "#34d399";

  const svg = svgEl("svg", { width: 60, height: 60, viewBox: "0 0 60 60" });
  svg.appendChild(
    svgEl("circle", {
      cx: 30,
      cy: 30,
      r,
      fill: "none",
      stroke: "#1e2d47",
      "stroke-width": 6,
    })
  );
  svg.appendChild(
    svgEl("circle", {
      cx: 30,
      cy: 30,
      r,
      fill: "none",
      stroke: strokeColor,
      "stroke-width": 6,
      "stroke-linecap": "round",
      "stroke-dasharray": dash + " " + circ.toFixed(2),
      transform: "rotate(-90 30 30)",
    })
  );
  const label = svgEl("text", {
    x: 30,
    y: 34,
    "text-anchor": "middle",
    fill: "currentColor",
    "font-size": "11.5",
    "font-weight": "700",
  });
  label.textContent = Math.round(pct * 100) + "%";
  svg.appendChild(label);
  return svg;
}

async function resolveMemberLabel(familyId, accountBlindId, e2eeProfileBlob) {
  if (vaultState.unlocked && vaultState.familyId === familyId && e2eeProfileBlob) {
    const obj = await decryptE2eeObject(
      vaultState.kE2ee,
      AAD_BUILDERS.memberProfile(familyId, accountBlindId),
      e2eeProfileBlob
    );
    if (obj && typeof obj.nickname === "string" && obj.nickname.trim()) {
      return obj.nickname.trim();
    }
  }
  return "Blind #" + shortHex(accountBlindId);
}

async function renderAll() {
  updateHeaderBadges();

  const bootCard = document.getElementById("bootstrap-card");
  if (bootCard) {
    bootCard.classList.toggle("is-hidden", !appState.needsBootstrap);
  }

  const summary = appState.summary;
  const familyId = summary?.family?.familyId || vaultState.familyId || "";
  if (familyId) {
    const famInput = document.getElementById("input-family-id");
    if (famInput && !famInput.value) famInput.value = familyId;
  }

  const revPill = document.getElementById("policy-rev-pill");
  if (revPill && summary?.family) {
    revPill.textContent = "Policy rev #" + summary.family.policyRevision;
  }

  // Drift alert banner
  const driftBanner = document.getElementById("drift-banner");
  const hasDrift = (summary?.calibrations || []).some((c) => c.unattributedDriftAlert);
  driftBanner?.classList.toggle("is-hidden", !hasDrift);

  // 1. Render Multi-Bucket Gauges
  const gaugeHost = document.getElementById("bucket-gauges");
  if (gaugeHost) {
    clearChildren(gaugeHost);
    const liveLedger = summary?.liveState?.liveLedger || [];
    const byBucket = new Map();
    for (const row of liveLedger) {
      const prev = byBucket.get(row.bucketId);
      if (!prev || (row.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
        byBucket.set(row.bucketId, row);
      }
    }
    if (byBucket.size === 0) {
      for (const defaultId of ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"]) {
        byBucket.set(defaultId, {
          bucketId: defaultId,
          officialRemPpm: 1_000_000,
          windowResetAtMs: 0,
        });
      }
    }

    const grantResetInput = document.getElementById("grant-reset-ms");
    for (const [bucketId, info] of byBucket.entries()) {
      const remPpm = info.officialRemPpm ?? Math.max(0, 1_000_000 - (info.usedEstimatedPpm || 0));
      if (bucketId === "3p-5h" && grantResetInput && !grantResetInput.value && info.windowResetAtMs) {
        grantResetInput.value = String(info.windowResetAtMs);
      }
      const tile = el("div", "gauge-tile");
      tile.appendChild(renderBucketGaugeSvg(remPpm));
      const meta = el("div", "gauge-meta");
      meta.appendChild(el("div", "gauge-title", bucketId));
      meta.appendChild(
        el(
          "div",
          "gauge-sub",
          info.windowResetAtMs ? "Resets " + formatRelativeMs(info.windowResetAtMs) : "Untouched (100%)"
        )
      );
      const freezeTag = el(
        "span",
        remPpm < 200_000 ? "pill pill--danger" : "pill pill--ok",
        remPpm < 200_000 ? "Elastic Frozen (<20%)" : "Elastic Active"
      );
      meta.appendChild(freezeTag);
      tile.appendChild(meta);
      gaugeHost.appendChild(tile);
    }
  }

  // 2. Render Active Cooperative Leases
  const leasesHost = document.getElementById("leases-list");
  const leasesCountPill = document.getElementById("leases-count-pill");
  const activeLeases = summary?.liveState?.activeLeases || [];
  if (leasesCountPill) {
    leasesCountPill.textContent = activeLeases.length + " Active";
    leasesCountPill.className = activeLeases.length > 0 ? "pill pill--warn" : "pill pill--ok";
  }
  if (leasesHost) {
    clearChildren(leasesHost);
    if (activeLeases.length === 0) {
      leasesHost.appendChild(el("div", "empty-hint", "No heavy /swarm or /goal leases active right now."));
    } else {
      for (const lease of activeLeases) {
        const item = el("div", "list-item");
        const main = el("div", "list-item__main");
        main.appendChild(
          el(
            "strong",
            "",
            lease.bucketId + " · " + lease.workloadKind + " (~" + formatPctFromPpm(lease.estBurnPpmPerMin) + "/min)"
          )
        );
        let hintText = "Auto-expires " + formatRelativeMs(lease.expiresAtMs);
        if (vaultState.unlocked && vaultState.familyId === familyId && lease.e2eeHintBlob) {
          const decHint = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.leaseHint(familyId, lease.leaseId, lease.bucketId, lease.expiresAtMs),
            lease.e2eeHintBlob
          );
          if (decHint && decHint.hint) {
            hintText = decHint.hint + " · " + hintText;
          }
        }
        main.appendChild(el("span", "muted-small", hintText));
        item.appendChild(main);
        item.appendChild(el("span", "pill pill--warn", "180s Lease"));
        leasesHost.appendChild(item);
      }
    }
  }

  // Build quick profile map for nickname lookup across grants & rankings
  const members = appState.membersData?.members || [];
  const memberNameMap = new Map();
  for (const m of members) {
    const label = await resolveMemberLabel(familyId, m.accountBlindId, m.e2eeProfileBlob);
    memberNameMap.set(m.accountBlindId, label);
  }

  // 3. Render Temporary Quota Grants
  const grantsHost = document.getElementById("grants-list");
  if (grantsHost) {
    clearChildren(grantsHost);
    const grants = appState.grants || [];
    if (grants.length === 0) {
      grantsHost.appendChild(el("div", "empty-hint", "No temporary quota override grants in the current window."));
    } else {
      for (const g of grants) {
        const item = el("div", "list-item");
        const main = el("div", "list-item__main");
        const who = memberNameMap.get(g.accountBlindId) || ("Blind #" + shortHex(g.accountBlindId));
        main.appendChild(
          el(
            "strong",
            "",
            who + " · +" + formatPctFromPpm(g.extraPpm) + " on " + g.bucketId
          )
        );
        let reasonText = "Window reset " + formatRelativeMs(g.windowResetAtMs);
        if (vaultState.unlocked && vaultState.familyId === familyId && g.e2eeReasonBlob) {
          const decNote = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.grantNote(familyId, g.grantId, g.accountBlindId, g.windowResetAtMs),
            g.e2eeReasonBlob
          );
          if (decNote && decNote.reason) {
            reasonText = "“" + decNote.reason + "” · " + reasonText;
          }
        } else if (g.e2eeReasonBlob) {
          reasonText = "[E2EE grant_note locked] · " + reasonText;
        }
        main.appendChild(el("span", "muted-small", reasonText));
        item.appendChild(main);

        const actions = el("div", "btn-row");
        if (g.status === "pending") {
          const approveBtn = el("button", "btn btn--primary btn--sm", "Approve (<100ms Push)");
          approveBtn.type = "button";
          approveBtn.addEventListener("click", () => handleGrantDecision(g.grantId, "approved"));
          const rejectBtn = el("button", "btn btn--danger btn--sm", "Reject");
          rejectBtn.type = "button";
          rejectBtn.addEventListener("click", () => handleGrantDecision(g.grantId, "rejected"));
          actions.appendChild(approveBtn);
          actions.appendChild(rejectBtn);
        } else {
          actions.appendChild(
            el(
              "span",
              g.status === "approved" ? "pill pill--ok" : "pill pill--danger",
              g.status.toUpperCase()
            )
          );
        }
        item.appendChild(actions);
        grantsHost.appendChild(item);
      }
    }
  }

  // 4. Render "6-Choose-N" Members Table & Devices
  const tbody = document.getElementById("members-tbody");
  if (tbody) {
    clearChildren(tbody);
    for (const m of members) {
      const tr = el("tr");
      const tdWho = el("td");
      tdWho.appendChild(el("strong", "", memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId)));
      tdWho.appendChild(el("div", "muted-small mono-code", shortHex(m.accountBlindId)));
      tr.appendChild(tdWho);

      const tdRole = el("td");
      tdRole.appendChild(
        el(
          "span",
          m.accessPolicy === "authorized" ? "pill pill--ok" : "pill pill--danger",
          m.role + " · " + m.accessPolicy
        )
      );
      tr.appendChild(tdRole);

      const tdPol = el("td");
      if (m.accessPolicy === "restricted") {
        tdPol.textContent = "0% Hard Guardrail (PreInvocation 0-Token Block)";
      } else if (m.policies && m.policies.length > 0) {
        const p = m.policies[0];
        tdPol.textContent =
          p.bucketId + ": Floor " + formatPctFromPpm(p.allocatedPpm) + " / Burst " + formatPctFromPpm(p.burstMaxPpm);
      } else {
        tdPol.textContent = "Default Floor 25.0% / Burst 50.0%";
      }
      tr.appendChild(tdPol);

      const tdUsage = el("td");
      tdUsage.textContent =
        formatUsdFromMicro(m.todayUsage?.costMicroUsd || 0) +
        " · " +
        (m.todayUsage?.stepsCount || 0) +
        " steps";
      tr.appendChild(tdUsage);

      const tdAct = el("td");
      const btnRow = el("div", "btn-row");
      const preset25Btn = el("button", "btn btn--ghost btn--sm", "25%/50%");
      preset25Btn.type = "button";
      preset25Btn.addEventListener("click", () =>
        handleQuickPolicyTune(m.accountBlindId, "authorized", 250_000, 500_000)
      );
      const restrictBtn = el("button", "btn btn--danger btn--sm", "Restrict 0%");
      restrictBtn.type = "button";
      restrictBtn.addEventListener("click", () =>
        handleQuickPolicyTune(m.accountBlindId, "restricted", 0, 0)
      );
      btnRow.appendChild(preset25Btn);
      btnRow.appendChild(restrictBtn);
      tdAct.appendChild(btnRow);
      tr.appendChild(tdAct);

      tbody.appendChild(tr);
    }
  }

  const devicesHost = document.getElementById("devices-list");
  if (devicesHost) {
    clearChildren(devicesHost);
    const devices = appState.membersData?.devices || [];
    if (devices.length === 0) {
      devicesHost.appendChild(el("div", "empty-hint", "No enrolled devices yet. Generate a 15-minute code above."));
    } else {
      for (const d of devices) {
        const chip = el("div", "device-chip");
        let label = "Device " + d.deviceId.slice(0, 8);
        if (vaultState.unlocked && vaultState.familyId === familyId && d.e2eeDeviceLabel) {
          const decDev = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.deviceLabel(familyId, d.deviceId),
            d.e2eeDeviceLabel
          );
          if (decDev && decDev.label) label = decDev.label;
        }
        chip.appendChild(el("strong", "", label));
        chip.appendChild(
          el(
            "span",
            d.status === "active" ? "pill pill--ok" : "pill pill--danger",
            d.status
          )
        );
        devicesHost.appendChild(chip);
      }
    }
  }

  // 5. Render 30-Day Daily Rollup SVG Bar Chart & E2EE Model Breakdown
  renderTrendsSvgChart();
  await renderModelBreakdown(familyId, memberNameMap);
}

function renderTrendsSvgChart() {
  const host = document.getElementById("trends-chart-host");
  const totalPill = document.getElementById("trends-total-pill");
  if (!host) return;
  clearChildren(host);

  const series = appState.trends?.dailySeries || [];
  if (series.length === 0) {
    host.appendChild(el("div", "empty-hint", "No daily rollup rows recorded in the last 30 days."));
    if (totalPill) totalPill.textContent = "$0.00 · 0 steps";
    return;
  }

  let totalCost = 0;
  let totalSteps = 0;
  let maxDayCost = 1;
  for (const d of series) {
    totalCost += d.costMicroUsd;
    totalSteps += d.stepsCount;
    if (d.costMicroUsd > maxDayCost) maxDayCost = d.costMicroUsd;
  }
  if (totalPill) {
    totalPill.textContent = formatUsdFromMicro(totalCost) + " · " + totalSteps + " steps";
  }

  const width = 560;
  const height = 195;
  const padBottom = 26;
  const chartH = height - padBottom - 12;
  const svg = svgEl("svg", {
    viewBox: "0 0 " + width + " " + height,
    width: "100%",
    height: height,
    role: "img",
    "aria-label": "30-day usage rollup bar chart",
  });

  const barSlot = width / Math.max(1, series.length);
  const barW = Math.max(6, Math.min(26, barSlot - 6));

  series.forEach((day, idx) => {
    const ratio = Math.max(0.02, day.costMicroUsd / maxDayCost);
    const h = Math.round(chartH * ratio);
    const x = Math.round(idx * barSlot + (barSlot - barW) / 2);
    const y = chartH - h + 8;
    const rect = svgEl("rect", {
      x,
      y,
      width: barW,
      height: h,
      rx: 4,
      fill: "#38bdf8",
    });
    const title = svgEl("title");
    title.textContent =
      day.dayKey + ": " + formatUsdFromMicro(day.costMicroUsd) + " (" + day.stepsCount + " steps)";
    rect.appendChild(title);
    svg.appendChild(rect);

    if (idx === 0 || idx === series.length - 1 || idx % Math.ceil(series.length / 5) === 0) {
      const lbl = svgEl("text", {
        x: x + barW / 2,
        y: height - 6,
        "text-anchor": "middle",
        fill: "currentColor",
        "font-size": "10",
      });
      lbl.textContent = day.dayKey.slice(5);
      svg.appendChild(lbl);
    }
  });

  host.appendChild(svg);
}

async function renderModelBreakdown(familyId, memberNameMap) {
  const host = document.getElementById("models-breakdown-host");
  if (!host) return;
  clearChildren(host);

  const modelTotals = new Map();
  const rollups = appState.trends?.rollups || [];
  if (vaultState.unlocked && vaultState.familyId === familyId) {
    for (const r of rollups) {
      if (!r.e2eeModelBreakdown) continue;
      const decObj = await decryptE2eeObject(
        vaultState.kE2ee,
        AAD_BUILDERS.rollupDetail(familyId, r.accountBlindId, r.bucketId, r.dayKey),
        r.e2eeModelBreakdown
      );
      if (decObj && decObj.models && typeof decObj.models === "object") {
        for (const [modelName, micro] of Object.entries(decObj.models)) {
          modelTotals.set(modelName, (modelTotals.get(modelName) || 0) + Number(micro || 0));
        }
      }
    }
  }

  if (modelTotals.size > 0) {
    for (const [model, micro] of Array.from(modelTotals.entries()).sort((a, b) => b[1] - a[1])) {
      const row = el("div", "list-item");
      row.appendChild(el("strong", "mono-code", model));
      row.appendChild(el("span", "pill pill--ok", formatUsdFromMicro(micro)));
      host.appendChild(row);
    }
  } else if (!vaultState.unlocked) {
    host.appendChild(
      el("div", "empty-hint", "Unlock Family Passkey above to decrypt E2EE per-model breakdowns locally.")
    );
  }

  const rankings = appState.trends?.memberRankings || [];
  for (const rk of rankings.slice(0, 6)) {
    const row = el("div", "list-item");
    const who = memberNameMap.get(rk.accountBlindId) || ("Blind #" + shortHex(rk.accountBlindId));
    row.appendChild(el("span", "", who + " (30d total)"));
    row.appendChild(
      el("span", "pill pill--muted", formatUsdFromMicro(rk.costMicroUsd) + " · " + rk.stepsCount + " steps")
    );
    host.appendChild(row);
  }
}

// ----------------------------------------------------------------------------
// Interactive Action Handlers
// ----------------------------------------------------------------------------
async function loadLiveDashboard() {
  if (appState.isDemo) {
    appState.needsAdminAuth = false;
    await buildOfflineDemoDataset();
    await renderAll();
    return;
  }

  try {
    const summary = await apiFetch("/api/v1/dashboard/summary");
    appState.needsAdminAuth = false;
    if (summary.needsBootstrap) {
      appState.needsBootstrap = true;
      appState.summary = null;
      const famInput = document.getElementById("input-family-id");
      if (famInput && !famInput.value) {
        famInput.value = crypto.randomUUID();
      }
      const passInput = document.getElementById("input-passkey");
      if (passInput && !passInput.value) {
        passInput.value = generateFamilyPasskey();
        passInput.type = "text";
      }
      await renderAll();
      return;
    }

    appState.needsBootstrap = false;
    appState.summary = summary;
    const [trends, membersData, grantsRes] = await Promise.all([
      apiFetch("/api/v1/dashboard/trends"),
      apiFetch("/api/v1/dashboard/members"),
      apiFetch("/api/v1/dashboard/grants"),
    ]);
    appState.trends = trends;
    appState.membersData = membersData;
    appState.grants = grantsRes.grants || [];
    await renderAll();
  } catch (err) {
    if (
      err.status === 401 ||
      err.errorCode === "missing_access_jwt" ||
      err.errorCode === "admin_token_required" ||
      err.errorCode === "invalid_admin_token"
    ) {
      appState.needsAdminAuth = true;
      appState.needsBootstrap = false;
      appState.summary = null;
      if (err.errorCode === "invalid_admin_token") {
        writeSessionAdminToken("");
        showBanner("Invalid Admin Token. Please check your DASHBOARD_ADMIN_TOKEN and try again.", "danger");
      } else {
        showBanner("Enter your self-hosted Admin Access Token below, or click Open Offline Demo (?demo=1).", "warn");
      }
      await renderAll();
      return;
    }
    showBanner("Dashboard API status: " + err.message + " (Tip: click Demo Preview to explore offline)", "warn");
    await renderAll();
  }
}

async function handleGrantDecision(grantId, decision) {
  if (appState.isDemo) {
    const g = appState.grants.find((x) => x.grantId === grantId);
    if (g) g.status = decision;
    if (appState.summary?.family) appState.summary.family.policyRevision += 1;
    showBanner("Demo: Grant " + decision + " -> POLICY_UPDATED pushed over hibernated WebSocket!", "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/grants", {
      method: "POST",
      body: JSON.stringify({ op: "decide", grantId, decision }),
    });
    showBanner("Grant " + decision + " and pushed to active devices.", "ok");
    await loadLiveDashboard();
  } catch (err) {
    showBanner("Grant decision failed: " + err.message, "danger");
  }
}

async function handleQuickPolicyTune(accountBlindId, accessPolicy, allocatedPpm, burstMaxPpm) {
  if (appState.isDemo) {
    const m = appState.membersData?.members?.find((x) => x.accountBlindId === accountBlindId);
    if (m) {
      m.accessPolicy = accessPolicy;
      m.policies = [{ bucketId: "3p-5h", allocatedPpm, burstMaxPpm, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }];
    }
    showBanner("Demo: Updated member policy (" + accessPolicy + ").", "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/members", {
      method: "POST",
      body: JSON.stringify({ accountBlindId, accessPolicy }),
    });
    await apiFetch("/api/v1/dashboard/policies", {
      method: "POST",
      body: JSON.stringify({
        policies: [
          {
            accountBlindId,
            bucketId: "3p-5h",
            allocatedPpm,
            burstMaxPpm,
            elasticFreezeFloorPpm: 200_000,
            hardBlockEnabled: true,
          },
        ],
      }),
    });
    showBanner("Policy saved and broadcast to FamilyHubDO.", "ok");
    await loadLiveDashboard();
  } catch (err) {
    showBanner("Policy update failed: " + err.message, "danger");
  }
}

function wireEvents() {
  document.getElementById("btn-toggle-theme")?.addEventListener("click", () => {
    const html = document.documentElement;
    html.dataset.theme = html.dataset.theme === "light" ? "dark" : "light";
  });

  document.getElementById("btn-toggle-demo")?.addEventListener("click", async () => {
    appState.isDemo = !appState.isDemo;
    await loadLiveDashboard();
  });

  document.getElementById("btn-auth-open-demo")?.addEventListener("click", async () => {
    appState.isDemo = true;
    await loadLiveDashboard();
  });

  document.getElementById("btn-toggle-admin-token-vis")?.addEventListener("click", (e) => {
    const input = document.getElementById("input-admin-token");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    e.currentTarget.textContent = input.type === "password" ? "Show" : "Hide";
  });

  document.getElementById("form-admin-token")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const tok = document.getElementById("input-admin-token")?.value?.trim() || "";
    if (tok.length < 24) {
      showBanner("DASHBOARD_ADMIN_TOKEN must be at least 24 characters.", "warn");
      return;
    }
    writeSessionAdminToken(tok);
    const input = document.getElementById("input-admin-token");
    if (input) input.value = "";
    appState.isDemo = false;
    showBanner("Stored Admin Token in tab sessionStorage. Connecting to Hub API…", "ok");
    await loadLiveDashboard();
  });

  document.getElementById("btn-clear-admin-token")?.addEventListener("click", async () => {
    writeSessionAdminToken("");
    showBanner("Cleared Admin Token from sessionStorage.", "ok");
    await loadLiveDashboard();
  });

  document.getElementById("btn-refresh")?.addEventListener("click", () => {
    loadLiveDashboard();
  });

  document.getElementById("btn-toggle-passkey-vis")?.addEventListener("click", (e) => {
    const input = document.getElementById("input-passkey");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    e.currentTarget.textContent = input.type === "password" ? "Show" : "Hide";
  });

  document.getElementById("btn-generate-passkey")?.addEventListener("click", () => {
    const passInput = document.getElementById("input-passkey");
    const famInput = document.getElementById("input-family-id");
    if (famInput && !famInput.value) famInput.value = crypto.randomUUID();
    if (passInput) {
      passInput.value = generateFamilyPasskey();
      passInput.type = "text";
    }
    showBanner("Generated fresh 256-bit Family Passkey in browser memory. Save it offline!", "ok");
  });

  document.getElementById("btn-lock-vault")?.addEventListener("click", async () => {
    vaultState = { unlocked: false, familyId: "", kBlind: null, kE2ee: null, kSess: null };
    const passInput = document.getElementById("input-passkey");
    if (passInput) passInput.value = "";
    showBanner("Zeroized derived WebCrypto keys from browser RAM.", "ok");
    await renderAll();
  });

  document.getElementById("form-unlock-vault")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const familyId = document.getElementById("input-family-id")?.value?.trim() || "";
    const passkey = document.getElementById("input-passkey")?.value?.trim() || "";
    if (!familyId || !passkey) {
      showBanner("Enter both Family ID and Family Passkey to derive keys.", "warn");
      return;
    }
    const keys = await deriveFamilyKeys(passkey, familyId, 600000);
    vaultState = { unlocked: true, familyId, ...keys };
    showBanner("Derived K_blind, K_e2ee, and K_sess via PBKDF2-600k + HKDF-SHA256.", "ok");
    await renderAll();
  });

  document.getElementById("form-bootstrap")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    let familyId = document.getElementById("input-family-id")?.value?.trim() || "";
    let passkey = document.getElementById("input-passkey")?.value?.trim() || "";
    if (!familyId) familyId = crypto.randomUUID();
    if (!passkey) passkey = generateFamilyPasskey();

    const adminEmail = document.getElementById("boot-admin-email")?.value?.trim() || "";
    const nickname = document.getElementById("boot-admin-nickname")?.value?.trim() || "Admin";
    const privacyMode = document.getElementById("boot-privacy-mode")?.value || "e2ee_strict";

    const keys = await deriveFamilyKeys(passkey, familyId, 600000);
    vaultState = { unlocked: true, familyId, ...keys };

    const adminAccountBlindId = await computeAccountBlindId(keys.kBlind, adminEmail);
    const e2eeProfileBlob = await encryptE2eeObject(
      keys.kE2ee,
      AAD_BUILDERS.memberProfile(familyId, adminAccountBlindId),
      { nickname }
    );

    try {
      await apiFetch("/api/v1/dashboard/bootstrap", {
        method: "POST",
        body: JSON.stringify({
          familyId,
          adminAccountBlindId,
          privacyMode,
          e2eeProfileBlob,
        }),
      });
      showBanner("Family Hub initialized! Copy your Family Passkey before closing this tab.", "ok");
      await loadLiveDashboard();
    } catch (err) {
      showBanner("Bootstrap failed: " + err.message, "danger");
    }
  });

  document.getElementById("btn-issue-enroll")?.addEventListener("click", async () => {
    const outBox = document.getElementById("enroll-output");
    const codeEl = document.getElementById("enroll-code-text");
    const expEl = document.getElementById("enroll-expiry-text");
    if (appState.isDemo) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      const demoCode = "agy-enroll-v1-" + bytesToBase64Url(bytes);
      if (codeEl) codeEl.textContent = demoCode;
      if (expEl) expEl.textContent = "Expires in 15m (SHA-256 stored only)";
      outBox?.classList.remove("is-hidden");
      return;
    }
    try {
      const res = await apiFetch("/api/v1/dashboard/enroll-code", {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (codeEl) codeEl.textContent = res.enrollmentCode;
      if (expEl) expEl.textContent = "Valid for 15 minutes (" + formatRelativeMs(res.expiresAtMs) + ")";
      outBox?.classList.remove("is-hidden");
    } catch (err) {
      showBanner("Failed to issue enrollment code: " + err.message, "danger");
    }
  });

  document.getElementById("btn-copy-enroll")?.addEventListener("click", async () => {
    const text = document.getElementById("enroll-code-text")?.textContent || "";
    if (text && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      showBanner("Copied one-time enrollment code to clipboard.", "ok");
    }
  });

  document.getElementById("btn-open-grant-form")?.addEventListener("click", () => {
    document.getElementById("form-request-grant")?.classList.toggle("is-hidden");
  });

  document.getElementById("form-request-grant")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const accountBlindId = document.getElementById("grant-blind-id")?.value?.trim() || "";
    const bucketId = document.getElementById("grant-bucket-id")?.value?.trim() || "3p-5h";
    const windowResetAtMs = Number(document.getElementById("grant-reset-ms")?.value || 0);
    const extraPct = Number(document.getElementById("grant-extra-pct")?.value || 15);
    const noteText = document.getElementById("grant-reason-note")?.value?.trim() || "";
    const extraPpm = Math.min(1_000_000, Math.max(10_000, Math.round(extraPct * 10_000)));
    const grantId = crypto.randomUUID();
    const familyId = appState.summary?.family?.familyId || vaultState.familyId;

    let e2eeReasonBlob;
    if (noteText && vaultState.unlocked && vaultState.familyId === familyId) {
      e2eeReasonBlob = await encryptE2eeObject(
        vaultState.kE2ee,
        AAD_BUILDERS.grantNote(familyId, grantId, accountBlindId, windowResetAtMs),
        { reason: noteText }
      );
    }

    if (appState.isDemo) {
      appState.grants.unshift({
        grantId,
        accountBlindId,
        bucketId,
        windowResetAtMs,
        extraPpm,
        status: "pending",
        e2eeReasonBlob,
        createdAtMs: Date.now(),
      });
      document.getElementById("form-request-grant")?.classList.add("is-hidden");
      await renderAll();
      return;
    }

    try {
      await apiFetch("/api/v1/dashboard/grants", {
        method: "POST",
        body: JSON.stringify({
          op: "request",
          grantId,
          accountBlindId,
          bucketId,
          windowResetAtMs,
          extraPpm,
          ...(e2eeReasonBlob ? { e2eeReasonBlob } : {}),
        }),
      });
      document.getElementById("form-request-grant")?.classList.add("is-hidden");
      await loadLiveDashboard();
    } catch (err) {
      showBanner("Grant request failed: " + err.message, "danger");
    }
  });

  document.getElementById("btn-toggle-add-member")?.addEventListener("click", () => {
    document.getElementById("form-add-member")?.classList.toggle("is-hidden");
  });

  document.getElementById("member-email-local")?.addEventListener("input", async (e) => {
    const email = e.currentTarget.value.trim();
    const blindInput = document.getElementById("member-blind-id");
    if (email && vaultState.unlocked && blindInput) {
      blindInput.value = await computeAccountBlindId(vaultState.kBlind, email);
    }
  });

  document.getElementById("form-add-member")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("member-email-local")?.value?.trim() || "";
    let accountBlindId = document.getElementById("member-blind-id")?.value?.trim() || "";
    if (!accountBlindId && email && vaultState.unlocked) {
      accountBlindId = await computeAccountBlindId(vaultState.kBlind, email);
    }
    if (!/^[0-9a-f]{64}$/.test(accountBlindId)) {
      showBanner("Unlock vault to derive 64-hex blind ID from email, or paste a 64-hex blind ID.", "warn");
      return;
    }
    const nickname = document.getElementById("member-nickname")?.value?.trim() || "";
    const accessPolicy = document.getElementById("member-access-policy")?.value || "authorized";
    const role = document.getElementById("member-role")?.value || "member";
    const allocPct = Number(document.getElementById("member-alloc-pct")?.value || 25);
    const burstPct = Number(document.getElementById("member-burst-pct")?.value || 50);
    const allocatedPpm = accessPolicy === "restricted" ? 0 : Math.round(allocPct * 10_000);
    const burstMaxPpm = accessPolicy === "restricted" ? 0 : Math.round(burstPct * 10_000);
    const familyId = appState.summary?.family?.familyId || vaultState.familyId;

    let e2eeProfileBlob;
    if (nickname && vaultState.unlocked && vaultState.familyId === familyId) {
      e2eeProfileBlob = await encryptE2eeObject(
        vaultState.kE2ee,
        AAD_BUILDERS.memberProfile(familyId, accountBlindId),
        { nickname }
      );
    }

    if (appState.isDemo) {
      appState.membersData.members.push({
        accountBlindId,
        role,
        accessPolicy,
        hasWebLogin: false,
        e2eeProfileBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm, burstMaxPpm, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 },
      });
      document.getElementById("form-add-member")?.classList.add("is-hidden");
      await renderAll();
      return;
    }

    try {
      await apiFetch("/api/v1/dashboard/members", {
        method: "POST",
        body: JSON.stringify({
          accountBlindId,
          role,
          accessPolicy,
          ...(e2eeProfileBlob ? { e2eeProfileBlob } : {}),
        }),
      });
      await apiFetch("/api/v1/dashboard/policies", {
        method: "POST",
        body: JSON.stringify({
          policies: [
            {
              accountBlindId,
              bucketId: "3p-5h",
              allocatedPpm,
              burstMaxPpm,
              elasticFreezeFloorPpm: 200_000,
              hardBlockEnabled: true,
            },
          ],
        }),
      });
      document.getElementById("form-add-member")?.classList.add("is-hidden");
      await loadLiveDashboard();
    } catch (err) {
      showBanner("Failed to save member: " + err.message, "danger");
    }
  });
}

if (typeof document !== "undefined") {
  wireEvents();
  loadLiveDashboard();
}
`;
