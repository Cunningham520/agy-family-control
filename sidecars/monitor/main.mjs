/**
 * Lightweight zero-polling Antigravity Desktop Sidecar for agy-family-control.
 *
 * Reads ONLY the local pre-computed `${PLUGIN_DATA}/quota-state.json` snapshot
 * (zero external network calls, zero CDP debugging, zero shortcut patching) to:
 *   1. Render a compact live quota battery status card in the auxiliary pane.
 *   2. Update the auxiliary pane tab title dynamically via `setTabTitle`
 *      (e.g. "Family Quota · 68%") when hosted in Antigravity Desktop.
 *   3. Degrade gracefully without error when `sidecar_sdk` or host env vars are absent.
 */

import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BIND_HOST = '127.0.0.1';
const PPM_SCALE = 1_000_000;

/**
 * Parses CLI flags (`--port <n>`, `--data-dir <dir>`) passed to the sidecar process.
 */
export function parseSidecarArgs(argv = process.argv.slice(2)) {
  let port = 0;
  let dataDir = '';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        port = parsed;
      }
      i++;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number.parseInt(arg.slice('--port='.length), 10);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        port = parsed;
      }
    } else if (arg === '--data-dir' && argv[i + 1]) {
      dataDir = argv[i + 1];
      i++;
    } else if (arg.startsWith('--data-dir=')) {
      dataDir = arg.slice('--data-dir='.length);
    }
  }
  return { port, dataDir };
}

/**
 * Resolves `${PLUGIN_DATA}` directory path safely on Windows without hardcoding usernames.
 */
export function resolvePluginDataDir({ dataDir = '', env = process.env } = {}) {
  if (typeof dataDir === 'string' && dataDir.trim()) {
    return dataDir.trim();
  }
  if (typeof env.PLUGIN_DATA === 'string' && env.PLUGIN_DATA.trim()) {
    return env.PLUGIN_DATA.trim();
  }
  if (typeof env.AGY_FC_PLUGIN_DATA === 'string' && env.AGY_FC_PLUGIN_DATA.trim()) {
    return env.AGY_FC_PLUGIN_DATA.trim();
  }
  const userHome = (typeof env.USERPROFILE === 'string' && env.USERPROFILE.trim()) || homedir();
  return join(userHome, '.gemini', 'antigravity', 'plugin_data', 'agy-family-control');
}

/**
 * Resolves the full path to `${PLUGIN_DATA}/quota-state.json`.
 */
export function resolveQuotaStatePath(options = {}) {
  return join(resolvePluginDataDir(options), 'quota-state.json');
}

function clampPercent(pct) {
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

function extractPercent(bucket) {
  if (!bucket || typeof bucket !== 'object') return null;
  if (typeof bucket.remainingPpm === 'number' && Number.isFinite(bucket.remainingPpm)) {
    return clampPercent((bucket.remainingPpm / PPM_SCALE) * 100);
  }
  if (typeof bucket.poolOfficialRemainingPpm === 'number' && Number.isFinite(bucket.poolOfficialRemainingPpm)) {
    return clampPercent((bucket.poolOfficialRemainingPpm / PPM_SCALE) * 100);
  }
  if (typeof bucket.remainingFraction === 'number' && Number.isFinite(bucket.remainingFraction)) {
    return clampPercent(bucket.remainingFraction * 100);
  }
  if (typeof bucket.remainingPercent === 'number' && Number.isFinite(bucket.remainingPercent)) {
    return clampPercent(bucket.remainingPercent);
  }
  return null;
}

function normalizeResetMs(bucket) {
  if (!bucket || typeof bucket !== 'object') return null;
  if (typeof bucket.resetAtMs === 'number' && Number.isFinite(bucket.resetAtMs) && bucket.resetAtMs > 0) {
    return bucket.resetAtMs;
  }
  if (typeof bucket.windowResetAtMs === 'number' && Number.isFinite(bucket.windowResetAtMs) && bucket.windowResetAtMs > 0) {
    return bucket.windowResetAtMs;
  }
  if (typeof bucket.resetTime === 'string' && bucket.resetTime.trim()) {
    const parsed = Date.parse(bucket.resetTime);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function normalizeBuckets(rawState, nowMs) {
  const rawBuckets = Array.isArray(rawState?.buckets)
    ? rawState.buckets
    : rawState?.buckets && typeof rawState.buckets === 'object'
      ? Object.entries(rawState.buckets).map(([bucketId, val]) => ({ bucketId, ...(val || {}) }))
      : [];

  const normalized = [];
  for (const item of rawBuckets) {
    if (!item || typeof item !== 'object') continue;
    const bucketId = typeof item.bucketId === 'string' && item.bucketId.trim() ? item.bucketId.trim() : 'unknown';
    const remainingPercent = extractPercent(item);
    if (remainingPercent === null) continue;
    const resetAtMs = normalizeResetMs(item);
    const likelyReset = Boolean(item.likelyReset) || (resetAtMs !== null && nowMs >= resetAtMs);
    const windowLabel =
      typeof item.window === 'string' && item.window
        ? item.window
        : bucketId.endsWith('-5h')
          ? '5h'
          : bucketId.endsWith('-weekly')
            ? '7d'
            : '';
    normalized.push({
      bucketId,
      displayName: typeof item.displayName === 'string' && item.displayName.trim() ? item.displayName.trim() : bucketId,
      window: windowLabel,
      remainingPercent,
      resetAtMs,
      likelyReset,
    });
  }
  return normalized;
}

/**
 * Formats the compact auxiliary pane tab title for `window.sidecar.ui.setTabTitle`.
 */
export function formatTabTitle(summary) {
  if (!summary || summary.status === 'standby') {
    return 'Family Quota · Standby';
  }
  if (summary.personalBypass) {
    return 'Family Quota · Bypass';
  }
  if (summary.zeroCreditBurnLocked) {
    return 'Family Quota · Locked';
  }
  if (typeof summary.primaryPercent === 'number' && Number.isFinite(summary.primaryPercent)) {
    return `Family Quota · ${clampPercent(summary.primaryPercent)}%`;
  }
  return 'Family Quota';
}

/**
 * Reads and normalizes `${PLUGIN_DATA}/quota-state.json` without throwing on missing/corrupt state.
 */
export function readQuotaStateSummary({ statePath = resolveQuotaStatePath(), nowMs = Date.now() } = {}) {
  if (!existsSync(statePath)) {
    const standby = {
      status: 'standby',
      mode: 'local_standby',
      personalBypass: false,
      zeroCreditBurnLocked: false,
      primaryBucketId: null,
      primaryPercent: null,
      peerLeaseCount: 0,
      aiCreditsPrompt: null,
      aiCreditsFlow: null,
      updatedAtMs: null,
      buckets: [],
    };
    return { ...standby, tabTitle: formatTabTitle(standby) };
  }

  try {
    const rawText = readFileSync(statePath, 'utf8');
    const parsed = JSON.parse(rawText);
    const personalBypass = Boolean(
      parsed?.personalBypass === true ||
        parsed?.bypassMode === true ||
        parsed?.mode === 'personal_bypass' ||
        parsed?.accountMode === 'personal_bypass'
    );

    if (personalBypass) {
      const bypassSummary = {
        status: 'bypass',
        mode: 'personal_bypass',
        personalBypass: true,
        zeroCreditBurnLocked: false,
        primaryBucketId: null,
        primaryPercent: null,
        peerLeaseCount: 0,
        aiCreditsPrompt: null,
        aiCreditsFlow: null,
        updatedAtMs: typeof parsed?.updatedAtMs === 'number' ? parsed.updatedAtMs : null,
        buckets: [],
      };
      return { ...bypassSummary, tabTitle: formatTabTitle(bypassSummary) };
    }

    const buckets = normalizeBuckets(parsed, nowMs);
    const preferred5h =
      buckets.find((b) => b.bucketId === '3p-5h') ||
      buckets.find((b) => b.window === '5h') ||
      buckets[0] ||
      null;

    // Pick the most constrained 5h bucket if multiple 5h pools are active
    const fiveHourBuckets = buckets.filter((b) => b.window === '5h');
    const primaryBucket =
      fiveHourBuckets.length > 0
        ? fiveHourBuckets.reduce((min, cur) => (cur.remainingPercent < min.remainingPercent ? cur : min), fiveHourBuckets[0])
        : preferred5h;

    const zeroCreditBurnLocked = Boolean(
      parsed?.zeroCreditBurnLocked === true ||
        parsed?.creditsGuardTriggered === true ||
        parsed?.circuitBreaker?.locked === true
    );

    const peerLeases = Array.isArray(parsed?.peerActiveLeases)
      ? parsed.peerActiveLeases.filter((l) => l && (typeof l.expiresAtMs !== 'number' || l.expiresAtMs > nowMs))
      : [];

    const creditsObj = parsed?.aiCredits && typeof parsed.aiCredits === 'object' ? parsed.aiCredits : parsed;
    const aiCreditsPrompt =
      typeof creditsObj?.availablePromptCredits === 'number' ? creditsObj.availablePromptCredits : null;
    const aiCreditsFlow =
      typeof creditsObj?.availableFlowCredits === 'number' ? creditsObj.availableFlowCredits : null;

    const updatedAtMs =
      typeof parsed?.updatedAtMs === 'number'
        ? parsed.updatedAtMs
        : typeof parsed?.sampledAtMs === 'number'
          ? parsed.sampledAtMs
          : null;

    const mode =
      typeof parsed?.mode === 'string' && parsed.mode
        ? parsed.mode
        : parsed?.familySynced
          ? 'family_synced'
          : 'local_only';

    const summary = {
      status: 'ok',
      mode,
      personalBypass: false,
      zeroCreditBurnLocked,
      primaryBucketId: primaryBucket ? primaryBucket.bucketId : null,
      primaryPercent: primaryBucket ? primaryBucket.remainingPercent : null,
      peerLeaseCount: peerLeases.length,
      aiCreditsPrompt,
      aiCreditsFlow,
      updatedAtMs,
      buckets,
    };
    return { ...summary, tabTitle: formatTabTitle(summary) };
  } catch {
    const fallback = {
      status: 'standby',
      mode: 'local_standby',
      personalBypass: false,
      zeroCreditBurnLocked: false,
      primaryBucketId: null,
      primaryPercent: null,
      peerLeaseCount: 0,
      aiCreditsPrompt: null,
      aiCreditsFlow: null,
      updatedAtMs: null,
      buckets: [],
    };
    return { ...fallback, tabTitle: formatTabTitle(fallback) };
  }
}

function findPreloadJs(env = process.env) {
  const userHome = (typeof env.USERPROFILE === 'string' && env.USERPROFILE.trim()) || homedir();
  const candidates = [
    env.ANTIGRAVITY_APP_DATA_DIR &&
      join(env.ANTIGRAVITY_APP_DATA_DIR, 'lib', 'node_modules', 'sidecar_sdk', 'preload.js'),
    join(userHome, '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk', 'preload.js'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      try {
        return readFileSync(candidate, 'utf8');
      } catch {
        // Ignore unreadable preload and continue
      }
    }
  }
  return '/* sidecar_sdk preload unavailable in standalone mode */\n';
}

/**
 * Renders the self-contained HTML UI for the auxiliary pane monitor.
 */
export function renderMonitorHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Family Quota</title>
  <script src="/preload.js"></script>
  <style>
    :root {
      color-scheme: light dark;
    }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    body {
      margin: 0;
      padding: 14px;
      background: var(--background, var(--color-background-primary, #fafafa));
      color: var(--foreground, var(--color-text-primary, #1f2328));
      font: 12.5px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .panel {
      border: 1px solid var(--border, var(--color-border-primary, rgba(127, 127, 127, 0.24)));
      background: var(--card, var(--color-background-secondary, rgba(127, 127, 127, 0.05)));
      border-radius: 12px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #10b981;
      flex-shrink: 0;
    }
    .dot[data-level="warn"] { background: #f59e0b; }
    .dot[data-level="crit"] { background: #ef4444; }
    .dot[data-level="idle"] { background: #64748b; }
    h1 {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pill {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border, rgba(127, 127, 127, 0.25));
      color: var(--muted-foreground, #64748b);
      white-space: nowrap;
    }
    .hero-battery {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .hero-pct {
      font-size: 24px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }
    .hero-sub {
      font-size: 11.5px;
      color: var(--muted-foreground, #64748b);
    }
    .bucket-list {
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .bucket-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .bucket-meta {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
    }
    .bucket-name {
      font-weight: 500;
    }
    .bucket-reset {
      color: var(--muted-foreground, #64748b);
    }
    .bar-track {
      height: 7px;
      border-radius: 999px;
      background: rgba(127, 127, 127, 0.18);
      overflow: hidden;
    }
    .bar-fill {
      height: 100%;
      border-radius: 999px;
      background: #10b981;
      transition: width 180ms ease;
    }
    .bar-fill[data-level="warn"] { background: #f59e0b; }
    .bar-fill[data-level="crit"] { background: #ef4444; }
    .flags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 11px;
      color: var(--muted-foreground, #64748b);
      border-top: 1px solid var(--border, rgba(127, 127, 127, 0.18));
      padding-top: 10px;
    }
    .flag-item {
      padding: 2px 7px;
      border-radius: 6px;
      background: rgba(127, 127, 127, 0.1);
    }
  </style>
</head>
<body>
  <section class="panel" aria-live="polite">
    <div class="header">
      <div class="title-wrap">
        <span class="dot" id="status-dot" data-level="idle"></span>
        <h1>Family Quota Monitor</h1>
      </div>
      <span class="pill" id="mode-pill">Standby</span>
    </div>

    <div class="hero-battery">
      <span class="hero-pct" id="hero-pct">--%</span>
      <span class="hero-sub" id="hero-sub">Waiting for local quota snapshot</span>
    </div>

    <div class="bucket-list" id="bucket-list"></div>

    <div class="flags" id="flags-box"></div>
  </section>

  <script>
    (function () {
      const dotEl = document.getElementById('status-dot');
      const modeEl = document.getElementById('mode-pill');
      const heroPctEl = document.getElementById('hero-pct');
      const heroSubEl = document.getElementById('hero-sub');
      const listEl = document.getElementById('bucket-list');
      const flagsEl = document.getElementById('flags-box');

      function levelForPercent(pct, locked) {
        if (locked || pct <= 5) return 'crit';
        if (pct <= 20) return 'warn';
        return 'ok';
      }

      function formatRemainingTime(resetAtMs) {
        if (typeof resetAtMs !== 'number' || resetAtMs <= 0) return 'Untouched';
        const diffMin = Math.round((resetAtMs - Date.now()) / 60000);
        if (diffMin <= 0) return 'Reset due';
        if (diffMin < 60) return diffMin + 'm to reset';
        const hrs = Math.floor(diffMin / 60);
        const mins = diffMin % 60;
        if (hrs < 24) return hrs + 'h ' + mins + 'm';
        const days = Math.floor(hrs / 24);
        return days + 'd ' + (hrs % 24) + 'h';
      }

      function setHostTabTitle(title) {
        try {
          if (window.sidecar && window.sidecar.ui && typeof window.sidecar.ui.setTabTitle === 'function') {
            window.sidecar.ui.setTabTitle(title);
          }
        } catch {
          // Graceful no-op outside Antigravity Desktop
        }
      }

      async function fetchLocalStatus() {
        const fetcher =
          window.sidecar && typeof window.sidecar.fetch === 'function'
            ? window.sidecar.fetch
            : window.fetch.bind(window);
        const res = await fetcher('/api/quota-status', { method: 'GET' });
        if (!res.ok) throw new Error('status unavailable');
        return res.json();
      }

      function renderBucketRow(bucket) {
        const row = document.createElement('div');
        row.className = 'bucket-row';

        const meta = document.createElement('div');
        meta.className = 'bucket-meta';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'bucket-name';
        nameSpan.textContent = bucket.displayName + ' (' + bucket.remainingPercent + '%)';

        const resetSpan = document.createElement('span');
        resetSpan.className = 'bucket-reset';
        resetSpan.textContent = bucket.likelyReset ? 'Likely reset' : formatRemainingTime(bucket.resetAtMs);

        meta.appendChild(nameSpan);
        meta.appendChild(resetSpan);

        const track = document.createElement('div');
        track.className = 'bar-track';

        const fill = document.createElement('div');
        fill.className = 'bar-fill';
        fill.dataset.level = levelForPercent(bucket.remainingPercent, false);
        fill.style.width = Math.max(0, Math.min(100, bucket.remainingPercent)) + '%';

        track.appendChild(fill);
        row.appendChild(meta);
        row.appendChild(track);
        return row;
      }

      function render(data) {
        setHostTabTitle(data.tabTitle || 'Family Quota');
        listEl.replaceChildren();
        flagsEl.replaceChildren();

        if (data.personalBypass) {
          dotEl.dataset.level = 'idle';
          modeEl.textContent = 'Personal Bypass';
          heroPctEl.textContent = 'Bypass';
          heroSubEl.textContent = 'Air-gapped personal account · zero collection & zero sync';
          const badge = document.createElement('span');
          badge.className = 'flag-item';
          badge.textContent = 'Cloud Sync Disconnected';
          flagsEl.appendChild(badge);
          return;
        }

        if (data.status === 'standby') {
          dotEl.dataset.level = 'idle';
          modeEl.textContent = 'Local Standby';
          heroPctEl.textContent = '--%';
          heroSubEl.textContent = 'Local quota-state.json not generated yet';
          const badge = document.createElement('span');
          badge.className = 'flag-item';
          badge.textContent = 'Zero External Polling';
          flagsEl.appendChild(badge);
          return;
        }

        const pct = typeof data.primaryPercent === 'number' ? data.primaryPercent : 100;
        const level = levelForPercent(pct, data.zeroCreditBurnLocked);
        dotEl.dataset.level = level;
        modeEl.textContent = data.mode === 'family_synced' ? 'Family E2EE' : 'Local Air-Gapped';
        heroPctEl.textContent = pct + '%';
        heroSubEl.textContent = data.primaryBucketId
          ? 'Primary window: ' + data.primaryBucketId
          : 'All tracked windows healthy';

        const buckets = Array.isArray(data.buckets) ? data.buckets : [];
        for (const b of buckets) {
          listEl.appendChild(renderBucketRow(b));
        }

        const flagTexts = [];
        if (data.zeroCreditBurnLocked) {
          flagTexts.push('AI Credits Hard-Lock Active');
        } else {
          flagTexts.push('Zero-Credit-Burn Ready');
        }
        if (typeof data.peerLeaseCount === 'number' && data.peerLeaseCount > 0) {
          flagTexts.push(data.peerLeaseCount + ' Peer Lease(s) Active');
        }
        if (typeof data.aiCreditsPrompt === 'number') {
          flagTexts.push('Prompt Credits: ' + data.aiCreditsPrompt);
        }
        for (const text of flagTexts) {
          const item = document.createElement('span');
          item.className = 'flag-item';
          item.textContent = text;
          flagsEl.appendChild(item);
        }
      }

      async function refresh() {
        try {
          const status = await fetchLocalStatus();
          render(status);
        } catch {
          // Keep last known view on transient read
        }
      }

      void refresh();
      setInterval(refresh, 5000);
    })();
  </script>
</body>
</html>`;
}

function verifySidecarToken(req, url, expectedToken) {
  if (!expectedToken) return true;
  const rawHeader = req.headers['x-sidecar-token'];
  const provided = String(
    (Array.isArray(rawHeader) ? rawHeader[0] : rawHeader) || url.searchParams.get('token') || ''
  );
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expectedToken, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Starts the monitor sidecar using `sidecar_sdk` when available inside Antigravity Desktop,
 * or falls back cleanly to a loopback-only `node:http` server (or no-op if no port is set).
 */
export async function startMonitorSidecar({
  argv = process.argv.slice(2),
  env = process.env,
  listenPort = undefined,
} = {}) {
  const cli = parseSidecarArgs(argv);
  const statePath = resolveQuotaStatePath({ dataDir: cli.dataDir, env });
  const envPort = Number.parseInt(String(env.ANTIGRAVITY_SIDECAR_WEB_PORT || ''), 10);
  const hasExplicitListenPort = Number.isInteger(listenPort) && listenPort >= 0 && listenPort <= 65535;
  const port = hasExplicitListenPort
    ? listenPort
    : cli.port || (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535 ? envPort : -1);

  // Attempt official sidecar_sdk first when all Desktop host env vars are present
  if (!hasExplicitListenPort && env.ANTIGRAVITY_LS_ADDRESS && env.ANTIGRAVITY_CSRF_TOKEN && env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
    const sdk = await import('sidecar_sdk').catch(() => null);
    if (sdk && typeof sdk.SidecarApp === 'function') {
      const app = new sdk.SidecarApp();
      app.page('/', () => renderMonitorHtml());
      app.api('/api/quota-status', () => readQuotaStateSummary({ statePath }), 'GET');
      const server = await app.run();
      return {
        mode: 'sidecar_sdk',
        port: server.address()?.port ?? port,
        close: () => app.close(),
      };
    }
  }

  // Graceful fallback when sidecar_sdk is absent
  if (port < 0) {
    return {
      mode: 'noop',
      port: 0,
      summary: readQuotaStateSummary({ statePath }),
      close: async () => {},
    };
  }

  const preloadJs = findPreloadJs(env);
  const cleanToken = typeof env.ANTIGRAVITY_SIDECAR_UI_TOKEN === 'string' ? env.ANTIGRAVITY_SIDECAR_UI_TOKEN.trim() : '';

  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', `http://${BIND_HOST}:${port}`);
    if (req.method === 'GET' && url.pathname === '/preload.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(preloadJs);
      return;
    }
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderMonitorHtml());
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/quota-status') {
      if (!verifySidecarToken(req, url, cleanToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      const summary = readQuotaStateSummary({ statePath });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(summary));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, BIND_HOST, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        mode: 'fallback_http',
        port: boundPort,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const normalize = (p) => {
    let resolved = p;
    try {
      resolved = realpathSync(p);
    } catch {
      // Fall back to raw path string
    }
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  return normalize(fileURLToPath(import.meta.url)) === normalize(process.argv[1]);
})();

if (isDirectRun) {
  await startMonitorSidecar().catch(() => {
    // Degrade gracefully without crashing host sidecar supervisor
    process.exitCode = 0;
  });
}
