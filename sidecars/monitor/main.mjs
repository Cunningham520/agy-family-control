/**
 * Lightweight zero-polling Antigravity Desktop Sidecar for agy-family-control.
 *
 * Reads ONLY the local pre-computed `${PLUGIN_DATA}/quota-state.json` & `config.json`
 * (zero external network calls, zero CDP debugging, zero shortcut patching) to:
 *   1. Render a compact live quota battery status card in Simplified Chinese (`zh-CN`)
 *      by default, with an instant `中文 | EN` toggle button in the top bar.
 *   2. Update the auxiliary pane tab title dynamically via `setTabTitle`
 *      (e.g. `家庭配额 · 68%` in `zh-CN` or `Family Quota · 68%` in `en`).
 *   3. Degrade gracefully without error when `sidecar_sdk` or host env vars are absent.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { startComposerHudBridge } from './composer-hud-bridge.mjs';

const BIND_HOST = '127.0.0.1';
const PPM_SCALE = 1_000_000;
export const DEFAULT_LOCALE = 'zh-CN';

export function normalizeLocale(candidate) {
  if (typeof candidate === 'string') {
    const clean = candidate.trim().toLowerCase();
    if (clean === 'en' || clean.startsWith('en-')) return 'en';
    if (clean === 'zh-cn' || clean === 'zh' || clean.startsWith('zh-')) return 'zh-CN';
  }
  return null;
}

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

function readStoredConfig(statePath) {
  try {
    const configPath = join(dirname(statePath), 'config.json');
    if (!existsSync(configPath)) return {};
    const parsed = JSON.parse(readFileSync(configPath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function readStoredConfigLocale(statePath) {
  return normalizeLocale(readStoredConfig(statePath)?.locale);
}

const HUD_SETTING_KEYS = [
  'composerHudEnabled',
  'composerLocalStatsEnabled',
  'composerCoexistCompact',
  'sidebarAccountSwitcherEnabled',
  'votePopupEnabled',
];

function readHudSettings(statePath, parsedState = null) {
  const cfg = readStoredConfig(statePath);
  const pick = (key) => {
    if (typeof cfg?.[key] === 'boolean') return cfg[key];
    if (typeof parsedState?.[key] === 'boolean') return parsedState[key];
    return true;
  };
  return {
    composerHudEnabled: pick('composerHudEnabled'),
    composerLocalStatsEnabled: pick('composerLocalStatsEnabled'),
    composerCoexistCompact: pick('composerCoexistCompact'),
    sidebarAccountSwitcherEnabled: pick('sidebarAccountSwitcherEnabled'),
    votePopupEnabled: pick('votePopupEnabled'),
  };
}

function persistSettingsPatch(statePath, patch) {
  if (!patch || typeof patch !== 'object') return;
  const dir = dirname(statePath);
  const configPath = join(dir, 'config.json');
  for (const key of HUD_SETTING_KEYS) {
    if (typeof patch[key] === 'boolean') {
      if (!existsSync(configPath)) {
        try {
          writeFileSync(configPath, JSON.stringify({ [key]: patch[key] }, null, 2), 'utf8');
        } catch {
          // Ignore
        }
      } else {
        atomicPatchJsonField(configPath, key, patch[key]);
      }
      atomicPatchJsonField(statePath, key, patch[key]);
    }
  }
}

function readLocalJsonSafe(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function atomicPatchJsonField(filePath, key, value) {
  if (!existsSync(filePath)) return false;
  let tempPath = '';
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    if (parsed[key] === value) return true;
    parsed[key] = value;
    tempPath = `${filePath}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
    writeFileSync(tempPath, JSON.stringify(parsed, null, 2), 'utf8');
    renameSync(tempPath, filePath);
    return true;
  } catch {
    if (tempPath && existsSync(tempPath)) {
      try {
        unlinkSync(tempPath);
      } catch {
        // Ignore best-effort cleanup
      }
    }
    return false;
  }
}

function persistLocalePreference(statePath, nextLocale) {
  const valid = normalizeLocale(nextLocale);
  if (!valid) return;
  const dir = dirname(statePath);
  atomicPatchJsonField(join(dir, 'config.json'), 'locale', valid);
  atomicPatchJsonField(statePath, 'locale', valid);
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
    // v2.0 strictly tracks Antigravity buckets only — never Flow credits
    if (bucketId.toLowerCase().includes('flow')) continue;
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
 * Formats the compact auxiliary pane tab title for `window.sidecar.ui.setTabTitle`
 * in Simplified Chinese (`zh-CN`, default) or English (`en`).
 */
export function formatTabTitle(summary, localeOverride = undefined) {
  const lang = normalizeLocale(localeOverride) || normalizeLocale(summary?.locale) || DEFAULT_LOCALE;
  const isEn = lang === 'en';
  const prefix = isEn ? 'Family Quota' : '家庭配额';

  if (!summary || summary.status === 'standby') {
    return isEn ? `${prefix} · Standby` : `${prefix} · 待机`;
  }
  if (summary.personalBypass) {
    return isEn ? `${prefix} · Bypass` : `${prefix} · 直通`;
  }
  if (summary.zeroCreditBurnLocked) {
    return isEn ? `${prefix} · Locked` : `${prefix} · 已锁`;
  }
  if (typeof summary.primaryPercent === 'number' && Number.isFinite(summary.primaryPercent)) {
    return `${prefix} · ${clampPercent(summary.primaryPercent)}%`;
  }
  return prefix;
}

function attachLocalizedTitles(baseSummary, locale) {
  const resolvedLocale = normalizeLocale(locale) || DEFAULT_LOCALE;
  return {
    ...baseSummary,
    locale: resolvedLocale,
    tabTitle: formatTabTitle(baseSummary, resolvedLocale),
    tabTitleZh: formatTabTitle(baseSummary, 'zh-CN'),
    tabTitleEn: formatTabTitle(baseSummary, 'en'),
  };
}

/**
 * Reads and normalizes `${PLUGIN_DATA}/quota-state.json` without throwing on missing/corrupt state.
 * Defaults `locale` strictly to `'zh-CN'` unless `'en'` is explicitly configured or requested.
 */
export function readQuotaStateSummary({
  statePath = resolveQuotaStatePath(),
  locale = undefined,
  nowMs = Date.now(),
} = {}) {
  const configLocale = readStoredConfigLocale(statePath);

  if (!existsSync(statePath)) {
    const resolvedLocale = normalizeLocale(locale) || configLocale || DEFAULT_LOCALE;
    const standby = {
      status: 'standby',
      mode: 'local_standby',
      personalBypass: false,
      zeroCreditBurnLocked: false,
      primaryBucketId: null,
      primaryPercent: null,
      peerLeaseCount: 0,
      reconciliationAlert: false,
      settings: readHudSettings(statePath),
      updatedAtMs: null,
      buckets: [],
    };
    return attachLocalizedTitles(standby, resolvedLocale);
  }

  try {
    const rawText = readFileSync(statePath, 'utf8');
    const parsed = JSON.parse(rawText);
    const resolvedLocale =
      normalizeLocale(locale) || normalizeLocale(parsed?.locale) || configLocale || DEFAULT_LOCALE;
    const settings = readHudSettings(statePath, parsed);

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
        reconciliationAlert: false,
        settings,
        updatedAtMs: typeof parsed?.updatedAtMs === 'number' ? parsed.updatedAtMs : null,
        buckets: [],
      };
      return attachLocalizedTitles(bypassSummary, resolvedLocale);
    }

    const buckets = normalizeBuckets(parsed, nowMs);
    const preferred5h =
      buckets.find((b) => b.bucketId === '3p-5h') ||
      buckets.find((b) => b.window === '5h') ||
      buckets[0] ||
      null;

    const fiveHourBuckets = buckets.filter((b) => b.window === '5h');
    const primaryBucket =
      fiveHourBuckets.length > 0
        ? fiveHourBuckets.reduce((min, cur) => (cur.remainingPercent < min.remainingPercent ? cur : min), fiveHourBuckets[0])
        : preferred5h;

    const zeroCreditBurnLocked = Boolean(
      parsed?.zeroCreditBurnLocked === true ||
        parsed?.creditsGuardTriggered === true ||
        parsed?.circuitBreaker?.locked === true ||
        (parsed?.zeroCreditBurnEnabled !== false &&
          buckets.some((b) => !b.likelyReset && b.remainingPercent <= 1))
    );

    const peerLeases = Array.isArray(parsed?.peerActiveLeases)
      ? parsed.peerActiveLeases.filter((l) => l && (typeof l.expiresAtMs !== 'number' || l.expiresAtMs > nowMs))
      : [];

    const reconciliationAlert = Array.isArray(parsed?.reconciliation)
      ? parsed.reconciliation.some((r) => r && (r.status === 'alert_unattributed' || r.status === 'alert_ghost_drop'))
      : false;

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
      reconciliationAlert,
      settings,
      updatedAtMs,
      buckets,
    };
    return attachLocalizedTitles(summary, resolvedLocale);
  } catch {
    const resolvedLocale = normalizeLocale(locale) || configLocale || DEFAULT_LOCALE;
    const fallback = {
      status: 'standby',
      mode: 'local_standby',
      personalBypass: false,
      zeroCreditBurnLocked: false,
      primaryBucketId: null,
      primaryPercent: null,
      peerLeaseCount: 0,
      reconciliationAlert: false,
      settings: readHudSettings(statePath),
      updatedAtMs: null,
      buckets: [],
    };
    return attachLocalizedTitles(fallback, resolvedLocale);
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

function readJsonBody(req, maxBytes = 4096) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) {
        reject(new Error('payload_too_large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('invalid_json'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Renders the self-contained bilingual (`zh-CN` default + `中文 | EN` switch) HTML UI
 * for the Antigravity Desktop auxiliary pane monitor.
 */
export function renderMonitorHtml({ locale = DEFAULT_LOCALE } = {}) {
  const initialLocale = normalizeLocale(locale) || DEFAULT_LOCALE;
  const isEn = initialLocale === 'en';

  return `<!doctype html>
<html lang="${initialLocale}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${isEn ? 'Family Quota' : '家庭配额'}</title>
  <script src="/preload.js"></script>
  <style>
    :root {
      color-scheme: dark light;
      --si-ground: #0C0E12;
      --si-surface: #13161C;
      --si-elevated: #1A1E26;
      --si-well: #0D1015;
      --si-border: rgba(255, 255, 255, 0.09);
      --si-border-strong: rgba(255, 255, 255, 0.18);
      --si-inset: inset 0 1px 0 rgba(255, 255, 255, 0.045);
      --si-ink: #EEF1F6;
      --si-ink-2: #A4AEBE;
      --si-ink-meta: #8B95A6;
      --si-accent: #2DD4BF;
      --si-accent-dim: rgba(45, 212, 191, 0.12);
      --si-accent-border: rgba(45, 212, 191, 0.36);
      --si-tick-off: rgba(255, 255, 255, 0.09);
      --si-l1: #10B981;
      --si-l2: #0EA5E9;
      --si-l3: #EAB308;
      --si-l4: #F97316;
      --si-l5: #EF4444;
      --si-l6: #BE123C;
    }
    @media (prefers-color-scheme: light) {
      :root {
        --si-ground: #F2F4F7;
        --si-surface: #FFFFFF;
        --si-elevated: #E8ECF2;
        --si-well: #F6F8FA;
        --si-border: rgba(15, 23, 42, 0.11);
        --si-border-strong: rgba(15, 23, 42, 0.22);
        --si-inset: inset 0 1px 0 rgba(255, 255, 255, 0.7);
        --si-ink: #11151C;
        --si-ink-2: #475161;
        --si-ink-meta: #606B7D;
        --si-accent: #0D9488;
        --si-accent-dim: rgba(13, 148, 136, 0.10);
        --si-accent-border: rgba(13, 148, 136, 0.34);
        --si-tick-off: rgba(15, 23, 42, 0.11);
      }
    }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    body {
      margin: 0;
      padding: 12px;
      background: var(--si-ground);
      color: var(--si-ink);
      font: 13px/1.48 "PingFang SC", "Microsoft YaHei UI", "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .panel {
      border: 1px solid var(--si-border);
      background: var(--si-surface);
      box-shadow: var(--si-inset);
      border-radius: 10px;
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
      padding-bottom: 10px;
      border-bottom: 1px solid var(--si-border);
    }
    .title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--si-l1);
      flex-shrink: 0;
    }
    .dot[data-level="l1"] { background: var(--si-l1); }
    .dot[data-level="l2"] { background: var(--si-l2); }
    .dot[data-level="l3"] { background: var(--si-l3); }
    .dot[data-level="l4"] { background: var(--si-l4); }
    .dot[data-level="l5"] { background: var(--si-l5); }
    .dot[data-level="l6"] { background: var(--si-l6); }
    .dot[data-level="idle"] { background: #64748B; }
    h1 {
      margin: 0;
      font-size: 13.5px;
      font-weight: 600;
      letter-spacing: -0.015em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      height: 22px;
      font-size: 12px;
      font-weight: 500;
      padding: 0 7px;
      border-radius: 4px;
      border: 1px solid var(--si-border);
      background: var(--si-well);
      color: var(--si-ink-2);
      white-space: nowrap;
    }
    .pill[data-tone="family"] {
      border-color: var(--si-accent-border);
      background: var(--si-accent-dim);
      color: var(--si-accent);
    }
    .pill[data-tone="warn"] {
      border-color: rgba(249, 115, 22, 0.38);
      background: rgba(249, 115, 22, 0.12);
      color: #F97316;
    }
    .lang-btn {
      appearance: none;
      height: 22px;
      border: 1px solid var(--si-border-strong);
      background: var(--si-elevated);
      color: var(--si-ink);
      border-radius: 4px;
      padding: 0 8px;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: border-color 120ms ease, background 120ms ease;
    }
    .lang-btn:hover {
      border-color: var(--si-accent-border);
      color: var(--si-accent);
    }
    .hero-well {
      background: var(--si-well);
      border: 1px solid var(--si-border);
      border-radius: 8px;
      padding: 11px 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .hero-battery {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .hero-pct {
      font-size: 26px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.03em;
      line-height: 1.1;
    }
    .hero-tier {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 4px;
      border: 1px solid var(--si-border);
      background: var(--si-surface);
      color: var(--si-ink-2);
    }
    .hero-sub {
      font-size: 12px;
      color: var(--si-ink-2);
    }
    .hero-note {
      font-size: 12px;
      color: var(--si-ink-meta);
    }
    .bucket-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .bucket-card {
      background: var(--si-well);
      border: 1px solid var(--si-border);
      border-radius: 6px;
      padding: 9px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .bucket-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
    }
    .bucket-name {
      font-weight: 600;
      color: var(--si-ink);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bucket-tier-tag {
      font-size: 12px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }
    .tick-track {
      display: grid;
      grid-template-columns: repeat(16, minmax(0, 1fr));
      gap: 2.5px;
      padding: 2.5px;
      border-radius: 4px;
      background: var(--si-surface);
      border: 1px solid var(--si-border);
    }
    .tick-seg {
      height: 7px;
      border-radius: 1.5px;
      background: var(--si-tick-off);
    }
    .tick-seg.on[data-level="l1"] { background: var(--si-l1); }
    .tick-seg.on[data-level="l2"] { background: var(--si-l2); }
    .tick-seg.on[data-level="l3"] { background: var(--si-l3); }
    .tick-seg.on[data-level="l4"] { background: var(--si-l4); }
    .tick-seg.on[data-level="l5"] { background: var(--si-l5); }
    .tick-seg.on[data-level="l6"] { background: var(--si-l6); }
    .bucket-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--si-ink-meta);
    }
    .bucket-usage {
      color: var(--si-ink-2);
      white-space: nowrap;
    }
    .bucket-reset {
      text-align: right;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .hud-toggles {
      display: flex;
      flex-direction: column;
      gap: 7px;
      border-top: 1px solid var(--si-border);
      padding-top: 10px;
      font-size: 12px;
    }
    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      color: var(--si-ink-2);
      cursor: pointer;
    }
    .toggle-row:hover { color: var(--si-ink); }
    .toggle-row input {
      accent-color: var(--si-accent);
      width: 14px;
      height: 14px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .flags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 12px;
      color: var(--si-ink-meta);
      border-top: 1px solid var(--si-border);
      padding-top: 10px;
    }
    .flag-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 7px;
      border-radius: 4px;
      border: 1px solid var(--si-border);
      background: var(--si-well);
      color: var(--si-ink-2);
    }
    .flag-item.alert {
      border-color: rgba(239, 68, 68, 0.4);
      background: rgba(239, 68, 68, 0.12);
      color: #EF4444;
    }
    .flag-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--si-accent);
      flex-shrink: 0;
    }
    .flag-item.alert .flag-dot { background: #EF4444; }
  </style>
</head>
<body>
  <section class="panel" aria-live="polite">
    <div class="header">
      <div class="title-wrap">
        <span class="dot" id="status-dot" data-level="idle"></span>
        <h1 id="panel-title">${isEn ? 'Family Quota Monitor' : '家庭配额监控'}</h1>
      </div>
      <div class="header-actions">
        <span class="pill" id="mode-pill">${isEn ? 'Standby' : '待机'}</span>
        <button type="button" class="lang-btn" id="lang-toggle" title="${isEn ? '切换为简体中文' : 'Switch to English'}">${isEn ? '中文' : 'EN'}</button>
      </div>
    </div>

    <div class="hero-well">
      <div class="hero-battery">
        <span class="hero-pct" id="hero-pct">--%</span>
        <span class="hero-tier" id="hero-tier" hidden></span>
      </div>
      <span class="hero-sub" id="hero-sub">${isEn ? 'Waiting for local quota snapshot' : '等待本地配额快照就绪'}</span>
      <span class="hero-note" id="hero-note">${isEn ? 'Excludes Flow credits / No auto-downgrade' : '不含 Flow 积分 / 不自动降档'}</span>
    </div>

    <div class="bucket-list" id="bucket-list"></div>

    <div class="hud-toggles" id="hud-toggles">
      <label class="toggle-row">
        <span id="lbl-hud">${isEn ? 'Composer Input Quota HUD' : '输入框 6 档配额显示'}</span>
        <input type="checkbox" id="chk-hud" checked />
      </label>
      <label class="toggle-row">
        <span id="lbl-coexist">${isEn ? 'Compact When Coexisting with Powertools' : '与 agy-powertools 共存时精简显示'}</span>
        <input type="checkbox" id="chk-coexist" checked />
      </label>
      <label class="toggle-row">
        <span id="lbl-local-stats">${isEn ? 'Local Context & Speed (Never Uploaded)' : '本地上下文与速率（绝不上传）'}</span>
        <input type="checkbox" id="chk-local-stats" checked />
      </label>
      <label class="toggle-row">
        <span id="lbl-sidebar-switcher">${isEn ? 'Sidebar Floating Account Switcher' : '左下角悬浮账号切换入口'}</span>
        <input type="checkbox" id="chk-sidebar-switcher" checked />
      </label>
      <label class="toggle-row">
        <span id="lbl-vote-popup">${isEn ? 'Majority-Vote Override Popup' : '家庭提额表决弹窗提醒'}</span>
        <input type="checkbox" id="chk-vote-popup" checked />
      </label>
    </div>

    <div class="flags" id="flags-box"></div>
  </section>

  <script>
    (function () {
      const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const TIER_META = {
        l1: { code: 'L1', color: '#10B981', zh: '充裕', en: 'Plenty' },
        l2: { code: 'L2', color: '#0EA5E9', zh: '平稳', en: 'Steady' },
        l3: { code: 'L3', color: '#EAB308', zh: '注意', en: 'Notice' },
        l4: { code: 'L4', color: '#F97316', zh: '警醒', en: 'Warning' },
        l5: { code: 'L5', color: '#EF4444', zh: '临界', en: 'Critical' },
        l6: { code: 'L6', color: '#BE123C', zh: '已锁定', en: 'Locked' }
      };
      const COPY = {
        'zh-CN': {
          docTitle: '家庭配额',
          panelTitle: '家庭配额监控',
          toggleBtn: 'EN',
          toggleTitle: 'Switch to English (切换为英文)',
          modeStandby: '本地待机',
          modeBypass: '私人号直通',
          modeFamily: '家庭协同',
          modeRestricted: '受限零配额',
          modeLocal: '本地离线',
          heroBypassVal: '直通',
          heroBypassSub: '私人非家庭号物理断连 · 零采集 · 零同步',
          heroStandbySub: '本地配额快照尚未生成',
          heroPrimaryPrefix: '当前主控：',
          heroAllHealthy: '全部 Antigravity 配额窗口状态正常',
          heroNote: '不含 Flow 积分 / 不自动降档',
          usageFmt: function (rem, used, est) { return '余 ' + (est ? '≈' : '') + rem + '% / 用 ' + used + '%'; },
          untouched: '满额未使用',
          resetDue: '已到重置点',
          likelyReset: '预计已重置',
          todayPrefix: '今日 ',
          tomorrowPrefix: '次日 ',
          dateFmt: function (m, d, hm) { return m + '月' + d + '日 ' + hm; },
          minToReset: function (m) { return m + '分钟后'; },
          hourMin: function (h, m) { return h + '小时 ' + m + '分后'; },
          dayHour: function (d, h) { return d + '天 ' + h + '小时后'; },
          flagDisconnected: '云同步已物理断开',
          flagZeroPolling: '零外网轮询',
          flagCreditsLocked: '付费积分防扣硬锁已触发',
          flagCreditsReady: '6 档色标守护中（不自动降档）',
          flagPeerLeases: function (n) { return n + ' 个同伴重型租约运行中'; },
          flagDriftAlert: '检测到未上报用量差额（请核对 6 席矩阵）',
          lblHud: '输入框 6 档配额显示',
          lblCoexist: '与 agy-powertools 共存时精简显示',
          lblLocalStats: '本地上下文与速率（绝不上传）',
          lblSidebarSwitcher: '左下角悬浮账号切换入口',
          lblVotePopup: '家庭提额表决弹窗提醒',
          genericPool: 'Antigravity 配额池',
          thirdPartyPrefix: '第三方模型 ',
          win5hSuffix: '（5小时限额）',
          winWeeklySuffix: '（周限额，7天滚动）',
          bucketNames: {
            '3p-5h': 'Claude / GPT 第三方模型（5小时限额）',
            '3p-weekly': 'Claude / GPT 第三方模型（周限额，7天滚动）',
            'gemini-5h': 'Gemini 模型（5小时限额）',
            'gemini-weekly': 'Gemini 模型（周限额，7天滚动）',
            'argon-5h': '前沿实验模型（5小时限额）',
            'argon-weekly': '前沿实验模型（周限额，7天滚动）'
          }
        },
        'en': {
          docTitle: 'Family Quota',
          panelTitle: 'Family Quota Monitor',
          toggleBtn: '中文',
          toggleTitle: '切换为简体中文 (Switch to Chinese)',
          modeStandby: 'Standby',
          modeBypass: 'Personal Bypass',
          modeFamily: 'Family E2EE',
          modeRestricted: 'Restricted (0%)',
          modeLocal: 'Local Offline',
          heroBypassVal: 'Bypass',
          heroBypassSub: 'Air-gapped personal account · 0 bytes collected or synced',
          heroStandbySub: 'Local quota snapshot not generated yet',
          heroPrimaryPrefix: 'Primary: ',
          heroAllHealthy: 'All Antigravity quota windows healthy',
          heroNote: 'Excludes Flow credits / No auto-downgrade',
          usageFmt: function (rem, used, est) { return (est ? '≈' : '') + rem + '% left / ' + used + '% used'; },
          untouched: 'Untouched (full)',
          resetDue: 'Reset due',
          likelyReset: 'Likely reset',
          todayPrefix: 'Today ',
          tomorrowPrefix: 'Tomorrow ',
          dateFmt: function (m, d, hm) { return MONTHS_EN[m - 1] + ' ' + d + ' ' + hm; },
          minToReset: function (m) { return m + 'm'; },
          hourMin: function (h, m) { return h + 'h ' + m + 'm'; },
          dayHour: function (d, h) { return d + 'd ' + h + 'h'; },
          flagDisconnected: 'Cloud Sync Disconnected',
          flagZeroPolling: 'Zero External Polling',
          flagCreditsLocked: 'AI Credits Hard-Lock Active',
          flagCreditsReady: '6-Tier Guard Active (No Auto-Downgrade)',
          flagPeerLeases: function (n) { return n + ' Peer Lease(s) Active'; },
          flagDriftAlert: 'Unattributed pool gap detected',
          lblHud: 'Composer Input Quota HUD',
          lblCoexist: 'Compact When Coexisting with Powertools',
          lblLocalStats: 'Local Context & Speed (Never Uploaded)',
          lblSidebarSwitcher: 'Sidebar Floating Account Switcher',
          lblVotePopup: 'Majority-Vote Override Popup',
          genericPool: 'Antigravity Quota Pool',
          thirdPartyPrefix: 'Third-Party ',
          win5hSuffix: ' (5-Hour Limit)',
          winWeeklySuffix: ' (Weekly Limit, 7d)',
          bucketNames: {
            '3p-5h': 'Claude / GPT · 5-Hour Limit',
            '3p-weekly': 'Claude / GPT · Weekly Limit (7d Rolling)',
            'gemini-5h': 'Gemini · 5-Hour Limit',
            'gemini-weekly': 'Gemini · Weekly Limit (7d Rolling)',
            'argon-5h': 'Frontier Lab · 5-Hour Limit',
            'argon-weekly': 'Frontier Lab · Weekly Limit (7d Rolling)'
          }
        }
      };

      function pad2(n) {
        return n < 10 ? '0' + n : String(n);
      }

      function formatBucketLabel(bucketId, t) {
        const key = String(bucketId || '').trim().toLowerCase();
        if (t.bucketNames[key]) return t.bucketNames[key];
        const isWeekly = key.endsWith('-weekly') || key.endsWith('-7d');
        const is5h = key.endsWith('-5h');
        const cleaned = key
          .replace(/^3p[-_]?/, t.thirdPartyPrefix)
          .replace(/-(5h|weekly|7d)$/, '')
          .trim();
        const base = cleaned || t.genericPool;
        if (isWeekly) return base + t.winWeeklySuffix;
        if (is5h) return base + t.win5hSuffix;
        return base;
      }

      function formatExactClock(resetAtMs, nowMs, t) {
        const target = new Date(resetAtMs);
        const now = new Date(nowMs);
        const hm = pad2(target.getHours()) + ':' + pad2(target.getMinutes());
        const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const startTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
        const dayDiff = Math.round((startTarget - startToday) / 86400000);
        if (dayDiff === 0) return t.todayPrefix + hm;
        if (dayDiff === 1) return t.tomorrowPrefix + hm;
        return t.dateFmt(target.getMonth() + 1, target.getDate(), hm);
      }

      function formatDualReset(resetAtMs, likelyReset, t) {
        if (typeof resetAtMs !== 'number' || resetAtMs <= 0) return likelyReset ? t.likelyReset : t.untouched;
        const nowMs = Date.now();
        const diffMs = resetAtMs - nowMs;
        if (diffMs <= 0) return t.likelyReset;
        const diffMin = Math.max(1, Math.round(diffMs / 60000));
        let cd = '';
        if (diffMin < 60) {
          cd = t.minToReset(diffMin);
        } else {
          const hrs = Math.floor(diffMin / 60);
          const mins = diffMin % 60;
          if (hrs < 24) cd = t.hourMin(hrs, pad2(mins));
          else cd = t.dayHour(Math.floor(hrs / 24), hrs % 24);
        }
        return cd + ' · ' + formatExactClock(resetAtMs, nowMs, t);
      }

      function readSavedLocale() {
        try {
          const saved = window.localStorage && window.localStorage.getItem('agy_fc_locale');
          if (saved === 'en' || saved === 'zh-CN') return saved;
        } catch {}
        return null;
      }

      function saveLocaleLocal(lang) {
        try {
          if (window.localStorage) window.localStorage.setItem('agy_fc_locale', lang);
        } catch {}
      }

      let userPinnedLocale = readSavedLocale();
      let currentLang = userPinnedLocale || '${initialLocale}';
      let lastData = null;

      const panelTitleEl = document.getElementById('panel-title');
      const dotEl = document.getElementById('status-dot');
      const modeEl = document.getElementById('mode-pill');
      const langBtnEl = document.getElementById('lang-toggle');
      const heroPctEl = document.getElementById('hero-pct');
      const heroTierEl = document.getElementById('hero-tier');
      const heroSubEl = document.getElementById('hero-sub');
      const heroNoteEl = document.getElementById('hero-note');
      const listEl = document.getElementById('bucket-list');
      const flagsEl = document.getElementById('flags-box');
      const lblHudEl = document.getElementById('lbl-hud');
      const lblCoexistEl = document.getElementById('lbl-coexist');
      const lblLocalStatsEl = document.getElementById('lbl-local-stats');
      const lblSidebarSwitcherEl = document.getElementById('lbl-sidebar-switcher');
      const lblVotePopupEl = document.getElementById('lbl-vote-popup');
      const chkHudEl = document.getElementById('chk-hud');
      const chkCoexistEl = document.getElementById('chk-coexist');
      const chkLocalStatsEl = document.getElementById('chk-local-stats');
      const chkSidebarSwitcherEl = document.getElementById('chk-sidebar-switcher');
      const chkVotePopupEl = document.getElementById('chk-vote-popup');

      function levelForPercent(pct, locked) {
        if (locked) return 'l6';
        const used = Math.max(0, Math.min(100, 100 - (typeof pct === 'number' ? pct : 100)));
        if (used >= 100) return 'l6';
        if (used >= 95) return 'l5';
        if (used >= 85) return 'l4';
        if (used >= 70) return 'l3';
        if (used >= 50) return 'l2';
        return 'l1';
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

      function getFetcher() {
        return window.sidecar && typeof window.sidecar.fetch === 'function'
          ? window.sidecar.fetch
          : window.fetch.bind(window);
      }

      async function fetchLocalStatus() {
        const fetcher = getFetcher();
        const query = userPinnedLocale ? '?lang=' + encodeURIComponent(userPinnedLocale) : '';
        const res = await fetcher('/api/quota-status' + query, { method: 'GET' });
        if (!res.ok) throw new Error('status unavailable');
        return res.json();
      }

      function renderBucketRow(bucket, t) {
        const estimated = Boolean(bucket.likelyReset || (typeof bucket.resetAtMs === 'number' && bucket.resetAtMs > 0 && bucket.resetAtMs <= Date.now()));
        const rem = estimated ? 100 : Math.max(0, Math.min(100, Math.round(bucket.remainingPercent)));
        const used = Math.max(0, 100 - rem);
        const level = levelForPercent(rem, false);
        const tier = TIER_META[level];

        const card = document.createElement('div');
        card.className = 'bucket-card';

        const head = document.createElement('div');
        head.className = 'bucket-head';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'bucket-name';
        nameSpan.textContent = formatBucketLabel(bucket.bucketId, t);

        const tierSpan = document.createElement('span');
        tierSpan.className = 'bucket-tier-tag';
        tierSpan.style.color = tier.color;
        tierSpan.textContent = tier.code + ' ' + (currentLang === 'en' ? tier.en : tier.zh);

        head.appendChild(nameSpan);
        head.appendChild(tierSpan);

        const track = document.createElement('div');
        track.className = 'tick-track';
        let lit = Math.round((rem / 100) * 16);
        if (rem > 0 && lit === 0) lit = 1;
        for (let i = 0; i < 16; i++) {
          const seg = document.createElement('span');
          seg.className = i < lit ? 'tick-seg on' : 'tick-seg';
          if (i < lit) seg.dataset.level = level;
          track.appendChild(seg);
        }

        const foot = document.createElement('div');
        foot.className = 'bucket-foot';

        const usageSpan = document.createElement('span');
        usageSpan.className = 'bucket-usage';
        usageSpan.textContent = t.usageFmt(rem, used, estimated);

        const resetSpan = document.createElement('span');
        resetSpan.className = 'bucket-reset';
        resetSpan.textContent = formatDualReset(bucket.resetAtMs, estimated, t);

        foot.appendChild(usageSpan);
        foot.appendChild(resetSpan);

        card.appendChild(head);
        card.appendChild(track);
        card.appendChild(foot);
        return card;
      }

      function computeTabTitleForLang(data, lang, t) {
        if (!data) return t.docTitle;
        if (lang === 'en' && typeof data.tabTitleEn === 'string') return data.tabTitleEn;
        if (lang === 'zh-CN' && typeof data.tabTitleZh === 'string') return data.tabTitleZh;
        return data.tabTitle || t.docTitle;
      }

      function appendFlag(text, isAlert) {
        const item = document.createElement('span');
        item.className = isAlert ? 'flag-item alert' : 'flag-item';
        const d = document.createElement('span');
        d.className = 'flag-dot';
        item.appendChild(d);
        item.appendChild(document.createTextNode(text));
        flagsEl.appendChild(item);
      }

      function render(data) {
        if (data && !userPinnedLocale && (data.locale === 'en' || data.locale === 'zh-CN')) {
          currentLang = data.locale;
        }
        const t = COPY[currentLang] || COPY['zh-CN'];
        document.documentElement.lang = currentLang;
        document.title = t.docTitle;
        panelTitleEl.textContent = t.panelTitle;
        langBtnEl.textContent = t.toggleBtn;
        langBtnEl.title = t.toggleTitle;
        heroNoteEl.textContent = t.heroNote;
        lblHudEl.textContent = t.lblHud;
        lblCoexistEl.textContent = t.lblCoexist;
        lblLocalStatsEl.textContent = t.lblLocalStats;
        lblSidebarSwitcherEl.textContent = t.lblSidebarSwitcher;
        lblVotePopupEl.textContent = t.lblVotePopup;

        if (!data) return;
        if (data.settings) {
          chkHudEl.checked = data.settings.composerHudEnabled !== false;
          chkCoexistEl.checked = data.settings.composerCoexistCompact !== false;
          chkLocalStatsEl.checked = data.settings.composerLocalStatsEnabled !== false;
          chkSidebarSwitcherEl.checked = data.settings.sidebarAccountSwitcherEnabled !== false;
          chkVotePopupEl.checked = data.settings.votePopupEnabled !== false;
        }

        setHostTabTitle(computeTabTitleForLang(data, currentLang, t));
        listEl.replaceChildren();
        flagsEl.replaceChildren();

        if (data.personalBypass) {
          dotEl.dataset.level = 'idle';
          modeEl.dataset.tone = '';
          modeEl.textContent = t.modeBypass;
          heroPctEl.textContent = t.heroBypassVal;
          heroPctEl.style.color = '';
          heroTierEl.hidden = true;
          heroSubEl.textContent = t.heroBypassSub;
          appendFlag(t.flagDisconnected, false);
          return;
        }

        if (data.status === 'standby') {
          dotEl.dataset.level = 'idle';
          modeEl.dataset.tone = '';
          modeEl.textContent = t.modeStandby;
          heroPctEl.textContent = '--%';
          heroPctEl.style.color = '';
          heroTierEl.hidden = true;
          heroSubEl.textContent = t.heroStandbySub;
          appendFlag(t.flagZeroPolling, false);
          return;
        }

        const pct = typeof data.primaryPercent === 'number' ? data.primaryPercent : 100;
        const level = levelForPercent(pct, data.zeroCreditBurnLocked);
        const tier = TIER_META[level];
        dotEl.dataset.level = level;
        const isFamily = data.mode === 'authorized_family' || data.mode === 'family_synced';
        modeEl.dataset.tone = data.mode === 'restricted_family' ? 'warn' : isFamily ? 'family' : '';
        modeEl.textContent =
          data.mode === 'restricted_family'
            ? t.modeRestricted
            : isFamily
              ? t.modeFamily
              : t.modeLocal;
        heroPctEl.textContent = pct + '%';
        heroPctEl.style.color = tier.color;
        heroTierEl.hidden = false;
        heroTierEl.textContent = tier.code + ' · ' + (currentLang === 'en' ? tier.en : tier.zh);
        heroTierEl.style.color = tier.color;
        heroTierEl.style.borderColor = tier.color;
        const primaryLabel = data.primaryBucketId ? formatBucketLabel(data.primaryBucketId, t) : '';
        heroSubEl.textContent = primaryLabel
          ? t.heroPrimaryPrefix + primaryLabel
          : t.heroAllHealthy;

        const buckets = Array.isArray(data.buckets)
          ? data.buckets.filter(function (b) { return b && String(b.bucketId || '').toLowerCase().indexOf('flow') === -1; })
          : [];
        for (const b of buckets) {
          listEl.appendChild(renderBucketRow(b, t));
        }

        if (data.zeroCreditBurnLocked) {
          appendFlag(t.flagCreditsLocked, true);
        } else {
          appendFlag(t.flagCreditsReady, false);
        }
        if (typeof data.peerLeaseCount === 'number' && data.peerLeaseCount > 0) {
          appendFlag(t.flagPeerLeases(data.peerLeaseCount), false);
        }
        if (data.reconciliationAlert) {
          appendFlag(t.flagDriftAlert, true);
        }
      }

      async function postSettingsPatch(patch) {
        try {
          const fetcher = getFetcher();
          await fetcher('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch)
          });
        } catch {
          // Non-fatal
        }
      }

      chkHudEl.addEventListener('change', function () {
        void postSettingsPatch({ composerHudEnabled: chkHudEl.checked });
      });
      chkCoexistEl.addEventListener('change', function () {
        void postSettingsPatch({ composerCoexistCompact: chkCoexistEl.checked });
      });
      chkLocalStatsEl.addEventListener('change', function () {
        void postSettingsPatch({ composerLocalStatsEnabled: chkLocalStatsEl.checked });
      });
      chkSidebarSwitcherEl.addEventListener('change', function () {
        void postSettingsPatch({ sidebarAccountSwitcherEnabled: chkSidebarSwitcherEl.checked });
      });
      chkVotePopupEl.addEventListener('change', function () {
        void postSettingsPatch({ votePopupEnabled: chkVotePopupEl.checked });
      });

      langBtnEl.addEventListener('click', async function () {
        const nextLang = currentLang === 'zh-CN' ? 'en' : 'zh-CN';
        currentLang = nextLang;
        userPinnedLocale = nextLang;
        saveLocaleLocal(nextLang);
        render(lastData);
        try {
          const fetcher = getFetcher();
          await fetcher('/api/lang', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ locale: nextLang })
          });
        } catch {
          // Non-fatal: local toggle already applied immediately
        }
      });

      async function refresh() {
        try {
          const status = await fetchLocalStatus();
          lastData = status;
          if (status.locale === 'en' || status.locale === 'zh-CN') {
            if (!userPinnedLocale) currentLang = status.locale;
          }
          render(status);
        } catch {
          // Keep last known view on transient read
        }
      }

      render(null);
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
  enableComposerHud = undefined,
} = {}) {
  const cli = parseSidecarArgs(argv);
  const pluginDataDir = resolvePluginDataDir({ dataDir: cli.dataDir, env });
  const statePath = resolveQuotaStatePath({ dataDir: cli.dataDir, env });
  const envPort = Number.parseInt(String(env.ANTIGRAVITY_SIDECAR_WEB_PORT || ''), 10);
  const hasExplicitListenPort = Number.isInteger(listenPort) && listenPort >= 0 && listenPort <= 65535;
  const port = hasExplicitListenPort
    ? listenPort
    : cli.port || (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535 ? envPort : -1);

  let runtimeLocaleOverride = null;
  let hudBridge = null;

  function buildHudPayload() {
    const summary = readQuotaStateSummary({ statePath, locale: runtimeLocaleOverride });
    const rawState = readLocalJsonSafe(statePath) || {};
    const localTelemetry = readLocalJsonSafe(join(pluginDataDir, 'local-session-telemetry.json'));
    const accountProfiles = readLocalJsonSafe(join(pluginDataDir, 'account-profiles.json'));
    const switchPreflight = readLocalJsonSafe(join(pluginDataDir, 'switch-preflight.json'));
    const grantsView = readLocalJsonSafe(join(pluginDataDir, 'local-grants-view.json'));
    const pendingGrants = Array.isArray(grantsView?.grants)
      ? grantsView.grants
      : Array.isArray(rawState?.pendingGrants)
        ? rawState.pendingGrants
        : [];
    const reconciliation = Array.isArray(rawState?.reconciliation) ? rawState.reconciliation : [];
    return {
      locale: summary.locale,
      settings: summary.settings || readHudSettings(statePath, rawState),
      summary,
      localTelemetry,
      accountProfiles,
      switchPreflight,
      pendingGrants,
      reconciliation,
    };
  }

  function maybeStartHudBridge(defaultShouldStart) {
    const shouldStart = typeof enableComposerHud === 'boolean' ? enableComposerHud : defaultShouldStart;
    if (!shouldStart) return;
    const pluginRootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
    hudBridge = startComposerHudBridge({
      pluginDataDir,
      pluginRootDir,
      env,
      getHudPayload: buildHudPayload,
      onSettingsPatch: (patch) => {
        persistSettingsPatch(statePath, patch);
      },
    });
  }

  // Attempt official sidecar_sdk first when all Desktop host env vars are present
  if (!hasExplicitListenPort && env.ANTIGRAVITY_LS_ADDRESS && env.ANTIGRAVITY_CSRF_TOKEN && env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
    const sdk = await import('sidecar_sdk').catch(() => null);
    if (sdk && typeof sdk.SidecarApp === 'function') {
      const app = new sdk.SidecarApp();
      app.page('/', () => {
        const current = readQuotaStateSummary({ statePath, locale: runtimeLocaleOverride });
        return renderMonitorHtml({ locale: current.locale });
      });
      app.api(
        '/api/quota-status',
        (data) => {
          const reqLang = normalizeLocale(data?.lang);
          return readQuotaStateSummary({ statePath, locale: reqLang || runtimeLocaleOverride });
        },
        'GET'
      );
      app.api(
        '/api/lang',
        (data) => {
          const next = normalizeLocale(data?.locale) || DEFAULT_LOCALE;
          runtimeLocaleOverride = next;
          persistLocalePreference(statePath, next);
          const summary = readQuotaStateSummary({ statePath, locale: next });
          hudBridge?.pushNow();
          return { ok: true, locale: summary.locale, tabTitle: summary.tabTitle };
        },
        'POST'
      );
      app.api(
        '/api/settings',
        (data) => {
          persistSettingsPatch(statePath, data);
          const summary = readQuotaStateSummary({ statePath, locale: runtimeLocaleOverride });
          hudBridge?.pushNow();
          return { ok: true, settings: summary.settings };
        },
        'POST'
      );
      const server = await app.run();
      maybeStartHudBridge(true);
      return {
        mode: 'sidecar_sdk',
        port: server.address()?.port ?? port,
        close: () => {
          hudBridge?.stop();
          return app.close();
        },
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

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${BIND_HOST}:${port}`);
    if (req.method === 'GET' && url.pathname === '/preload.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(preloadJs);
      return;
    }
    if (req.method === 'GET' && url.pathname === '/') {
      const reqLang = normalizeLocale(url.searchParams.get('lang'));
      const current = readQuotaStateSummary({ statePath, locale: reqLang || runtimeLocaleOverride });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderMonitorHtml({ locale: current.locale }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/quota-status') {
      if (!verifySidecarToken(req, url, cleanToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      const reqLang = normalizeLocale(url.searchParams.get('lang'));
      const summary = readQuotaStateSummary({ statePath, locale: reqLang || runtimeLocaleOverride });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(summary));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/lang') {
      if (!verifySidecarToken(req, url, cleanToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const next = normalizeLocale(body?.locale) || DEFAULT_LOCALE;
        runtimeLocaleOverride = next;
        persistLocalePreference(statePath, next);
        const summary = readQuotaStateSummary({ statePath, locale: next });
        hudBridge?.pushNow();
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, locale: summary.locale, tabTitle: summary.tabTitle }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'invalid_request' }));
      }
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/settings') {
      if (!verifySidecarToken(req, url, cleanToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        persistSettingsPatch(statePath, body);
        const summary = readQuotaStateSummary({ statePath, locale: runtimeLocaleOverride });
        hudBridge?.pushNow();
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, settings: summary.settings }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'invalid_request' }));
      }
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  return new Promise((resolveServer, reject) => {
    server.once('error', reject);
    server.listen(port, BIND_HOST, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      maybeStartHudBridge(!hasExplicitListenPort);
      resolveServer({
        mode: 'fallback_http',
        port: boundPort,
        close: () => {
          hudBridge?.stop();
          return new Promise((done) => server.close(() => done()));
        },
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
