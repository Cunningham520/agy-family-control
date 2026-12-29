import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

export const CLI_VERSION = '0.9.1';
export const JOIN_PACKAGE_PREFIX = 'agy-join://v1/';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ENROLL_CODE_RE = /^[A-Za-z0-9._-]{6,64}$/;

export function getUserHome(env = process.env, platform = process.platform) {
  if (platform === 'win32') {
    return (
      (typeof env.USERPROFILE === 'string' && env.USERPROFILE.trim()) ||
      (typeof env.HOME === 'string' && env.HOME.trim()) ||
      homedir()
    );
  }
  return (typeof env.HOME === 'string' && env.HOME.trim()) || homedir();
}

/**
 * Resolves the canonical surface-agnostic state directory shared across Antigravity Desktop, IDE, and CLI.
 */
export function resolveCanonicalStateDir(env = process.env, platform = process.platform) {
  const home = getUserHome(env, platform);
  if (platform === 'win32') {
    const localAppData =
      (typeof env.LOCALAPPDATA === 'string' && env.LOCALAPPDATA.trim()) ||
      join(home, 'AppData', 'Local');
    return join(localAppData, 'agy-family-control', 'state');
  }
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'agy-family-control', 'state');
  }
  const xdgState =
    (typeof env.XDG_STATE_HOME === 'string' && isAbsolute(env.XDG_STATE_HOME.trim()) && env.XDG_STATE_HOME.trim()) ||
    join(home, '.local', 'state');
  return join(xdgState, 'agy-family-control');
}

export function resolveLegacyPluginDataDirs(env = process.env, platform = process.platform) {
  const home = getUserHome(env, platform);
  return [
    join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-family-control'),
    join(home, '.gemini', 'antigravity-cli', 'plugin_data', 'agy-family-control'),
    join(home, '.gemini', 'antigravity-ide', 'plugin_data', 'agy-family-control'),
    join(home, '.gemini', 'antigravity-acp', 'plugin_data', 'agy-family-control'),
    join(home, '.gemini', 'antigravity-remote', 'plugin_data', 'agy-family-control'),
  ];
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

export function resolveStateDir({ dataDir = '', env = process.env, platform = process.platform } = {}) {
  if (typeof dataDir === 'string' && dataDir.trim()) return resolve(dataDir.trim());
  const override =
    (typeof env.AGY_FC_DATA_DIR_OVERRIDE === 'string' && env.AGY_FC_DATA_DIR_OVERRIDE.trim()) ||
    (typeof env.AGY_FC_STATE_DIR === 'string' && env.AGY_FC_STATE_DIR.trim()) ||
    '';
  if (override) return resolve(override);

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

  const canonical = resolveCanonicalStateDir(env, platform);
  if (hasSafeStateFiles(canonical)) {
    return canonical;
  }
  const legacyDefault = resolveLegacyPluginDataDirs(env, platform)[0];
  if (hasSafeStateFiles(legacyDefault)) {
    return legacyDefault;
  }
  if (redirectedSourceDir && isAbsolute(redirectedSourceDir) && hasSafeStateFiles(redirectedSourceDir)) {
    return resolve(redirectedSourceDir);
  }
  return canonical;
}

export function resolvePluginInstallDir({ targetDir = '', env = process.env, platform = process.platform } = {}) {
  if (typeof targetDir === 'string' && targetDir.trim()) return resolve(targetDir.trim());
  return join(getUserHome(env, platform), '.gemini', 'config', 'plugins', 'agy-family-control');
}

export function resolveAuditLogPath(env = process.env, platform = process.platform) {
  const home = getUserHome(env, platform);
  if (platform === 'win32') {
    const localAppData =
      (typeof env.LOCALAPPDATA === 'string' && env.LOCALAPPDATA.trim()) ||
      join(home, 'AppData', 'Local');
    return join(localAppData, 'agy-family-control', 'audit', 'outbound-audit.jsonl');
  }
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'agy-family-control', 'audit', 'outbound-audit.jsonl');
  }
  const xdgState =
    (typeof env.XDG_STATE_HOME === 'string' && isAbsolute(env.XDG_STATE_HOME.trim()) && env.XDG_STATE_HOME.trim()) ||
    join(home, '.local', 'state');
  return join(xdgState, 'agy-family-control', 'audit', 'outbound-audit.jsonl');
}

const CLI_SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));

export function readJsonSafe(filePath) {
  if (!filePath) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const raw = readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      if (attempt < 2) {
        try { Atomics.wait(CLI_SLEEP_BUF, 0, 0, 6 * (attempt + 1)); } catch { /* ignore */ }
      }
    }
  }
  return null;
}

export function writeJsonAtomic(filePath, data) {
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  try {
    writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

export function isLoopbackHostname(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

export function validateSafeHttpUrl(rawUrl, fieldName, { allowLocalhostHttp = false } = {}) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error(`Missing ${fieldName}`);
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid ${fieldName} URL`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${fieldName} must not embed credentials`);
  }
  const isHttps = parsed.protocol === 'https:';
  const isAllowedLocalHttp =
    allowLocalhostHttp && parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname);
  if (!isHttps && !isAllowedLocalHttp) {
    throw new Error(`${fieldName} must use https://`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

/**
 * Strictly parses and validates an `agy-join://v1/<base64url>` join package URI.
 * Never accepts or embeds `familyPasskey` or `ownerMasterKey` (passkeys remain out-of-band).
 */
export function parseJoinPackageUri(rawUri, { allowLocalhostHttp = false } = {}) {
  const trimmed = typeof rawUri === 'string' ? rawUri.trim() : '';
  if (!trimmed.startsWith(JOIN_PACKAGE_PREFIX)) {
    throw new Error(`Join package must start with ${JOIN_PACKAGE_PREFIX}`);
  }
  const b64 = trimmed.slice(JOIN_PACKAGE_PREFIX.length);
  if (!b64 || !/^[A-Za-z0-9_-]+$/.test(b64) || b64.length > 2048) {
    throw new Error('Malformed join package payload encoding');
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
  } catch {
    throw new Error('Malformed join package JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Join package payload must be an object');
  }
  const allowedKeys = new Set(['v', 'endpointUrl', 'familyId', 'enrollmentCode', 'dashboardUrl']);
  for (const k of Object.keys(parsed)) {
    if (!allowedKeys.has(k)) {
      throw new Error(`Unexpected field '${k}' in join package (secrets must never be embedded)`);
    }
  }
  if (parsed.v !== 1) {
    throw new Error('Unsupported join package version (expected v=1)');
  }
  const endpointUrl = validateSafeHttpUrl(parsed.endpointUrl, 'endpointUrl', { allowLocalhostHttp });
  const familyId = typeof parsed.familyId === 'string' ? parsed.familyId.trim() : '';
  if (!UUID_V4_RE.test(familyId)) {
    throw new Error('Invalid familyId UUIDv4 in join package');
  }
  const enrollmentCode = typeof parsed.enrollmentCode === 'string' ? parsed.enrollmentCode.trim() : '';
  if (!ENROLL_CODE_RE.test(enrollmentCode)) {
    throw new Error('Invalid enrollmentCode in join package');
  }
  const dashboardUrl =
    typeof parsed.dashboardUrl === 'string' && parsed.dashboardUrl.trim()
      ? validateSafeHttpUrl(parsed.dashboardUrl, 'dashboardUrl', { allowLocalhostHttp })
      : null;

  return {
    version: 1,
    joinUri: trimmed,
    endpointUrl,
    familyId,
    enrollmentCode,
    dashboardUrl,
  };
}

export function loadHostsStore(stateDir) {
  const storePath = join(stateDir, 'cli-hosts.json');
  const raw = readJsonSafe(storePath);
  const hosts = Array.isArray(raw?.hosts)
    ? raw.hosts.filter((h) => h && typeof h === 'object' && typeof h.id === 'string' && typeof h.apiUrl === 'string')
    : [];
  const activeId = typeof raw?.activeId === 'string' ? raw.activeId : hosts[0]?.id || null;
  return { storePath, activeId, hosts };
}

export function saveHostsStore(stateDir, store) {
  const storePath = join(stateDir, 'cli-hosts.json');
  writeJsonAtomic(storePath, {
    schemaVersion: 1,
    activeId: store.activeId || null,
    hosts: store.hosts,
    updatedAtIso: new Date().toISOString(),
  });
}

export function resolveOpenBrowserCommand(safeUrl, platform = process.platform, env = process.env) {
  if (platform === 'darwin') {
    return { command: 'open', args: [safeUrl] };
  }
  if (platform === 'win32') {
    const sysRoot = (typeof env?.SystemRoot === 'string' && env.SystemRoot.trim()) || 'C:\\Windows';
    const rundll = join(sysRoot, 'System32', 'rundll32.exe');
    return {
      command: existsSync(rundll) ? rundll : 'rundll32.exe',
      args: ['url.dll,FileProtocolHandler', safeUrl],
    };
  }
  return { command: 'xdg-open', args: [safeUrl] };
}
