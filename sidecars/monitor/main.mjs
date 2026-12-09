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
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

function readStoredConfigLocale(statePath) {
  try {
    const configPath = join(dirname(statePath), 'config.json');
    if (!existsSync(configPath)) return null;
    const parsed = JSON.parse(readFileSync(configPath, 'utf8'));
    return normalizeLocale(parsed?.locale);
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
      aiCreditsPrompt: null,
      aiCreditsFlow: null,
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

    const creditsObj =
      parsed?.credits && typeof parsed.credits === 'object'
        ? parsed.credits
        : parsed?.aiCredits && typeof parsed.aiCredits === 'object'
          ? parsed.aiCredits
          : parsed;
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
      aiCreditsPrompt: null,
      aiCreditsFlow: null,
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
      color-scheme: light dark;
    }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    body {
      margin: 0;
      padding: 14px;
      background: var(--background, var(--color-background-primary, #fafafa));
      color: var(--foreground, var(--color-text-primary, #1f2328));
      font: 12.5px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei UI", Roboto, sans-serif;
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
    .header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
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
    .lang-btn {
      appearance: none;
      border: 1px solid var(--border, rgba(127, 127, 127, 0.28));
      background: rgba(127, 127, 127, 0.1);
      color: var(--foreground, var(--color-text-primary, #1f2328));
      border-radius: 999px;
      padding: 2px 8px;
      font: inherit;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 120ms ease;
    }
    .lang-btn:hover {
      background: rgba(127, 127, 127, 0.2);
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
      text-align: right;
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
      gap: 6px;
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
    }
    .bucket-name {
      font-weight: 500;
    }
    .bucket-reset {
      color: var(--muted-foreground, #64748b);
      white-space: nowrap;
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
        <h1 id="panel-title">${isEn ? 'Family Quota Monitor' : '家庭配额监控'}</h1>
      </div>
      <div class="header-actions">
        <span class="pill" id="mode-pill">${isEn ? 'Standby' : '待机'}</span>
        <button type="button" class="lang-btn" id="lang-toggle" title="${isEn ? '切换为简体中文' : 'Switch to English'}">${isEn ? '中文' : 'EN'}</button>
      </div>
    </div>

    <div class="hero-battery">
      <span class="hero-pct" id="hero-pct">--%</span>
      <span class="hero-sub" id="hero-sub">${isEn ? 'Waiting for local quota snapshot' : '等待本地配额快照就绪'}</span>
    </div>

    <div class="bucket-list" id="bucket-list"></div>

    <div class="flags" id="flags-box"></div>
  </section>

  <script>
    (function () {
      const COPY = {
        'zh-CN': {
          docTitle: '家庭配额',
          panelTitle: '家庭配额监控',
          toggleBtn: 'EN',
          toggleTitle: 'Switch to English (切换为英文)',
          modeStandby: '本地待机',
          modeBypass: '私人号直通',
          modeFamily: '家庭加密协同',
          modeRestricted: '受限零配额',
          modeLocal: '纯本地离线',
          heroBypassVal: '直通',
          heroBypassSub: '私人非家庭号物理断连 · 零采集 · 零同步',
          heroStandbySub: '本地配额快照尚未生成',
          heroPrimaryPrefix: '当前主控窗口：',
          heroAllHealthy: '全部配额窗口状态健康',
          untouched: '未使用 (满额)',
          resetDue: '即将重置',
          likelyReset: '预计已重置',
          minToReset: function (m) { return m + ' 分钟后重置'; },
          hourMin: function (h, m) { return h + '小时 ' + m + '分'; },
          dayHour: function (d, h) { return d + '天 ' + h + '小时'; },
          flagDisconnected: '云同步已物理断开',
          flagZeroPolling: '零外网轮询',
          flagCreditsLocked: '付费积分防扣硬锁已触发',
          flagCreditsReady: '零付费积分保护已就绪',
          flagPeerLeases: function (n) { return n + ' 个同伴重型租约运行中'; },
          flagPromptCredits: function (n) { return '可用提示积分：' + n; },
          flagFlowCredits: function (n) { return '工作流积分：' + n; },
          bucketNames: {
            '3p-5h': 'Claude / GPT (5小时)',
            '3p-weekly': 'Claude / GPT (7天周池)',
            'gemini-5h': 'Gemini 模型池 (5小时)',
            'gemini-weekly': 'Gemini 模型池 (7天周池)',
            'argon-5h': 'Argon 专项池 (5小时)',
            'argon-weekly': 'Argon 专项池 (7天周池)'
          }
        },
        'en': {
          docTitle: 'Family Quota',
          panelTitle: 'Family Quota Monitor',
          toggleBtn: '中文',
          toggleTitle: '切换为简体中文 (Switch to Chinese)',
          modeStandby: 'Local Standby',
          modeBypass: 'Personal Bypass',
          modeFamily: 'Family E2EE',
          modeRestricted: 'Restricted (0%)',
          modeLocal: 'Local Air-Gapped',
          heroBypassVal: 'Bypass',
          heroBypassSub: 'Air-gapped personal account · zero collection & zero sync',
          heroStandbySub: 'Local quota-state.json not generated yet',
          heroPrimaryPrefix: 'Primary window: ',
          heroAllHealthy: 'All tracked windows healthy',
          untouched: 'Untouched',
          resetDue: 'Reset due',
          likelyReset: 'Likely reset',
          minToReset: function (m) { return m + 'm to reset'; },
          hourMin: function (h, m) { return h + 'h ' + m + 'm'; },
          dayHour: function (d, h) { return d + 'd ' + h + 'h'; },
          flagDisconnected: 'Cloud Sync Disconnected',
          flagZeroPolling: 'Zero External Polling',
          flagCreditsLocked: 'AI Credits Hard-Lock Active',
          flagCreditsReady: 'Zero-Credit-Burn Ready',
          flagPeerLeases: function (n) { return n + ' Peer Lease(s) Active'; },
          flagPromptCredits: function (n) { return 'Prompt Credits: ' + n; },
          flagFlowCredits: function (n) { return 'Flow Credits: ' + n; },
          bucketNames: {
            '3p-5h': 'Claude & GPT (5h)',
            '3p-weekly': 'Claude & GPT (7d)',
            'gemini-5h': 'Gemini Pool (5h)',
            'gemini-weekly': 'Gemini Pool (7d)',
            'argon-5h': 'Argon Pool (5h)',
            'argon-weekly': 'Argon Pool (7d)'
          }
        }
      };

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
      const heroSubEl = document.getElementById('hero-sub');
      const listEl = document.getElementById('bucket-list');
      const flagsEl = document.getElementById('flags-box');

      function levelForPercent(pct, locked) {
        if (locked || pct <= 5) return 'crit';
        if (pct <= 20) return 'warn';
        return 'ok';
      }

      function formatRemainingTime(resetAtMs, t) {
        if (typeof resetAtMs !== 'number' || resetAtMs <= 0) return t.untouched;
        const diffMin = Math.round((resetAtMs - Date.now()) / 60000);
        if (diffMin <= 0) return t.resetDue;
        if (diffMin < 60) return t.minToReset(diffMin);
        const hrs = Math.floor(diffMin / 60);
        const mins = diffMin % 60;
        if (hrs < 24) return t.hourMin(hrs, mins);
        const days = Math.floor(hrs / 24);
        return t.dayHour(days, hrs % 24);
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
        const row = document.createElement('div');
        row.className = 'bucket-row';

        const meta = document.createElement('div');
        meta.className = 'bucket-meta';

        const localizedName = t.bucketNames[bucket.bucketId] || bucket.displayName || bucket.bucketId;
        const nameSpan = document.createElement('span');
        nameSpan.className = 'bucket-name';
        nameSpan.textContent = localizedName + ' (' + bucket.remainingPercent + '%)';

        const resetSpan = document.createElement('span');
        resetSpan.className = 'bucket-reset';
        resetSpan.textContent = bucket.likelyReset ? t.likelyReset : formatRemainingTime(bucket.resetAtMs, t);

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

      function computeTabTitleForLang(data, lang, t) {
        if (!data) return t.docTitle;
        if (lang === 'en' && typeof data.tabTitleEn === 'string') return data.tabTitleEn;
        if (lang === 'zh-CN' && typeof data.tabTitleZh === 'string') return data.tabTitleZh;
        return data.tabTitle || t.docTitle;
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

        if (!data) return;

        setHostTabTitle(computeTabTitleForLang(data, currentLang, t));
        listEl.replaceChildren();
        flagsEl.replaceChildren();

        if (data.personalBypass) {
          dotEl.dataset.level = 'idle';
          modeEl.textContent = t.modeBypass;
          heroPctEl.textContent = t.heroBypassVal;
          heroSubEl.textContent = t.heroBypassSub;
          const badge = document.createElement('span');
          badge.className = 'flag-item';
          badge.textContent = t.flagDisconnected;
          flagsEl.appendChild(badge);
          return;
        }

        if (data.status === 'standby') {
          dotEl.dataset.level = 'idle';
          modeEl.textContent = t.modeStandby;
          heroPctEl.textContent = '--%';
          heroSubEl.textContent = t.heroStandbySub;
          const badge = document.createElement('span');
          badge.className = 'flag-item';
          badge.textContent = t.flagZeroPolling;
          flagsEl.appendChild(badge);
          return;
        }

        const pct = typeof data.primaryPercent === 'number' ? data.primaryPercent : 100;
        const level = levelForPercent(pct, data.zeroCreditBurnLocked);
        dotEl.dataset.level = level;
        modeEl.textContent =
          data.mode === 'restricted_family'
            ? t.modeRestricted
            : data.mode === 'authorized_family' || data.mode === 'family_synced'
              ? t.modeFamily
              : t.modeLocal;
        heroPctEl.textContent = pct + '%';
        const primaryLabel = data.primaryBucketId ? (t.bucketNames[data.primaryBucketId] || data.primaryBucketId) : '';
        heroSubEl.textContent = primaryLabel
          ? t.heroPrimaryPrefix + primaryLabel
          : t.heroAllHealthy;

        const buckets = Array.isArray(data.buckets) ? data.buckets : [];
        for (const b of buckets) {
          listEl.appendChild(renderBucketRow(b, t));
        }

        const flagTexts = [];
        if (data.zeroCreditBurnLocked) {
          flagTexts.push(t.flagCreditsLocked);
        } else {
          flagTexts.push(t.flagCreditsReady);
        }
        if (typeof data.peerLeaseCount === 'number' && data.peerLeaseCount > 0) {
          flagTexts.push(t.flagPeerLeases(data.peerLeaseCount));
        }
        if (typeof data.aiCreditsPrompt === 'number') {
          flagTexts.push(t.flagPromptCredits(data.aiCreditsPrompt));
        }
        if (typeof data.aiCreditsFlow === 'number') {
          flagTexts.push(t.flagFlowCredits(data.aiCreditsFlow));
        }
        for (const text of flagTexts) {
          const item = document.createElement('span');
          item.className = 'flag-item';
          item.textContent = text;
          flagsEl.appendChild(item);
        }
      }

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
} = {}) {
  const cli = parseSidecarArgs(argv);
  const statePath = resolveQuotaStatePath({ dataDir: cli.dataDir, env });
  const envPort = Number.parseInt(String(env.ANTIGRAVITY_SIDECAR_WEB_PORT || ''), 10);
  const hasExplicitListenPort = Number.isInteger(listenPort) && listenPort >= 0 && listenPort <= 65535;
  const port = hasExplicitListenPort
    ? listenPort
    : cli.port || (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535 ? envPort : -1);

  let runtimeLocaleOverride = null;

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
          return { ok: true, locale: summary.locale, tabTitle: summary.tabTitle };
        },
        'POST'
      );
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
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, locale: summary.locale, tabTitle: summary.tabTitle }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'invalid_request' }));
      }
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
