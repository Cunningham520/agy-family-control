/**
 * Lightweight Antigravity Desktop Sidecar (`配额简栏`, v0.7.0) for agy-family-control.
 *
 * HONEST ARCHITECTURE DISCLOSURE (`U02`):
 *   - This auxiliary pane monitor itself reads ONLY local pre-computed `${PLUGIN_DATA}`
 *     JSON snapshots (`quota-state.json`, `config.json`, `account-profiles.json`,
 *     `local-grants-view.json`) with zero external network calls and zero Google OAuth
 *     or credential access.
 *   - Runs a lightweight local-only account switch watcher (`fs.watch` on `%APPDATA%\Antigravity\app_storage.json`
 *     + 3s loopback LS `GetUserStatus` check) that spawns `sync-detached.mjs --mode identity-probe` ONLY when
 *     local identity changes (0 cloud traffic in personal bypass), using a standalone `node` binary resolver.
 *   - It optionally hosts `composer-hud-bridge.mjs`, an optional UI enhancement layer that
 *     passively connects ONLY to verified Antigravity workbench targets on an already-open local loopback
 *     `DevToolsActivePort` (`127.0.0.1`) solely for inline Composer HUD overlays (zero `.lnk` shortcut
 *     tampering, zero V8 debuggers, zero credential access, masked emails, closure-token authenticated).
 *   - All core guardrails, MCP App controls, and native OS notifications work natively even
 *     when no DevTools port is present.
 */

import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  watch as fsWatch,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { personalMeter, resolveAntigravityUserDataDir, resolveSafeNodeExecutable, startComposerHudBridge } from './composer-hud-bridge.mjs';
import { isInQuietHoursOrDnd } from './win32-toast.mjs';

const BIND_HOST = '127.0.0.1';
const PPM_SCALE = 1_000_000;
export const SIDECAR_VERSION = '0.9.0';
export const DEFAULT_LOCALE = 'zh-CN';
const WIN32_FS_RETRY_DELAYS_MS = [15, 30, 60, 120];
const TRANSIENT_FS_CODES = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);
const SHARED_SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));

function sleepSyncMs(ms) {
  if (ms > 0) {
    Atomics.wait(SHARED_SLEEP_BUF, 0, 0, ms);
  }
}

function withWin32FsRetrySync(op) {
  let lastErr;
  for (let attempt = 0; attempt <= WIN32_FS_RETRY_DELAYS_MS.length; attempt++) {
    try {
      return op();
    } catch (err) {
      lastErr = err;
      const code = err && typeof err === 'object' ? err.code : '';
      if (!TRANSIENT_FS_CODES.has(code) || attempt === WIN32_FS_RETRY_DELAYS_MS.length) {
        throw err;
      }
      sleepSyncMs(WIN32_FS_RETRY_DELAYS_MS[attempt]);
    }
  }
  throw lastErr;
}

const CONFIG_SETTING_KEYS = [
  'composerHudEnabled',
  'composerLocalStatsEnabled',
  'composerCoexistCompact',
  'sidebarAccountSwitcherEnabled',
  'votePopupEnabled',
  'privacyBlurEnabled',
];

const SNAPSHOT_SETTING_KEYS = [
  'composerHudEnabled',
  'composerLocalStatsEnabled',
  'composerCoexistCompact',
  'sidebarAccountSwitcherEnabled',
  'votePopupEnabled',
];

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
 * Resolves the canonical surface-agnostic state directory (`%LOCALAPPDATA%\agy-family-control\state`
 * on Windows, `~/Library/Application Support/agy-family-control/state` on macOS,
 * `$XDG_STATE_HOME/agy-family-control` or `~/.local/state/agy-family-control` on Linux).
 */
export function resolveCanonicalStateDir(env = process.env, platform = process.platform) {
  const userHome =
    (platform !== 'win32' && env.HOME?.trim()) ||
    (typeof env.USERPROFILE === 'string' && env.USERPROFILE.trim()) ||
    (typeof env.HOME === 'string' && env.HOME.trim()) ||
    homedir();
  if (platform === 'win32') {
    const localAppData =
      (typeof env.LOCALAPPDATA === 'string' && env.LOCALAPPDATA.trim()) ||
      join(userHome, 'AppData', 'Local');
    return join(localAppData, 'agy-family-control', 'state');
  }
  if (platform === 'darwin') {
    return join(userHome, 'Library', 'Application Support', 'agy-family-control', 'state');
  }
  const xdgState =
    (typeof env.XDG_STATE_HOME === 'string' && isAbsolute(env.XDG_STATE_HOME.trim()) && env.XDG_STATE_HOME.trim()) ||
    join(userHome, '.local', 'state');
  return join(xdgState, 'agy-family-control');
}

const SURFACE_SCOPED_PLUGIN_DATA_RE =
  /(?:^|[\\/])(?:antigravity(?:-(?:cli|ide|acp|remote))?|(?:agy-sessions|\.gemini[\\/]sessions)[\\/][a-f0-9]{32})[\\/]plugin_data[\\/]agy-family-control[\\/]*$/i;

function hasSafeStateFiles(dir) {
  if (!dir) return false;
  try {
    const dirStat = lstatSync(dir, { throwIfNoEntry: false });
    if (!dirStat || !dirStat.isDirectory() || dirStat.isSymbolicLink()) return false;
    for (const name of ['config.json', 'quota-state.json', 'local-state.db']) {
      const fileStat = lstatSync(join(dir, name), { throwIfNoEntry: false });
      if (fileStat && fileStat.isFile() && !fileStat.isSymbolicLink()) return true;
    }
  } catch {
    return false;
  }
  return false;
}

function buildWorkerEnvWithPluginData(env, pluginDataDir) {
  const origFromEnv = typeof env?.AGY_FC_ORIGINAL_PLUGIN_DATA === 'string'
    ? env.AGY_FC_ORIGINAL_PLUGIN_DATA.trim()
    : '';
  const fcPd = typeof env?.AGY_FC_PLUGIN_DATA === 'string' ? env.AGY_FC_PLUGIN_DATA.trim() : '';
  const pd = typeof env?.PLUGIN_DATA === 'string' ? env.PLUGIN_DATA.trim() : '';
  const originalPluginData =
    origFromEnv ||
    (fcPd && SURFACE_SCOPED_PLUGIN_DATA_RE.test(fcPd) ? fcPd : '') ||
    (pd && SURFACE_SCOPED_PLUGIN_DATA_RE.test(pd) ? pd : '') ||
    fcPd ||
    pd ||
    '';
  return {
    ...env,
    ...(originalPluginData ? { AGY_FC_ORIGINAL_PLUGIN_DATA: originalPluginData } : {}),
    PLUGIN_DATA: pluginDataDir,
    AGY_FC_PLUGIN_DATA: pluginDataDir,
  };
}

/**
 * Resolves `${PLUGIN_DATA}` directory path safely without hardcoding usernames, matching
 * `packages/hooks`, `packages/cli`, and `packages/mcp-app` (`P1-L3`):
 * - Honors explicit `--data-dir`, `AGY_FC_DATA_DIR_OVERRIDE`, `AGY_FC_STATE_DIR`, or custom
 *   (non-surface-scoped) `PLUGIN_DATA` / `AGY_FC_PLUGIN_DATA` sandboxes;
 * - Redirects surface-scoped Antigravity Desktop/CLI/IDE/ACP/Remote/T3 Code/Orca `plugin_data`
 *   paths to the unified canonical state directory (falling back to populated legacy
 *   `~/.gemini/antigravity/plugin_data` or a populated pre-v0.9.0 redirected surface source dir
 *   only when canonical has no state files yet).
 */
export function resolvePluginDataDir({ dataDir = '', env = process.env, platform = process.platform } = {}) {
  if (typeof dataDir === 'string' && dataDir.trim()) {
    return resolve(dataDir.trim());
  }
  const override =
    (typeof env.AGY_FC_DATA_DIR_OVERRIDE === 'string' && env.AGY_FC_DATA_DIR_OVERRIDE.trim()) ||
    (typeof env.AGY_FC_STATE_DIR === 'string' && env.AGY_FC_STATE_DIR.trim()) ||
    '';
  if (override) {
    return resolve(override);
  }
  let redirectedSourceDir = null;
  for (const candidate of [env.AGY_FC_PLUGIN_DATA, env.PLUGIN_DATA]) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const trimmed = candidate.trim();
      if (!SURFACE_SCOPED_PLUGIN_DATA_RE.test(trimmed)) {
        return resolve(trimmed);
      }
      redirectedSourceDir = trimmed;
      break;
    }
  }
  const canonicalDir = resolveCanonicalStateDir(env, platform);
  if (hasSafeStateFiles(canonicalDir)) {
    return canonicalDir;
  }
  const userHome =
    (platform === 'win32'
      ? ((typeof env.USERPROFILE === 'string' && env.USERPROFILE.trim()) || (typeof env.HOME === 'string' && env.HOME.trim()))
      : ((typeof env.HOME === 'string' && env.HOME.trim()) || (typeof env.USERPROFILE === 'string' && env.USERPROFILE.trim()))) ||
    homedir();
  const legacyDir = join(userHome, '.gemini', 'antigravity', 'plugin_data', 'agy-family-control');
  if (hasSafeStateFiles(legacyDir)) {
    return legacyDir;
  }
  if (redirectedSourceDir && isAbsolute(redirectedSourceDir) && hasSafeStateFiles(redirectedSourceDir)) {
    return resolve(redirectedSourceDir);
  }
  return canonicalDir;
}

/**
 * Resolves the full path to `${PLUGIN_DATA}/quota-state.json`.
 */
export function resolveQuotaStatePath(options = {}) {
  return join(resolvePluginDataDir(options), 'quota-state.json');
}

/**
 * Builds a complete, strictly valid `@agy-family-control/core` v2 `LocalConfigSchema` object (`B-20`).
 */
export function createDefaultV2Config(overrides = {}) {
  return {
    schemaVersion: 2,
    locale: DEFAULT_LOCALE,
    deviceId: randomUUID(),
    familyId: null,
    hubApiBaseUrl: null,
    dashboardBaseUrl: null,
    privacyMode: 'e2ee_strict',
    personalAccountBlindIds: [],
    knownFamilyAccountBlindIds: [],
    adminPublicKeySpkiB64: null,
    clockOffsetMs: 0,
    proxyUrl: null,
    reportingPaused: false,
    cnyRate: 7.25,
    knownPolicyRevision: 0,
    knownPriceCatalogVersion: 0,
    swarmTreeCostCapMicroUsd: null,
    privacyBlurEnabled: false,
    lastConfigSalvageWarning: null,
    zeroCreditBurnEnabled: true,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: 150_000,
    economyTargetModel: 'gemini-2.5-pro',
    swarmPreflightMinRemainingPpm: 200_000,
    softWarn80Ppm: 800_000,
    sprintWarn95Ppm: 950_000,
    hardBlock100Ppm: 1_000_000,
    runawayLoopHardCapPpm: 1_050_000,
    composerHudEnabled: true,
    composerLocalStatsEnabled: true,
    composerCoexistCompact: true,
    sidebarAccountSwitcherEnabled: true,
    votePopupEnabled: true,
    experimentalLocalColdVaultSwap: false,
    ...overrides,
  };
}

function atomicWriteJsonFile(filePath, payload) {
  let tempPath = '';
  try {
    const dir = dirname(filePath);
    if (!existsSync(dir)) {
      withWin32FsRetrySync(() => mkdirSync(dir, { recursive: true }));
    }
    tempPath = `${filePath}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
    const serialized = JSON.stringify(payload, null, 2);
    withWin32FsRetrySync(() => writeFileSync(tempPath, serialized, { encoding: 'utf8', mode: 0o600 }));
    withWin32FsRetrySync(() => renameSync(tempPath, filePath));
    return true;
  } catch {
    if (tempPath && existsSync(tempPath)) {
      try {
        withWin32FsRetrySync(() => unlinkSync(tempPath));
      } catch {
        // Ignore best-effort cleanup
      }
    }
    return false;
  }
}

function readLocalJsonSafe(filePath) {
  if (!filePath) return null;
  try {
    const raw = withWin32FsRetrySync(() => readFileSync(filePath, 'utf8'));
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function readStoredConfig(statePath) {
  const parsed = readLocalJsonSafe(join(dirname(statePath), 'config.json'));
  return parsed && !Array.isArray(parsed) ? parsed : {};
}

function readStoredConfigLocale(statePath) {
  return normalizeLocale(readStoredConfig(statePath)?.locale);
}

function readSidecarPrefs(pluginDataDir) {
  const parsed = readLocalJsonSafe(join(pluginDataDir, 'sidecar-prefs.json'));
  const dndUntilMs =
    typeof parsed?.dndUntilMs === 'number' && Number.isFinite(parsed.dndUntilMs) && parsed.dndUntilMs > Date.now()
      ? parsed.dndUntilMs
      : null;
  const reminders = Array.isArray(parsed?.reminders)
    ? parsed.reminders.filter((r) => r && typeof r === 'object' && typeof r.id === 'string')
    : [];
  return { dndUntilMs, reminders };
}

function writeSidecarPrefs(pluginDataDir, prefs) {
  atomicWriteJsonFile(join(pluginDataDir, 'sidecar-prefs.json'), {
    dndUntilMs: typeof prefs?.dndUntilMs === 'number' ? prefs.dndUntilMs : null,
    reminders: Array.isArray(prefs?.reminders) ? prefs.reminders : [],
    updatedAtMs: Date.now(),
  });
}

function readHudSettings(statePath, parsedState = null) {
  const cfg = readStoredConfig(statePath);
  const pick = (key, fallback = true) => {
    if (typeof cfg?.[key] === 'boolean') return cfg[key];
    if (typeof parsedState?.[key] === 'boolean') return parsedState[key];
    return fallback;
  };
  return {
    composerHudEnabled: pick('composerHudEnabled', true),
    composerLocalStatsEnabled: pick('composerLocalStatsEnabled', true),
    composerCoexistCompact: pick('composerCoexistCompact', true),
    sidebarAccountSwitcherEnabled: pick('sidebarAccountSwitcherEnabled', true),
    votePopupEnabled: pick('votePopupEnabled', true),
    privacyBlurEnabled: pick('privacyBlurEnabled', false),
  };
}

function atomicPatchJsonFields(filePath, fieldPatch) {
  if (!existsSync(filePath) || !fieldPatch || typeof fieldPatch !== 'object') return false;
  const entries = Object.entries(fieldPatch);
  if (entries.length === 0) return true;
  try {
    const raw = withWin32FsRetrySync(() => readFileSync(filePath, 'utf8'));
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    let changed = false;
    for (const [key, value] of entries) {
      if (parsed[key] !== value) {
        parsed[key] = value;
        changed = true;
      }
    }
    if (!changed) return true;
    return atomicWriteJsonFile(filePath, parsed);
  } catch {
    return false;
  }
}

function atomicPatchJsonField(filePath, key, value) {
  return atomicPatchJsonFields(filePath, { [key]: value });
}

/**
 * Atomically patches `config.json` (initializing a complete valid v2 schema when absent — `B-20`)
 * and mirrors all allowed snapshot flags to `quota-state.json` in a SINGLE atomic RMW write
 * (eliminating the 5x RMW race window under concurrent sync refreshes).
 */
export function persistSettingsPatch(statePath, patch) {
  if (!patch || typeof patch !== 'object') return;
  const dir = dirname(statePath);
  const configPath = join(dir, 'config.json');

  const configPatch = {};
  for (const key of CONFIG_SETTING_KEYS) {
    if (typeof patch[key] === 'boolean') {
      configPatch[key] = patch[key];
    }
  }

  if (Object.keys(configPatch).length > 0) {
    if (!existsSync(configPath)) {
      const fullConfig = createDefaultV2Config(configPatch);
      atomicWriteJsonFile(configPath, fullConfig);
    } else {
      const existing = readLocalJsonSafe(configPath);
      if (existing && !Array.isArray(existing) && existing.schemaVersion === 2 && typeof existing.deviceId === 'string') {
        atomicWriteJsonFile(configPath, { ...existing, ...configPatch });
      } else {
        // Salvage fields into a valid v2 config rather than leaving a partial object (`B-20`)
        atomicWriteJsonFile(configPath, createDefaultV2Config({ ...(existing && !Array.isArray(existing) ? existing : {}), ...configPatch }));
      }
    }
  }

  const snapshotPatch = {};
  for (const key of SNAPSHOT_SETTING_KEYS) {
    if (typeof patch[key] === 'boolean') {
      snapshotPatch[key] = patch[key];
    }
  }
  if (Object.keys(snapshotPatch).length > 0) {
    atomicPatchJsonFields(statePath, snapshotPatch);
  }
}

function persistLocalePreference(statePath, nextLocale) {
  const valid = normalizeLocale(nextLocale);
  if (!valid) return;
  const dir = dirname(statePath);
  const configPath = join(dir, 'config.json');
  if (!existsSync(configPath)) {
    atomicWriteJsonFile(configPath, createDefaultV2Config({ locale: valid }));
  } else {
    atomicPatchJsonField(configPath, 'locale', valid);
  }
  atomicPatchJsonField(statePath, 'locale', valid);
}

function clampPercent(pct) {
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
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
    // Strictly tracks Antigravity model pools only — never Flow credits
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
    const budget = rawState.mode === 'authorized_family' && !rawState.pendingSwitch && rawState.activeAccountBlindId &&
      Array.isArray(rawState.myBucketBudgets) && rawState.myBucketBudgets.find(b => b?.bucketId === bucketId);
    const meter = personalMeter(budget, nowMs, {...item, resetAtMs, likelyReset}, rawState);
    normalized.push({
      bucketId,
      displayName: typeof item.displayName === 'string' && item.displayName.trim() ? item.displayName.trim() : bucketId,
      window: windowLabel,
      remainingPercent,
      ...(meter
        ? {
            personalMeter: meter,
            personalRemainingPercent: meter.remaining,
            personalUsedPercent: meter.displayUsedPercent,
            personalDisplayRemainingPercent: meter.displayRemainingPercent,
            poolRemainingPercent: remainingPercent,
            personalCapPercent: Math.round((meter.cap / 10_000) * 10) / 10,
            personalBasePercent: Math.round((meter.allocatedPpm / 10_000) * 10) / 10,
            personalBurstPercent: Math.round((meter.burstMaxPpm / 10_000) * 10) / 10,
            personalTailBurstPercent: Math.round((meter.tailBurstMaxPpm / 10_000) * 10) / 10,
            personalFreezeFloorPercent: Math.round((meter.freezeFloorPpm / 10_000) * 10) / 10,
            personalTailPoolFloorPercent: Math.round((meter.tailPoolFloorPpm / 10_000) * 10) / 10,
            personalApprovedExtraPercent: Math.round((meter.approvedExtraPpm / 10_000) * 10) / 10,
            personalElasticFrozen: Boolean(meter.elasticFrozen),
            personalTailReleaseActive: Boolean(meter.tailReleaseActive),
            limitStatus: meter.limitStatus,
            limitReason: meter.limitReason,
            deferredPersonalLock: Boolean(meter.deferredPersonalLock),
            provisionalUsage: Boolean(meter.provisionalUsage),
            verificationState: meter.verificationState,
          }
        : {
            limitStatus: !likelyReset && remainingPercent <= 0 ? 'pool_exhausted' : 'usable',
          }),
      resetAtMs,
      likelyReset,
    });
  }
  return normalized;
}

function extractPromptCreditsOnly(parsed) {
  const src = parsed?.credits || parsed?.aiCredits || null;
  if (!src || typeof src !== 'object') {
    return {
      available: null,
      monthly: null,
      unexpectedDrop: Boolean(parsed?.promptCreditsUnexpectedDrop),
    };
  }
  const available =
    typeof src.availablePromptCredits === 'number' && Number.isFinite(src.availablePromptCredits)
      ? src.availablePromptCredits
      : null;
  const monthly =
    typeof src.monthlyPromptCredits === 'number' && Number.isFinite(src.monthlyPromptCredits)
      ? src.monthlyPromptCredits
      : null;
  return {
    available,
    monthly,
    unexpectedDrop: Boolean(parsed?.promptCreditsUnexpectedDrop),
  };
}

function computeBindingBucketId(parsed, buckets) {
  if (typeof parsed?.bindingBucketId === 'string' && parsed.bindingBucketId.trim()) {
    return parsed.bindingBucketId.trim();
  }
  const active = buckets.filter((b) => !b.likelyReset);
  if (active.length === 0) return buckets[0]?.bucketId ?? null;
  const sorted = [...active].sort((a, b) => {
    if (a.remainingPercent !== b.remainingPercent) {
      return a.remainingPercent - b.remainingPercent;
    }
    const aWeekly = a.window === '7d' || a.bucketId.includes('weekly') ? 0 : 1;
    const bWeekly = b.window === '7d' || b.bucketId.includes('weekly') ? 0 : 1;
    return aWeekly - bWeekly;
  });
  return sorted[0]?.bucketId ?? null;
}

function readActiveAccountBadge(pluginDataDir, mode, personalBypass, pending = false) {
  const profilesStore = readLocalJsonSafe(join(pluginDataDir, 'account-profiles.json'));
  const profiles = Array.isArray(profilesStore?.profiles) ? profilesStore.profiles : [];
  const activeKey = typeof profilesStore?.activeProfileKey === 'string' ? profilesStore.activeProfileKey.toLowerCase() : '';
  const active = pending || mode === 'signed_out' || mode === 'local_standby' ? null :
    profiles.find((p) => p && String(p.profileKey || '').toLowerCase() === activeKey) || null;
  const isFamily =
    !personalBypass &&
    (mode === 'authorized_family' || mode === 'family_synced' || mode === 'restricted_family');
  return {
    isFamily,
    labelZh: pending ? '身份待确认' : personalBypass ? '个人独享' : mode === 'restricted_family' ? '家庭受限' :
      isFamily ? '家庭共享池' : mode === 'signed_out' ? '已退出' : '仅本机',
    labelEn: pending ? 'Verifying' : personalBypass ? 'Personal Only' : mode === 'restricted_family' ? 'Restricted' :
      isFamily ? 'Family Shared' : mode === 'signed_out' ? 'Signed out' : 'Local Only',
    displayName: typeof active?.displayName === 'string' ? active.displayName : '',
    alias: typeof active?.alias === 'string' ? active.alias : '',
  };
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
  hudStatus = null,
  sidecarPrefs = null,
} = {}) {
  const pluginDataDir = dirname(statePath);
  const cfg = readStoredConfig(statePath);
  const configLocale = normalizeLocale(cfg?.locale);
  const prefs = sidecarPrefs || readSidecarPrefs(pluginDataDir);
  const hudAttached = Boolean(hudStatus?.hudAttached);
  const activeTargets = Number(hudStatus?.activeTargets || 0);
  const quietHours = cfg?.quietHours && typeof cfg.quietHours === 'object' ? cfg.quietHours : null;
  const dndActive = isInQuietHoursOrDnd({
    quietHours,
    dndUntilMs: prefs.dndUntilMs,
    nowMs,
  });

  const extraBase = {
    version: SIDECAR_VERSION,
    hudAttached,
    activeTargets,
    dndUntilMs: prefs.dndUntilMs,
    dndActive,
    quietHours,
    reminders: prefs.reminders,
  };

  let parsed = null;
  let stateMissing = false;
  const stateWaitBuf = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const rawText = readFileSync(statePath, 'utf8');
      parsed = JSON.parse(rawText);
      stateMissing = false;
      break;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        stateMissing = true;
      } else {
        stateMissing = false;
      }
      if (attempt < 2) {
        try {
          Atomics.wait(stateWaitBuf, 0, 0, 4);
        } catch {
          // Ignore
        }
      }
    }
  }

  if (!parsed && stateMissing && !existsSync(statePath)) {
    const resolvedLocale = normalizeLocale(locale) || configLocale || DEFAULT_LOCALE;
    const standby = {
      status: 'standby',
      mode: 'local_standby',
      personalBypass: false,
      zeroCreditBurnLocked: false,
      creditHardLockActive: false,
      primaryBucketId: null,
      primaryPercent: null,
      bindingBucketId: null,
      burnRateByBucket: {},
      geminiFallbackHint: null,
      promptCredits: { available: null, monthly: null, unexpectedDrop: false },
      peerLeaseCount: 0,
      peerActiveLeases: [],
      pendingGrantCount: 0,
      reconciliationAlert: false,
      activeAccountBlindId: null,
      pendingSwitch: false,
      pendingRefreshJob: null,
      lastSelfBoostReceipt: null,
      poolVerification: [],
      usageThroughAtMs: null,
      accountBadge: readActiveAccountBadge(pluginDataDir, 'local_standby', false),
      settings: readHudSettings(statePath),
      updatedAtMs: null,
      quotaUpdatedAtMs: null,
      buckets: [],
      ...extraBase,
    };
    return attachLocalizedTitles(standby, resolvedLocale);
  }

  try {
    if (!parsed) throw new Error('unparseable_quota_state');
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
        creditHardLockActive: false,
        primaryBucketId: null,
        primaryPercent: null,
        bindingBucketId: null,
        burnRateByBucket: {},
        geminiFallbackHint: null,
        promptCredits: { available: null, monthly: null, unexpectedDrop: false },
        peerLeaseCount: 0,
        peerActiveLeases: [],
        pendingGrantCount: 0,
        reconciliationAlert: false,
        activeAccountBlindId: null,
        pendingSwitch: false,
        realtimeAvailable: false,
        pendingRefreshJob: null,
        lastSelfBoostReceipt: null,
        poolVerification: [],
        usageThroughAtMs: null,
        accountBadge: readActiveAccountBadge(pluginDataDir, 'personal_bypass', true),
        settings,
        updatedAtMs: typeof parsed?.updatedAtMs === 'number' ? parsed.updatedAtMs : null,
        quotaUpdatedAtMs:
          typeof parsed?.quotaUpdatedAtMs === 'number'
            ? parsed.quotaUpdatedAtMs
            : typeof parsed?.updatedAtMs === 'number'
              ? parsed.updatedAtMs
              : null,
        buckets: [],
        ...extraBase,
      };
      return attachLocalizedTitles(bypassSummary, resolvedLocale);
    }

    const buckets = normalizeBuckets(parsed, nowMs);
    const currentBuckets = buckets.filter(b => !b.likelyReset);
    const preferred5h =
      currentBuckets.find((b) => b.bucketId === '3p-5h') ||
      currentBuckets.find((b) => b.window === '5h') ||
      currentBuckets[0] ||
      null;

    const fiveHourBuckets = currentBuckets.filter((b) => b.window === '5h');
    const primaryBucket =
      fiveHourBuckets.length > 0
        ? fiveHourBuckets.reduce((min, cur) => (cur.remainingPercent < min.remainingPercent ? cur : min), fiveHourBuckets[0])
        : preferred5h;

    const promptCredits = extractPromptCreditsOnly(parsed);

    // `U14` Unified 6-tier contract: `<= 1%` stays `L5_CRITICAL` with `creditHardLockActive: true`;
    // only `0%`, explicit `zeroCreditBurnLocked === true`, or unexpected Prompt Credits drop triggers `L6_LOCKED`!
    const creditHardLockActive = Boolean(
      promptCredits.unexpectedDrop ||
        (parsed?.zeroCreditBurnEnabled !== false &&
          buckets.some((b) => !b.likelyReset && (b.poolRemainingPercent ?? b.remainingPercent) <= 1))
    );
    const zeroCreditBurnLocked = Boolean(
      parsed?.zeroCreditBurnLocked === true ||
        parsed?.creditsGuardTriggered === true ||
        parsed?.circuitBreaker?.locked === true ||
        promptCredits.unexpectedDrop === true ||
        buckets.some((b) => !b.likelyReset && (b.poolRemainingPercent ?? b.remainingPercent) <= 0)
    );

    const peerLeases = Array.isArray(parsed?.peerActiveLeases)
      ? parsed.peerActiveLeases.filter(
          (l) =>
            l &&
            !l.isOwnOtherDevice &&
            (typeof l.expiresAtMs !== 'number' || l.expiresAtMs > nowMs)
        )
      : [];

    const reconciliationAlert = Array.isArray(parsed?.reconciliation)
      ? parsed.reconciliation.some((r) => r && (r.status === 'alert_unattributed' || r.status === 'alert_ghost_drop'))
      : false;

    const quotaUpdatedAtMs = parsed?.quotaUpdatedAtMs ?? parsed?.sampledAtMs ?? null;
    const updatedAtMs =
      typeof parsed?.updatedAtMs === 'number' ? parsed.updatedAtMs : quotaUpdatedAtMs;

    const mode =
      typeof parsed?.mode === 'string' && parsed.mode
        ? parsed.mode
        : parsed?.familySynced
          ? 'family_synced'
          : 'local_only';

    const activeAccountBlindId =
      typeof parsed?.activeAccountBlindId === 'string' ? parsed.activeAccountBlindId : null;

    const grantsView = readLocalJsonSafe(join(pluginDataDir, 'local-grants-view.json'));
    const allGrants = Array.isArray(grantsView?.grants)
      ? grantsView.grants
      : Array.isArray(parsed?.pendingGrants)
        ? parsed.pendingGrants
        : [];
    const pendingGrantCount = parsed.pendingSwitch || mode !== 'authorized_family' ? 0 : allGrants.filter((g) => {
      if (!g || g.status !== 'pending' || g.myVote) return false;
      const reqId = String(g.requesterAccountBlindId || g.accountBlindId || '').toLowerCase();
      if (activeAccountBlindId && reqId && reqId === activeAccountBlindId.toLowerCase()) return false;
      return true;
    }).length;

    const summary = {
      status: 'ok',
      mode,
      personalBypass: false,
      zeroCreditBurnLocked,
      creditHardLockActive,
      primaryBucketId: primaryBucket ? primaryBucket.bucketId : null,
      primaryPercent: primaryBucket ? primaryBucket.remainingPercent : null,
      bindingBucketId: computeBindingBucketId(parsed, buckets),
      burnRateByBucket:
        parsed?.burnRateByBucket && typeof parsed.burnRateByBucket === 'object'
          ? parsed.burnRateByBucket
          : {},
      geminiFallbackHint:
        parsed?.geminiFallbackHint && typeof parsed.geminiFallbackHint === 'object'
          ? parsed.geminiFallbackHint
          : null,
      promptCredits,
      peerLeaseCount: peerLeases.length,
      peerActiveLeases: peerLeases,
      pendingGrantCount,
      reconciliationAlert,
      activeAccountBlindId,
      pendingSwitch: Boolean(parsed?.pendingSwitch),
      pendingRefreshJob:
        parsed?.pendingRefreshJob && typeof parsed.pendingRefreshJob === 'object'
          ? parsed.pendingRefreshJob
          : null,
      lastSelfBoostReceipt:
        parsed?.lastSelfBoostReceipt && typeof parsed.lastSelfBoostReceipt === 'object'
          ? parsed.lastSelfBoostReceipt
          : null,
      poolVerification: Array.isArray(parsed?.poolVerification) ? parsed.poolVerification : [],
      usageThroughAtMs: typeof parsed?.usageThroughAtMs === 'number' ? parsed.usageThroughAtMs : null,
      accountBadge: readActiveAccountBadge(pluginDataDir, mode, false, parsed.pendingSwitch),
      settings,
      updatedAtMs,
      quotaUpdatedAtMs,
      lastSyncAtMs: parsed?.syncHealth?.lastSuccessAtMs ?? null,
      realtimeAvailable: parsed?.realtimeAvailable !== false,
      buckets,
      ...extraBase,
    };
    return attachLocalizedTitles(summary, resolvedLocale);
  } catch {
    const resolvedLocale = normalizeLocale(locale) || configLocale || DEFAULT_LOCALE;
    const fallback = {
      status: 'standby',
      mode: 'local_standby',
      personalBypass: false,
      zeroCreditBurnLocked: false,
      creditHardLockActive: false,
      primaryBucketId: null,
      primaryPercent: null,
      bindingBucketId: null,
      burnRateByBucket: {},
      geminiFallbackHint: null,
      promptCredits: { available: null, monthly: null, unexpectedDrop: false },
      peerLeaseCount: 0,
      peerActiveLeases: [],
      pendingGrantCount: 0,
      reconciliationAlert: false,
      activeAccountBlindId: null,
      pendingSwitch: false,
      pendingRefreshJob: null,
      lastSelfBoostReceipt: null,
      poolVerification: [],
      usageThroughAtMs: null,
      accountBadge: readActiveAccountBadge(pluginDataDir, 'local_standby', false),
      settings: readHudSettings(statePath),
      updatedAtMs: null,
      quotaUpdatedAtMs: null,
      buckets: [],
      ...extraBase,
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
  return new Promise((resolveBody, reject) => {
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
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(raw));
      } catch {
        reject(new Error('invalid_json'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Renders the self-contained bilingual (`zh-CN` default + `中文 | EN` switch) HTML UI
 * for the Antigravity Desktop auxiliary pane (`配额简栏` / `Quota Mini`, v0.5.0).
 */
export function renderMonitorHtml({ locale = DEFAULT_LOCALE } = {}) {
  const initialLocale = normalizeLocale(locale) || DEFAULT_LOCALE;
  const isEn = initialLocale === 'en';

  return `<!doctype html>
<html lang="${initialLocale}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${isEn ? 'Quota Mini' : '配额简栏'}</title>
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
      --si-accent-ink: #071412;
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
      :root:not([data-theme="dark"]) {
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
        --si-accent-ink: #FFFFFF;
        --si-accent-dim: rgba(13, 148, 136, 0.10);
        --si-accent-border: rgba(13, 148, 136, 0.34);
        --si-tick-off: rgba(15, 23, 42, 0.11);
      }
    }
    :root[data-theme="light"] {
      color-scheme: light;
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
      --si-accent-ink: #FFFFFF;
      --si-accent-dim: rgba(13, 148, 136, 0.10);
      --si-accent-border: rgba(13, 148, 136, 0.34);
      --si-tick-off: rgba(15, 23, 42, 0.11);
    }
    :root[data-theme="dark"] {
      color-scheme: dark;
    }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    body {
      margin: 0;
      padding: 10px;
      background: var(--si-ground);
      color: var(--si-ink);
      font: 13px/1.46 "Microsoft YaHei UI", "PingFang SC", "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .panel {
      border: 1px solid var(--si-border);
      background: var(--si-surface);
      box-shadow: var(--si-inset);
      border-radius: 10px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--si-border);
    }
    .title-col {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .title-wrap {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }
    .sub-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 11.5px;
      color: var(--si-ink-meta);
      font-variant-numeric: tabular-nums;
    }
    .sub-meta .is-stale { color: #F97316; font-weight: 600; }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 5px;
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
      gap: 4px;
      min-height: 22px;
      font-size: 11.5px;
      font-weight: 600;
      padding: 1px 7px;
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
    .pill[data-tone="personal"] {
      border-color: rgba(16, 185, 129, 0.36);
      background: rgba(16, 185, 129, 0.11);
      color: #10B981;
    }
    .pill[data-tone="warn"] {
      border-color: rgba(249, 115, 22, 0.42);
      background: rgba(249, 115, 22, 0.12);
      color: #F97316;
    }
    .pill[data-tone="danger"] {
      border-color: rgba(239, 68, 68, 0.44);
      background: rgba(239, 68, 68, 0.12);
      color: #EF4444;
    }
    .act-btn {
      appearance: none;
      min-height: 28px;
      min-width: 28px;
      border: 1px solid var(--si-border-strong);
      background: var(--si-elevated);
      color: var(--si-ink);
      border-radius: 6px;
      padding: 0 8px;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      white-space: nowrap;
      transition: border-color 120ms ease, background 120ms ease, color 120ms ease;
    }
    .act-btn:hover {
      border-color: var(--si-accent-border);
      color: var(--si-accent);
    }
    .act-btn.is-active {
      border-color: var(--si-accent-border);
      background: var(--si-accent-dim);
      color: var(--si-accent);
    }
    .act-btn:disabled { opacity: 0.6; cursor: wait; }
    .status-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .hud-banner {
      background: var(--si-well);
      border: 1px solid var(--si-border);
      border-radius: 7px;
      padding: 7px 9px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
    }
    .hud-banner-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .hud-tip {
      font-size: 11.5px;
      color: var(--si-ink-meta);
      line-height: 1.42;
    }
    .hero-well {
      background: var(--si-well);
      border: 1px solid var(--si-border);
      border-radius: 8px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .hero-battery {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .hero-pct {
      font-size: 26px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.03em;
      line-height: 1.1;
    }
    .hero-badges {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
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
    .hero-sub { font-size: 12px; color: var(--si-ink-2); }
    .hero-note { font-size: 11.5px; color: var(--si-ink-meta); }
    .indicators-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px;
    }
    .ind-card {
      background: var(--si-well);
      border: 1px solid var(--si-border);
      border-radius: 6px;
      padding: 7px 9px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .ind-card.is-full { grid-column: 1 / -1; }
    .ind-card.is-alert {
      border-color: rgba(239, 68, 68, 0.44);
      background: rgba(239, 68, 68, 0.09);
    }
    .ind-card.is-warn {
      border-color: rgba(249, 115, 22, 0.42);
      background: rgba(249, 115, 22, 0.09);
    }
    .ind-label {
      font-size: 11px;
      color: var(--si-ink-meta);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .ind-val {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--si-ink);
      font-variant-numeric: tabular-nums;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bucket-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .bucket-card {
      background: var(--si-well);
      border: 1px solid var(--si-border);
      border-radius: 6px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .bucket-card.is-binding { border-color: var(--si-accent-border); }
    .bucket-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12px;
    }
    .bucket-name-wrap {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      flex: 1;
    }
    .bucket-name {
      font-weight: 600;
      color: var(--si-ink);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bucket-right {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .bucket-tier-tag {
      font-size: 11.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }
    .bell-btn {
      appearance: none;
      min-width: 28px;
      height: 28px;
      padding: 0 7px;
      border-radius: 5px;
      border: 1px solid var(--si-border);
      background: var(--si-surface);
      color: var(--si-ink-2);
      font: inherit;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
    }
    .bell-btn:hover { border-color: var(--si-accent-border); color: var(--si-accent); }
    .bell-btn.is-on {
      border-color: var(--si-accent-border);
      background: var(--si-accent-dim);
      color: var(--si-accent);
      font-weight: 600;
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
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      color: var(--si-ink-meta);
    }
    .bucket-usage { color: var(--si-ink-2); white-space: nowrap; }
    .bucket-reset {
      text-align: right;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .dnd-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 9px;
      border-radius: 7px;
      border: 1px solid var(--si-border);
      background: var(--si-well);
      font-size: 12px;
    }
    .hud-toggles {
      display: flex;
      flex-direction: column;
      gap: 4px;
      border-top: 1px solid var(--si-border);
      padding-top: 8px;
      font-size: 12px;
    }
    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 28px;
      padding: 2px 4px;
      border-radius: 5px;
      color: var(--si-ink-2);
      cursor: pointer;
    }
    .toggle-row:hover { color: var(--si-ink); background: var(--si-well); }
    .toggle-row input {
      accent-color: var(--si-accent);
      width: 16px;
      height: 16px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .cta-card {
      border-radius: 7px;
      border: 1px solid var(--si-accent-border);
      background: var(--si-accent-dim);
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
    }
    .cta-title { font-weight: 600; color: var(--si-accent); }
    .cta-desc { font-size: 11.5px; color: var(--si-ink-2); line-height: 1.42; }
    .flags {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      font-size: 11.5px;
      color: var(--si-ink-meta);
      border-top: 1px solid var(--si-border);
      padding-top: 8px;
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
    /* Small companion panel. Leave the original tier and alert colors intact. */
    :root { --si-ground:#0c1d28; --si-surface:#112733; --si-well:#10222e; --si-elevated:#1d3542; --si-accent:#8bcfc9; }
    @media (prefers-color-scheme:light) {
      :root:not([data-theme="dark"]) { --si-ground:#f4eedf; --si-surface:#fff9eb; --si-well:#f8f0df; --si-elevated:#eee5d3; --si-accent:#1e5363; }
    }
    :root[data-theme="light"] { --si-ground:#f4eedf; --si-surface:#fff9eb; --si-well:#f8f0df; --si-elevated:#eee5d3; --si-accent:#1e5363; }
    .panel { background-image:repeating-radial-gradient(circle at 92% 0%,transparent 0 9px,#b98e5810 9.5px 10px); }
    .header { margin:-12px -12px 0; padding:14px 12px; border-radius:9px 9px 0 0; flex-wrap:wrap; background:linear-gradient(95deg,#0a2436ee,#112d4188),repeating-radial-gradient(ellipse at 78% 140%,#d8b573 0 1px,transparent 1px 7px),linear-gradient(100deg,#132a38,#197b76),#102738; border-bottom:1px solid #b99865; --si-ink:#ffe4b8; --si-ink-2:#dae7e6; --si-ink-meta:#c8dce0; --si-well:#122839; --si-elevated:#1d3b4a; --si-accent:#9cded5; }
    .header h1 { font-family:Georgia,"Songti SC",serif; color:#ffebc6; letter-spacing:.04em; }
    .header-actions { flex-wrap:wrap; }
    @media(prefers-reduced-motion:no-preference) { .panel button { transition:background-color .2s, color .2s; } }

  </style>
</head>
<body>
  <section class="panel" aria-live="polite">
    <div class="header">
      <div class="title-col">
        <div class="title-wrap">
          <span class="dot" id="status-dot" data-level="idle"></span>
          <h1 id="panel-title">${isEn ? 'Family Quota Monitor' : '家庭配额监控'}</h1>
        </div>
        <div class="sub-meta">
          <span id="sub-tag">${isEn ? 'Quota Mini · v0.9.0' : '配额简栏 · v0.9.0'}</span>
          <span>·</span>
          <span id="updated-at">${isEn ? 'Not synced yet' : '等待首次更新'}</span>
        </div>
      </div>
      <div class="header-actions">
        <button type="button" class="act-btn" id="refresh-btn" title="${isEn ? 'Refresh quota snapshot' : '立即刷新配额快照'}">${isEn ? 'Refresh' : '刷新'}</button>
        <button type="button" class="act-btn" id="theme-toggle" title="${isEn ? 'Toggle Dark / Light theme' : '切换深色 / 浅色主题'}">☀/☾</button>
        <button type="button" class="act-btn" id="lang-toggle" title="${isEn ? '切换为简体中文' : 'Switch to English'}">${isEn ? '中文' : 'EN'}</button>
      </div>
    </div>

    <div class="status-strip">
      <span class="pill" id="mode-pill">${isEn ? 'Standby' : '待机'}</span>
      <span class="pill" id="account-pill">${isEn ? 'Local Only' : '本地离线'}</span>
      <span class="pill" id="pending-vote-pill" hidden></span>
    </div>

    <div class="hud-banner" id="hud-banner">
      <div class="hud-banner-row">
        <span class="pill" id="hud-attach-pill">${isEn ? 'No DevTools port · Native UI active' : '未检测到调试端口 · 仅原生面板可用'}</span>
        <button type="button" class="act-btn" id="hud-tip-toggle">${isEn ? 'Details' : '说明'}</button>
      </div>
      <div class="hud-tip" id="hud-tip-body" hidden></div>
    </div>

    <div class="hero-well">
      <div class="hero-battery">
        <span class="hero-pct" id="hero-pct">--%</span>
        <div class="hero-badges">
          <span class="hero-tier" id="hero-tier" hidden></span>
          <span class="pill" id="hardlock-badge" data-tone="warn" hidden></span>
        </div>
      </div>
      <span class="hero-sub" id="hero-sub">${isEn ? 'Waiting for local quota snapshot' : '等待本地配额快照就绪'}</span>
      <span class="hero-note" id="hero-note">${isEn ? 'Excludes Flow credits / Never auto-downgrades models' : '不含 Flow 积分 / 绝不自动降档模型'}</span>
    </div>

    <div class="indicators-grid" id="indicators-grid">
      <div class="ind-card" id="ind-binding">
        <span class="ind-label" id="lbl-ind-binding">${isEn ? 'Binding Bucket' : '当前瓶颈池'}</span>
        <span class="ind-val" id="val-ind-binding">--</span>
      </div>
      <div class="ind-card" id="ind-credits">
        <span class="ind-label" id="lbl-ind-credits">${isEn ? 'Prompt Credits' : '付费 AI 积分'}</span>
        <span class="ind-val" id="val-ind-credits">--</span>
      </div>
      <div class="ind-card is-full" id="ind-leases">
        <span class="ind-label">
          <span id="lbl-ind-leases">${isEn ? 'Peer 180s Heavy Leases' : '同伴 180s 重型并发租约'}</span>
          <button type="button" class="bell-btn" id="lease-remind-btn" hidden></button>
        </span>
        <span class="ind-val" id="val-ind-leases">--</span>
      </div>
    </div>

    <div class="bucket-list" id="bucket-list"></div>

    <div class="dnd-bar">
      <span id="dnd-label">${isEn ? 'Windows Toast & Vote Alerts' : 'Windows 通知与表决提醒'}</span>
      <button type="button" class="act-btn" id="dnd-btn">${isEn ? 'Focus 1h Mute' : '专注 1h 静音'}</button>
    </div>

    <div class="hud-toggles" id="hud-toggles">
      <label class="toggle-row">
        <span id="lbl-hud">${isEn ? 'Optional Composer Input HUD' : '可选输入框 6 档配额 HUD'}</span>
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
        <span id="lbl-vote-popup">${isEn ? 'Vote Toast & Safe Fallback Popup' : '提额表决通知与防误触弹窗'}</span>
        <input type="checkbox" id="chk-vote-popup" checked />
      </label>
      <label class="toggle-row">
        <span id="lbl-privacy-blur">${isEn ? 'Privacy Blur (Mask Names/Emails)' : '防窥模糊（遮蔽姓名/邮箱/头像）'}</span>
        <input type="checkbox" id="chk-privacy-blur" />
      </label>
    </div>

    <div class="cta-card">
      <span class="cta-title" id="cta-title">${isEn ? 'Need full governance & controls?' : '打开完整「家庭配额控制」控制舱'}</span>
      <span class="cta-desc" id="cta-desc">${isEn ? 'Switch to "Family Quota Control" or run /family-control for live family roster & permissions, votes, E2EE chat, accounts, and integrity checks.' : '切至「家庭配额控制」或在对话输入 /family-control，可查看实时家庭成员权限、提额投票、E2EE 群聊、账号管理与完整性自检。'}</span>
    </div>

    <div class="flags" id="flags-box"></div>
  </section>

  <script>
    (function () {
      const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const TIER_META = {
        l1: { code: 'L1', color: '#10B981', zh: '充裕', en: 'Plenty' },
        l2: { code: 'L2', color: '#0EA5E9', zh: '正常', en: 'Normal' },
        l3: { code: 'L3', color: '#EAB308', zh: '注意', en: 'Notice' },
        l4: { code: 'L4', color: '#F97316', zh: '预警', en: 'Warning' },
        l5: { code: 'L5', color: '#EF4444', zh: '危急', en: 'Critical' },
        l6: { code: 'L6', color: '#BE123C', zh: '已锁定', en: 'Locked' }
      };
      const COPY = {
        'zh-CN': {
          docTitle: '配额简栏',
          panelTitle: '家庭配额监控',
          subTag: '配额简栏 · v0.9.0',
          toggleBtn: 'EN',
          toggleTitle: 'Switch to English (切换为英文)',
          refreshBtn: '刷新',
          refreshingBtn: '刷新中…',
          themeTitle: '切换深色 / 浅色主题',
          modeStandby: '本地待机',
          modeBypass: '私人号直通',
          modeFamily: '家庭协同',
          modeRestricted: '受限零配额',
          modeLocal: '本地离线',
          hudAttachedFmt: function (n) { return '已附着输入框 HUD（' + n + ' 窗口）'; },
          hudDetached: '未检测到调试端口 · 仅原生面板可用',
          hudDetailsBtn: '说明',
          hudTipText: '核心护栏、MCP 控制舱与本简栏为 100% 原生零 CDP；输入框 HUD 为可选增强层，仅在 Antigravity 开启本机回环 DevToolsActivePort 时被动附着（不改 .lnk、不挂 V8 调试器、不碰 OAuth 凭据）。',
          pendingVotesFmt: function (n) { return n + ' 条待表决'; },
          hardLockActive: '防扣硬锁激活',
          hardLockReady: '防扣硬锁就绪',
          heroBypassVal: '直通',
          heroBypassSub: '私人非家庭号物理断连 · 零采集 · 零同步',
          heroStandbySub: '本地配额快照尚未生成，点击右上角刷新即可读取',
          heroPrimaryPrefix: '当前主控：',
          heroAllHealthy: '全部 Antigravity 配额窗口状态正常',
          heroNote: '不含 Flow 积分 / 绝不自动降档模型',
          indBinding: '当前瓶颈池',
          indCredits: '付费 AI 积分',
          indCreditsNone: '未检测到付费积分',
          indCreditsDrop: '检测到异常扣减！',
          indLeases: '同伴 180s 重型并发租约',
          indLeasesClear: '空闲 · 0 个同伴重任务',
          indLeasesBusy: function (n) { return n + ' 个同伴重型租约运行中（建议错峰）'; },
          remindReset: '重置提醒',
          remindResetOn: '已订重置',
          remindLease: '释放提醒',
          remindLeaseOn: '已订释放',
          dndLabel: 'Windows 通知与表决提醒',
          dndMutedFmt: function (m) { return '专注静音中（余 ' + m + 'm）'; },
          dndQuietActive: '静音时段生效中',
          dndBtnOn: '取消静音',
          dndBtnOff: '专注 1h 静音',
          ctaTitle: '打开完整「家庭配额控制」控制舱',
          ctaDesc: '切至右侧「家庭配额控制」MCP 面板或在对话输入 /family-control，可查看实时家庭成员权限、提额投票、E2EE 群聊、账号管理与完整性自检。',
          updatedNever: '尚未采样',
          updatedJustNow: '刚刚更新',
          updatedMinAgo: function (m) { return '更新于 ' + m + ' 分钟前'; },
          updatedHourAgo: function (h) { return '更新于 ' + h + ' 小时前'; },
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
          etaFmt: function (m) { return '预计 ~' + Math.round(m) + 'm 耗尽'; },
          flagDisconnected: '云同步已物理断开',
          flagZeroPolling: '零外网轮询',
          flagCreditsLocked: '付费积分防扣硬锁已激活',
          flagCreditsReady: '6 档色标守护中（不自动降档）',
          flagDriftAlert: '检测到未上报用量差额（请核对 6 席矩阵）',
          lblHud: '可选输入框 6 档配额 HUD',
          lblCoexist: '与 agy-powertools 共存时精简显示',
          lblLocalStats: '本地上下文与速率（绝不上传）',
          lblSidebarSwitcher: '左下角悬浮账号切换入口',
          lblVotePopup: '提额表决通知与防误触弹窗',
          lblPrivacyBlur: '防窥模糊（遮蔽姓名/邮箱/头像）',
          genericPool: 'Antigravity 配额池',
          thirdPartyPrefix: '第三方模型 ',
          win5hSuffix: ' · 5小时限额',
          winWeeklySuffix: ' · 周限额（7天滚动）',
          bucketNames: {
            '3p-5h': 'Claude / GPT 第三方模型 · 5小时限额',
            '3p-weekly': 'Claude / GPT 第三方模型 · 周限额（7天滚动）',
            'gemini-5h': 'Gemini 模型 · 5小时限额',
            'gemini-weekly': 'Gemini 模型 · 周限额（7天滚动）',
            'argon-5h': '前沿实验模型 · 5小时限额',
            'argon-weekly': '前沿实验模型 · 周限额（7天滚动）'
          },
          bucketShort: {
            '3p-5h': 'Claude/GPT 5小时',
            '3p-weekly': 'Claude/GPT 周限额',
            'gemini-5h': 'Gemini 5小时',
            'gemini-weekly': 'Gemini 周限额',
            'argon-5h': '实验模型 5小时',
            'argon-weekly': '实验模型 周限额'
          }
        },
        'en': {
          docTitle: 'Quota Mini',
          panelTitle: 'Family Quota Monitor',
          subTag: 'Quota Mini · v0.9.0',
          toggleBtn: '中文',
          toggleTitle: '切换为简体中文 (Switch to Chinese)',
          refreshBtn: 'Refresh',
          refreshingBtn: 'Syncing...',
          themeTitle: 'Toggle Dark / Light theme',
          modeStandby: 'Standby',
          modeBypass: 'Personal Bypass',
          modeFamily: 'Family E2EE',
          modeRestricted: 'Restricted (0%)',
          modeLocal: 'Local Offline',
          hudAttachedFmt: function (n) { return 'Composer HUD Attached (' + n + ')'; },
          hudDetached: 'No DevTools port · Native UI active',
          hudDetailsBtn: 'Info',
          hudTipText: 'Core hooks, MCP App, and this panel are 100% native zero-CDP. The inline Composer HUD is optional and passively reads an already-open local loopback DevToolsActivePort (zero .lnk edits, zero V8 debuggers, zero credential access).',
          pendingVotesFmt: function (n) { return n + ' Pending Vote' + (n > 1 ? 's' : ''); },
          hardLockActive: 'Credit Hard-Lock Active',
          hardLockReady: 'Credit Hard-Lock Armed',
          heroBypassVal: 'Bypass',
          heroBypassSub: 'Air-gapped personal account · 0 bytes collected or synced',
          heroStandbySub: 'No local snapshot yet — click Refresh above to sample',
          heroPrimaryPrefix: 'Primary: ',
          heroAllHealthy: 'All Antigravity quota windows healthy',
          heroNote: 'Excludes Flow credits / Never auto-downgrades models',
          indBinding: 'Binding Bucket',
          indCredits: 'Prompt Credits',
          indCreditsNone: 'No paid credits field',
          indCreditsDrop: 'Unexpected drop detected!',
          indLeases: 'Peer 180s Heavy Leases',
          indLeasesClear: 'Clear · 0 active peer tasks',
          indLeasesBusy: function (n) { return n + ' peer heavy lease(s) active (stagger)'; },
          remindReset: 'Notify reset',
          remindResetOn: 'Reset armed',
          remindLease: 'Notify free',
          remindLeaseOn: 'Free armed',
          dndLabel: 'Windows Toast & Vote Alerts',
          dndMutedFmt: function (m) { return 'Focus muted (' + m + 'm left)'; },
          dndQuietActive: 'Quiet hours active',
          dndBtnOn: 'Unmute',
          dndBtnOff: 'Focus 1h Mute',
          ctaTitle: 'Open Full "Family Quota Control" Panel',
          ctaDesc: 'Switch to the "Family Quota Control" MCP App pane or run /family-control for live family roster & permissions, votes, E2EE chat, accounts, and integrity checks.',
          updatedNever: 'Not sampled',
          updatedJustNow: 'Updated just now',
          updatedMinAgo: function (m) { return 'Updated ' + m + 'm ago'; },
          updatedHourAgo: function (h) { return 'Updated ' + h + 'h ago'; },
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
          etaFmt: function (m) { return 'ETA ~' + Math.round(m) + 'm'; },
          flagDisconnected: 'Cloud Sync Disconnected',
          flagZeroPolling: 'Zero External Polling',
          flagCreditsLocked: 'AI Credits Hard-Lock Active',
          flagCreditsReady: '6-Tier Guard Active (No Auto-Downgrade)',
          flagDriftAlert: 'Unattributed pool gap detected',
          lblHud: 'Optional Composer Input HUD',
          lblCoexist: 'Compact When Coexisting with Powertools',
          lblLocalStats: 'Local Context & Speed (Never Uploaded)',
          lblSidebarSwitcher: 'Sidebar Floating Account Switcher',
          lblVotePopup: 'Vote Toast & Safe Fallback Popup',
          lblPrivacyBlur: 'Privacy Blur (Mask Names/Emails)',
          genericPool: 'Antigravity Quota Pool',
          thirdPartyPrefix: 'Third-Party ',
          win5hSuffix: ' · 5-Hour Limit',
          winWeeklySuffix: ' · Weekly Limit (7d Rolling)',
          bucketNames: {
            '3p-5h': 'Claude / GPT · 5-Hour Limit',
            '3p-weekly': 'Claude / GPT · Weekly Limit (7d Rolling)',
            'gemini-5h': 'Gemini · 5-Hour Limit',
            'gemini-weekly': 'Gemini · Weekly Limit (7d Rolling)',
            'argon-5h': 'Frontier Experimental · 5-Hour Limit',
            'argon-weekly': 'Frontier Experimental · Weekly Limit (7d Rolling)'
          },
          bucketShort: {
            '3p-5h': 'Claude/GPT 5h',
            '3p-weekly': 'Claude/GPT Weekly',
            'gemini-5h': 'Gemini 5h',
            'gemini-weekly': 'Gemini Weekly',
            'argon-5h': 'Experimental 5h',
            'argon-weekly': 'Experimental Weekly'
          }
        }
      };

      function pad2(n) { return n < 10 ? '0' + n : String(n); }

      function formatBucketLabel(bucketId, t, shortMode) {
        const key = String(bucketId || '').trim().toLowerCase();
        if (shortMode && t.bucketShort[key]) return t.bucketShort[key];
        if (!shortMode && t.bucketNames[key]) return t.bucketNames[key];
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
        if (diffMin < 60) cd = t.minToReset(diffMin);
        else {
          const hrs = Math.floor(diffMin / 60);
          const mins = diffMin % 60;
          if (hrs < 24) cd = t.hourMin(hrs, pad2(mins));
          else cd = t.dayHour(Math.floor(hrs / 24), hrs % 24);
        }
        return cd + ' · ' + formatExactClock(resetAtMs, nowMs, t);
      }

      function readSavedPref(key) {
        try { return window.localStorage ? window.localStorage.getItem(key) : null; } catch { return null; }
      }
      function savePref(key, val) {
        try { if (window.localStorage) window.localStorage.setItem(key, val); } catch {}
      }

      let userPinnedLocale = (function () {
        const v = readSavedPref('agy_fc_locale');
        return v === 'en' || v === 'zh-CN' ? v : null;
      })();
      let currentLang = userPinnedLocale || '${initialLocale}';
      let currentTheme = (function () {
        const v = readSavedPref('agy_fc_theme');
        return v === 'light' || v === 'dark' ? v : '';
      })();
      if (currentTheme) document.documentElement.setAttribute('data-theme', currentTheme);

      let lastData = null;
      let isRefreshing = false;

      const $ = (id) => document.getElementById(id);
      const panelTitleEl = $('panel-title');
      const subTagEl = $('sub-tag');
      const updatedAtEl = $('updated-at');
      const dotEl = $('status-dot');
      const modeEl = $('mode-pill');
      const accountEl = $('account-pill');
      const pendingVoteEl = $('pending-vote-pill');
      const hudAttachEl = $('hud-attach-pill');
      const hudTipToggleEl = $('hud-tip-toggle');
      const hudTipBodyEl = $('hud-tip-body');
      const refreshBtnEl = $('refresh-btn');
      const themeBtnEl = $('theme-toggle');
      const langBtnEl = $('lang-toggle');
      const heroPctEl = $('hero-pct');
      const heroTierEl = $('hero-tier');
      const hardlockBadgeEl = $('hardlock-badge');
      const heroSubEl = $('hero-sub');
      const heroNoteEl = $('hero-note');
      const indBindingValEl = $('val-ind-binding');
      const indCreditsCardEl = $('ind-credits');
      const indCreditsValEl = $('val-ind-credits');
      const indLeasesCardEl = $('ind-leases');
      const indLeasesValEl = $('val-ind-leases');
      const leaseRemindBtnEl = $('lease-remind-btn');
      const listEl = $('bucket-list');
      const dndLabelEl = $('dnd-label');
      const dndBtnEl = $('dnd-btn');
      const flagsEl = $('flags-box');
      const ctaTitleEl = $('cta-title');
      const ctaDescEl = $('cta-desc');

      const chkHudEl = $('chk-hud');
      const chkCoexistEl = $('chk-coexist');
      const chkLocalStatsEl = $('chk-local-stats');
      const chkSidebarSwitcherEl = $('chk-sidebar-switcher');
      const chkVotePopupEl = $('chk-vote-popup');
      const chkPrivacyBlurEl = $('chk-privacy-blur');

      // Unified 6-tier thresholds (50/70/85/95/100%): <=1% stays l5 unless explicitly hard-locked or 0%
      function levelForPercent(pct, hardLocked) {
        if (hardLocked) return 'l6';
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
        } catch {}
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

      async function postJson(path, body) {
        const fetcher = getFetcher();
        const res = await fetcher(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body || {})
        });
        return res.json().catch(() => ({ ok: res.ok }));
      }

      function hasReminder(reminders, kind, bucketId) {
        if (!Array.isArray(reminders)) return false;
        const key = kind + ':' + String(bucketId || '*').toLowerCase();
        return reminders.some((r) => r && r.id === key);
      }

      function renderBucketRow(bucket, data, t) {
        const estimated = Boolean(bucket.likelyReset || (typeof bucket.resetAtMs === 'number' && bucket.resetAtMs > 0 && bucket.resetAtMs <= Date.now()));
        const rem = bucket.remainingPercent;
        const used = Math.round((100 - rem) * 10) / 10;
        const level = levelForPercent(rem, rem <= 0);
        const tier = TIER_META[level];
        const isBinding = Boolean(data.bindingBucketId && String(data.bindingBucketId).toLowerCase() === String(bucket.bucketId).toLowerCase());
        const burnInfo = data.burnRateByBucket && data.burnRateByBucket[bucket.bucketId];

        const card = document.createElement('div');
        card.className = isBinding ? 'bucket-card is-binding' : 'bucket-card';

        const head = document.createElement('div');
        head.className = 'bucket-head';

        const nameWrap = document.createElement('div');
        nameWrap.className = 'bucket-name-wrap';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'bucket-name';
        nameSpan.textContent = formatBucketLabel(bucket.bucketId, t, false);
        if (bucket.poolRemainingPercent != null) {
          const hasElastic = typeof bucket.personalBurstPercent === 'number' && typeof bucket.personalBasePercent === 'number' && bucket.personalBurstPercent > bucket.personalBasePercent;
          const capTag = bucket.personalTailReleaseActive
            ? (currentLang === 'en' ? ' (Tail ' + bucket.personalCapPercent + '%)' : '（尾盘放宽 ' + bucket.personalCapPercent + '%）')
            : (bucket.personalElasticFrozen && hasElastic
                ? (currentLang === 'en' ? ' (Base ' + bucket.personalCapPercent + '%, <' + bucket.personalFreezeFloorPercent + '%)' : '（收紧保底 ' + bucket.personalCapPercent + '%）')
                : (hasElastic
                    ? (currentLang === 'en' ? ' (Elastic ' + bucket.personalCapPercent + '%)' : '（弹性 ' + bucket.personalCapPercent + '%）')
                    : ''));
          nameSpan.textContent += currentLang === 'en'
            ? ' · My share left (est.) ' + bucket.personalRemainingPercent + '%' + capTag + ' · Pool left ' + bucket.poolRemainingPercent + '%'
            : ' · 本人份额剩余（估算）' + bucket.personalRemainingPercent + '%' + capTag + ' · 全家剩余 ' + bucket.poolRemainingPercent + '%';
        }
        nameWrap.appendChild(nameSpan);

        const rightWrap = document.createElement('div');
        rightWrap.className = 'bucket-right';

        const tierSpan = document.createElement('span');
        tierSpan.className = 'bucket-tier-tag';
        tierSpan.style.color = tier.color;
        tierSpan.textContent = tier.code + ' ' + (currentLang === 'en' ? tier.en : tier.zh);
        rightWrap.appendChild(tierSpan);

        if (!estimated && rem < 100 && typeof bucket.resetAtMs === 'number' && bucket.resetAtMs > Date.now()) {
          const armed = hasReminder(data.reminders, 'bucket_reset', bucket.bucketId);
          const bell = document.createElement('button');
          bell.type = 'button';
          bell.className = armed ? 'bell-btn is-on' : 'bell-btn';
          bell.textContent = (armed ? '🔔 ' : '🔕 ') + (armed ? t.remindResetOn : t.remindReset);
          bell.addEventListener('click', async function () {
            await postJson('/api/reminders', {
              kind: 'bucket_reset',
              bucketId: bucket.bucketId,
              targetAtMs: bucket.resetAtMs,
              toggle: true
            });
            void refresh();
          });
          rightWrap.appendChild(bell);
        }

        head.appendChild(nameWrap);
        head.appendChild(rightWrap);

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
        tierSpan.hidden = track.hidden = estimated;
        let usageText = estimated ? (currentLang === 'en' ? 'Awaiting a reading' : '等待读数') : t.usageFmt(rem, used, false);
        if (!estimated && burnInfo && typeof burnInfo.minutesToExhaust === 'number' && burnInfo.minutesToExhaust > 0 && burnInfo.willExhaustBeforeReset) {
          usageText += ' · ' + t.etaFmt(burnInfo.minutesToExhaust);
        }
        usageSpan.textContent = usageText;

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

      function renderUpdatedAge(tsMs, t) {
        updatedAtEl.classList.remove('is-stale');
        if (typeof tsMs !== 'number' || tsMs <= 0) {
          updatedAtEl.textContent = t.updatedNever;
          return;
        }
        const diffMin = Math.floor(Math.max(0, Date.now() - tsMs) / 60000);
        if (diffMin < 1) {
          updatedAtEl.textContent = t.updatedJustNow;
        } else if (diffMin < 60) {
          updatedAtEl.textContent = t.updatedMinAgo(diffMin);
          if (diffMin >= 10) updatedAtEl.classList.add('is-stale');
        } else {
          updatedAtEl.textContent = t.updatedHourAgo(Math.floor(diffMin / 60));
          updatedAtEl.classList.add('is-stale');
        }
      }

      function render(data) {
        if (data && !userPinnedLocale && (data.locale === 'en' || data.locale === 'zh-CN')) {
          currentLang = data.locale;
        }
        const t = COPY[currentLang] || COPY['zh-CN'];
        document.documentElement.lang = currentLang;
        document.title = t.docTitle;
        panelTitleEl.textContent = t.panelTitle;
        subTagEl.textContent = t.subTag;
        langBtnEl.textContent = t.toggleBtn;
        langBtnEl.title = t.toggleTitle;
        themeBtnEl.title = t.themeTitle;
        refreshBtnEl.textContent = isRefreshing ? t.refreshingBtn : t.refreshBtn;
        heroNoteEl.textContent = t.heroNote;
        hudTipToggleEl.textContent = t.hudDetailsBtn;
        hudTipBodyEl.textContent = t.hudTipText;
        $('lbl-ind-binding').textContent = t.indBinding;
        $('lbl-ind-credits').textContent = t.indCredits;
        $('lbl-ind-leases').textContent = t.indLeases;
        $('lbl-hud').textContent = t.lblHud;
        $('lbl-coexist').textContent = t.lblCoexist;
        $('lbl-local-stats').textContent = t.lblLocalStats;
        $('lbl-sidebar-switcher').textContent = t.lblSidebarSwitcher;
        $('lbl-vote-popup').textContent = t.lblVotePopup;
        $('lbl-privacy-blur').textContent = t.lblPrivacyBlur;
        ctaTitleEl.textContent = t.ctaTitle;
        ctaDescEl.textContent = t.ctaDesc;

        if (!data) return;

        renderUpdatedAge(data.quotaUpdatedAtMs, t);

        if (data.settings) {
          chkHudEl.checked = data.settings.composerHudEnabled !== false;
          chkCoexistEl.checked = data.settings.composerCoexistCompact !== false;
          chkLocalStatsEl.checked = data.settings.composerLocalStatsEnabled !== false;
          chkSidebarSwitcherEl.checked = data.settings.sidebarAccountSwitcherEnabled !== false;
          chkVotePopupEl.checked = data.settings.votePopupEnabled !== false;
          chkPrivacyBlurEl.checked = data.settings.privacyBlurEnabled === true;
        }

        // HUD passive-CDP honest attachment badge (U02)
        if (data.hudAttached) {
          hudAttachEl.dataset.tone = 'family';
          hudAttachEl.textContent = t.hudAttachedFmt(data.activeTargets || 1);
        } else {
          hudAttachEl.dataset.tone = 'warn';
          hudAttachEl.textContent = t.hudDetached;
        }

        // Account identity pill (Personal Only vs Family Shared)
        const badge = data.accountBadge || {};
        accountEl.textContent = currentLang === 'en' ? (badge.labelEn || t.modeLocal) : (badge.labelZh || t.modeLocal);
        accountEl.dataset.tone = data.personalBypass ? 'personal' : badge.isFamily ? 'family' : '';

        // Pending votes badge
        if (typeof data.pendingGrantCount === 'number' && data.pendingGrantCount > 0) {
          pendingVoteEl.hidden = false;
          pendingVoteEl.dataset.tone = 'danger';
          pendingVoteEl.textContent = t.pendingVotesFmt(data.pendingGrantCount);
        } else {
          pendingVoteEl.hidden = true;
        }

        // DND / Focus 1h mute bar (U22)
        const dndLeftMin =
          typeof data.dndUntilMs === 'number' && data.dndUntilMs > Date.now()
            ? Math.max(1, Math.ceil((data.dndUntilMs - Date.now()) / 60000))
            : 0;
        if (dndLeftMin > 0) {
          dndLabelEl.textContent = t.dndMutedFmt(dndLeftMin);
          dndBtnEl.textContent = t.dndBtnOn;
          dndBtnEl.classList.add('is-active');
        } else if (data.dndActive) {
          dndLabelEl.textContent = t.dndQuietActive;
          dndBtnEl.textContent = t.dndBtnOff;
          dndBtnEl.classList.remove('is-active');
        } else {
          dndLabelEl.textContent = t.dndLabel;
          dndBtnEl.textContent = t.dndBtnOff;
          dndBtnEl.classList.remove('is-active');
        }

        setHostTabTitle(computeTabTitleForLang(data, currentLang, t));
        listEl.replaceChildren();
        flagsEl.replaceChildren();

        if (data.personalBypass) {
          dotEl.dataset.level = 'idle';
          modeEl.dataset.tone = 'personal';
          modeEl.textContent = t.modeBypass;
          heroPctEl.textContent = t.heroBypassVal;
          heroPctEl.style.color = '';
          heroTierEl.hidden = true;
          hardlockBadgeEl.hidden = true;
          heroSubEl.textContent = t.heroBypassSub;
          indBindingValEl.textContent = '--';
          indCreditsValEl.textContent = '--';
          indCreditsCardEl.classList.remove('is-alert');
          indLeasesValEl.textContent = '--';
          indLeasesCardEl.classList.remove('is-warn');
          leaseRemindBtnEl.hidden = true;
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
          hardlockBadgeEl.hidden = true;
          heroSubEl.textContent = t.heroStandbySub;
          indBindingValEl.textContent = '--';
          indCreditsValEl.textContent = t.indCreditsNone;
          indCreditsCardEl.classList.remove('is-alert');
          indLeasesValEl.textContent = t.indLeasesClear;
          indLeasesCardEl.classList.remove('is-warn');
          leaseRemindBtnEl.hidden = true;
          appendFlag(t.flagZeroPolling, false);
          return;
        }

        const pct = typeof data.primaryPercent === 'number' ? data.primaryPercent : 100;
        const level = levelForPercent(pct, Boolean(data.zeroCreditBurnLocked));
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

        if (data.zeroCreditBurnLocked || data.creditHardLockActive) {
          hardlockBadgeEl.hidden = false;
          hardlockBadgeEl.dataset.tone = data.zeroCreditBurnLocked ? 'danger' : 'warn';
          hardlockBadgeEl.textContent = data.zeroCreditBurnLocked ? t.hardLockActive : t.hardLockReady;
        } else {
          hardlockBadgeEl.hidden = true;
        }

        const primaryLabel = data.primaryBucketId ? formatBucketLabel(data.primaryBucketId, t, false) : '';
        heroSubEl.textContent = primaryLabel ? t.heroPrimaryPrefix + primaryLabel : t.heroAllHealthy;

        // Separate indicators: Binding Bucket, Prompt Credits, Peer Leases
        indBindingValEl.textContent = data.bindingBucketId
          ? formatBucketLabel(data.bindingBucketId, t, true)
          : '--';

        const pc = data.promptCredits || {};
        indCreditsCardEl.classList.toggle('is-alert', Boolean(pc.unexpectedDrop));
        if (pc.unexpectedDrop) {
          indCreditsValEl.textContent = t.indCreditsDrop;
        } else if (typeof pc.available === 'number') {
          indCreditsValEl.textContent =
            typeof pc.monthly === 'number' && pc.monthly > 0
              ? pc.available + ' / ' + pc.monthly
              : String(pc.available);
        } else {
          indCreditsValEl.textContent = t.indCreditsNone;
        }

        const peerCnt = typeof data.peerLeaseCount === 'number' ? data.peerLeaseCount : 0;
        indLeasesCardEl.classList.toggle('is-warn', peerCnt > 0);
        indLeasesValEl.textContent = peerCnt > 0 ? t.indLeasesBusy(peerCnt) : t.indLeasesClear;
        if (peerCnt > 0) {
          const leaseArmed = hasReminder(data.reminders, 'lease_release', '*');
          leaseRemindBtnEl.hidden = false;
          leaseRemindBtnEl.className = leaseArmed ? 'bell-btn is-on' : 'bell-btn';
          leaseRemindBtnEl.textContent = (leaseArmed ? '🔔 ' : '🔕 ') + (leaseArmed ? t.remindLeaseOn : t.remindLease);
        } else {
          leaseRemindBtnEl.hidden = true;
        }

        const buckets = Array.isArray(data.buckets)
          ? data.buckets.filter((b) => b && String(b.bucketId || '').toLowerCase().indexOf('flow') === -1)
          : [];
        for (const b of buckets) {
          listEl.appendChild(renderBucketRow(b, data, t));
        }

        if (data.zeroCreditBurnLocked) {
          appendFlag(t.flagCreditsLocked, true);
        } else {
          appendFlag(t.flagCreditsReady, false);
        }
        if (data.reconciliationAlert) {
          appendFlag(t.flagDriftAlert, true);
        }
      }

      hudTipToggleEl.addEventListener('click', function () {
        hudTipBodyEl.hidden = !hudTipBodyEl.hidden;
      });

      themeBtnEl.addEventListener('click', function () {
        const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
        const effective = currentTheme || (prefersLight ? 'light' : 'dark');
        currentTheme = effective === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', currentTheme);
        savePref('agy_fc_theme', currentTheme);
      });

      refreshBtnEl.addEventListener('click', async function () {
        if (isRefreshing) return;
        isRefreshing = true;
        refreshBtnEl.disabled = true;
        render(lastData);
        try {
          await postJson('/api/refresh', {});
          await refresh();
        } finally {
          isRefreshing = false;
          refreshBtnEl.disabled = false;
          render(lastData);
        }
      });

      dndBtnEl.addEventListener('click', async function () {
        const active = Boolean(lastData && typeof lastData.dndUntilMs === 'number' && lastData.dndUntilMs > Date.now());
        await postJson('/api/dnd', { minutes: active ? 0 : 60 });
        await refresh();
      });

      leaseRemindBtnEl.addEventListener('click', async function () {
        await postJson('/api/reminders', { kind: 'lease_release', bucketId: '*', toggle: true });
        await refresh();
      });

      async function postSettingsPatch(patch) {
        try {
          await postJson('/api/settings', patch);
        } catch {}
      }

      chkHudEl.addEventListener('change', () => void postSettingsPatch({ composerHudEnabled: chkHudEl.checked }));
      chkCoexistEl.addEventListener('change', () => void postSettingsPatch({ composerCoexistCompact: chkCoexistEl.checked }));
      chkLocalStatsEl.addEventListener('change', () => void postSettingsPatch({ composerLocalStatsEnabled: chkLocalStatsEl.checked }));
      chkSidebarSwitcherEl.addEventListener('change', () => void postSettingsPatch({ sidebarAccountSwitcherEnabled: chkSidebarSwitcherEl.checked }));
      chkVotePopupEl.addEventListener('change', () => void postSettingsPatch({ votePopupEnabled: chkVotePopupEl.checked }));
      chkPrivacyBlurEl.addEventListener('change', () => void postSettingsPatch({ privacyBlurEnabled: chkPrivacyBlurEl.checked }));

      langBtnEl.addEventListener('click', async function () {
        const nextLang = currentLang === 'zh-CN' ? 'en' : 'zh-CN';
        currentLang = nextLang;
        userPinnedLocale = nextLang;
        savePref('agy_fc_locale', nextLang);
        render(lastData);
        try {
          await postJson('/api/lang', { locale: nextLang });
        } catch {}
      });

      async function refresh() {
        try {
          const status = await fetchLocalStatus();
          lastData = status;
          if (status.locale === 'en' || status.locale === 'zh-CN') {
            if (!userPinnedLocale) currentLang = status.locale;
          }
          render(status);
        } catch {}
      }

      render(null);
      void refresh();
      // Event-driven refresh only (no background polling): refresh when pane regains visibility
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) void refresh();
      });
    })();
  </script>
</body>
</html>`;
}

function verifySidecarToken(req, expectedToken) {
  if (!expectedToken) return true;
  const rawHeader = req.headers['x-sidecar-token'];
  const provided = String(Array.isArray(rawHeader) ? rawHeader[0] : rawHeader || '');
  if (!provided) return false;
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expectedToken, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

function isLoopbackOriginUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

/**
 * Enforces strict loopback `Origin` / `Sec-Fetch-Site` CSRF defense on all fallback HTTP `POST` routes.
 */
export function verifyLoopbackPostOrigin(req) {
  const headers = req?.headers || {};
  const rawSecFetchSite = headers['sec-fetch-site'];
  const secFetchSite = String(Array.isArray(rawSecFetchSite) ? rawSecFetchSite[0] : rawSecFetchSite || '').trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const rawOrigin = headers.origin;
  const origin = String(Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin || '').trim();
  if (origin) {
    if (origin.toLowerCase() === 'null' || !isLoopbackOriginUrl(origin)) {
      return false;
    }
  }

  const rawReferer = headers.referer;
  const referer = String(Array.isArray(rawReferer) ? rawReferer[0] : rawReferer || '').trim();
  if (!origin && referer && !isLoopbackOriginUrl(referer)) {
    return false;
  }

  return true;
}

function hashIdentityLocal(rawEmail) {
  const norm = String(rawEmail || '').trim().toLowerCase();
  if (!norm.includes('@')) return null;
  return createHash('sha256').update(`agy-fc-local-fp-v1:${norm}`, 'utf8').digest('hex');
}

function readAppStorageIdentityFingerprint(appStoragePath) {
  if (!appStoragePath || !existsSync(appStoragePath)) return null;
  try {
    const raw = JSON.parse(readFileSync(appStoragePath, 'utf8'));
    if (!raw || typeof raw !== 'object') return null;
    const current = raw['agy.onboarding.lastLoginUsername'];
    const legacy = raw['jetski.onboarding.lastLoginUsername'];
    return hashIdentityLocal(typeof current === 'string' ? current : legacy);
  } catch {
    return null;
  }
}

function discoverLocalLsLoopback(env = process.env) {
  const envAddr = typeof env.ANTIGRAVITY_LS_ADDRESS === 'string' ? env.ANTIGRAVITY_LS_ADDRESS.trim() : '';
  const envCsrf = typeof env.ANTIGRAVITY_CSRF_TOKEN === 'string' ? env.ANTIGRAVITY_CSRF_TOKEN.trim() : '';
  if (envAddr && envCsrf) {
    const baseUrl = /^https?:\/\//i.test(envAddr) ? envAddr.replace(/\/+$/, '') : `http://${envAddr.replace(/\/+$/, '')}`;
    return { baseUrl, csrfToken: envCsrf };
  }
  const userHome = (typeof env.USERPROFILE === 'string' && env.USERPROFILE.trim()) || homedir();
  const daemonDir = join(userHome, '.gemini', 'antigravity', 'daemon');
  if (!existsSync(daemonDir)) return null;
  try {
    const candidates = readdirSync(daemonDir)
      .filter((name) => /^hub_\d+\.json$/i.test(name))
      .map((name) => {
        const fullPath = join(daemonDir, name);
        let mtimeMs = 0;
        try {
          mtimeMs = statSync(fullPath).mtimeMs;
        } catch {}
        return { fullPath, mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const item of candidates.slice(0, 6)) {
      const parsed = readLocalJsonSafe(item.fullPath);
      const pid = Number(parsed?.pid || 0);
      if (pid > 0) {
        try {
          process.kill(pid, 0);
        } catch (err) {
          if (err && err.code !== 'EPERM') continue;
        }
      }
      const httpPort = Number(parsed?.httpPort || 0);
      const csrfToken = typeof parsed?.csrfToken === 'string' ? parsed.csrfToken.trim() : '';
      if (httpPort > 0 && httpPort <= 65535 && csrfToken) {
        return { baseUrl: `http://127.0.0.1:${httpPort}`, csrfToken };
      }
    }
  } catch {
    // Ignore daemon scan errors
  }
  return null;
}

async function probeLocalLsIdentityFingerprint(env = process.env, fetchImpl = globalThis.fetch) {
  const conn = discoverLocalLsLoopback(env);
  if (!conn || typeof fetchImpl !== 'function') return null;
  try {
    const res = await fetchImpl(`${conn.baseUrl}/exa.language_server_pb.LanguageServerService/GetUserStatus`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-codeium-csrf-token': conn.csrfToken,
      },
      body: '{}',
      signal: AbortSignal.timeout(450),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const email = typeof data?.userStatus?.email === 'string' ? data.userStatus.email : '';
    const fp = hashIdentityLocal(email);
    return fp || 'signed_out';
  } catch {
    return null;
  }
}

/**
 * Lightweight local-only real-time account switch watcher (v0.5.0):
 * - Watches `%APPDATA%\Antigravity\app_storage.json` via `fs.watch` (debounced)
 * - Runs a 3s loopback-only LS `GetUserStatus` check (0 external network bytes)
 * - Triggers `sync-detached.mjs --mode identity-probe` ONLY when the active identity fingerprint changes!
 */
export function startLightweightIdentityWatcher({
  pluginDataDir,
  pluginRootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'),
  env = process.env,
  platform = process.platform,
  pollIntervalMs = 3000,
  fetchImpl = globalThis.fetch,
  onIdentityChanged = null,
} = {}) {
  const appStoragePath =
    (typeof env.AGY_FC_APP_STORAGE_PATH === 'string' && env.AGY_FC_APP_STORAGE_PATH.trim()) ||
    join(
      resolveAntigravityUserDataDir(
        env,
        platform,
        (platform !== 'win32' && typeof env.HOME === 'string' && env.HOME.trim()) ||
          (typeof env.USERPROFILE === 'string' && env.USERPROFILE.trim()) ||
          homedir(),
      ),
      'app_storage.json',
    );
  const agyDir = dirname(appStoragePath);
  const syncDetachedPath = join(pluginRootDir, 'dist', 'hooks', 'sync-detached.mjs');

  let stopped = false;
  let watcher = null;
  let debounceTimer = null;
  let pollTimer = null;
  let probeInFlight = false;
  let probeQueued = false;
  let retryIndex = 0;
  const delays = [250, 1000, 2000, 5000];
  let lastObservedFingerprint = null;

  // Establish initial baseline from `active-identity.json` or `app_storage.json` without firing false probes
  const existingActive = readLocalJsonSafe(join(pluginDataDir, 'active-identity.json'));
  if (existingActive && 'localFingerprint' in existingActive) {
    lastObservedFingerprint = existingActive.localFingerprint || null;
  } else {
    lastObservedFingerprint = readAppStorageIdentityFingerprint(appStoragePath);
  }

  function triggerIdentityProbe() {
    if (stopped || !existsSync(syncDetachedPath)) return;
    if (probeInFlight) { probeQueued = true; return; }
    probeInFlight = true;
    let finished = false;
    const finish = (code) => {
      if (finished || stopped) return;
      finished = true;
      probeInFlight = false;
      if (probeQueued) {
        probeQueued = false;
        triggerIdentityProbe();
        return;
      }
      const snapshot = readLocalJsonSafe(join(pluginDataDir, 'quota-state.json'));
      const active = readLocalJsonSafe(join(pluginDataDir, 'active-identity.json'));
      const waiting = code !== 0 || !snapshot || snapshot.pendingSwitch ||
        active?.localFingerprint !== lastObservedFingerprint;
      if (waiting && retryIndex < delays.length) {
        pollTimer = setTimeout(triggerIdentityProbe, delays[retryIndex++]);
        pollTimer.unref?.();
      } else if (!waiting && existsSync(join(pluginDataDir, 'pending-add-account.json'))) {
        try {
          const addChild = spawn(resolveSafeNodeExecutable({ envOverride: env }), [syncDetachedPath, '--action', 'complete-add-account'], {
            shell: false,
            windowsHide: true,
            stdio: 'ignore',
            env: buildWorkerEnvWithPluginData(env, pluginDataDir),
          });
          addChild.on('error', () => {});
          addChild.unref?.();
        } catch {}
      }
      try { onIdentityChanged?.(); } catch {}
    };
    try {
      const child = spawn(resolveSafeNodeExecutable({envOverride:env}), [syncDetachedPath, '--mode', 'identity-probe'], {
        shell:false, windowsHide:true, stdio:'ignore',
        env: buildWorkerEnvWithPluginData(env, pluginDataDir),
      });
      child.once('exit', finish);
      child.once('error', () => finish(-1));
      child.unref?.();
    } catch { finish(-1); }
  }

  function checkStorageNow() {
    if (stopped) return;
    const next = readAppStorageIdentityFingerprint(appStoragePath);
    if (next === lastObservedFingerprint) return;
    lastObservedFingerprint = next;
    if (pollTimer) clearTimeout(pollTimer);
    retryIndex = 0;
    triggerIdentityProbe();
  }

  if (existsSync(agyDir)) {
    try {
      watcher = fsWatch(agyDir, { persistent: false }, (_eventType, filename) => {
        if (stopped) return;
        if (filename && String(filename).toLowerCase() !== 'app_storage.json') return;
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          debounceTimer = null;
          checkStorageNow();
        }, 150);
        debounceTimer.unref?.();
      });
      watcher.on('error', () => {
        // The next hook or manual refresh can still resolve the identity.
      });
    } catch {
      watcher = null;
    }
  }

  // Pure event-driven (`fsWatch` on `app_storage.json` + one initial check):
  // NEVER run continuous background polling loops.
  if (lastObservedFingerprint !== readAppStorageIdentityFingerprint(appStoragePath)) checkStorageNow();
  else if (readLocalJsonSafe(join(pluginDataDir, 'quota-state.json'))?.pendingSwitch) triggerIdentityProbe();

  return {
    stop() {
      stopped = true;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (watcher) {
        try {
          watcher.close();
        } catch {}
        watcher = null;
      }
    },
    getLastObservedFingerprint: () => lastObservedFingerprint,
  };
}

/**
 * Starts the monitor sidecar using `sidecar_sdk` when available inside Antigravity Desktop,
 * or falls back cleanly to a loopback-only `node:http` server (or no-op if no port is set).
 */
// Only the current sidecar may release itself. The desktop supervisor owns
// process startup. No PID or executable path is accepted from the signal.
const STRICT_SEMVER_RE = /^(?:0|[1-9]\d{0,6})(?:\.(?:0|[1-9]\d{0,6})){2}$/;

export function compareStrictSemver(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return null;
  if (!STRICT_SEMVER_RE.test(a) || !STRICT_SEMVER_RE.test(b)) return null;
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function verifiedSidecarUpgrade(root, signal, current = SIDECAR_VERSION, running) {
  try {
    if (!signal || !Number.isSafeInteger(signal.at) || Math.abs(Date.now() - signal.at) > 60000 ||
        typeof signal.version !== 'string' || !STRICT_SEMVER_RE.test(signal.version) ||
        typeof signal.build !== 'string' || !/^[a-f0-9]{64}$/.test(signal.build)) return false;
    const versionCmp = compareStrictSemver(signal.version, current);
    if (versionCmp === null || versionCmp < 0) return false;
    const plugin = readLocalJsonSafe(join(root, 'plugin.json'));
    const manifest = readLocalJsonSafe(join(root, 'integrity-manifest.json'));
    if (plugin?.name !== 'agy-family-control' || plugin.version !== signal.version ||
        manifest?.version !== signal.version || manifest.clientBuildHash !== signal.build) return false;
    if (versionCmp === 0 && (running?.version !== current || !/^[a-f0-9]{64}$/.test(running.clientBuildHash) ||
        running.clientBuildHash === signal.build || !Number.isSafeInteger(running.generatedAtMs) ||
        !Number.isSafeInteger(manifest.generatedAtMs) || running.generatedAtMs <= 0 ||
        manifest.generatedAtMs <= running.generatedAtMs)) return false;
    const files = manifest.files;
    const canonical = Object.keys(files).sort().map(name => `${name}:${files[name]}\n`).join('');
    if (createHash('sha256').update(canonical).digest('hex') !== signal.build) return false;
    const dir = 'sidecars/monitor/';
    for (const name of ['plugin.json', 'hooks.json', 'mcp_config.json', 'dist/hooks/hook-runner.mjs',
          'dist/hooks/sync-detached.mjs', 'dist/mcp-app/server.mjs', 'dist/mcp-app/app.html', ...['main.mjs','sidecar.json','composer-hud-bridge.mjs',
          'composer-hud-client.js','win32-toast.mjs','win32-vote-popup.mjs'].map(file => dir + file)]) {
      const file = join(root, name);
      if (realpathSync(file) !== join(realpathSync(root), name) ||
          createHash('sha256').update(readFileSync(file)).digest('hex') !== files[name]) return false;
    }
    return readLocalJsonSafe(join(root,dir,'sidecar.json'))?.restart_policy === 'always';
  } catch { return false; }
}

export function watchSidecarUpgrade(root, dataDir, release, current = SIDECAR_VERSION) {
  const running = readLocalJsonSafe(join(root, 'integrity-manifest.json'));
  let watcher, stopped = false;
  const stop = () => { stopped = true; watcher?.close(); };
  const check = () => {
    if (stopped) return;
    const signal = readLocalJsonSafe(join(dataDir,'sidecar-reload.json'));
    if (!verifiedSidecarUpgrade(root, signal, current, running)) return;
    stop();
    release();
  };
  try {
    watcher = fsWatch(dataDir, {persistent:false}, (_, name) => {
      if (!name || String(name) === 'sidecar-reload.json') check();
    });
    watcher.on('error', stop);
    queueMicrotask(check);
  } catch { stop(); }
  return stop;
}

export const NODE_REFRESH_POLL_INTERVAL_MS = 25_000;
const NODE_REFRESH_JOB_COOLDOWN_MS = 10_000;
const NODE_REFRESH_CHILD_TIMEOUT_MS = 25_000;

/**
 * Pure gating check for Node/VPS background remote-refresh job polling (Section 6 #6).
 * Strictly obeys zero-cloud-bytes isolation in `personal_bypass`, `signed_out`, `local_only`,
 * `local_standby`, `restricted_family`, `pendingSwitch`, and CF realtime mode (`realtimeAvailable !== false`).
 */
export function shouldPollNodeRefreshJob(summary, nowMs = Date.now(), state = {}) {
  if (!summary || typeof summary !== 'object') {
    return { shouldPoll: false, reason: 'missing_summary', jobId: null };
  }
  if (summary.personalBypass || summary.mode === 'personal_bypass') {
    return { shouldPoll: false, reason: 'personal_bypass', jobId: null };
  }
  if (summary.mode !== 'authorized_family') {
    return { shouldPoll: false, reason: `mode_${String(summary.mode || 'unknown')}`, jobId: null };
  }
  if (summary.pendingSwitch === true) {
    return { shouldPoll: false, reason: 'pending_switch', jobId: null };
  }
  if (summary.realtimeAvailable !== false) {
    return { shouldPoll: false, reason: 'realtime_available', jobId: null };
  }
  if (state?.inFlight) {
    return { shouldPoll: false, reason: 'in_flight', jobId: null };
  }
  const pending = summary.pendingRefreshJob;
  if (pending && typeof pending === 'object' && typeof pending.jobId === 'string' && pending.jobId.trim()) {
    const jobId = pending.jobId.trim();
    const expiresAtMs = typeof pending.expiresAtMs === 'number' && Number.isFinite(pending.expiresAtMs)
      ? pending.expiresAtMs
      : Infinity;
    if (expiresAtMs > nowMs) {
      const sameJobCooldown =
        state?.lastJobId === jobId &&
        typeof state?.lastJobRunAtMs === 'number' &&
        nowMs - state.lastJobRunAtMs < NODE_REFRESH_JOB_COOLDOWN_MS;
      if (sameJobCooldown) {
        return { shouldPoll: false, reason: 'job_cooldown', jobId };
      }
      return { shouldPoll: true, reason: 'pending_refresh_job', jobId };
    }
  }
  const intervalMs = Math.max(5_000, Number(state?.intervalMs) || NODE_REFRESH_POLL_INTERVAL_MS);
  const lastPollAtMs = Number(state?.lastPollAtMs || 0);
  if (lastPollAtMs > 0 && nowMs - lastPollAtMs < intervalMs) {
    return { shouldPoll: false, reason: 'interval_wait', jobId: null };
  }
  return { shouldPoll: true, reason: 'periodic_node_poll', jobId: null };
}

/**
 * Lightweight background remote-refresh job poller for Node/VPS deployments (`realtimeAvailable === false`).
 * Runs even when the sidecar web pane is closed so owner-triggered remote device refresh jobs are
 * claimed and executed within ~25s (or immediately when `pendingRefreshJob` appears in `quota-state.json`).
 * Zero network bytes and zero spawned workers in `personal_bypass`, `signed_out`, `local_only`, or CF realtime mode.
 */
export function startNodeRefreshJobPoller({
  pluginDataDir,
  pluginRootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'),
  env = process.env,
  readSummary,
  spawnImpl = spawn,
  existsSyncImpl = existsSync,
  intervalMs = NODE_REFRESH_POLL_INTERVAL_MS,
  nowImpl = () => Date.now(),
  onJobFinished = null,
  watchStateDir = true,
} = {}) {
  const safeIntervalMs = Math.max(5_000, Number(intervalMs) || NODE_REFRESH_POLL_INTERVAL_MS);
  const syncDetachedPath = join(pluginRootDir, 'dist', 'hooks', 'sync-detached.mjs');
  let stopped = false;
  let activeChild = null;
  let childTimeout = null;
  let stateWatcher = null;
  let watchDebounce = null;

  const state = {
    inFlight: false,
    lastPollAtMs: 0,
    lastJobId: '',
    lastJobRunAtMs: 0,
    intervalMs: safeIntervalMs,
    spawnCount: 0,
  };

  function tick(explicitNowMs = undefined) {
    if (stopped) return { triggered: false, reason: 'stopped', jobId: null };
    const nowMs = typeof explicitNowMs === 'number' ? explicitNowMs : nowImpl();
    const summary = typeof readSummary === 'function' ? readSummary() : null;
    const decision = shouldPollNodeRefreshJob(summary, nowMs, state);
    if (!decision.shouldPoll) {
      return { triggered: false, reason: decision.reason, jobId: decision.jobId };
    }
    if (!existsSyncImpl(syncDetachedPath)) {
      return { triggered: false, reason: 'missing_worker', jobId: decision.jobId };
    }

    state.inFlight = true;
    state.lastPollAtMs = nowMs;
    if (decision.jobId) {
      state.lastJobId = decision.jobId;
      state.lastJobRunAtMs = nowMs;
    }
    state.spawnCount += 1;

    const args = [syncDetachedPath, '--action', 'execute-refresh-job'];
    if (decision.jobId) args.push(decision.jobId);

    const finalize = () => {
      if (childTimeout) {
        clearTimeout(childTimeout);
        childTimeout = null;
      }
      activeChild = null;
      state.inFlight = false;
      if (!stopped && typeof onJobFinished === 'function') {
        try {
          onJobFinished({ jobId: decision.jobId, reason: decision.reason });
        } catch {
          // Non-fatal
        }
      }
    };

    try {
      const child = spawnImpl(resolveSafeNodeExecutable({ envOverride: env }), args, {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
        env: buildWorkerEnvWithPluginData(env, pluginDataDir),
      });
      activeChild = child;
      childTimeout = setTimeout(() => {
        try { child?.kill?.(); } catch {}
        finalize();
      }, NODE_REFRESH_CHILD_TIMEOUT_MS);
      childTimeout.unref?.();
      child?.once?.('exit', finalize);
      child?.once?.('error', finalize);
      child?.unref?.();
      return { triggered: true, reason: decision.reason, jobId: decision.jobId };
    } catch {
      finalize();
      return { triggered: false, reason: 'spawn_failed', jobId: decision.jobId };
    }
  }

  let timer = null;
  function scheduleNextTick() {
    if (stopped) return;
    timer = setTimeout(() => {
      timer = null;
      if (stopped) return;
      tick();
      scheduleNextTick();
    }, safeIntervalMs);
    timer.unref?.();
  }
  scheduleNextTick();

  if (watchStateDir && pluginDataDir && existsSyncImpl(pluginDataDir)) {
    try {
      stateWatcher = fsWatch(pluginDataDir, { persistent: false }, (_eventType, filename) => {
        if (stopped) return;
        const lower = filename ? String(filename).toLowerCase() : '';
        if (lower && lower !== 'quota-state.json') return;
        if (watchDebounce) clearTimeout(watchDebounce);
        watchDebounce = setTimeout(() => {
          watchDebounce = null;
          if (stopped) return;
          const summary = typeof readSummary === 'function' ? readSummary() : null;
          // Immediate wake on file change ONLY when a pendingRefreshJob is queued
          if (summary?.pendingRefreshJob?.jobId) {
            tick();
          }
        }, 300);
        watchDebounce.unref?.();
      });
      stateWatcher.on('error', () => {});
    } catch {
      stateWatcher = null;
    }
  }

  return {
    tick,
    getState: () => ({ ...state }),
    stop: () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (watchDebounce) {
        clearTimeout(watchDebounce);
        watchDebounce = null;
      }
      if (childTimeout) {
        clearTimeout(childTimeout);
        childTimeout = null;
      }
      if (stateWatcher) {
        try { stateWatcher.close(); } catch {}
        stateWatcher = null;
      }
      if (activeChild) {
        try { activeChild.kill?.(); } catch {}
        activeChild = null;
      }
      state.inFlight = false;
    },
  };
}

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
  let identityWatcher = null;
  let refreshJobPoller = null;
  let stopUpgradeWatcher = null;
  let heartbeatCleaned = false;
  let sidecarPrefs = readSidecarPrefs(pluginDataDir);

  const heartbeatPath = join(pluginDataDir, 'sidecar-heartbeat.json');
  const legacyStatusPath = join(pluginDataDir, 'sidecar-status.json');

  function getHudStatusSnapshot() {
    if (hudBridge && typeof hudBridge.getStatus === 'function') {
      return hudBridge.getStatus();
    }
    return {
      hudAttached: Boolean(hudBridge?.isAttached?.()),
      activeTargets: Number(hudBridge?.getAttachedTargetCount?.() ?? 0),
      devToolsPort: null,
    };
  }

  function writeSidecarHeartbeat() {
    const now = Date.now();
    const st = getHudStatusSnapshot();
    const payload = {
      pid: process.pid,
      version: SIDECAR_VERSION,
      heartbeatMs: now,
      hudAttached: Boolean(st.hudAttached),
      hudReason: st.hudReason ?? (st.hudAttached ? 'attached' : 'not_attached'),
      activeTargets: Number(st.activeTargets || 0),
    };
    atomicWriteJsonFile(heartbeatPath, payload);
    // Keep Health Doctor's `sidecar-status.json` synchronized too!
    atomicWriteJsonFile(legacyStatusPath, {
      pid: process.pid,
      version: SIDECAR_VERSION,
      heartbeatAtMs: now,
      updatedAtMs: now,
      passiveCdpAttached: Boolean(st.hudAttached),
      cdpAttached: Boolean(st.hudAttached),
      activeTargets: Number(st.activeTargets || 0),
    });
  }

  function cleanupSidecarHeartbeat() {
    if (heartbeatCleaned) return;
    heartbeatCleaned = true;
    identityWatcher?.stop();
    identityWatcher = null;
    refreshJobPoller?.stop();
    refreshJobPoller = null;
    stopUpgradeWatcher?.();
    stopUpgradeWatcher = null;
    for (const filePath of [heartbeatPath, legacyStatusPath]) {
      try {
        if (!existsSync(filePath)) continue;
        const parsed = readLocalJsonSafe(filePath);
        if (!parsed || Number(parsed.pid) === process.pid) {
          unlinkSync(filePath);
        }
      } catch {
        // Ignore cleanup errors on exit
      }
    }
  }

  function startHeartbeatLoop() {
    heartbeatCleaned = false;
    // Event-driven liveness: write PID + timestamp once on startup (and on HUD attach/detach);
    // consumers verify live PID via `process.kill(pid, 0)` without needing any polling timer.
    writeSidecarHeartbeat();
    if (isDirectRun && !hasExplicitListenPort && env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
      const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
      stopUpgradeWatcher = watchSidecarUpgrade(root, pluginDataDir, () => {
        hudBridge?.stop();
        cleanupSidecarHeartbeat();
        process.exit(0);
      });
    }
    process.once('exit', cleanupSidecarHeartbeat);
    process.once('SIGINT', () => {
      cleanupSidecarHeartbeat();
      process.exit(0);
    });
    process.once('SIGTERM', () => {
      cleanupSidecarHeartbeat();
      process.exit(0);
    });
  }

  let lastPanePolicyPulseMs = 0;
  let panePolicyPulseInFlight = false;
  function maybeTriggerNonRealtimePolicyPulse(summary) {
    if (
      panePolicyPulseInFlight ||
      env.NODE_TEST_CONTEXT ||
      process.env.NODE_TEST_CONTEXT ||
      !summary ||
      summary.personalBypass ||
      summary.mode !== 'authorized_family' ||
      summary.realtimeAvailable !== false
    ) {
      return;
    }
    const now = Date.now();
    const lastSyncAt = typeof summary.lastSyncAtMs === 'number' ? summary.lastSyncAtMs : 0;
    if (now - lastPanePolicyPulseMs < 60_000 || (lastSyncAt > 0 && now - lastSyncAt < 55_000)) {
      return;
    }
    const pluginRootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const syncDetachedPath = join(pluginRootDir, 'dist', 'hooks', 'sync-detached.mjs');
    if (!existsSync(syncDetachedPath)) return;
    panePolicyPulseInFlight = true;
    lastPanePolicyPulseMs = now;
    try {
      const child = spawn(resolveSafeNodeExecutable({ envOverride: env }), [syncDetachedPath, '--action', 'refresh-accounts'], {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
        env: buildWorkerEnvWithPluginData(env, pluginDataDir),
      });
      const done = () => {
        panePolicyPulseInFlight = false;
        hudBridge?.pushNow?.();
      };
      child.once('exit', done);
      child.once('error', done);
      child.unref?.();
    } catch {
      panePolicyPulseInFlight = false;
    }
  }

  function readCurrentSummary(reqLang = undefined, allowBackgroundPolicyPulse = false) {
    const summary = readQuotaStateSummary({
      statePath,
      locale: reqLang || runtimeLocaleOverride,
      hudStatus: getHudStatusSnapshot(),
      sidecarPrefs,
    });
    if (allowBackgroundPolicyPulse) {
      maybeTriggerNonRealtimePolicyPulse(summary);
    }
    return summary;
  }

  function updateDnd(untilMs) {
    sidecarPrefs = { ...sidecarPrefs, dndUntilMs: typeof untilMs === 'number' && untilMs > Date.now() ? untilMs : null };
    writeSidecarPrefs(pluginDataDir, sidecarPrefs);
  }

  function updateReminders(nextList) {
    sidecarPrefs = { ...sidecarPrefs, reminders: Array.isArray(nextList) ? nextList : [] };
    writeSidecarPrefs(pluginDataDir, sidecarPrefs);
  }

  function buildHudPayload() {
    const summary = readCurrentSummary();
    const rawState = readLocalJsonSafe(statePath) || {};
    const cfg = readStoredConfig(statePath);
    const localTelemetry = summary.settings?.composerLocalStatsEnabled === false ? null : readLocalJsonSafe(join(pluginDataDir, 'local-session-telemetry.json'));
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
      activeAccountBlindId: summary.activeAccountBlindId,
      personalBudgets: rawState.mode === 'authorized_family' && !rawState.pendingSwitch &&
        rawState.activeAccountBlindId === summary.activeAccountBlindId ? rawState.myBucketBudgets : [],
      settings: summary.settings || readHudSettings(statePath, rawState),
      summary,
      localTelemetry,
      accountProfiles,
      switchPreflight,
      pendingGrants,
      reconciliation,
      dndUntilMs: sidecarPrefs.dndUntilMs,
      quietHours: cfg?.quietHours ?? null,
    };
  }

  function maybeStartIdentityWatcher(defaultShouldStart) {
    const shouldStart =
      env.AGY_FC_DISABLE_IDENTITY_WATCHER === '1'
        ? false
        : env.AGY_FC_ENABLE_IDENTITY_WATCHER === '1'
          ? true
          : defaultShouldStart;
    if (!shouldStart) return;
    const pluginRootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
    identityWatcher = startLightweightIdentityWatcher({
      pluginDataDir,
      pluginRootDir,
      env,
      pollIntervalMs: 3000,
      onIdentityChanged: () => {
        hudBridge?.pushNow?.();
      },
    });
  }

  function maybeStartRefreshJobPoller(defaultShouldStart) {
    const disabledByTest = Boolean(env.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT);
    const shouldStart =
      env.AGY_FC_DISABLE_REFRESH_POLLER === '1'
        ? false
        : env.AGY_FC_ENABLE_REFRESH_POLLER === '1'
          ? true
          : !disabledByTest && defaultShouldStart;
    if (!shouldStart) return;
    const pluginRootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
    refreshJobPoller = startNodeRefreshJobPoller({
      pluginDataDir,
      pluginRootDir,
      env,
      readSummary: () => readCurrentSummary(undefined, false),
      onJobFinished: () => {
        hudBridge?.pushNow?.();
      },
    });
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
      onAttachmentChange: () => {
        writeSidecarHeartbeat();
      },
      onDndChange: (untilMs) => {
        updateDnd(untilMs);
      },
      onRemindersChange: (nextList) => {
        updateReminders(nextList);
      },
      getReminders: () => sidecarPrefs.reminders,
    });
  }

  // Attempt official sidecar_sdk first when all Desktop host env vars are present
  if (!hasExplicitListenPort && env.ANTIGRAVITY_LS_ADDRESS && env.ANTIGRAVITY_CSRF_TOKEN && env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
    const sdk = await import('sidecar_sdk').catch(() => null);
    if (sdk && typeof sdk.SidecarApp === 'function') {
      const app = new sdk.SidecarApp();
      app.page('/', () => {
        const current = readCurrentSummary();
        return renderMonitorHtml({ locale: current.locale });
      });
      app.api(
        '/api/quota-status',
        (data) => readCurrentSummary(normalizeLocale(data?.lang), true),
        'GET'
      );
      app.api(
        '/api/lang',
        (data) => {
          const next = normalizeLocale(data?.locale) || DEFAULT_LOCALE;
          runtimeLocaleOverride = next;
          persistLocalePreference(statePath, next);
          const summary = readCurrentSummary(next);
          hudBridge?.pushNow();
          return { ok: true, locale: summary.locale, tabTitle: summary.tabTitle };
        },
        'POST'
      );
      app.api(
        '/api/settings',
        (data) => {
          persistSettingsPatch(statePath, data);
          const summary = readCurrentSummary();
          hudBridge?.pushNow();
          return { ok: true, settings: summary.settings };
        },
        'POST'
      );
      app.api(
        '/api/refresh',
        async () => {
          const cur = readCurrentSummary();
          const res = hudBridge
            ? await hudBridge.triggerManualRefresh(cur.locale, false)
            : { ok: true, message: 'ok' };
          return { ok: Boolean(res?.ok), message: res?.message || 'ok', summary: readCurrentSummary() };
        },
        'POST'
      );
      app.api(
        '/api/dnd',
        (data) => {
          const mins = Math.max(0, Math.min(480, Number(data?.minutes) || 0));
          updateDnd(mins > 0 ? Date.now() + mins * 60_000 : null);
          hudBridge?.pushNow();
          return { ok: true, dndUntilMs: sidecarPrefs.dndUntilMs };
        },
        'POST'
      );
      app.api(
        '/api/reminders',
        (data) => {
          const next = hudBridge
            ? hudBridge.toggleReminder(data)
            : (() => {
                const kind = data?.kind === 'lease_release' ? 'lease_release' : 'bucket_reset';
                const bucketId = String(data?.bucketId || '*').trim().toLowerCase() || '*';
                const id = `${kind}:${bucketId}`;
                const exists = sidecarPrefs.reminders.some((r) => r.id === id);
                const list =
                  data?.remove || (data?.toggle && exists)
                    ? sidecarPrefs.reminders.filter((r) => r.id !== id)
                    : [
                        ...sidecarPrefs.reminders.filter((r) => r.id !== id),
                        { id, kind, bucketId, targetAtMs: Number(data?.targetAtMs) || null, createdAtMs: Date.now() },
                      ];
                updateReminders(list);
                return list;
              })();
          return { ok: true, reminders: next };
        },
        'POST'
      );
      const server = await app.run();
      maybeStartHudBridge(true);
      maybeStartIdentityWatcher(true);
      maybeStartRefreshJobPoller(true);
      startHeartbeatLoop();
      return {
        mode: 'sidecar_sdk',
        port: server.address()?.port ?? port,
        close: () => {
          refreshJobPoller?.stop();
          identityWatcher?.stop();
          hudBridge?.stop();
          cleanupSidecarHeartbeat();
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
      summary: readCurrentSummary(),
      close: async () => {},
    };
  }

  const preloadJs = findPreloadJs(env);
  const cleanToken = typeof env.ANTIGRAVITY_SIDECAR_UI_TOKEN === 'string' ? env.ANTIGRAVITY_SIDECAR_UI_TOKEN.trim() : '';

  const privateJsonHeaders = Object.freeze({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${BIND_HOST}:${port}`);
    if (req.method === 'GET' && url.pathname === '/preload.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(preloadJs);
      return;
    }
    if (req.method === 'GET' && url.pathname === '/') {
      const reqLang = normalizeLocale(url.searchParams.get('lang'));
      const current = readCurrentSummary(reqLang);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderMonitorHtml({ locale: current.locale }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/quota-status') {
      if (!verifySidecarToken(req, cleanToken)) {
        res.writeHead(401, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      const reqLang = normalizeLocale(url.searchParams.get('lang'));
      const summary = readCurrentSummary(reqLang, true);
      res.writeHead(200, privateJsonHeaders);
      res.end(JSON.stringify(summary));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/lang') {
      if (!verifyLoopbackPostOrigin(req)) {
        res.writeHead(403, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'origin_forbidden' }));
        return;
      }
      if (!verifySidecarToken(req, cleanToken)) {
        res.writeHead(401, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const next = normalizeLocale(body?.locale) || DEFAULT_LOCALE;
        runtimeLocaleOverride = next;
        persistLocalePreference(statePath, next);
        const summary = readCurrentSummary(next);
        hudBridge?.pushNow();
        res.writeHead(200, privateJsonHeaders);
        res.end(JSON.stringify({ ok: true, locale: summary.locale, tabTitle: summary.tabTitle }));
      } catch {
        res.writeHead(400, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'invalid_request' }));
      }
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/settings') {
      if (!verifyLoopbackPostOrigin(req)) {
        res.writeHead(403, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'origin_forbidden' }));
        return;
      }
      if (!verifySidecarToken(req, cleanToken)) {
        res.writeHead(401, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        persistSettingsPatch(statePath, body);
        const summary = readCurrentSummary();
        hudBridge?.pushNow();
        res.writeHead(200, privateJsonHeaders);
        res.end(JSON.stringify({ ok: true, settings: summary.settings }));
      } catch {
        res.writeHead(400, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'invalid_request' }));
      }
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/refresh') {
      if (!verifyLoopbackPostOrigin(req)) {
        res.writeHead(403, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'origin_forbidden' }));
        return;
      }
      if (!verifySidecarToken(req, cleanToken)) {
        res.writeHead(401, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      try {
        const cur = readCurrentSummary();
        const result = hudBridge
          ? await hudBridge.triggerManualRefresh(cur.locale, false)
          : { ok: true, message: 'ok' };
        res.writeHead(200, privateJsonHeaders);
        res.end(JSON.stringify({ ok: Boolean(result?.ok), message: result?.message || 'ok', summary: readCurrentSummary() }));
      } catch {
        res.writeHead(500, privateJsonHeaders);
        res.end(JSON.stringify({ ok: false, error: 'refresh_failed' }));
      }
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/dnd') {
      if (!verifyLoopbackPostOrigin(req)) {
        res.writeHead(403, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'origin_forbidden' }));
        return;
      }
      if (!verifySidecarToken(req, cleanToken)) {
        res.writeHead(401, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const mins = Math.max(0, Math.min(480, Number(body?.minutes) || 0));
        updateDnd(mins > 0 ? Date.now() + mins * 60_000 : null);
        hudBridge?.pushNow();
        res.writeHead(200, privateJsonHeaders);
        res.end(JSON.stringify({ ok: true, dndUntilMs: sidecarPrefs.dndUntilMs }));
      } catch {
        res.writeHead(400, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'invalid_request' }));
      }
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/reminders') {
      if (!verifyLoopbackPostOrigin(req)) {
        res.writeHead(403, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'origin_forbidden' }));
        return;
      }
      if (!verifySidecarToken(req, cleanToken)) {
        res.writeHead(401, privateJsonHeaders);
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const next = hudBridge
          ? hudBridge.toggleReminder(body)
          : (() => {
              const kind = body?.kind === 'lease_release' ? 'lease_release' : 'bucket_reset';
              const bucketId = String(body?.bucketId || '*').trim().toLowerCase() || '*';
              const id = `${kind}:${bucketId}`;
              const exists = sidecarPrefs.reminders.some((r) => r.id === id);
              const list =
                body?.remove || (body?.toggle && exists)
                  ? sidecarPrefs.reminders.filter((r) => r.id !== id)
                  : [
                      ...sidecarPrefs.reminders.filter((r) => r.id !== id),
                      { id, kind, bucketId, targetAtMs: Number(body?.targetAtMs) || null, createdAtMs: Date.now() },
                    ];
              updateReminders(list);
              return list;
            })();
        res.writeHead(200, privateJsonHeaders);
        res.end(JSON.stringify({ ok: true, reminders: next }));
      } catch {
        res.writeHead(400, privateJsonHeaders);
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
      maybeStartIdentityWatcher(!hasExplicitListenPort);
      maybeStartRefreshJobPoller(!hasExplicitListenPort);
      startHeartbeatLoop();
      resolveServer({
        mode: 'fallback_http',
        port: boundPort,
        close: () => {
          refreshJobPoller?.stop();
          identityWatcher?.stop();
          hudBridge?.stop();
          cleanupSidecarHeartbeat();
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
