/**
 * Optional Passive Loopback Composer HUD Bridge for Antigravity (`v0.7.0`).
 *
 * HONEST DISCLOSURE (`U02`):
 *   - Core plugin features (Lifecycle Hooks, MCP App control panel, Monitor Sidecar,
 *     and Local LS RPC quota tracking) are 100% native and zero-CDP.
 *   - This bridge is an OPTIONAL UI enhancement layer that passively reads an already-open
 *     `%APPDATA%\Antigravity\DevToolsActivePort` on loopback `127.0.0.1` (zero `.lnk` shortcut
 *     tampering, zero V8 debuggers, zero Google OAuth / credential access) and attaches ONLY
 *     to verified Antigravity workbench targets (`vscode-file://vscode-app/...`), masking all
 *     emails before push and authenticating renderer callbacks via a per-session closure token.
 *   - Exposes live `isAttached()` & `activeTargets` status to `/api/quota-status` and
 *     `${PLUGIN_DATA}/sidecar-heartbeat.json` so UIs and Health Doctor always report honestly.
 *   - When no DevTools port is active, degrades silently with zero errors and uses native
 *     non-focus-stealing OS notifications (WinRT Toast + hardened WinForms fallback on Windows,
 *     `osascript` on macOS, `notify-send` on Linux).
 */

import { spawn, execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { closeSync, constants as fsConstants, existsSync, fstatSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, realpathSync, renameSync, statSync, unlinkSync, watch as fsWatch, writeFileSync } from 'node:fs';
import { get as httpGet } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, posix as posixPath, resolve, sep as pathSep, win32 as win32Path } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isInQuietHoursOrDnd, showWin32Toast } from './win32-toast.mjs';
import { showWin32VotePopup } from './win32-vote-popup.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLIENT_SCRIPT_PATH = join(__dirname, 'composer-hud-client.js');
const PROFILE_KEY_RE = /^[a-f0-9]{8,64}$/i;
const GRANT_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;
const BUCKET_ID_RE = /^(?:\*|[a-z0-9][a-z0-9._-]{0,47})$/i;
const MAX_CLIENT_BRIDGE_MSG_BYTES = 4096;
const TELEMETRY_ACTIVE_MIN_INTERVAL_MS = 4_000;
const VISIBLE_DB_CHECK_MS = 2_000;
const OPEN_CARD_RECHECK_MS = 12_000;
const CONVERSATION_UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const TELEMETRY_IDLE_INITIAL_INTERVAL_MS = 45_000;
const TELEMETRY_IDLE_MAX_INTERVAL_MS = 180_000;

const SETTING_KEYS = [
  'composerHudEnabled',
  'composerLocalStatsEnabled',
  'composerCoexistCompact',
  'sidebarAccountSwitcherEnabled',
  'votePopupEnabled',
  'privacyBlurEnabled',
];
const SETTING_KEY_SET = new Set(SETTING_KEYS);
const ALLOWED_CLIENT_ACTIONS = new Set([
  'set_settings',
  'set_dnd',
  'set_reminder',
  'cancel_reminder',
  'snooze_grant',
  'refresh',
  'identity_probe',
  'switch_preflight',
  'select_target',
  'switch_account',
  'prepare_add_account',
  'complete_add_account',
  'conversation_activity',
  'set_account_alias',
  'remove_account_profile',
  'vote_grant',
  'request_grant',
  'self_boost',
]);

const SAFE_AVATAR_DATA_URL_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_AVATAR_DATA_URL_CHARS = 49_152;

function isPureAscii(str) {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 127) return false;
  }
  return true;
}

function isRealNodeBinaryPath(candidate, isWin = process.platform === 'win32') {
  if (typeof candidate !== 'string' || !candidate.trim()) return false;
  if (/\.(?:cmd|bat)$/i.test(candidate)) return false;
  const base = (isWin ? win32Path.basename : posixPath.basename)(candidate);
  return /^node(?:\.exe)?$/i.test(base);
}

/**
 * Resolves a real standalone `node.exe` / `node` binary suitable for `spawn(..., { shell: false })`.
 * Strictly prefers standalone Node.js over host Electron binaries (`Antigravity.exe`) and
 * rejects `.cmd`/`.bat` batch wrappers (safe across non-ASCII Windows user profiles).
 */
export function resolveSafeNodeExecutable({
  execPathOverride = process.execPath,
  envOverride = process.env,
  platformOverride = process.platform,
  existsSyncImpl = existsSync,
} = {}) {
  const env = envOverride || process.env;
  const currentExec = typeof execPathOverride === 'string' ? execPathOverride.trim() : '';
  const isWin = platformOverride === 'win32';
  const pathApi = isWin ? win32Path : posixPath;
  const pathDelimiter = isWin ? ';' : ':';
  const binName = isWin ? 'node.exe' : 'node';

  const preferredCandidates = [];
  const fallbackCandidates = [];

  if (isRealNodeBinaryPath(currentExec, isWin)) {
    if (!isWin || isPureAscii(currentExec)) preferredCandidates.push(currentExec);
    else fallbackCandidates.push(currentExec);
  }

  if (isWin) {
    const stdPaths = [
      env.ProgramFiles ? pathApi.join(env.ProgramFiles, 'nodejs', 'node.exe') : 'C:\\Program Files\\nodejs\\node.exe',
      env['ProgramFiles(x86)'] ? pathApi.join(env['ProgramFiles(x86)'], 'nodejs', 'node.exe') : '',
      env.NVM_SYMLINK ? pathApi.join(env.NVM_SYMLINK, 'node.exe') : '',
      env.FNM_MULTISHELL_PATH ? pathApi.join(env.FNM_MULTISHELL_PATH, 'node.exe') : '',
      env.LOCALAPPDATA ? pathApi.join(env.LOCALAPPDATA, 'Programs', 'nodejs', 'node.exe') : '',
    ].filter(Boolean);
    for (const p of stdPaths) {
      if (isPureAscii(p)) preferredCandidates.push(p);
      else fallbackCandidates.push(p);
    }
  } else {
    for (const p of ['/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node']) {
      preferredCandidates.push(p);
    }
  }

  const pathEnv = typeof env.PATH === 'string' ? env.PATH : typeof env.Path === 'string' ? env.Path : '';
  if (pathEnv) {
    for (const dir of pathEnv.split(pathDelimiter)) {
      const trimmed = dir.trim();
      if (!trimmed) continue;
      const cand = pathApi.join(trimmed, binName);
      if (!isWin || isPureAscii(cand)) preferredCandidates.push(cand);
      else fallbackCandidates.push(cand);
    }
  }

  const seen = new Set();
  for (const cand of [...preferredCandidates, ...fallbackCandidates]) {
    const key = isWin ? cand.toLowerCase() : cand;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isRealNodeBinaryPath(cand, isWin) && existsSyncImpl(cand)) {
      return cand;
    }
  }

  return binName;
}

/**
 * Masks an email address with prefix-3 redaction (`abc***@domain`, short-local-part safe, idempotent).
 * Ensures raw plaintext Google emails are NEVER pushed into renderer CDP DOM payloads.
 */
export function maskEmailPrefix3(rawEmail) {
  const raw = String(rawEmail ?? '').trim();
  if (!raw) return '';
  const at = raw.indexOf('@');
  if (at <= 0 || at === raw.length - 1) return '***';
  const local = raw.slice(0, at);
  const domain = raw.slice(at + 1);
  if (local.endsWith('***')) {
    return `${local}@${domain}`;
  }
  const keep = local.length >= 4 ? 3 : local.length === 3 ? 2 : 1;
  return `${local.slice(0, keep)}***@${domain}`;
}

function sanitizeSingleAccountProfileForCdp(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return profile;
  const clone = { ...profile };
  if ('rawEmail' in clone) delete clone.rawEmail;
  if ('credHash' in clone) delete clone.credHash;
  if ('refreshHash' in clone) delete clone.refreshHash;
  if (typeof clone.email === 'string' && clone.email.trim()) {
    clone.email = maskEmailPrefix3(clone.email);
  }
  if (typeof clone.accountEmail === 'string' && clone.accountEmail.trim()) {
    clone.accountEmail = maskEmailPrefix3(clone.accountEmail);
  }
  if ('avatarDataUrl' in clone) {
    const rawAv = typeof clone.avatarDataUrl === 'string' ? clone.avatarDataUrl.trim() : '';
    if (rawAv && rawAv.length <= MAX_AVATAR_DATA_URL_CHARS && SAFE_AVATAR_DATA_URL_RE.test(rawAv)) {
      clone.avatarDataUrl = rawAv;
    } else {
      delete clone.avatarDataUrl;
    }
  }
  return clone;
}

/**
 * Produces a deep-cloned `accountProfiles` view safe for CDP renderer injection with all emails masked.
 */
export function sanitizeAccountProfilesForCdp(accountProfiles) {
  if (!accountProfiles) return null;
  if (Array.isArray(accountProfiles)) {
    return accountProfiles.map(sanitizeSingleAccountProfileForCdp);
  }
  if (typeof accountProfiles !== 'object') return null;
  const clone = { ...accountProfiles };
  if (Array.isArray(clone.profiles)) {
    clone.profiles = clone.profiles.map(sanitizeSingleAccountProfileForCdp);
  }
  if (clone.activeAccount && typeof clone.activeAccount === 'object') {
    clone.activeAccount = sanitizeSingleAccountProfileForCdp(clone.activeAccount);
  }
  if (typeof clone.email === 'string' && clone.email.trim()) {
    clone.email = maskEmailPrefix3(clone.email);
  }
  return clone;
}

function sanitizeSummaryForCdp(summary) {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) return summary ?? null;
  const clone = { ...summary };
  if ('rawEmail' in clone) delete clone.rawEmail;
  if (typeof clone.email === 'string' && clone.email.trim()) {
    clone.email = maskEmailPrefix3(clone.email);
  }
  if (typeof clone.activeAccountEmail === 'string' && clone.activeAccountEmail.trim()) {
    clone.activeAccountEmail = maskEmailPrefix3(clone.activeAccountEmail);
  }
  return clone;
}

/**
 * Strict CDP target allowlist (P0-6):
 * ONLY attaches to verified Antigravity Electron workbench targets (`vscode-file://vscode-app/...`
 * or `antigravity://workbench|app|jetski/...`) over a loopback WebSocket debugger URL.
 * Rejects unverified loopback HTTP targets, `vscode-webview://`,
 * external origins, and title-substring wildcards.
 */
// 2.41 serves its desktop UI from a random port owned by the bundled LS.
// A page title or a localhost URL is never sufficient proof of ownership.
// 2.41 uses /c/<uuid> when an existing conversation opens. Apply the
// same narrow route grammar during discovery and before every renderer push.
// In a saved chat the desktop can put a local file preview in the tab key.
// Match the encoded Windows or POSIX file preview path in place. Never decode, open or log the path.
const previewSegment = String.raw`(?!\.{1,2}(?:%2F|$))(?:[a-zA-Z0-9_.~-]|%25(?:20|28|29|[89A-Fa-f][0-9A-Fa-f]))+`;
// A task tab must reference the conversation captured by the enclosing route.
const desktopTab = String.raw`(?:[A-Za-z0-9_-]{1,64}|[A-Za-z]{6}__\1%2Ftask-[A-Za-z0-9_-]{1,64}|file__file%3A%2F%2F%2F(?:[A-Za-z]%253A(?:%2F${previewSegment})+|${previewSegment}(?:%2F${previewSegment})*))`;
const desktopRoute = new RegExp(String.raw`^(?=.{1,2048}$)(?:/(?:\?project=[A-Za-z0-9_-]{1,128})?|/c/([0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12})(?:\?(?:project=[A-Za-z0-9_-]{1,128}(?:&tab=${desktopTab})?|tab=${desktopTab}))?)$`);
export function desktopWorkbenchOrigin(item) {
  if (item?.type !== 'page' || typeof item.url !== 'string' || item.url.length > 2080) return null;
  try {
    const url = new URL(item.url);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port ||
        !desktopRoute.test(url.pathname + url.search) || item.url !== `${url.origin}${url.pathname}${url.search}`) return null;
    return url.origin;
  } catch { return null; }
}

/**
 * Detects leaked Node.js env-proxy flags (`NODE_USE_ENV_PROXY=1` or `NODE_OPTIONS=--use-env-proxy`)
 * that can cause `globalThis.fetch` to route `127.0.0.1` loopback requests through `HTTP_PROXY`.
 */
export function detectLeakedEnvProxyConfig(env = process.env, execArgv = process.execArgv) {
  const reasons = [];
  const nodeOptions = typeof env?.NODE_OPTIONS === 'string' ? env.NODE_OPTIONS : '';
  if (/(?:^|\s)--use-env-proxy(?:=[^\s]*)?(?=\s|$)/.test(nodeOptions)) {
    reasons.push('NODE_OPTIONS=--use-env-proxy');
  }
  if (String(env?.NODE_USE_ENV_PROXY ?? '').trim() === '1') {
    reasons.push('NODE_USE_ENV_PROXY=1');
  }
  if (Array.isArray(execArgv) && execArgv.some((arg) => arg === '--use-env-proxy' || String(arg).startsWith('--use-env-proxy='))) {
    reasons.push('execArgv=--use-env-proxy');
  }
  return reasons;
}

/**
 * Direct loopback-only HTTP JSON fetch (`agent: false`) that is immune to leaked
 * `NODE_USE_ENV_PROXY=1` / `NODE_OPTIONS=--use-env-proxy` + `HTTP_PROXY` environment variables.
 */
export function fetchLoopbackJsonDirect(rawUrl, timeoutMs = 1500) {
  return new Promise((resolveJson, rejectJson) => {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      rejectJson(new Error('invalid_loopback_url'));
      return;
    }
    if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1') {
      rejectJson(new Error('non_loopback_url'));
      return;
    }
    const port = Number(parsed.port);
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      rejectJson(new Error('invalid_loopback_port'));
      return;
    }
    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) rejectJson(err);
      else resolveJson(value);
    };
    const req = httpGet(
      {
        host: '127.0.0.1',
        port,
        path: `${parsed.pathname}${parsed.search}`,
        agent: false,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status < 200 || status >= 300) {
          res.resume();
          finish(new Error('host_unreachable'));
          return;
        }
        const chunks = [];
        let total = 0;
        const maxBytes = 4 * 1024 * 1024;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            res.destroy();
            finish(new Error('invalid_targets'));
            return;
          }
          chunks.push(chunk);
        });
        res.once('end', () => {
          try {
            finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            finish(new Error('invalid_targets'));
          }
        });
        res.once('error', () => finish(new Error('host_unreachable')));
      },
    );
    const timer = setTimeout(() => {
      req.destroy();
      finish(new Error('host_unreachable'));
    }, Math.max(100, Number(timeoutMs) || 1500));
    req.once('error', () => finish(new Error('host_unreachable')));
  });
}

/**
 * Pure ownership verifier for Linux (`antigravity-app` / `antigravity`) and macOS (`Antigravity.app`)
 * desktop workbench processes: requires `lsPpid === hostPid` and `lsExe` inside the same app tree.
 */
export function verifyPosixWorkbenchOwnership({ platform, hostExe, hostPid, lsExe, lsPid, lsPpid }) {
  if (!Number.isInteger(hostPid) || hostPid <= 0 || !Number.isInteger(lsPid) || lsPid <= 0) return false;
  if (lsPpid !== hostPid) return false;
  if (typeof hostExe !== 'string' || typeof lsExe !== 'string') return false;
  const cleanHost = hostExe.trim().replace(/ \(deleted\)$/i, '');
  const cleanLs = lsExe.trim().replace(/ \(deleted\)$/i, '');
  if (!cleanHost.startsWith('/') || !cleanLs.startsWith('/')) return false;
  const lsBase = posixPath.basename(cleanLs);
  if (!/^language_server(?:_[a-z0-9._-]+)?$/i.test(lsBase)) return false;

  if (platform === 'linux') {
    const hostBase = posixPath.basename(cleanHost);
    if (!/^antigravity(?:-app)?$/i.test(hostBase)) return false;
    const hostDir = posixPath.dirname(cleanHost);
    const lsDir = posixPath.dirname(cleanLs);
    return (
      lsDir === posixPath.join(hostDir, 'resources', 'bin') ||
      lsDir === posixPath.join(hostDir, 'resources', 'app', 'bin')
    );
  }

  if (platform === 'darwin') {
    const match = /^(.*\/Antigravity[^/]*\.app)\/Contents\/MacOS\/[^/]+$/i.exec(cleanHost);
    if (!match) return false;
    const bundleRoot = match[1];
    if (/\bhelper(?:\s*\([^)]*\))?\.app$/i.test(posixPath.basename(bundleRoot))) return false;
    const lsDir = posixPath.dirname(cleanLs);
    return (
      lsDir === posixPath.join(bundleRoot, 'Contents', 'Resources', 'bin') ||
      lsDir === posixPath.join(bundleRoot, 'Contents', 'Resources', 'app', 'bin')
    );
  }

  return false;
}

function findLinuxLoopbackListenerInodes(targetPorts) {
  const portToInodes = new Map();
  for (const p of targetPorts) portToInodes.set(p, new Set());
  for (const [procFile, loopbackHexSet] of [
    ['/proc/net/tcp', new Set(['0100007F'])],
    ['/proc/net/tcp6', new Set(['0000000000000000FFFF00000100007F', '00000000000000000000000001000000'])],
  ]) {
    let text = '';
    try { text = readFileSync(procFile, 'utf8'); } catch { continue; }
    const lines = text.split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].trim().split(/\s+/);
      if (cols.length < 10) continue;
      if (cols[3] !== '0A') continue; // TCP_LISTEN
      const [addrHex, portHex] = (cols[1] || '').split(':');
      if (!addrHex || !portHex || !loopbackHexSet.has(addrHex.toUpperCase())) continue;
      const port = Number.parseInt(portHex, 16);
      const bucket = portToInodes.get(port);
      if (bucket && /^\d+$/.test(cols[9]) && cols[9] !== '0') bucket.add(cols[9]);
    }
  }
  return portToInodes;
}

function verifyLinuxDesktopWorkbenchSync(debugPort, uiPort) {
  try {
    const inodeMap = findLinuxLoopbackListenerInodes([debugPort, uiPort]);
    const debugInodes = inodeMap.get(debugPort);
    const uiInodes = inodeMap.get(uiPort);
    if (!debugInodes?.size || !uiInodes?.size) return false;
    const ownUid = typeof process.getuid === 'function' ? process.getuid() : null;
    let hostPid = null;
    let lsPid = null;
    for (const entry of readdirSync('/proc')) {
      if (!/^\d+$/.test(entry)) continue;
      const pid = Number.parseInt(entry, 10);
      if (ownUid !== null) {
        try {
          if (statSync(`/proc/${pid}`).uid !== ownUid) continue;
        } catch { continue; }
      }
      let fds;
      try { fds = readdirSync(`/proc/${pid}/fd`); } catch { continue; }
      for (const fd of fds) {
        let link;
        try { link = readlinkSync(`/proc/${pid}/fd/${fd}`); } catch { continue; }
        const m = /^socket:\[(\d+)\]$/.exec(link);
        if (!m) continue;
        const inode = m[1];
        if (hostPid === null && debugInodes.has(inode)) hostPid = pid;
        if (lsPid === null && uiInodes.has(inode)) lsPid = pid;
      }
      if (hostPid !== null && lsPid !== null) break;
    }
    if (hostPid === null || lsPid === null) return false;
    const hostExe = readlinkSync(`/proc/${hostPid}/exe`);
    const lsExe = readlinkSync(`/proc/${lsPid}/exe`);
    const lsStat = readFileSync(`/proc/${lsPid}/stat`, 'utf8');
    const closeParen = lsStat.lastIndexOf(')');
    if (closeParen < 0) return false;
    const rest = lsStat.slice(closeParen + 1).trim().split(/\s+/);
    const lsPpid = Number.parseInt(rest[1] || '', 10);
    return verifyPosixWorkbenchOwnership({ platform: 'linux', hostExe, hostPid, lsExe, lsPid, lsPpid });
  } catch {
    return false;
  }
}

function execFileStdout(bin, args, timeoutMs = 4000) {
  return new Promise((resolveOut) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 64 * 1024 }, (err, stdout) => {
      resolveOut(err ? '' : String(stdout || ''));
    });
  });
}

async function verifyMacDesktopWorkbench(debugPort, uiPort) {
  try {
    const parseLsofPid = (out) => {
      const m = /^p(\d+)$/m.exec(out);
      return m ? Number.parseInt(m[1], 10) : null;
    };
    const [debugOut, uiOut] = await Promise.all([
      execFileStdout('/usr/sbin/lsof', ['-nP', `-iTCP:${debugPort}`, '-sTCP:LISTEN', '-F', 'p']),
      execFileStdout('/usr/sbin/lsof', ['-nP', `-iTCP:${uiPort}`, '-sTCP:LISTEN', '-F', 'p']),
    ]);
    const hostPid = parseLsofPid(debugOut);
    const lsPid = parseLsofPid(uiOut);
    if (!hostPid || !lsPid) return false;
    const [hostCmd, lsInfo] = await Promise.all([
      execFileStdout('/bin/ps', ['-o', 'comm=', '-p', String(hostPid)]),
      execFileStdout('/bin/ps', ['-o', 'ppid=,comm=', '-p', String(lsPid)]),
    ]);
    const hostExe = hostCmd.trim();
    const lsMatch = /^\s*(\d+)\s+(.+?)\s*$/.exec(lsInfo);
    if (!hostExe || !lsMatch) return false;
    return verifyPosixWorkbenchOwnership({
      platform: 'darwin',
      hostExe,
      hostPid,
      lsExe: lsMatch[2],
      lsPid,
      lsPpid: Number.parseInt(lsMatch[1], 10),
    });
  } catch {
    return false;
  }
}

export async function verifyDesktopWorkbench(origin, debugPort) {
  if (!Number.isInteger(debugPort) || debugPort <= 0 || debugPort > 65535 ||
      !origin || desktopWorkbenchOrigin({ type: 'page', url: origin + '/' }) !== origin) return false;
  const uiPort = Number(new URL(origin).port);
  if (uiPort === debugPort) return false;
  if (process.platform === 'linux') {
    return verifyLinuxDesktopWorkbenchSync(debugPort, uiPort);
  }
  if (process.platform === 'darwin') {
    return verifyMacDesktopWorkbench(debugPort, uiPort);
  }
  if (process.platform !== 'win32') return false;
  // Only validated integer ports enter this command. No command lines or session data leave the process.
  const check = String.raw`
    $ErrorActionPreference = 'Stop'
    $sockets = Get-NetTCPConnection -LocalPort ${debugPort},${uiPort} -LocalAddress 127.0.0.1 -State Listen
    function OwnerOf($portNumber) {
      $ownerId = [int]($sockets | Where-Object LocalPort -eq $portNumber).OwningProcess
      if (!$ownerId) { throw 'unavailable' }
      Get-CimInstance Win32_Process -Filter "ProcessId=$ownerId" -Property ProcessId,ParentProcessId,ExecutablePath
    }
    $hostApp = OwnerOf ${debugPort}
    $ls = OwnerOf ${uiPort}
    $hostDir = if ($hostApp.ExecutablePath) { Split-Path $hostApp.ExecutablePath } else { '' }
    $hostLeaf = if ($hostApp.ExecutablePath) { Split-Path $hostApp.ExecutablePath -Leaf } else { '' }
    $lsDir = if ($ls.ExecutablePath) { Split-Path $ls.ExecutablePath } else { '' }
    $lsLeaf = if ($ls.ExecutablePath) { Split-Path $ls.ExecutablePath -Leaf } else { '' }
    $validLsDirs = @(
      (Join-Path $hostDir 'resources\bin'),
      (Join-Path $hostDir 'resources\app\bin')
    )
    if ($hostApp.ExecutablePath -and ($hostLeaf -match '^Antigravity(?: - Insiders)?\.exe$') -and
        $ls.ParentProcessId -eq $hostApp.ProcessId -and
        $ls.ExecutablePath -and ($lsLeaf -match '^language_server(?:_[a-z0-9._-]+)?\.exe$') -and
        ($validLsDirs | Where-Object { $lsDir -eq $_ })) { 'verified' }`;
  return new Promise(resolveCheck => {
    execFile(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', check],
      { windowsHide: true, timeout: 12000, maxBuffer: 4096 },
      (err, stdout) => resolveCheck(!err && stdout.trim() === 'verified'));
  });
}

export function isAllowedAntigravityCdpTarget(item, expectedPort = null, verifiedOrigin = null) {
  if (!item || typeof item !== 'object') return false;
  if (item.type !== 'page') return false;
  if (typeof item.webSocketDebuggerUrl !== 'string' || !item.webSocketDebuggerUrl.trim()) return false;

  // Verify debugger WebSocket itself is strictly loopback (and matches expected DevTools port if given)
  let wsParsed;
  try {
    wsParsed = new URL(item.webSocketDebuggerUrl);
  } catch {
    return false;
  }
  if (wsParsed.protocol !== 'ws:' && wsParsed.protocol !== 'wss:') return false;
  const wsHost = wsParsed.hostname.toLowerCase();
  if (wsHost !== '127.0.0.1' && wsHost !== '::1' && wsHost !== '[::1]') return false;
  if (expectedPort !== null && expectedPort !== undefined) {
    const wsPort = Number.parseInt(wsParsed.port || '', 10);
    if (wsPort !== Number(expectedPort)) return false;
  }

  const rawUrl = typeof item.url === 'string' ? item.url.trim() : '';
  if (!rawUrl) return false;

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  const protocol = parsed.protocol.toLowerCase();
  const host = parsed.hostname.toLowerCase();
  let decodedPath = '';
  try {
    decodedPath = decodeURIComponent(parsed.pathname || '').replace(/\\/g, '/').toLowerCase();
  } catch {
    return false;
  }

  if (decodedPath.includes('..') || decodedPath.includes('\0')) return false;

  if (verifiedOrigin && expectedPort && desktopWorkbenchOrigin(item) === verifiedOrigin) {
    return !wsParsed.username && !wsParsed.password && /^[a-f0-9]+$/i.test(item.id) &&
      wsParsed.pathname === '/devtools/page/' + item.id && !wsParsed.search && !wsParsed.hash;
  }

  if (protocol === 'vscode-file:') {
    if (host !== 'vscode-app') return false;
    if (decodedPath.includes('/extensions/') || decodedPath.includes('/webview/') || decodedPath.includes('/webviews/')) {
      return false;
    }
    const isWorkbenchHtml =
      /\/vs\/code\/electron-(?:sandbox|browser)\/workbench\/[^/]+\.html$/i.test(decodedPath) ||
      /\/(?:workbench|jetski|antigravity)[^/]*\.html$/i.test(decodedPath);
    return isWorkbenchHtml;
  }

  if (protocol === 'antigravity:') {
    if (host !== 'workbench' && host !== 'app' && host !== 'jetski') return false;
    return !decodedPath.includes('/webview');
  }

  return false;
}

function stripBridgeControlChars(raw, maxLen) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function hasOnlyKeys(obj, allowedSet) {
  for (const key of Object.keys(obj)) {
    if (!allowedSet.has(key)) return false;
  }
  return true;
}

/**
 * Validates and authenticates a renderer-to-bridge CDP binding envelope using a per-session
 * CSPRNG token (`timingSafeEqual`) plus strict per-action closed schema validation.
 */
export function validateClientBridgeEnvelope(rawJson, expectedSessionToken) {
  if (typeof rawJson !== 'string' || rawJson.length === 0 || Buffer.byteLength(rawJson, 'utf8') > MAX_CLIENT_BRIDGE_MSG_BYTES) {
    return null;
  }
  if (typeof expectedSessionToken !== 'string' || expectedSessionToken.length < 16) {
    return null;
  }

  let envelope;
  try {
    envelope = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) return null;
  if (!hasOnlyKeys(envelope, new Set(['__agyFcToken', 'payload']))) return null;

  const providedToken = typeof envelope.__agyFcToken === 'string' ? envelope.__agyFcToken : '';
  const providedBuf = Buffer.from(providedToken, 'utf8');
  const expectedBuf = Buffer.from(expectedSessionToken, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  const msg = envelope.payload;
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  const action = typeof msg.action === 'string' ? msg.action : '';
  if (!ALLOWED_CLIENT_ACTIONS.has(action)) return null;

  switch (action) {
    case 'refresh':
    case 'identity_probe':
    case 'switch_preflight':
    case 'complete_add_account': {
      if (!hasOnlyKeys(msg, new Set(['action']))) return null;
      return { action };
    }
    case 'prepare_add_account': {
      if (!hasOnlyKeys(msg, new Set(['action', 'alias']))) return null;
      if (msg.alias !== undefined && typeof msg.alias !== 'string') return null;
      const alias = typeof msg.alias === 'string' ? stripBridgeControlChars(msg.alias, 32) : '';
      return { action, alias };
    }
    case 'set_settings': {
      const allowed = new Set(['action', ...SETTING_KEYS]);
      if (!hasOnlyKeys(msg, allowed)) return null;
      const patch = {};
      for (const key of SETTING_KEYS) {
        if (key in msg) {
          if (typeof msg[key] !== 'boolean') return null;
          patch[key] = msg[key];
        }
      }
      if (Object.keys(patch).length === 0) return null;
      return { action, patch };
    }
    case 'set_dnd': {
      if (!hasOnlyKeys(msg, new Set(['action', 'minutes']))) return null;
      if (typeof msg.minutes !== 'number' || !Number.isFinite(msg.minutes)) return null;
      const minutes = Math.max(0, Math.min(480, Math.round(msg.minutes)));
      return { action, minutes };
    }
    case 'set_reminder':
    case 'cancel_reminder': {
      if (!hasOnlyKeys(msg, new Set(['action', 'kind', 'bucketId', 'targetAtMs', 'toggle']))) return null;
      const kind = msg.kind === 'lease_release' ? 'lease_release' : msg.kind === 'bucket_reset' ? 'bucket_reset' : null;
      if (!kind) return null;
      const bucketId = typeof msg.bucketId === 'string' ? msg.bucketId.trim().toLowerCase() : '*';
      if (!BUCKET_ID_RE.test(bucketId)) return null;
      let targetAtMs = null;
      if (msg.targetAtMs !== undefined && msg.targetAtMs !== null) {
        if (typeof msg.targetAtMs !== 'number' || !Number.isFinite(msg.targetAtMs) || msg.targetAtMs <= 0) return null;
        targetAtMs = Math.round(msg.targetAtMs);
      }
      if (msg.toggle !== undefined && typeof msg.toggle !== 'boolean') return null;
      return { action, kind, bucketId, targetAtMs, toggle: msg.toggle === true };
    }
    case 'snooze_grant': {
      if (!hasOnlyKeys(msg, new Set(['action', 'grantId', 'mode']))) return null;
      const grantId = typeof msg.grantId === 'string' ? msg.grantId.trim() : '';
      if (!GRANT_ID_RE.test(grantId)) return null;
      if (msg.mode !== undefined && msg.mode !== 'snooze_10m' && msg.mode !== 'dismiss_session') return null;
      return { action, grantId, mode: msg.mode === 'dismiss_session' ? 'dismiss_session' : 'snooze_10m' };
    }
    case 'set_account_alias': {
      if (!hasOnlyKeys(msg, new Set(['action', 'profileKey', 'alias']))) return null;
      const profileKey = typeof msg.profileKey === 'string' ? msg.profileKey.trim().toLowerCase() : '';
      if (!PROFILE_KEY_RE.test(profileKey)) return null;
      if (typeof msg.alias !== 'string') return null;
      return { action, profileKey, alias: stripBridgeControlChars(msg.alias, 32) };
    }
    case 'conversation_activity': {
      if (!hasOnlyKeys(msg, new Set(['action','ids','running','watching'])) || !validActivity(msg)) return null;
      return {action, ids:msg.ids, running:msg.running, ...(msg.watching === undefined ? {} : {watching:msg.watching})};
    }
    case 'select_target':
    case 'switch_account':
    case 'remove_account_profile': {
      if (!hasOnlyKeys(msg, new Set(['action', 'profileKey']))) return null;
      const profileKey = typeof msg.profileKey === 'string' ? msg.profileKey.trim().toLowerCase() : '';
      if (!PROFILE_KEY_RE.test(profileKey)) return null;
      return { action, profileKey };
    }
    case 'vote_grant': {
      if (!hasOnlyKeys(msg, new Set(['action', 'grantId', 'vote']))) return null;
      const grantId = typeof msg.grantId === 'string' ? msg.grantId.trim() : '';
      if (!GRANT_ID_RE.test(grantId)) return null;
      if (msg.vote !== 'approve' && msg.vote !== 'reject') return null;
      return { action, grantId, vote: msg.vote };
    }
    case 'request_grant': {
      if (!hasOnlyKeys(msg, new Set(['action', 'bucketId', 'extraPpm', 'reason']))) return null;
      const bucketId = typeof msg.bucketId === 'string' ? msg.bucketId.trim().toLowerCase() : '';
      if (!BUCKET_ID_RE.test(bucketId) || bucketId === '*') return null;
      if (typeof msg.extraPpm !== 'number' || !Number.isFinite(msg.extraPpm)) return null;
      const rounded = Math.round(msg.extraPpm);
      if (rounded < 50_000 || rounded > 1_000_000) return null;
      if (msg.reason !== undefined && typeof msg.reason !== 'string') return null;
      const reason = typeof msg.reason === 'string' ? stripBridgeControlChars(msg.reason, 160) : '';
      return { action, bucketId, extraPpm: rounded, reason };
    }
    case 'self_boost': {
      if (!hasOnlyKeys(msg, new Set(['action', 'bucketId']))) return null;
      const bucketId = typeof msg.bucketId === 'string' ? msg.bucketId.trim().toLowerCase() : '';
      if (!/^(?:gemini|3p|argon)-5h$/.test(bucketId)) return null;
      return { action, bucketId };
    }
    default:
      return null;
  }
}

function validActivity(msg) {
  return typeof msg?.running === 'boolean' && (msg.watching === undefined || typeof msg.watching === 'boolean') &&
    Array.isArray(msg.ids) && msg.ids.length <= 12 && msg.ids.every(id => typeof id === 'string' && CONVERSATION_UUID.test(id));
}

const HUD_SURFACE_SCOPED_PLUGIN_DATA_RE =
  /(?:^|[\\/])(?:antigravity(?:-(?:cli|ide|acp|remote))?|(?:agy-sessions|\.gemini[\\/]sessions)[\\/][a-f0-9]{32})[\\/]plugin_data[\\/]agy-family-control[\\/]*$/i;

function resolveHudSurfaceDirs(env = process.env) {
  const home =
    (process.platform === 'win32'
      ? ((typeof env?.USERPROFILE === 'string' && env.USERPROFILE.trim()) || (typeof env?.HOME === 'string' && env.HOME.trim()))
      : ((typeof env?.HOME === 'string' && env.HOME.trim()) || (typeof env?.USERPROFILE === 'string' && env.USERPROFILE.trim()))) ||
    homedir();
  const out = [];
  const seen = new Set();
  const pushUnique = (dir) => {
    const resolved = resolve(dir);
    const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(resolved);
    }
  };
  const configuredRaw = typeof env?.GEMINI_HOME === 'string'
    ? env.GEMINI_HOME.trim().replace(/^~(?=$|[\\/])/, () => home)
    : '';
  if (configuredRaw && isAbsolute(configuredRaw)) {
    const configured = resolve(configuredRaw);
    const baseLower = basename(configured).toLowerCase();
    if (baseLower === 'antigravity-acp' || baseLower === 'antigravity-cli') {
      pushUnique(configured);
    } else {
      for (const surface of ['antigravity', 'antigravity-cli', 'antigravity-ide', 'antigravity-acp']) {
        pushUnique(join(configured, surface));
      }
    }
  }
  for (const surface of ['antigravity', 'antigravity-cli', 'antigravity-ide', 'antigravity-acp']) {
    pushUnique(join(home, '.gemini', surface));
  }
  return out;
}

// Inspect only the visible conversations, including writes that have not yet
// been checkpointed from SQLite's WAL. Do not enumerate other conversations.
export function visibleDatabaseStamp(ids, env = process.env) {
  const surfaceDirs = resolveHudSurfaceDirs(env);
  const parts = [];
  for (const id of ids.slice(0, 12)) {
    if (typeof id !== 'string' || !CONVERSATION_UUID.test(id)) continue;
    for (const surfaceDir of surfaceDirs) {
      const db = join(surfaceDir, 'conversations', id + '.db');
      for (const file of [db, db + '-wal']) {
        try {
          const st = statSync(file, {throwIfNoEntry: false});
          parts.push(st ? `${st.size}:${st.mtimeMs}:${st.ctimeMs}` : '-');
        } catch { parts.push('-'); }
      }
    }
  }
  // Child creation and progress are reflected in the per-surface summary index.
  // Only its file stamp is probed here. The worker follows explicit parent links.
  if (parts.length) for (const surfaceDir of surfaceDirs) {
    const summary = join(surfaceDir, 'conversation_summaries.db');
    for (const file of [summary, summary + '-wal']) {
      try {
        const st = statSync(file, {throwIfNoEntry: false});
        parts.push(st ? `${st.size}:${st.mtimeMs}:${st.ctimeMs}` : '-');
      } catch { parts.push('-'); }
    }
  }
  return parts.join('|');
}

/**
 * Lightweight mtime probe for conversation/transcript/hook activity (zero child spawns).
 * Gate background refreshes on hosts with no known visible conversation.
 */
export function probeConversationActivityStamp({ env = process.env, pluginDataDir = '' } = {}) {
  const surfaceDirs = resolveHudSurfaceDirs(env);
  const roots = [];
  const seenRoots = new Set();
  const pushRoot = (dir) => {
    const resolved = resolve(dir);
    const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    if (!seenRoots.has(key)) {
      seenRoots.add(key);
      roots.push(resolved);
    }
  };
  for (const surfaceDir of surfaceDirs) {
    pushRoot(join(surfaceDir, 'conversations'));
    if (basename(surfaceDir).toLowerCase() === 'antigravity') {
      pushRoot(join(surfaceDir, 'brain'));
    }
  }

  let maxMtimeMs = 0;
  let totalFiles = 0;
  let totalSize = 0;

  for (const dirPath of roots) {
    if (!existsSync(dirPath)) continue;
    try {
      const dirSt = statSync(dirPath);
      if (dirSt.mtimeMs > maxMtimeMs) maxMtimeMs = dirSt.mtimeMs;
      const entries = readdirSync(dirPath);
      totalFiles += entries.length;
      // Sample up to 24 entries (preferring -wal and .db files which mutate on active turns)
      let inspected = 0;
      for (const name of entries) {
        if (inspected >= 24) break;
        if (!name.endsWith('.db-wal') && !name.endsWith('.db') && !dirPath.endsWith('brain')) continue;
        inspected++;
        try {
          const st = statSync(join(dirPath, name));
          if (st.mtimeMs > maxMtimeMs) maxMtimeMs = st.mtimeMs;
          totalSize += st.size;
        } catch {
          // Ignore transient file race
        }
      }
    } catch {
      // Ignore unreadable directory
    }
  }

  if (pluginDataDir) {
    for (const file of ['hook-heartbeat.json', 'quota-state.json', 'active-identity.json']) {
      try {
        const p = join(pluginDataDir, file);
        if (existsSync(p)) {
          const st = statSync(p);
          if (st.mtimeMs > maxMtimeMs) maxMtimeMs = st.mtimeMs;
          totalSize += st.size;
        }
      } catch {
        // Ignore
      }
    }
  }

  return `${Math.trunc(maxMtimeMs)}:${totalFiles}:${totalSize}`;
}

const ERROR_COPY = {
  device_account_mismatch: {
    zh: '当前登录账号与家庭设备绑定不一致',
    en: 'Active account does not match enrolled family device',
  },
  clock_skew: {
    zh: '系统时钟偏差过大，请检查 Windows 自动同步时间',
    en: 'System clock skew exceeded tolerance; check Windows time sync',
  },
  rate_limited: {
    zh: '请求过于频繁，请稍后再试',
    en: 'Rate limit exceeded; please retry shortly',
  },
  grant_not_pending: {
    zh: '该提额申请已结束（已批准/拒绝/过期/撤回）',
    en: 'Override grant is no longer pending',
  },
  grant_duplicate_pending: {
    zh: '该配额池已存在进行中的提额申请',
    en: 'A pending override request already exists for this pool',
  },
  grant_already_voted: {
    zh: '您已对此条申请投过票',
    en: 'You have already voted on this request',
  },
  grant_expired: {
    zh: '该提额申请已超过有效表决时间',
    en: 'Override request has expired',
  },
  ls_offline: {
    zh: '未检测到运行中的本地 Antigravity 服务',
    en: 'Local Antigravity Language Server offline',
  },
  network_unreachable: {
    zh: '无法连接家庭云端中心，继续使用本地护栏',
    en: 'Family Hub unreachable; local guardrails stay active',
  },
  http_401: {
    zh: '设备认证失败 (HTTP 401)，请检查绑定状态与系统时间',
    en: 'Authentication failed (HTTP 401); check enrollment & clock',
  },
  http_403: {
    zh: '权限不足或当前设备已被吊销 (HTTP 403)',
    en: 'Access forbidden or device revoked (HTTP 403)',
  },
  http_409: {
    zh: '操作状态冲突，请刷新后重试 (HTTP 409)',
    en: 'State conflict; refresh and retry (HTTP 409)',
  },
  timeout: {
    zh: '后台任务执行超时，请稍后重试',
    en: 'Background action timed out; please retry',
  },
  missing_worker: {
    zh: '未找到同步工作脚本 (dist/hooks/sync-detached.mjs)',
    en: 'Sync worker script not found (dist/hooks/sync-detached.mjs)',
  },
};

const SYNC_JSON_WAIT_BUF = new Int32Array(new SharedArrayBuffer(4));

function readLocalJsonSafe(filePath) {
  if (!filePath) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      if (attempt < 2) {
        try {
          Atomics.wait(SYNC_JSON_WAIT_BUF, 0, 0, 4);
        } catch {
          // Ignore
        }
      }
    }
  }
  return null;
}

function canonicalPathForTmpCheck(rawPath) {
  const resolved = resolve(String(rawPath));
  try {
    return realpathSync.native(resolved);
  } catch {
    try {
      return join(realpathSync.native(dirname(resolved)), (process.platform === 'win32' ? win32Path : posixPath).basename(resolved));
    } catch {
      return resolved;
    }
  }
}

export function isPathInsideSystemTmpDir(targetPath) {
  if (typeof targetPath !== 'string' || !targetPath.trim()) return false;
  const base = canonicalPathForTmpCheck(tmpdir());
  const cand = canonicalPathForTmpCheck(targetPath);
  const caseFold = process.platform === 'win32' || process.platform === 'darwin';
  const normBase = (caseFold ? base.toLowerCase() : base).replace(/[\\/]+$/, '') + pathSep;
  const normCand = (caseFold ? cand.toLowerCase() : cand).replace(/[\\/]+$/, '') + pathSep;
  return normCand.startsWith(normBase);
}

export function formatBucketLabel(bucketId, locale = 'zh-CN') {
  const isEn = locale === 'en';
  const key = String(bucketId || '').trim().toLowerCase();
  const table = isEn
    ? {
        'gemini-5h': 'Gemini · 5-Hour Limit',
        'gemini-weekly': 'Gemini · Weekly Limit (7d Rolling)',
        '3p-5h': 'Claude / GPT · 5-Hour Limit',
        '3p-weekly': 'Claude / GPT · Weekly Limit (7d Rolling)',
        'argon-5h': 'Frontier Experimental · 5-Hour Limit',
        'argon-weekly': 'Frontier Experimental · Weekly Limit (7d Rolling)',
      }
    : {
        'gemini-5h': 'Gemini 模型 · 5小时限额',
        'gemini-weekly': 'Gemini 模型 · 周限额（7天滚动）',
        '3p-5h': 'Claude / GPT 第三方模型 · 5小时限额',
        '3p-weekly': 'Claude / GPT 第三方模型 · 周限额（7天滚动）',
        'argon-5h': '前沿实验模型 · 5小时限额',
        'argon-weekly': '前沿实验模型 · 周限额（7天滚动）',
      };
  if (table[key]) return table[key];
  const isWeekly = key.endsWith('-weekly') || key.endsWith('-7d');
  const is5h = key.endsWith('-5h');
  const base = key
    .replace(/^3p[-_]?/, isEn ? 'Third-Party ' : '第三方模型 ')
    .replace(/-(5h|weekly|7d)$/, '')
    .trim();
  const labelBase = base || (isEn ? 'Antigravity Pool' : 'Antigravity 配额池');
  if (isWeekly) return isEn ? `${labelBase} · Weekly` : `${labelBase} · 周限额`;
  if (is5h) return isEn ? `${labelBase} · 5h` : `${labelBase} · 5小时限额`;
  return labelBase;
}

function localizeActionError(rawCodeOrMsg, locale) {
  const isEn = locale === 'en';
  const raw = String(rawCodeOrMsg || '').trim();
  const norm = raw.toLowerCase().replace(/[\s-]+/g, '_');
  if (ERROR_COPY[norm]) {
    return { code: norm, message: isEn ? ERROR_COPY[norm].en : ERROR_COPY[norm].zh };
  }
  const httpMatch = norm.match(/http_?(\d{3})/);
  if (httpMatch && ERROR_COPY[`http_${httpMatch[1]}`]) {
    const entry = ERROR_COPY[`http_${httpMatch[1]}`];
    return { code: `http_${httpMatch[1]}`, message: isEn ? entry.en : entry.zh };
  }
  for (const key of Object.keys(ERROR_COPY)) {
    if (norm.includes(key)) {
      return { code: key, message: isEn ? ERROR_COPY[key].en : ERROR_COPY[key].zh };
    }
  }
  return {
    code: norm || 'action_failed',
    message: raw || (isEn ? 'Action failed' : '操作失败，请稍后重试'),
  };
}

export function resolveAntigravityUserDataDir(
  env = process.env,
  platform = process.platform,
  userHome = homedir(),
) {
  if (typeof env.ANTIGRAVITY_USER_DATA_DIR === 'string' && env.ANTIGRAVITY_USER_DATA_DIR.trim()) {
    return env.ANTIGRAVITY_USER_DATA_DIR.trim();
  }
  if (platform === 'win32') {
    const appData =
      (typeof env.APPDATA === 'string' && env.APPDATA.trim()) ||
      join(userHome, 'AppData', 'Roaming');
    return join(appData, 'Antigravity');
  }
  if (platform === 'darwin') {
    return join(userHome, 'Library', 'Application Support', 'Antigravity');
  }
  const xdgConfig =
    (typeof env.XDG_CONFIG_HOME === 'string' && env.XDG_CONFIG_HOME.trim()) ||
    join(userHome, '.config');
  return join(xdgConfig, 'Antigravity');
}

function readDevToolsPort(env = process.env, platform = process.platform, explicitUserDataDir = '') {
  const agyDir = explicitUserDataDir ? resolve(explicitUserDataDir) : resolveAntigravityUserDataDir(env, platform);
  const parentDir = dirname(agyDir);
  const candidates = [
    join(agyDir, 'DevToolsActivePort'),
    join(parentDir, 'Antigravity - Insiders', 'DevToolsActivePort'),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const firstLine = readFileSync(file, 'utf8').split(/\r?\n/)[0]?.trim() || '';
      const port = Number.parseInt(firstLine, 10);
      if (Number.isInteger(port) && port > 0 && port <= 65535) {
        return port;
      }
    } catch {
      // Ignore unreadable port file
    }
  }
  return null;
}

class PassiveCdpTargetClient {
  constructor(wsUrl, onBindingCalled, onClose) {
    this.wsUrl = wsUrl;
    this.onBindingCalled = onBindingCalled;
    this.onClose = onClose;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.ready = false;
    this.injected = false;
    this.injectedScriptMtimeMs = 0;
    this.bindingName = '';
    this.sessionToken = '';
    this.rotateSessionCredentials();
  }

  rotateSessionCredentials() {
    this.bindingName = `__agyFcB_${randomBytes(12).toString('hex')}`;
    this.sessionToken = randomBytes(16).toString('hex');
  }

  connect() {
    return new Promise((resolveConn, rejectConn) => {
      if (typeof globalThis.WebSocket !== 'function') {
        rejectConn(new Error('WebSocket unavailable'));
        return;
      }
      const ws = new globalThis.WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        rejectConn(new Error('CDP connect timeout'));
      }, 3000);

      ws.addEventListener('open', () => {
        clearTimeout(timer);
        this.ready = true;
        resolveConn();
      });

      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (typeof msg.id === 'number' && this.pending.has(msg.id)) {
            const p = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            if (msg.error) p.reject(new Error(msg.error.message || 'cdp_error'));
            else p.resolve(msg.result);
          } else if (
            msg.method === 'Runtime.bindingCalled' &&
            this.bindingName &&
            msg.params?.name === this.bindingName
          ) {
            this.onBindingCalled(String(msg.params.payload || ''), this.sessionToken);
          } else if (msg.method === 'Runtime.executionContextsCleared') {
            this.injected = false;
            this.onReload?.();
          }
        } catch {
          // Ignore malformed CDP frame
        }
      });

      ws.addEventListener('close', () => {
        clearTimeout(timer);
        this.ready = false;
        this.injected = false;
        for (const p of this.pending.values()) {
          p.reject(new Error('cdp_closed'));
        }
        this.pending.clear();
        this.onClose();
      });

      ws.addEventListener('error', () => {
        clearTimeout(timer);
        if (!this.ready) rejectConn(new Error('cdp_ws_error'));
      });
    });
  }

  send(method, params = {}) {
    if (!this.ws || !this.ready) return Promise.reject(new Error('not_connected'));
    if (method === 'Runtime.evaluate' && this.verifiedOrigin) {
      // Also guard every evaluation against navigation after discovery.
      params = { ...params, expression: `location.origin === ${JSON.stringify(this.verifiedOrigin)} && !location.hash && ${desktopRoute}.test(location.pathname + location.search) && (${params.expression.replace(/;$/, '')})` };
    }
    const id = this.nextId++;
    return new Promise((resolveSend, rejectSend) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rejectSend(new Error('cdp_timeout'));
      }, 3500);
      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolveSend(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          rejectSend(err);
        },
      });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        rejectSend(err);
      }
    });
  }

  close() {
    this.ready = false;
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
  }
}

const HUD_LOCK_HEARTBEAT_INTERVAL_MS = 20_000;
export const HUD_LOCK_TTL_MS = 60_000;
const HUD_LOCK_START_CLOCK_SKEW_MS = 10_000;
const HUD_LOCK_START_MATCH_TOLERANCE_MS = 5_000;
const HUD_LOCK_SCRIPT_MARKER = 'sidecars/monitor/main.mjs';

let cachedLinuxBootId;

function readLinuxBootIdSync() {
  if (cachedLinuxBootId !== undefined) return cachedLinuxBootId;
  try {
    cachedLinuxBootId = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim() || '';
  } catch {
    cachedLinuxBootId = '';
  }
  return cachedLinuxBootId;
}

function probeProcessSignal(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return 'dead';
  try {
    process.kill(pid, 0);
    return 'alive';
  } catch (err) {
    if (err && err.code === 'EPERM') return 'eperm';
    return 'dead';
  }
}

function isProcessAlive(pid) {
  return probeProcessSignal(pid) !== 'dead';
}

export function isSidecarProcessImageName(rawName) {
  if (typeof rawName !== 'string' || !rawName.trim()) return false;
  const cleaned = rawName.trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/');
  const base = cleaned.slice(cleaned.lastIndexOf('/') + 1).toLowerCase();
  return /^(?:node|agy-node|electron|antigravity(?:-app|\s+helper(?:\s*\([^)]*\))?)?)(?:\.exe)?$/i.test(base);
}

export function isMatchingSidecarCommandLine(cmdline) {
  if (typeof cmdline !== 'string' || !cmdline.trim()) return false;
  const normalized = cmdline.replace(/\\/g, '/');
  return /(?:^|[\s"'/])main\.mjs(?:[\s"']|$)/i.test(normalized);
}

export function parseLinuxProcStatFields(statText) {
  if (typeof statText !== 'string' || !statText) return null;
  const closeParen = statText.lastIndexOf(')');
  if (closeParen < 0) return null;
  const rest = statText.slice(closeParen + 1).trim().split(/\s+/);
  // Field 3 (state) is rest[0], field 4 (ppid) is rest[1], field 22 (starttime) is rest[19].
  if (rest.length < 20) return null;
  const state = rest[0] || '';
  const ppid = Number.parseInt(rest[1] || '', 10);
  const startTicks = rest[19] || '';
  if (!state || !/^\d+$/.test(startTicks)) return null;
  return {
    state,
    ppid: Number.isInteger(ppid) ? ppid : null,
    startTicks,
    isZombie: state === 'Z' || state === 'X',
  };
}

export function parseMacPsProcessInfo(stdout) {
  const line = String(stdout || '').trim();
  if (!line) return null;
  const m = /^(\d+)\s+([A-Za-z+<>]+)\s+([A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(.*)$/.exec(line);
  if (!m) return null;
  const uid = Number.parseInt(m[1], 10);
  const state = m[2];
  const lstart = m[3].replace(/\s+/g, ' ');
  const cmdline = m[4].trim();
  const parsedMs = Date.parse(lstart);
  const firstToken = cmdline.split(/\s+/)[0] || '';
  return {
    exists: true,
    uid: Number.isInteger(uid) ? uid : null,
    isZombie: state.startsWith('Z'),
    name: firstToken,
    cmdline,
    hasCmd: cmdline.length > 0,
    startMs: Number.isFinite(parsedMs) && parsedMs > 0 ? parsedMs : 0,
    procStartToken: `darwin:${lstart}`,
  };
}

export function parseWin32ProcessInspection(stdout) {
  const parsed = parseTrailingJson(stdout);
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.exists === false) return { exists: false };
  const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
  const cmdline = typeof parsed.cmd === 'string' ? parsed.cmd.trim() : '';
  const startMs = typeof parsed.startMs === 'number' && Number.isFinite(parsed.startMs) && parsed.startMs > 0
    ? Math.trunc(parsed.startMs)
    : 0;
  return {
    exists: true,
    uid: null,
    isZombie: false,
    name,
    cmdline,
    hasCmd: Boolean(parsed.hasCmd ?? (cmdline.length > 0)),
    cimOk: Boolean(parsed.cimOk),
    startMs,
    procStartToken: startMs > 0 ? `win32:${startMs}` : '',
  };
}

function inspectLinuxProcessSync(pid) {
  const procDir = `/proc/${pid}`;
  let st;
  try {
    st = statSync(procDir);
  } catch (err) {
    if (err && err.code === 'ENOENT') return { exists: false };
    return null;
  }
  let statFields = null;
  try {
    statFields = parseLinuxProcStatFields(readFileSync(`${procDir}/stat`, 'utf8'));
  } catch {
    return null;
  }
  if (!statFields) return null;
  let cmdline = '';
  try {
    cmdline = readFileSync(`${procDir}/cmdline`, 'utf8').replace(/\0+/g, ' ').trim();
  } catch {
    // Process may belong to another user; uid check below still runs
  }
  let name = '';
  try {
    name = readlinkSync(`${procDir}/exe`).replace(/ \(deleted\)$/i, '');
  } catch {
    name = cmdline.split(/\s+/)[0] || '';
  }
  const bootId = readLinuxBootIdSync();
  return {
    exists: true,
    uid: typeof st.uid === 'number' ? st.uid : null,
    isZombie: statFields.isZombie,
    name,
    cmdline,
    hasCmd: cmdline.length > 0,
    startMs: 0,
    procStartToken: `linux:${bootId}:${statFields.startTicks}`,
  };
}

export async function inspectProcessIdentity(pid, platform = process.platform) {
  if (!Number.isInteger(pid) || pid <= 0) return { exists: false };
  if (platform === 'linux') {
    return inspectLinuxProcessSync(pid);
  }
  if (platform === 'darwin') {
    return new Promise((resolveInfo) => {
      execFile(
        '/bin/ps',
        ['-p', String(pid), '-o', 'uid=,state=,lstart=,args='],
        {
          timeout: 3000,
          maxBuffer: 64 * 1024,
          env: { ...process.env, LC_ALL: 'C', LANG: 'C' },
        },
        (err, stdout) => {
          if (err) {
            // ps exits 1 when the PID does not exist
            resolveInfo(err.code === 1 ? { exists: false } : null);
            return;
          }
          const parsed = parseMacPsProcessInfo(stdout);
          resolveInfo(parsed || { exists: false });
        },
      );
    });
  }
  if (platform === 'win32') {
    const psExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    // Only a validated positive integer PID enters this script.
    const script = [
      "$ErrorActionPreference = 'SilentlyContinue'",
      `$p = Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}' -Property ProcessId,Name,CommandLine,CreationDate`,
      'if ($p) {',
      '  $s = if ($p.CreationDate) { [DateTimeOffset]::new($p.CreationDate.ToUniversalTime()).ToUnixTimeMilliseconds() } else { 0 }',
      '  $c = [string]$p.CommandLine',
      '  @{ exists = $true; cimOk = $true; name = [string]$p.Name; cmd = $c; hasCmd = -not [string]::IsNullOrWhiteSpace($c); startMs = $s } | ConvertTo-Json -Compress',
      '} else {',
      `  try { $dp = [System.Diagnostics.Process]::GetProcessById(${pid}); $s = 0; try { $s = [DateTimeOffset]::new($dp.StartTime.ToUniversalTime()).ToUnixTimeMilliseconds() } catch {}; @{ exists = $true; cimOk = $false; name = [string]$dp.ProcessName; cmd = ''; hasCmd = $false; startMs = $s } | ConvertTo-Json -Compress } catch { '{"exists":false}' }`,
      '}',
    ].join('; ');
    return new Promise((resolveInfo) => {
      execFile(
        psExe,
        ['-NoProfile', '-NonInteractive', '-Command', script],
        { windowsHide: true, timeout: 4000, maxBuffer: 64 * 1024 },
        (err, stdout) => {
          if (err) {
            resolveInfo(null);
            return;
          }
          resolveInfo(parseWin32ProcessInspection(stdout));
        },
      );
    });
  }
  return null;
}

function procStartTokensMatch(expectedToken, actualToken) {
  if (!expectedToken || !actualToken) return true;
  if (expectedToken === actualToken) return true;
  if (expectedToken.startsWith('win32:') && actualToken.startsWith('win32:')) {
    const a = Number(expectedToken.slice(6));
    const b = Number(actualToken.slice(6));
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      return Math.abs(a - b) <= HUD_LOCK_START_MATCH_TOLERANCE_MS;
    }
  }
  return false;
}

/**
 * Pure cross-platform lock-owner evaluator (Windows / Linux / macOS).
 * Prevents PID-reuse lockups after crashes or forced Antigravity restarts while
 * preserving smooth handoff during live in-place sidecar upgrades.
 */
export function evaluateHudLockOwner({
  lockRecord,
  processInfo = null,
  signalState = 'alive',
  sidecarHeartbeat = null,
  ownPid = process.pid,
  ownUid = typeof process.getuid === 'function' ? process.getuid() : null,
  nowMs = Date.now(),
  ttlMs = HUD_LOCK_TTL_MS,
}) {
  const ownerPid = Number(lockRecord?.pid);
  if (!Number.isInteger(ownerPid) || ownerPid <= 0) {
    return { ownerAlive: false, reason: 'invalid_pid' };
  }
  if (ownerPid === ownPid) {
    return { ownerAlive: false, reason: 'self_pid' };
  }
  if (signalState === 'dead') {
    return { ownerAlive: false, reason: 'process_dead' };
  }

  const lockStartedAtMs =
    typeof lockRecord?.startedAtMs === 'number' && Number.isFinite(lockRecord.startedAtMs) && lockRecord.startedAtMs > 0
      ? lockRecord.startedAtMs
      : 0;
  const lockHeartbeatMs =
    typeof lockRecord?.heartbeatMs === 'number' && Number.isFinite(lockRecord.heartbeatMs) && lockRecord.heartbeatMs > 0
      ? lockRecord.heartbeatMs
      : 0;
  const lockProcStartMs =
    typeof lockRecord?.procStartMs === 'number' && Number.isFinite(lockRecord.procStartMs) && lockRecord.procStartMs > 0
      ? lockRecord.procStartMs
      : 0;
  const lockProcStartToken = typeof lockRecord?.procStartToken === 'string' ? lockRecord.procStartToken.trim() : '';

  if (processInfo) {
    if (processInfo.exists === false) {
      return { ownerAlive: false, reason: 'process_dead' };
    }
    if (processInfo.isZombie === true) {
      return { ownerAlive: false, reason: 'process_zombie' };
    }
    if (ownUid !== null && processInfo.uid !== null && processInfo.uid !== undefined && processInfo.uid !== ownUid) {
      return { ownerAlive: false, reason: 'uid_mismatch' };
    }
    if (processInfo.name && !isSidecarProcessImageName(processInfo.name)) {
      return { ownerAlive: false, reason: 'image_mismatch' };
    }
    if (lockProcStartToken && processInfo.procStartToken && !procStartTokensMatch(lockProcStartToken, processInfo.procStartToken)) {
      return { ownerAlive: false, reason: 'start_token_mismatch' };
    }
    if (lockProcStartMs > 0 && processInfo.startMs > 0 && Math.abs(processInfo.startMs - lockProcStartMs) > HUD_LOCK_START_MATCH_TOLERANCE_MS) {
      return { ownerAlive: false, reason: 'start_time_mismatch' };
    }
    if (lockStartedAtMs > 0 && processInfo.startMs > 0 && processInfo.startMs > lockStartedAtMs + HUD_LOCK_START_CLOCK_SKEW_MS) {
      return { ownerAlive: false, reason: 'started_after_lock' };
    }
    if (processInfo.cimOk === true && processInfo.hasCmd === false) {
      return { ownerAlive: false, reason: 'other_user_process' };
    }
    if (typeof processInfo.cmdline === 'string' && processInfo.cmdline.trim().length > 0 && !isMatchingSidecarCommandLine(processInfo.cmdline)) {
      return { ownerAlive: false, reason: 'cmdline_mismatch' };
    }
    if (lockHeartbeatMs > 0 && nowMs - lockHeartbeatMs > ttlMs) {
      return { ownerAlive: false, reason: 'heartbeat_expired' };
    }
    return { ownerAlive: true, reason: 'confirmed_owner' };
  }

  // Fallback when OS process inspection is unavailable: rely on heartbeat TTL and signal privilege boundaries.
  if (lockHeartbeatMs > 0 && nowMs - lockHeartbeatMs > ttlMs) {
    return { ownerAlive: false, reason: 'heartbeat_expired' };
  }
  if (signalState === 'eperm') {
    return { ownerAlive: false, reason: 'eperm_other_user' };
  }
  const freshMatchingSidecarHb =
    sidecarHeartbeat &&
    Number(sidecarHeartbeat.pid) === ownerPid &&
    typeof sidecarHeartbeat.heartbeatMs === 'number' &&
    nowMs - sidecarHeartbeat.heartbeatMs <= ttlMs;
  if (!lockHeartbeatMs && lockStartedAtMs > 0 && nowMs - lockStartedAtMs > ttlMs && !freshMatchingSidecarHb) {
    return { ownerAlive: false, reason: 'legacy_stale' };
  }
  return { ownerAlive: true, reason: 'assumed_alive' };
}

function writeHudLockAtomically(lockPath, record) {
  const payload = JSON.stringify(record);
  const tmpPath = `${lockPath}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  try {
    writeFileSync(tmpPath, payload, 'utf8');
    renameSync(tmpPath, lockPath);
    return true;
  } catch {
    try { if (existsSync(tmpPath)) unlinkSync(tmpPath); } catch {}
    try {
      writeFileSync(lockPath, payload, 'utf8');
      return true;
    } catch {
      return false;
    }
  }
}

function isSameLockRecord(a, b) {
  if (!a || !b) return false;
  return (
    Number(a.pid) === Number(b.pid) &&
    String(a.token || '') === String(b.token || '') &&
    Number(a.startedAtMs || 0) === Number(b.startedAtMs || 0)
  );
}

function tryAcquireHudLock(pluginDataDir, { env = process.env, platform = process.platform, ttlMs = HUD_LOCK_TTL_MS, heartbeatIntervalMs = HUD_LOCK_HEARTBEAT_INTERVAL_MS } = {}) {
  if (!pluginDataDir) return { acquired: true, release: () => {} };
  const lockPath = join(pluginDataDir, 'composer-hud.lock');
  if (existsSync(lockPath)) {
    try {
      const parsed = JSON.parse(readFileSync(lockPath, 'utf8'));
      const ownerPid = Number(parsed?.pid);
      if (ownerPid && ownerPid !== process.pid) {
        const signalState = probeProcessSignal(ownerPid);
        const nowMs = Date.now();
        const lockHeartbeatMs =
          typeof parsed?.heartbeatMs === 'number' && Number.isFinite(parsed.heartbeatMs) && parsed.heartbeatMs > 0
            ? parsed.heartbeatMs
            : 0;
        const heartbeatExpired = lockHeartbeatMs > 0 && nowMs - lockHeartbeatMs > ttlMs;
        if (signalState !== 'dead' && !heartbeatExpired) {
          return { acquired: false, release: () => {} };
        }
      }
    } catch {
      // Stale or corrupt lockfile — reclaim safely
    }
  }

  const nowMs = Date.now();
  const token = randomBytes(8).toString('hex');
  const approxProcStartMs = Math.max(0, Math.round(nowMs - process.uptime() * 1000));
  const initialLinux = platform === 'linux' ? inspectLinuxProcessSync(process.pid) : null;
  const lockRecord = {
    pid: process.pid,
    token,
    startedAtMs: nowMs,
    heartbeatMs: nowMs,
    procStartMs: approxProcStartMs,
    ...(initialLinux?.procStartToken ? { procStartToken: initialLinux.procStartToken } : {}),
    script: HUD_LOCK_SCRIPT_MARKER,
  };

  if (!writeHudLockAtomically(lockPath, lockRecord)) {
    return { acquired: true, release: () => {} };
  }

  let released = false;
  let heartbeatTimer = null;

  const scheduleNextHeartbeat = () => {
    if (released || heartbeatIntervalMs <= 0) return;
    heartbeatTimer = setTimeout(() => {
      heartbeatTimer = null;
      if (refreshLock()) {
        scheduleNextHeartbeat();
      }
    }, heartbeatIntervalMs);
    heartbeatTimer.unref?.();
  };

  const refreshLock = () => {
    if (released) return false;
    try {
      const cur = readLocalJsonSafe(lockPath);
      if (!cur || Number(cur.pid) !== process.pid || String(cur.token || '') !== token) {
        if (heartbeatTimer) {
          clearTimeout(heartbeatTimer);
          heartbeatTimer = null;
        }
        return false;
      }
      lockRecord.heartbeatMs = Date.now();
      writeHudLockAtomically(lockPath, lockRecord);
      return true;
    } catch {
      // Non-fatal lock heartbeat refresh failure
      return true;
    }
  };

  scheduleNextHeartbeat();

  // Stamp exact OS creation timestamp/token asynchronously on Windows/macOS without blocking startup.
  if (platform !== 'linux' && !env?.NODE_TEST_CONTEXT && !process.env.NODE_TEST_CONTEXT) {
    void inspectProcessIdentity(process.pid, platform)
      .then((selfInfo) => {
        if (released || !selfInfo || selfInfo.exists === false) return;
        let updated = false;
        if (selfInfo.startMs > 0 && selfInfo.startMs !== lockRecord.procStartMs) {
          lockRecord.procStartMs = selfInfo.startMs;
          updated = true;
        }
        if (selfInfo.procStartToken && selfInfo.procStartToken !== lockRecord.procStartToken) {
          lockRecord.procStartToken = selfInfo.procStartToken;
          updated = true;
        }
        if (updated) refreshLock();
      })
      .catch(() => {});
  }

  const release = () => {
    if (released) return;
    released = true;
    if (heartbeatTimer) {
      clearTimeout(heartbeatTimer);
      heartbeatTimer = null;
    }
    try {
      process.off('exit', release);
    } catch {}
    try {
      if (existsSync(lockPath)) {
        const cur = JSON.parse(readFileSync(lockPath, 'utf8'));
        if (Number(cur?.pid) === process.pid && (!cur?.token || cur.token === token)) {
          unlinkSync(lockPath);
        }
      }
    } catch {
      // Ignore cleanup error
    }
  };
  process.once('exit', release);
  return { acquired: true, release };
}

function parseTrailingJson(rawStdout) {
  const lines = String(rawStdout || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const parsed = JSON.parse(line);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        // Keep scanning previous lines
      }
    }
  }
  return null;
}

function enrichPendingGrants(rawGrants, summary, activeAccountBlindId) {
  const buckets = Array.isArray(summary?.buckets) ? summary.buckets : [];
  const bucketPpmMap = new Map();
  for (const b of buckets) {
    if (!b || !b.bucketId) continue;
    const remPct = b.poolRemainingPercent ?? b.remainingPercent;
    if (remPct !== null && Number.isFinite(remPct)) {
      bucketPpmMap.set(String(b.bucketId).toLowerCase(), Math.round(remPct * 10_000));
    }
  }
  const activeIdLower = typeof activeAccountBlindId === 'string' ? activeAccountBlindId.trim().toLowerCase() : '';
  const list = Array.isArray(rawGrants) ? rawGrants : [];
  const out = [];
  for (const g of list) {
    if (!g || typeof g !== 'object' || !g.grantId) continue;
    const requesterId = String(g.requesterAccountBlindId || g.accountBlindId || '').trim().toLowerCase();
    const isOwnRequest = Boolean(activeIdLower && requesterId && requesterId === activeIdLower);
    const bucketKey = String(g.bucketId || '').trim().toLowerCase();
    const officialRemPpm =
      typeof g.bucketOfficialRemainingPpm === 'number' && Number.isFinite(g.bucketOfficialRemainingPpm)
        ? g.bucketOfficialRemainingPpm
        : bucketPpmMap.has(bucketKey)
          ? bucketPpmMap.get(bucketKey)
          : null;
    out.push({
      ...g,
      requesterAccountBlindId: requesterId || g.accountBlindId || '',
      requesterName: String(g.requesterName || g.requesterNickname || '').trim(),
      isOwnRequest,
      bucketOfficialRemainingPpm: officialRemPpm,
      approveCount: Number(g.approveCount || 0),
      rejectCount: Number(g.rejectCount || 0),
      requiredApprovals: Math.max(1, Number(g.requiredApprovals || 1)),
      eligibleVoterCount: Math.max(1, Number(g.eligibleVoterCount || 1)),
      myVote: g.myVote === 'approve' || g.myVote === 'reject' ? g.myVote : null,
      expiresAtMs:
        typeof g.expiresAtMs === 'number' && Number.isFinite(g.expiresAtMs) && g.expiresAtMs > 0
          ? g.expiresAtMs
          : typeof g.windowResetAtMs === 'number' && Number.isFinite(g.windowResetAtMs) && g.windowResetAtMs > 0
            ? g.windowResetAtMs
            : null,
      reasonText: g.reasonText || g.decryptedReason || null,
      decryptedReason: g.decryptedReason || g.reasonText || null,
    });
  }
  return out;
}

// Thresholds use the personal denominator. Store only the highest band per
// account, pool, window and ceiling, so restarts and fluctuating samples stay quiet.
export function personalMeter(b, nowMs, live, state) {
  if (!b || !Number.isFinite(b.poolOfficialRemainingPpm) || !Number.isFinite(b.windowResetAtMs) ||
      b.windowResetAtMs <= nowMs || !Number.isFinite(b.myUsedPpm) || !(b.allocatedPpm > 0)) return null;
  if (live && (live.likelyReset || live.resetAtMs > b.windowResetAtMs + 150_000 ||
      (live.resetAtMs == null && live.remainingPpm === 1_000_000))) return null;
  const sameWindowLive =
    Number.isFinite(live?.remainingPpm) &&
    live.resetAtMs != null &&
    Math.abs(live.resetAtMs - b.windowResetAtMs) <= 150_000;
  const effectivePoolRem = sameWindowLive
    ? Math.max(b.poolOfficialRemainingPpm, live.remainingPpm)
    : b.poolOfficialRemainingPpm;

  const freezeFloorPpm = Number.isFinite(b.elasticFreezeFloorPpm)
    ? b.elasticFreezeFloorPpm
    : 600_000;
  const tailPoolFloorPpm = Number.isFinite(b.tailPoolFloorPpm)
    ? b.tailPoolFloorPpm
    : 500_000;
  const bucketStr =
    typeof b.bucketId === 'string'
      ? b.bucketId
      : typeof live?.bucketId === 'string'
        ? live.bucketId
        : '';
  const defaultTailMins = /-(weekly|7d)$/i.test(bucketStr)
    ? 1440
    : /-5h$/i.test(bucketStr)
      ? 45
      : 0;
  const tailWindowMinutes = Number.isFinite(b.tailWindowMinutes)
    ? Math.max(0, Math.min(10_080, Math.round(b.tailWindowMinutes)))
    : defaultTailMins;

  const hasDynamicElasticFields =
    Number.isFinite(b.burstMaxPpm) ||
    Number.isFinite(b.tailBurstMaxPpm) ||
    typeof b.tailReleaseActive === 'boolean';
  const configuredBurst = Number.isFinite(b.burstMaxPpm)
    ? Math.max(b.allocatedPpm, b.burstMaxPpm)
    : b.allocatedPpm;
  const configuredTailBurst = hasDynamicElasticFields
    ? Math.max(
        configuredBurst,
        Number.isFinite(b.tailBurstMaxPpm)
          ? b.tailBurstMaxPpm
          : tailWindowMinutes > 0 && configuredBurst > b.allocatedPpm
            ? 400_000
            : configuredBurst,
      )
    : b.allocatedPpm;

  const inTailWindow =
    tailWindowMinutes > 0 &&
    b.windowResetAtMs > nowMs &&
    b.windowResetAtMs - nowMs <= tailWindowMinutes * 60_000;
  const tailReleaseActive =
    configuredTailBurst > b.allocatedPpm &&
    inTailWindow &&
    effectivePoolRem > tailPoolFloorPpm;
  const localFrozen = effectivePoolRem < freezeFloorPpm;
  const elasticFrozen = tailReleaseActive
    ? false
    : Boolean(b.elasticFrozen) || localFrozen;

  const baseCeiling = tailReleaseActive
    ? configuredTailBurst
    : elasticFrozen || configuredBurst <= b.allocatedPpm
      ? b.allocatedPpm
      : configuredBurst;
  const computedCap = Math.min(1_000_000, baseCeiling + (b.approvedExtraPpm || 0));
  const cap =
    !hasDynamicElasticFields &&
    !(b.approvedExtraPpm > 0) &&
    Number.isFinite(b.effectiveCeilingPpm) &&
    b.effectiveCeilingPpm > 0
      ? Math.min(1_000_000, b.effectiveCeilingPpm)
      : computedCap;

  let used = Math.min(b.myUsedPpm, 1_000_000 - b.poolOfficialRemainingPpm);
  if (sameWindowLive) {
    used = Math.min(used, 1_000_000 - live.remainingPpm);
  }
  if (state && nowMs - (state.quotaUpdatedAtMs ?? state.updatedAtMs ?? 0) > 900_000) {
    const last = state.confirmedMemberUsage?.find(row => row.bucketId === b.bucketId && row.windowResetAtMs === b.windowResetAtMs);
    if (last) used = Math.min(used, last.usedPpm);
  }
  const percent = Math.floor(used * 1000 / cap) / 10;
  const remaining = Math.max(0, Math.round((100 - percent) * 10) / 10);
  const displayUsedPercent = used < cap ? Math.min(99.9, percent) : Math.round((used * 1000) / cap) / 10;
  const displayRemainingPercent =
    used < cap ? Math.max(0.1, Math.round((100 - displayUsedPercent) * 10) / 10) : 0;

  const elasticReclaimed = Boolean(elasticFrozen && configuredBurst > b.allocatedPpm);
  const deferredPersonalLock = Boolean(b.deferredPersonalLock);
  const provisionalUsage = Boolean(b.provisionalUsage);
  const verificationState = typeof b.verificationState === 'string' && b.verificationState ? b.verificationState : null;

  let limitStatus = 'usable';
  if (state?.mode === 'restricted_family' || b.limitStatus === 'restricted') {
    limitStatus = 'restricted';
  } else if (effectivePoolRem <= 0 || b.limitStatus === 'pool_exhausted') {
    limitStatus = 'pool_exhausted';
  } else if (used > cap) {
    if (elasticReclaimed && used <= configuredBurst + (b.approvedExtraPpm || 0)) {
      limitStatus = 'elastic_frozen';
    } else {
      limitStatus = 'exceeded';
    }
  } else if (used === cap) {
    limitStatus =
      b.limitStatus === 'elastic_frozen' && elasticReclaimed ? 'elastic_frozen' : 'at_exact_limit';
  } else if (b.limitStatus === 'elastic_frozen' && elasticReclaimed && used >= b.allocatedPpm) {
    limitStatus = 'elastic_frozen';
  } else if (percent >= 95 || Math.round((used / cap) * 100) >= 100 || b.limitStatus === 'near_limit') {
    limitStatus = 'near_limit';
  }

  let limitReason = 'normal';
  if (limitStatus === 'restricted') {
    limitReason = 'restricted';
  } else if (limitStatus === 'pool_exhausted') {
    limitReason = 'pool_exhausted';
  } else if (limitStatus === 'elastic_frozen' || elasticReclaimed) {
    limitReason = 'elastic_frozen';
  }

  return {
    cap,
    percent,
    remaining,
    usedPpm: used,
    effectiveCeilingPpm: cap,
    approvedExtraPpm: Number(b.approvedExtraPpm || 0),
    displayUsedPercent,
    displayRemainingPercent,
    limitStatus,
    limitReason,
    elasticReclaimed,
    deferredPersonalLock,
    provisionalUsage,
    verificationState,
    allocatedPpm: b.allocatedPpm,
    burstMaxPpm: configuredBurst,
    tailBurstMaxPpm: configuredTailBurst,
    freezeFloorPpm,
    tailPoolFloorPpm,
    elasticFrozen,
    tailReleaseActive,
  };
}

export function buildPersonalAlertStateKey(accountBlindId, bucketId, windowResetAtMs = 0) {
  const acct = typeof accountBlindId === 'string' && accountBlindId.trim() ? accountBlindId.trim() : 'anon';
  const bucket = typeof bucketId === 'string' && bucketId.trim() ? bucketId.trim().toLowerCase() : 'unknown';
  const reset = Number.isFinite(windowResetAtMs) && windowResetAtMs > 0 ? Math.round(windowResetAtMs) : 0;
  return `${acct}:${bucket}:${reset}`;
}

export function buildPoolWarnDedupeKey(accountBlindId, bucketId, tierKey, windowResetAtMs = 0) {
  const acct = typeof accountBlindId === 'string' && accountBlindId.trim() ? accountBlindId.trim() : 'anon';
  const bucket = typeof bucketId === 'string' && bucketId.trim() ? bucketId.trim().toLowerCase() : 'unknown';
  const reset = Number.isFinite(windowResetAtMs) && windowResetAtMs > 0 ? Math.round(windowResetAtMs) : 0;
  return `${acct}:${bucket}:${reset}:${String(tierKey || '')}`;
}

function isBlockingPersonalState(limitStatus, tier, limitReason, deferredPersonalLock = false) {
  if (limitStatus === 'restricted' || limitStatus === 'pool_exhausted') return true;
  if (deferredPersonalLock) return false;
  if (limitStatus === 'elastic_frozen' || limitStatus === 'at_exact_limit' || limitStatus === 'exceeded') return true;
  if (tier >= 100) return true;
  if (limitReason === 'pool_exhausted' || limitReason === 'restricted') return true;
  return false;
}

/**
 * Monotonic per-(account, bucket, windowResetAtMs) alert state machine:
 * - Fires 80 -> 95 -> 100 at most once moving upward per window.
 * - NEVER fires a downward-crossing alert after a boost/cap raise lowers utilization (e.g. 100% -> 82%).
 * - Emits a single concise notice when `limitReason` materially changes (e.g. `normal` -> `elastic_frozen`).
 * - Detects blocked -> usable transitions (`kind: 'recovered'`) so HUD immediately removes stale red banners.
 */
export function evaluatePersonalAlertTransition(b, previous, nowMs, live, state) {
  const meter = live?.personalMeter ?? personalMeter(b, nowMs, live, state);
  const prevHighestRaw = previous
    ? Math.max(Number(previous.highestNotifiedTier || 0), Number(previous.tier || 0))
    : 0;
  const prevReasonRaw = typeof previous?.lastLimitReason === 'string' ? previous.lastLimitReason : 'normal';
  const prevWasBlocked = Boolean(
    previous &&
      (typeof previous.blocked === 'boolean'
        ? previous.blocked
        : prevHighestRaw >= 100 ||
          previous.limitStatus === 'at_exact_limit' ||
          previous.limitStatus === 'exceeded' ||
          previous.limitStatus === 'elastic_frozen' ||
          previous.limitStatus === 'pool_exhausted' ||
          previous.limitStatus === 'restricted' ||
          prevReasonRaw === 'pool_exhausted' ||
          prevReasonRaw === 'restricted')
  );

  if (!meter) {
    const windowResetObserved = Boolean(
      previous &&
        live &&
        (live.likelyReset ||
          (typeof live.resetAtMs === 'number' && typeof previous.reset === 'number' && live.resetAtMs > previous.reset + 150_000) ||
          (live.resetAtMs == null && live.remainingPpm === 1_000_000))
    );
    if (prevWasBlocked && windowResetObserved) {
      return {
        kind: 'recovered',
        reason: 'window_reset',
        bucketId: b?.bucketId || live?.bucketId || '',
        nextState: null,
      };
    }
    return { kind: 'none', warning: null, nextState: null };
  }

  const reset = b.windowResetAtMs;
  const cap = meter.cap;
  const percent = meter.percent;
  const limitStatus = meter.limitStatus || 'usable';
  const limitReason = meter.limitReason || 'normal';
  const deferred = Boolean(meter.deferredPersonalLock);
  const nowBlocked = isBlockingPersonalState(limitStatus, percent >= 100 ? 100 : 0, limitReason, deferred);

  const rawTier = nowBlocked
    ? 100
    : percent >= 95
      ? 95
      : percent >= 80
        ? 80
        : 0;

  const sameWindow = Boolean(previous && previous.reset === reset);
  const prevHighest = sameWindow ? prevHighestRaw : 0;
  const prevCap = sameWindow ? Number(previous.lastCapPpm ?? previous.cap ?? 0) : 0;
  const prevReason = sameWindow ? prevReasonRaw : 'normal';
  const prevBlockedSameWindow = sameWindow && prevWasBlocked;

  // Blocked -> usable recovery (boost, cap raise, backfill reconciliation, or window reset)
  if ((prevBlockedSameWindow || (!sameWindow && prevWasBlocked)) && !nowBlocked) {
    const preservedHighest = sameWindow ? Math.max(prevHighest, rawTier) : rawTier;
    const recoveredState = {
      reset,
      cap,
      tier: preservedHighest,
      highestNotifiedTier: preservedHighest,
      lastCapPpm: cap,
      lastLimitReason: limitReason,
      limitReason,
      limitStatus,
      blocked: false,
      percent,
      lastAlertedAtMs: sameWindow ? Number(previous.lastAlertedAtMs || nowMs) : 0,
    };
    return {
      kind: 'recovered',
      reason: !sameWindow ? 'window_reset' : cap > prevCap ? 'cap_raised' : 'usage_reconciled',
      bucketId: b?.bucketId || live?.bucketId || '',
      warning: null,
      nextState: recoveredState,
    };
  }

  const materialReasonChange =
    sameWindow &&
    limitReason !== prevReason &&
    (limitReason === 'elastic_frozen' || limitReason === 'pool_exhausted' || limitReason === 'restricted');

  // Monotonic upward tier crossing (NEVER fires downward crossing after boost!)
  const upwardTierCrossed = rawTier > 0 && rawTier > prevHighest;

  // If cap increased in the same window and we moved downward (rawTier <= prevHighest) without a material restrictive reason change, stay quiet!
  if (!upwardTierCrossed && !materialReasonChange) {
    return { kind: 'none', warning: null, nextState: null };
  }

  const nextHighest = Math.max(prevHighest, rawTier);
  const warning = {
    reset,
    cap,
    tier: upwardTierCrossed ? rawTier : nextHighest,
    highestNotifiedTier: nextHighest,
    lastCapPpm: cap,
    lastLimitReason: limitReason,
    limitReason,
    limitStatus,
    blocked: nowBlocked,
    reasonChanged: Boolean(materialReasonChange && !upwardTierCrossed),
    percent,
    displayUsedPercent: meter.displayUsedPercent,
    lastAlertedAtMs: nowMs,
  };
  return {
    kind: 'alert',
    warning,
    nextState: warning,
  };
}

export function nextPersonalWarning(b, previous, nowMs, live) {
  // The summary is already reconciled with the raw desktop sample. Never
  // recalculate warnings from the uncorrected server value or a rounded bar.
  const transition = evaluatePersonalAlertTransition(b, previous, nowMs, live);
  return transition.kind === 'alert' ? transition.warning : null;
}

/**
 * Q24: Persists personal warning state ONLY AFTER HUD toast or native OS notification confirms delivery.
 */
export async function dispatchPersonalAlertWithPersist({
  warning,
  key,
  legacyKey = null,
  personalWarnings,
  warningsPath = null,
  nowMs = Date.now(),
  deliverHud,
  deliverOs,
  writeWarnings = null,
}) {
  if (!warning || !key || !personalWarnings || typeof personalWarnings !== 'object') {
    return { delivered: false, channel: 'none', persisted: false };
  }
  let hudDelivered = false;
  if (typeof deliverHud === 'function') {
    try {
      hudDelivered = Boolean(await deliverHud(warning));
    } catch {
      hudDelivered = false;
    }
  }
  let osDelivered = false;
  if (!hudDelivered && typeof deliverOs === 'function') {
    try {
      const osRes = await deliverOs(warning);
      osDelivered = Boolean(osRes === true || osRes?.shown === true);
    } catch {
      osDelivered = false;
    }
  }
  const delivered = hudDelivered || osDelivered;
  if (!delivered) {
    return { delivered: false, channel: 'none', persisted: false };
  }
  personalWarnings[key] = warning;
  if (legacyKey && legacyKey !== key && legacyKey in personalWarnings) {
    delete personalWarnings[legacyKey];
  }
  for (const k of Object.keys(personalWarnings)) {
    if (personalWarnings[k]?.reset && personalWarnings[k].reset <= nowMs) {
      delete personalWarnings[k];
    }
  }
  let persisted = false;
  try {
    if (typeof writeWarnings === 'function') {
      writeWarnings(personalWarnings);
      persisted = true;
    } else if (warningsPath) {
      writeFileSync(warningsPath, JSON.stringify(personalWarnings), { mode: 0o600 });
      persisted = true;
    }
  } catch {
    persisted = false;
  }
  return {
    delivered: true,
    channel: hudDelivered ? 'hud' : 'os',
    persisted,
  };
}

function resolveModelPoolFamily(modelLabel, buckets, summary) {
  const low = String(modelLabel || '').trim().toLowerCase();
  const find = (id) => (Array.isArray(buckets) ? buckets.find((b) => String(b?.bucketId || '').toLowerCase() === id) || null : null);
  let family = '';
  if (low.includes('argon') || low.includes('frontier')) {
    family = 'argon';
  } else if (low.includes('gemini') || low.includes('neon') || low.includes('carbon') || low.includes('hydrogen')) {
    family = 'gemini';
  } else if (
    low.includes('claude') ||
    low.includes('gpt') ||
    low.includes('opus') ||
    low.includes('sonnet') ||
    low.includes('haiku') ||
    /(^|[^a-z0-9])o[134]([^a-z0-9]|$)/.test(low)
  ) {
    family = '3p';
  } else {
    const primary = String(summary?.primaryBucketId || buckets?.[0]?.bucketId || '').toLowerCase();
    if (primary.startsWith('argon')) family = 'argon';
    else if (primary.startsWith('gemini')) family = 'gemini';
    else if (primary.startsWith('3p')) family = '3p';
    else family = 'gemini';
  }
  const labels = {
    gemini: { zh: 'Gemini', en: 'Gemini' },
    '3p': { zh: 'Claude/GPT', en: 'Claude/GPT' },
    argon: { zh: '实验模型', en: 'Frontier' },
  };
  return {
    family,
    labelZh: labels[family]?.zh || 'Gemini',
    labelEn: labels[family]?.en || 'Gemini',
    b5h: find(`${family}-5h`),
    bWeekly: find(`${family}-weekly`),
  };
}

function formatCleanPercent(val) {
  if (!Number.isFinite(val)) return '0';
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function classifyBucketHudState(bucket, summary, nowMs) {
  if (!bucket) return null;
  const estimatedReset = Boolean(
    bucket.likelyReset || (typeof bucket.resetAtMs === 'number' && bucket.resetAtMs > 0 && bucket.resetAtMs <= nowMs)
  );
  const hasPersonal = bucket.personalRemainingPercent != null && bucket.poolRemainingPercent != null;
  const poolRem = hasPersonal
    ? Number(bucket.poolRemainingPercent)
    : Number.isFinite(bucket.remainingPercent)
      ? Number(bucket.remainingPercent)
      : 100;
  const personalRem = hasPersonal
    ? Number(
        typeof bucket.personalDisplayRemainingPercent === 'number'
          ? bucket.personalDisplayRemainingPercent
          : bucket.personalRemainingPercent
      )
    : null;
  let limitStatus = typeof bucket.limitStatus === 'string' && bucket.limitStatus ? bucket.limitStatus : '';
  if (!limitStatus) {
    if (summary?.mode === 'restricted_family') limitStatus = 'restricted';
    else if (summary?.zeroCreditBurnLocked || (!estimatedReset && poolRem <= 0)) limitStatus = 'pool_exhausted';
    else if (hasPersonal && bucket.personalElasticFrozen && personalRem <= 0) limitStatus = 'elastic_frozen';
    else if (hasPersonal && personalRem <= 0) limitStatus = 'at_exact_limit';
    else if (hasPersonal && personalRem > 0 && personalRem <= 5) limitStatus = 'near_limit';
    else limitStatus = 'usable';
  }
  const deferredPersonalLock = Boolean(
    bucket.deferredPersonalLock && limitStatus !== 'pool_exhausted' && limitStatus !== 'restricted'
  );
  const isBlocked =
    !deferredPersonalLock &&
    !estimatedReset &&
    (limitStatus === 'restricted' ||
      limitStatus === 'pool_exhausted' ||
      limitStatus === 'elastic_frozen' ||
      limitStatus === 'at_exact_limit' ||
      limitStatus === 'exceeded');
  const effectiveRem = hasPersonal ? personalRem : poolRem;
  const isWeekly = String(bucket.window || '').toLowerCase() === '7d' || /-(weekly|7d)$/i.test(String(bucket.bucketId || ''));
  return {
    bucket,
    bucketId: String(bucket.bucketId || ''),
    isWeekly,
    estimatedReset,
    hasPersonal,
    poolRem,
    personalRem,
    effectiveRem,
    limitStatus,
    deferredPersonalLock,
    isBlocked,
  };
}

/**
 * Canonical 1-line current-model HUD status & prioritized popover primary CTA solver.
 * Shared semantics with `composer-hud-client.js` for deterministic unit testing.
 */
export function computeHudModelStatus({
  modelLabel = '',
  buckets = [],
  summary = null,
  locale = 'zh-CN',
  recoveredAtByKey = null,
  nowMs = Date.now(),
} = {}) {
  const isEn = locale === 'en';
  if (summary?.personalBypass) {
    return {
      family: 'personal',
      limitingBucket: null,
      limitingWindow: null,
      statusCode: 'personal_bypass',
      usable: true,
      line: isEn ? 'Personal' : '个人直通',
      primaryCta: null,
    };
  }
  const fam = resolveModelPoolFamily(modelLabel, buckets, summary);
  const name = isEn ? fam.labelEn : fam.labelZh;
  const s5h = classifyBucketHudState(fam.b5h, summary, nowMs);
  const sWeekly = classifyBucketHudState(fam.bWeekly, summary, nowMs);

  let chosen = null;
  if (sWeekly?.isBlocked) {
    chosen = sWeekly;
  } else if (s5h?.isBlocked) {
    chosen = s5h;
  } else if (s5h && sWeekly) {
    if (sWeekly.deferredPersonalLock && !s5h.deferredPersonalLock) {
      chosen = sWeekly;
    } else if (s5h.deferredPersonalLock && !sWeekly.deferredPersonalLock) {
      chosen = s5h;
    } else {
      chosen = sWeekly.effectiveRem < s5h.effectiveRem ? sWeekly : s5h;
    }
  } else {
    chosen = s5h || sWeekly || (Array.isArray(buckets) && buckets[0] ? classifyBucketHudState(buckets[0], summary, nowMs) : null);
  }

  if (!chosen) {
    return {
      family: fam.family,
      limitingBucket: null,
      limitingWindow: null,
      statusCode: 'standby',
      usable: true,
      line: isEn ? 'Standby' : '待机中',
      primaryCta: { action: 'refresh', label: isEn ? 'Refresh Quota' : '刷新配额', bucketId: null },
    };
  }

  const receipt = summary?.lastSelfBoostReceipt || null;
  const receiptMatches = Boolean(
    receipt &&
      receipt.usableNow === true &&
      receipt.bucketId &&
      String(receipt.bucketId).toLowerCase() === chosen.bucketId.toLowerCase() &&
      (!summary?.activeAccountBlindId || !receipt.accountBlindId || receipt.accountBlindId === summary.activeAccountBlindId) &&
      (!chosen.bucket.resetAtMs || !receipt.windowResetAtMs || Math.abs(receipt.windowResetAtMs - chosen.bucket.resetAtMs) <= 150_000)
  );
  const recoveredTs =
    recoveredAtByKey && typeof recoveredAtByKey === 'object'
      ? Number(recoveredAtByKey[chosen.bucketId.toLowerCase()] || 0)
      : 0;
  const recentlyRecovered = Boolean(!chosen.isBlocked && (receiptMatches || (recoveredTs > 0 && nowMs - recoveredTs < 300_000)));

  let statusCode = chosen.limitStatus;
  let usable = !chosen.isBlocked;
  let line = '';
  const remStr = formatCleanPercent(chosen.hasPersonal ? chosen.personalRem : chosen.poolRem);

  if (chosen.limitStatus === 'restricted') {
    line = isEn ? `${name} paused · seat restricted` : `${name} 暂停，当前席位受限`;
  } else if (chosen.limitStatus === 'pool_exhausted' || summary?.zeroCreditBurnLocked) {
    statusCode = 'pool_exhausted';
    usable = false;
    line = isEn ? `${name} paused · pool exhausted` : `${name} 暂停，家庭共享池已耗尽`;
  } else if (chosen.deferredPersonalLock) {
    statusCode = 'deferred_personal_lock';
    usable = true;
    line = isEn ? `${name} ready (sync pending, est.)` : `${name} 可用（部分设备待同步，暂估）`;
  } else if (chosen.limitStatus === 'elastic_frozen') {
    line = isEn ? `${name} paused · elastic reclaimed` : `${name} 暂停，弹性额度已收回`;
  } else if (chosen.limitStatus === 'at_exact_limit') {
    line = isEn ? `${name} paused · share reached` : `${name} 暂停，本轮份额已用完`;
  } else if (chosen.limitStatus === 'exceeded') {
    line = isEn ? `${name} paused · over share` : `${name} 暂停，已超出本轮份额`;
  } else if (chosen.estimatedReset) {
    statusCode = 'estimated_reset';
    usable = true;
    line = isEn ? `${name} reset expected` : `${name} 预计已重置，等待读数`;
  } else if (chosen.hasPersonal) {
    if (recentlyRecovered) {
      statusCode = 'recovered';
      line = isEn ? `${name} resumed · ${remStr}% left` : `${name} 已恢复，个人额度还剩 ${remStr}%`;
    } else if (chosen.limitStatus === 'near_limit') {
      line = isEn ? `${name} ready · near limit (${remStr}% left)` : `${name} 可用，接近用完（余 ${remStr}%）`;
    } else {
      line = isEn ? `${name} ready · ${remStr}% left` : `${name} 可用，个人额度还剩 ${remStr}%`;
    }
  } else {
    line = isEn ? `${name} ready · ${remStr}% left` : `${name} 可用，余 ${remStr}%`;
  }

  // Compute ONE clear primary CTA for the popover
  const sampleTime = Number(summary?.quotaUpdatedAtMs || 0);
  const sampleStale = !sampleTime || nowMs - sampleTime > 900_000;
  const fallbackNeedsRefresh = Boolean(
    summary?.geminiFallbackHint &&
      (summary.geminiFallbackHint.needsRefresh === true || summary.geminiFallbackHint.targetFresh === false)
  );
  let primaryCta = null;
  if (summary?.mode === 'authorized_family') {
    if (sampleStale) {
      primaryCta = { action: 'refresh', label: isEn ? 'Refresh Quota' : '刷新配额', bucketId: chosen.bucketId };
    } else if (sWeekly?.isBlocked && sWeekly.limitStatus !== 'pool_exhausted' && sWeekly.limitStatus !== 'restricted') {
      // Paired weekly already exhausted -> prioritize weekly vote so user never wastes 5h self-boost!
      primaryCta = { action: 'focus_weekly_grant', label: isEn ? 'Request Weekly Override' : '申请周提额', bucketId: sWeekly.bucketId };
    } else if (
      !chosen.isWeekly &&
      (chosen.isBlocked || chosen.limitStatus === 'near_limit') &&
      chosen.limitStatus !== 'pool_exhausted' &&
      chosen.limitStatus !== 'restricted' &&
      Number(chosen.bucket.personalCapPercent || 0) < 50 &&
      chosen.poolRem > 1
    ) {
      primaryCta = { action: 'self_boost', label: isEn ? 'One-Click Boost 50%' : '一键提额 50%', bucketId: chosen.bucketId };
    } else if (chosen.isBlocked && chosen.limitStatus !== 'pool_exhausted' && chosen.limitStatus !== 'restricted') {
      primaryCta = {
        action: chosen.isWeekly ? 'focus_weekly_grant' : 'focus_grant',
        label: chosen.isWeekly ? (isEn ? 'Request Weekly Override' : '申请周提额') : (isEn ? 'Request Override' : '申请临时提额'),
        bucketId: chosen.bucketId,
      };
    } else if (fallbackNeedsRefresh) {
      primaryCta = { action: 'refresh', label: isEn ? 'Refresh Quota' : '刷新配额', bucketId: chosen.bucketId };
    }
  }

  return {
    family: fam.family,
    limitingBucket: chosen.bucket,
    limitingWindow: chosen.isWeekly ? 'weekly' : '5h',
    statusCode,
    usable,
    line,
    primaryCta,
  };
}

/**
 * Orders popover bucket cards so the active model's actual limiting window appears FIRST,
 * followed by its sibling window in the same pool family, then remaining buckets.
 */
export function prioritizePopoverBuckets({ modelLabel = '', buckets = [], summary = null, nowMs = Date.now() } = {}) {
  const list = Array.isArray(buckets) ? buckets.filter(Boolean) : [];
  if (list.length <= 1) return list;
  const status = computeHudModelStatus({ modelLabel, buckets: list, summary, nowMs });
  const limitingId = String(status.limitingBucket?.bucketId || '').toLowerCase();
  const fam = resolveModelPoolFamily(modelLabel, list, summary).family;
  const familyPrefix = `${fam}-`;
  const defaultOrder = ['gemini-5h', 'gemini-weekly', '3p-5h', '3p-weekly', 'argon-5h', 'argon-weekly'];
  return [...list].sort((a, b) => {
    const idA = String(a.bucketId || '').toLowerCase();
    const idB = String(b.bucketId || '').toLowerCase();
    const rank = (id) => {
      if (limitingId && id === limitingId) return 0;
      if (id.startsWith(familyPrefix)) return 1;
      const idx = defaultOrder.indexOf(id);
      return 2 + (idx === -1 ? 99 : idx);
    };
    return rank(idA) - rank(idB);
  });
}

export function startComposerHudBridge({
  pluginDataDir,
  pluginRootDir = resolve(__dirname, '..', '..'),
  env = process.env,
  userDataDir = '',
  getHudPayload,
  onSettingsPatch,
  onAttachmentChange,
  onDndChange,
  onRemindersChange,
  getReminders,
  disableBackgroundSync = false,
} = {}) {
  const resolvedUserDataDir =
    typeof userDataDir === 'string' && userDataDir.trim()
      ? resolve(userDataDir.trim())
      : resolveAntigravityUserDataDir(env);
  const explicitUserDataDirProvided = Boolean(typeof userDataDir === 'string' && userDataDir.trim());
  const disabledByEnv =
    env?.AGY_FC_DISABLE_HUD_BRIDGE === '1' || process.env.AGY_FC_DISABLE_HUD_BRIDGE === '1';
  const explicitTestContext = Boolean(env?.NODE_TEST_CONTEXT) && !explicitUserDataDirProvided;
  const disabledByTestContext =
    Boolean(env?.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT) && !explicitUserDataDirProvided;
  const disabledByTempSandboxMismatch =
    Boolean(pluginDataDir) &&
    isPathInsideSystemTmpDir(pluginDataDir) &&
    !isPathInsideSystemTmpDir(resolvedUserDataDir);
  if (disabledByEnv || disabledByTestContext || disabledByTempSandboxMismatch) {
    const reason = disabledByEnv
      ? 'disabled'
      : explicitTestContext
        ? 'test_context_isolated'
        : disabledByTempSandboxMismatch
          ? 'temp_sandbox_isolated'
          : 'test_context_isolated';
    return {
      stop: () => {},
      pushNow: () => {},
      isAttached: () => false,
      getAttachedTargetCount: () => 0,
      getStatus: () => ({ hudAttached: false, hudReason: reason, activeTargets: 0, devToolsPort: null }),
      triggerManualRefresh: () => Promise.resolve({ ok: false, message: reason }),
      toggleReminder: () => [],
    };
  }
  let stopped = false;
  let clientScript = '';
  let clientScriptMtimeMs = 0;

  function loadClientScriptIfNeeded() {
    try {
      const st = statSync(CLIENT_SCRIPT_PATH);
      if (!clientScript || st.mtimeMs !== clientScriptMtimeMs) {
        clientScript = readFileSync(CLIENT_SCRIPT_PATH, 'utf8');
        clientScriptMtimeMs = st.mtimeMs;
      }
      return true;
    } catch {
      return Boolean(clientScript);
    }
  }

  if (!loadClientScriptIfNeeded()) {
    return {
      stop: () => {},
      pushNow: () => {},
      isAttached: () => false,
      getAttachedTargetCount: () => 0,
      getStatus: () => ({ hudAttached: false, activeTargets: 0, devToolsPort: null }),
      triggerManualRefresh: () => Promise.resolve({ ok: false, message: 'client_missing' }),
      toggleReminder: () => [],
    };
  }

  const lock = tryAcquireHudLock(pluginDataDir, { env });
  if (!lock.acquired) {
    // During an in-place upgrade Antigravity can start the new sidecar before
    // retiring the old one. Wait for ownership without touching a live owner,
    // while verifying OS process identity + heartbeat TTL to reclaim PID-reused
    // or orphaned locks automatically across Windows, Linux, and macOS.
    let active = null;
    let delay = 400;
    let retry;
    let retrying = false;
    const lockFilePath = join(pluginDataDir, 'composer-hud.lock');
    async function retryOwnership() {
      if (stopped || retrying) return;
      retrying = true;
      try {
        const prior = readLocalJsonSafe(lockFilePath);
        const ownerPid = Number(prior?.pid);
        if (prior && ownerPid && ownerPid !== process.pid) {
          const signalState = probeProcessSignal(ownerPid);
          const processInfo =
            signalState === 'dead'
              ? { exists: false }
              : await inspectProcessIdentity(ownerPid, process.platform).catch(() => null);
          if (stopped) return;
          const verdict = evaluateHudLockOwner({
            lockRecord: prior,
            processInfo,
            signalState,
            sidecarHeartbeat: readLocalJsonSafe(join(pluginDataDir, 'sidecar-heartbeat.json')),
            ownPid: process.pid,
            ownUid: typeof process.getuid === 'function' ? process.getuid() : null,
            nowMs: Date.now(),
            ttlMs: HUD_LOCK_TTL_MS,
          });
          if (verdict.ownerAlive) {
            delay = Math.min(15000, delay * 2);
            retry = setTimeout(() => { void retryOwnership(); }, delay);
            retry.unref?.();
            return;
          }
          // Reclaim stale/reused lock safely (TOCTOU-guarded against a fresh owner)
          try {
            const currentLock = readLocalJsonSafe(lockFilePath);
            if (currentLock && isSameLockRecord(currentLock, prior)) {
              unlinkSync(lockFilePath);
            }
          } catch {
            // Ignore unlink race
          }
        }
        if (stopped) return;
        active = startComposerHudBridge({pluginDataDir, pluginRootDir, env, userDataDir, getHudPayload,
          onSettingsPatch, onAttachmentChange, onDndChange, onRemindersChange, getReminders, disableBackgroundSync});
        onAttachmentChange?.(active.getStatus());
      } finally {
        retrying = false;
      }
    }
    retry = setTimeout(() => { void retryOwnership(); }, delay);
    retry.unref?.();
    return {
      stop: () => { stopped = true; clearTimeout(retry); active?.stop(); },
      pushNow: () => active?.pushNow(),
      isAttached: () => active?.isAttached() ?? false,
      getAttachedTargetCount: () => active?.getAttachedTargetCount() ?? 0,
      getStatus: () => active?.getStatus() ?? {hudAttached:false, hudReason:'waiting_for_previous_sidecar', activeTargets:0, devToolsPort:null},
      triggerManualRefresh: (...args) => active?.triggerManualRefresh(...args) ?? Promise.resolve({ok:false, message:'lock_held'}),
      toggleReminder: (...args) => active?.toggleReminder(...args) ?? [],
    };
  }

  const syncDetachedPath = join(pluginRootDir, 'dist', 'hooks', 'sync-detached.mjs');
  const grantsViewPath = pluginDataDir ? join(pluginDataDir, 'local-grants-view.json') : '';
  const targets = new Map(); // targetId -> PassiveCdpTargetClient
  const activeDetachedChildren = new Set(); // ChildProcess set terminated on stop()

  // Snooze & notification dedupe state (`U03`, `U22`)
  const grantSnoozeUntilMs = new Map(); // grantId -> epochMs
  const grantMutedSessionIds = new Set(); // grantId -> muted popup for session (badge stays visible!)
  const grantToastedAtMs = new Map(); // grantId -> epochMs
  const warningsPath = pluginDataDir ? join(pluginDataDir,'personal-warnings.json') : null;
  const personalWarnings = (warningsPath && readLocalJsonSafe(warningsPath)) || {};
  let personalBudgets = [];
  const quotaWarnToastedAtMs = new Map(); // `${bucketId}:${tier}` -> epochMs

  let win32PopupInFlight = false;
  let activeWin32PopupGrantId = '';
  let activeWin32PopupAbort = null;
  let telemetryRefreshInFlight = false;
  let activityTimer = null;
  let leaseTimer = null;
  let activityDirty = false;
  let lastVisibleStamp = '';
  let lastRetryStamp = null;
  function visibleIds() {
    const ids = [...targets.values()].flatMap(client => client.visibleIds || []);
    return [...new Set(ids)].slice(0, 12);
  }
  function telemetryArgs(live = false) {
    const ids = visibleIds();
    return ['--action', live && ids.length ? 'refresh-live-telemetry' : 'refresh-telemetry', ...ids];
  }
  function checkLiveTurns() {
    if (stopped || activityTimer) return;
    // Tool calls and long thoughts need not expose a recognizable Stop button.
    // No database reads or worker launches on an unchanged idle view.
    const delay = activityDirty && !telemetryRefreshInFlight ? Math.max(100, TELEMETRY_ACTIVE_MIN_INTERVAL_MS - (Date.now() - lastTelemetryRefreshMs)) : VISIBLE_DB_CHECK_MS;
    activityTimer = setTimeout(async () => {
      activityTimer = null;
      if (stopped || !targets.size) return;
      const ids = visibleIds();
      const running = [...targets.values()].some(client => client.running);
      if (!ids.length) return;
      // Some file systems defer metadata changes while the host keeps a WAL open.
      const watching = [...targets.values()].some(client => client.watching);
      if (visibleDatabaseStamp(ids, env) !== lastVisibleStamp ||
          (watching && Date.now() - lastTelemetryRefreshMs >= OPEN_CARD_RECHECK_MS)) activityDirty = true;
      if ((activityDirty || running) && !telemetryRefreshInFlight) await pushStateToAllTargets(false);
      if (visibleIds().length) checkLiveTurns();
    }, delay);
    activityTimer.unref?.();
  }
  // A periodic full snapshot renews each renderer's lease independently of file writes.
  // Also look for a second workbench while a first one remains open.
  function renewLeases() {
    if (stopped) return;
    leaseTimer = setTimeout(async () => {
      try {
        if (stopped) return;
        // A transient empty target list can remove the last page before its
        // socket closes. That close no longer owns the map entry, so the lease
        // must restart discovery itself, without waiting for a port-file write.
        if (!targets.size && cdpWatchDebounce) return;
        await discoverAndAttachTargets();
        if (stopped) return;
        if (!targets.size) {
          if (lastDevToolsPort) scheduleCdpDiscover(350);
          return;
        }
        const json = JSON.stringify(buildFullPayload());
        await Promise.all([...targets.values()].map(client => ensureInjectedAndPush(client, json)));
      } catch { scheduleCdpDiscover(); } finally { renewLeases(); }
    }, 30000);
    leaseTimer.unref?.();
  }
  let grantsSyncInFlight = false;
  let policySyncInFlight = false;
  let lastDevToolsPort = null;
  let lastAttachedCount = 0;
  let hudReason = 'discovering';
  let lastReason = '';
  let lastPayloadJson = '';
  let lastTelemetryRefreshMs = 0;
  let lastTelemetryActivityStamp = '';
  let telemetryIdleIntervalMs = TELEMETRY_IDLE_INITIAL_INTERVAL_MS;
  let lastGrantsSyncMs = 0;
  let lastPolicySyncMs = 0;
  let lastRawGrantsSig = '';
  let lastGoodSummary = null;
  let lastGoodAccountProfiles = null;
  let profileRemovalPendingUntilMs = 0;
  let lastAccountIdentityKey = '';

  function fileHasSubstantialBytes(filePath) {
    if (!filePath) return false;
    let fd;
    try {
      fd = openSync(filePath, fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0));
      if (!fstatSync(fd).isFile()) return false;
      const buf = Buffer.allocUnsafe(33);
      let offset = 0;
      while (offset < 33) {
        const n = readSync(fd, buf, offset, 33 - offset, null);
        if (n === 0) return false;
        offset += n;
      }
      return true;
    } catch {
      return false;
    } finally {
      if (fd !== undefined) {
        try { closeSync(fd); } catch { /* ignore */ }
      }
    }
  }

  function attachmentStatus() {
    const activeTargets = [...targets.values()].filter(client => client.ready && client.injected).length;
    return { hudAttached: activeTargets > 0, activeTargets, devToolsPort: lastDevToolsPort,
      hudReason: activeTargets ? 'attached' : hudReason };
  }

  function notifyAttachmentIfChanged() {
    const status = attachmentStatus();
    const count = status.activeTargets;
    if (count !== lastAttachedCount || status.hudReason !== lastReason) {
      lastReason = status.hudReason;
      lastAttachedCount = count;
      if (typeof onAttachmentChange === 'function') {
        try {
          onAttachmentChange(status);
        } catch {
          // Non-fatal
        }
      }
    }
  }

  function currentRemindersList() {
    const list = typeof getReminders === 'function' ? getReminders() : [];
    return Array.isArray(list) ? list : [];
  }

  function buildFullPayload() {
    const raw = typeof getHudPayload === 'function' ? getHudPayload() : {};
    const base = raw && typeof raw === 'object' ? raw : {};
    const profilesDiskPath = pluginDataDir ? join(pluginDataDir, 'account-profiles.json') : '';
    const stateDiskPath = pluginDataDir ? join(pluginDataDir, 'quota-state.json') : '';
    const rawAccountProfiles =
      'accountProfiles' in base
        ? base.accountProfiles ?? null
        : readLocalJsonSafe(profilesDiskPath);
    let accountProfiles = sanitizeAccountProfilesForCdp(rawAccountProfiles);
    const hasIncomingProfiles =
      Array.isArray(accountProfiles?.profiles) && accountProfiles.profiles.length > 0;
    if (hasIncomingProfiles) {
      lastGoodAccountProfiles = accountProfiles;
    } else if (
      Array.isArray(lastGoodAccountProfiles?.profiles) &&
      lastGoodAccountProfiles.profiles.length > 0 &&
      Date.now() > profileRemovalPendingUntilMs &&
      fileHasSubstantialBytes(profilesDiskPath)
    ) {
      accountProfiles = lastGoodAccountProfiles;
    }

    let sanitizedSummary = sanitizeSummaryForCdp(base.summary ?? null);
    if (sanitizedSummary && sanitizedSummary.mode && sanitizedSummary.mode !== 'local_standby') {
      lastGoodSummary = sanitizedSummary;
    } else if (
      lastGoodSummary &&
      (!sanitizedSummary || sanitizedSummary.mode === 'local_standby') &&
      fileHasSubstantialBytes(stateDiskPath)
    ) {
      sanitizedSummary = lastGoodSummary;
    }
    personalBudgets = Array.isArray(base.personalBudgets) ? base.personalBudgets : [];
    const switchPreflight =
      'switchPreflight' in base
        ? base.switchPreflight ?? null
        : readLocalJsonSafe(pluginDataDir ? join(pluginDataDir, 'switch-preflight.json') : '');
    const enrichedGrants = enrichPendingGrants(
      base.pendingGrants,
      sanitizedSummary,
      base.activeAccountBlindId || sanitizedSummary?.activeAccountBlindId || null
    );
    return {
      locale: base.locale === 'en' ? 'en' : 'zh-CN',
      settings: {
        composerHudEnabled: true,
        composerLocalStatsEnabled: true,
        composerCoexistCompact: true,
        sidebarAccountSwitcherEnabled: true,
        votePopupEnabled: true,
        privacyBlurEnabled: false,
        ...(base.settings && typeof base.settings === 'object' ? base.settings : {}),
      },
      summary: sanitizedSummary,
      localTelemetry: base.settings?.composerLocalStatsEnabled === false ? null : base.localTelemetry ?? null,
      accountProfiles,
      switchPreflight,
      pendingGrants: enrichedGrants,
      reconciliation: Array.isArray(base.reconciliation) ? base.reconciliation : [],
      reminders: currentRemindersList(),
      dndUntilMs: typeof base.dndUntilMs === 'number' ? base.dndUntilMs : null,
      quietHours: base.quietHours ?? null,
      hudStatus: {
        hudAttached: targets.size > 0,
        activeTargets: targets.size,
      },
    };
  }

  async function broadcastHudNotify(notification, visibleOnly = false) {
    if (stopped || targets.size === 0) return false;
    let delivered = false;
    const rawData = notification?.data && typeof notification.data === 'object' ? notification.data : null;
    const json = JSON.stringify({
      ok: Boolean(notification?.ok),
      action: String(notification?.action || ''),
      message: String(notification?.message || ''),
      errorCode: notification?.errorCode ? String(notification.errorCode) : null,
      bucketId:
        typeof notification?.bucketId === 'string'
          ? notification.bucketId
          : typeof rawData?.bucketId === 'string'
            ? rawData.bucketId
            : '',
      tier: typeof notification?.tier === 'number' ? notification.tier : null,
      limitStatus: typeof notification?.limitStatus === 'string' ? notification.limitStatus : null,
      limitReason: typeof notification?.limitReason === 'string' ? notification.limitReason : null,
      boostStatus: typeof rawData?.boostStatus === 'string' ? rawData.boostStatus : null,
      usableNow: typeof rawData?.usableNow === 'boolean' ? rawData.usableNow : null,
      blockingReason: typeof rawData?.blockingReason === 'string' ? rawData.blockingReason : null,
      relaunching: Boolean(rawData?.relaunching),
      needsRelogin: Boolean(rawData?.needsRelogin),
      unchanged: Boolean(rawData?.unchanged),
      profileKey: typeof rawData?.profileKey === 'string' ? rawData.profileKey : '',
      atMs: Date.now(),
    });
    for (const client of targets.values()) {
      if (!client.ready || !client.injected) continue;
      const result = await client.send('Runtime.evaluate', {
        expression: `${visibleOnly ? '!document.hidden && ' : ''}window.__agyFcHud && typeof window.__agyFcHud.notify === 'function' && (window.__agyFcHud.notify(${json}), true)`,
        returnByValue: true,
      }).catch(() => null);
      if (result?.result?.value === true) delivered = true;
    }
    return delivered;
  }

  function triggerForcedPush() {
    if (stopped) return;
    lastPayloadJson = '';
    void pushStateToAllTargets(true);
  }

  /**
   * Executes `sync-detached.mjs` with bounded stdout/stderr capture and real completion reporting (`U17`).
   */
  function runDetachedAction(args, opts = {}) {
    const actionName = String(opts.action || args[1] || args[0] || 'sync');
    const locale = opts.locale === 'en' ? 'en' : 'zh-CN';
    const shouldNotify = Boolean(opts.notifyClient);
    const timeoutMs = Math.max(4000, Math.min(30_000, Number(opts.timeoutMs) || 22_000));

    return new Promise((resolveRun) => {
      if (stopped) {
        resolveRun({ ok: false, action: actionName, code: -1, errorCode: 'stopped', message: 'stopped', data: null });
        return;
      }
      if (!existsSync(syncDetachedPath)) {
        const err = localizeActionError('missing_worker', locale);
        const res = { ok: false, action: actionName, code: -1, errorCode: err.code, message: err.message, data: null };
        if (shouldNotify) void broadcastHudNotify(res);
        resolveRun(res);
        return;
      }

      let settled = false;
      let stdout = '';
      let stderr = '';
      let timer = null;
      let child = null;

      const finish = (code, timedOut = false) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (child) activeDetachedChildren.delete(child);

        const parsed = parseTrailingJson(stdout);
        let ok = false;
        let message = '';
        let errorCode = null;

        if (timedOut) {
          const loc = localizeActionError('timeout', locale);
          ok = false;
          errorCode = loc.code;
          message = loc.message;
        } else if (parsed && parsed.ok === false) {
          const loc = localizeActionError(parsed.error || parsed.message || 'action_failed', locale);
          ok = false;
          errorCode = loc.code;
          message = loc.message;
        } else if (actionName === 'request_grant' && parsed && parsed.requested === false) {
          ok = false;
          errorCode = 'request_not_submitted';
          message = String(parsed.message || (locale === 'en' ? 'Override request was not submitted' : '未能提交提额申请'));
        } else if (actionName === 'self_boost' && parsed && parsed.requested === false) {
          ok = false;
          errorCode = typeof parsed.boostStatus === 'string' ? parsed.boostStatus : 'boost_unavailable';
          message = String(parsed.message || (locale === 'en' ? '5h self-boost unavailable for this window' : '当前窗口无法一键提额'));
        } else if (code !== 0) {
          const rawErr = parsed?.error || stderr.trim().split(/\r?\n/).pop() || `exit_${code}`;
          const loc = localizeActionError(rawErr, locale);
          ok = false;
          errorCode = loc.code;
          message = loc.message;
        } else {
          ok = true;
          if (typeof parsed?.message === 'string' && parsed.message.trim()) {
            message = parsed.message.trim();
          } else if (typeof opts.successMessage === 'string' && opts.successMessage) {
            message = opts.successMessage;
          } else {
            message = locale === 'en' ? 'Updated successfully' : '操作已完成';
          }
        }

        const result = { ok, action: actionName, code, errorCode, message, data: parsed };
        if (shouldNotify) {
          void broadcastHudNotify(result);
        }
        resolveRun(result);
      };

      try {
        const origFromEnv = typeof env?.AGY_FC_ORIGINAL_PLUGIN_DATA === 'string'
          ? env.AGY_FC_ORIGINAL_PLUGIN_DATA.trim()
          : '';
        const fcPd = typeof env?.AGY_FC_PLUGIN_DATA === 'string' ? env.AGY_FC_PLUGIN_DATA.trim() : '';
        const pd = typeof env?.PLUGIN_DATA === 'string' ? env.PLUGIN_DATA.trim() : '';
        const originalPluginData =
          origFromEnv ||
          (fcPd && HUD_SURFACE_SCOPED_PLUGIN_DATA_RE.test(fcPd) ? fcPd : '') ||
          (pd && HUD_SURFACE_SCOPED_PLUGIN_DATA_RE.test(pd) ? pd : '') ||
          fcPd ||
          pd ||
          '';
        const safeNodeExe = resolveSafeNodeExecutable({ envOverride: env });
        child = spawn(safeNodeExe, [syncDetachedPath, ...args], {
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: {
            ...env,
            ...(originalPluginData ? { AGY_FC_ORIGINAL_PLUGIN_DATA: originalPluginData } : {}),
            PLUGIN_DATA: pluginDataDir,
            AGY_FC_PLUGIN_DATA: pluginDataDir,
          },
        });
        activeDetachedChildren.add(child);
        child.stdout.on('data', (chunk) => {
          if (stdout.length < 16_384) stdout += chunk.toString('utf8');
        });
        child.stderr.on('data', (chunk) => {
          if (stderr.length < 8_192) stderr += chunk.toString('utf8');
        });
        timer = setTimeout(() => {
          try { child.kill(); } catch {}
          finish(-1, true);
        }, timeoutMs);
        timer.unref?.();

        child.once('error', () => finish(-1, false));
        child.once('close', (code) => finish(typeof code === 'number' ? code : 0, false));
      } catch {
        finish(-1, false);
      }
    });
  }

  async function refreshGrantsListIfEligible(payload, force = false) {
    if (stopped || grantsSyncInFlight) return;
    const mode = payload?.summary?.mode;
    if (payload?.summary?.personalBypass || mode !== 'authorized_family') return;
    const now = Date.now();
    if (!force && now - lastGrantsSyncMs < 30_000) return;

    grantsSyncInFlight = true;
    lastGrantsSyncMs = now;
    try {
      await runDetachedAction(['--mode', 'list-grants'], {
        action: 'list_grants',
        locale: payload?.locale || 'zh-CN',
        notifyClient: false,
        timeoutMs: 12_000,
      });
    } finally {
      grantsSyncInFlight = false;
      if (!stopped) {
        triggerForcedPush();
      }
    }
  }

  async function refreshFamilyPolicyIfEligible(payload) {
    if (
      stopped ||
      disableBackgroundSync ||
      policySyncInFlight ||
      env.NODE_TEST_CONTEXT ||
      process.env.NODE_TEST_CONTEXT ||
      targets.size === 0
    ) {
      return;
    }
    const summary = payload?.summary;
    if (
      !summary ||
      summary.personalBypass ||
      summary.mode !== 'authorized_family' ||
      summary.realtimeAvailable !== false
    ) {
      return;
    }
    const now = Date.now();
    const lastSyncAt = typeof summary.lastSyncAtMs === 'number' ? summary.lastSyncAtMs : 0;
    if (now - lastPolicySyncMs < 60_000 || (lastSyncAt > 0 && now - lastSyncAt < 55_000)) {
      return;
    }
    policySyncInFlight = true;
    lastPolicySyncMs = now;
    try {
      await runDetachedAction(['--action', 'refresh-accounts'], {
        action: 'refresh_policy_periodic',
        locale: payload?.locale || 'zh-CN',
        notifyClient: false,
        timeoutMs: 16_000,
      });
    } finally {
      policySyncInFlight = false;
      if (!stopped) {
        triggerForcedPush();
      }
    }
  }

  function toggleReminder(spec) {
    if (!spec || typeof spec !== 'object') return currentRemindersList();
    const kind = spec.kind === 'lease_release' ? 'lease_release' : 'bucket_reset';
    const bucketId = String(spec.bucketId || '*').trim().toLowerCase() || '*';
    const existing = currentRemindersList();
    const matchIdx = existing.findIndex((r) => r.kind === kind && r.bucketId === bucketId);
    let next;
    if (spec.remove === true || (spec.toggle && matchIdx !== -1)) {
      next = existing.filter((_, idx) => idx !== matchIdx);
    } else {
      const targetAtMs =
        typeof spec.targetAtMs === 'number' && Number.isFinite(spec.targetAtMs) && spec.targetAtMs > 0
          ? spec.targetAtMs
          : null;
      const item = {
        id: `${kind}:${bucketId}`,
        kind,
        bucketId,
        targetAtMs,
        createdAtMs: Date.now(),
      };
      next = matchIdx !== -1 ? existing.map((r, idx) => (idx === matchIdx ? item : r)) : [...existing, item];
    }
    if (typeof onRemindersChange === 'function') {
      try {
        onRemindersChange(next);
      } catch {
        // Non-fatal
      }
    }
    triggerForcedPush();
    return next;
  }

  async function triggerManualRefresh(locale = 'zh-CN', notifyClient = false) {
    const isEn = locale === 'en';
    const payload = buildFullPayload();
    const isBypass = Boolean(payload?.summary?.personalBypass);

    if (isBypass) {
      // Zero-outbound-telemetry refresh in personal_bypass: updates live local LS quotas, avatars, tiers & OS keyring slots!
      const bypassTasks = [
        runDetachedAction(['--action', 'refresh-accounts'], {
          action: 'refresh',
          locale,
          notifyClient: false,
        }),
      ];
      if (payload.settings?.composerLocalStatsEnabled !== false && !telemetryRefreshInFlight) {
        telemetryRefreshInFlight = true;
        lastTelemetryRefreshMs = Date.now();
        bypassTasks.push(
          runDetachedAction(telemetryArgs(), { action: 'refresh_telemetry', locale, notifyClient: false })
            .finally(() => { telemetryRefreshInFlight = false; })
        );
      }
      const bypassResults = await Promise.all(bypassTasks);
      const acctRes = bypassResults[0] || { ok: true };
      const bypassNotice = {
        ok: Boolean(acctRes.ok),
        action: 'refresh',
        errorCode: acctRes.ok ? null : acctRes.errorCode || 'refresh_failed',
        message: acctRes.ok
          ? isEn
            ? 'Quota & local accounts refreshed'
            : '配额与本机账号状态已刷新'
          : acctRes.message,
      };
      triggerForcedPush();
      if (notifyClient) {
        await broadcastHudNotify(bypassNotice);
      }
      return bypassNotice;
    }

    const tasks = [
      runDetachedAction(['--action', 'refresh-accounts'], {
        action: 'refresh',
        locale,
        notifyClient: false,
      }),
    ];
    if (payload?.settings?.composerLocalStatsEnabled !== false && !telemetryRefreshInFlight) {
      telemetryRefreshInFlight = true;
      lastTelemetryRefreshMs = Date.now();
      tasks.push(
        runDetachedAction(telemetryArgs(), {
          action: 'refresh_telemetry',
          locale,
          notifyClient: false,
        }).finally(() => {
          telemetryRefreshInFlight = false;
        })
      );
    }
    if (payload?.summary?.mode === 'authorized_family') {
      tasks.push(
        runDetachedAction(['--action', 'list-grants'], {
          action: 'list_grants',
          locale,
          notifyClient: false,
        })
      );
    }

    const results = await Promise.all(tasks);
    const syncResult = results[0] || { ok: true };
    const finalNotice = {
      ok: Boolean(syncResult.ok),
      action: 'refresh',
      errorCode: syncResult.ok ? null : syncResult.errorCode || 'refresh_failed',
      message: syncResult.ok
        ? isEn
          ? 'Quota & local snapshot refreshed'
          : '配额与本地快照已刷新'
        : syncResult.message,
    };
    triggerForcedPush();
    if (notifyClient) {
      await broadcastHudNotify(finalNotice);
    }
    return finalNotice;
  }

  function trackActivity(client, msg) {
    const ids = [...new Set(msg.ids.map(id => id.toLowerCase()))];
    const running = ids.length > 0 && msg.running;
    const watching = ids.length > 0 && msg.watching === true;
    if (client.running === running && client.watching === watching && client.visibleIds?.join() === ids.join()) return;
    client.visibleIds = ids;
    client.running = running;
    client.watching = watching;
    if (!visibleIds().length) {
      activityDirty = false;
      clearTimeout(activityTimer);
      activityTimer = null;
      return;
    }
    // An open card, a changed conversation, or the final Stop transition needs a fresh read.
    activityDirty = true;
    checkLiveTurns();
  }

  function handleClientMessage(rawJson, expectedSessionToken) {
    const msg = validateClientBridgeEnvelope(rawJson, expectedSessionToken);
    if (!msg) return;
    const curPayload = buildFullPayload();
    const locale = curPayload.locale || 'zh-CN';
    const isEn = locale === 'en';

    if (msg.action === 'conversation_activity') {
      const client = [...targets.values()].find(item => item.sessionToken === expectedSessionToken);
      if (client && curPayload.settings.composerLocalStatsEnabled && curPayload.settings.composerHudEnabled) {
        trackActivity(client, msg);
      }
      return;
    }
    if (msg.action === 'select_target') {
      void runDetachedAction(['--action','select-target',msg.profileKey], {
        action:'select_target', locale, notifyClient:true,
        successMessage:isEn ? 'Target saved. Complete login in Antigravity.' : '已记录切换目标，请在宿主完成登录。',
      });
      return;
    }
    if (msg.action === 'switch_account') {
      void runDetachedAction(['--action', 'switch-account', msg.profileKey], {
        action: 'switch_account',
        locale,
        notifyClient: true,
        timeoutMs: 20_000,
        successMessage: isEn
          ? 'Credentials verified — restarting Antigravity to switch account…'
          : '系统凭据校验通过，正在安全重启 Antigravity 切换账号…',
      }).then(() => triggerForcedPush());
      return;
    }
    if (msg.action === 'prepare_add_account') {
      const pArgs = ['--action', 'prepare-add-account'];
      if (msg.alias) pArgs.push(msg.alias);
      void runDetachedAction(pArgs, {
        action: 'prepare_add_account',
        locale,
        notifyClient: true,
        timeoutMs: 15_000,
        successMessage: isEn
          ? 'Current credentials backed up — complete Google sign-in…'
          : '当前账号凭据已备份，请完成 Google 登录…',
      }).then(() => triggerForcedPush());
      return;
    }
    if (msg.action === 'complete_add_account') {
      void runDetachedAction(['--action', 'complete-add-account'], {
        action: 'complete_add_account',
        locale,
        notifyClient: true,
        timeoutMs: 22_000,
        successMessage: isEn
          ? 'Account & quota snapshot saved to OS Keyring'
          : '新账号凭据与配额快照已保存至系统凭据库',
      }).then(() => triggerForcedPush());
      return;
    }
    if (msg.action === 'set_settings' && typeof onSettingsPatch === 'function') {
      if (Object.keys(msg.patch).length > 0) {
        onSettingsPatch(msg.patch);
      }
      triggerForcedPush();
    } else if (msg.action === 'set_dnd' && typeof onDndChange === 'function') {
      const minutes = msg.minutes;
      const untilMs = minutes > 0 ? Date.now() + minutes * 60_000 : null;
      onDndChange(untilMs);
      triggerForcedPush();
      void broadcastHudNotify({
        ok: true,
        action: 'set_dnd',
        message:
          minutes > 0
            ? isEn
              ? `Notifications muted for ${minutes}m`
              : `已开启专注静音 ${minutes} 分钟`
            : isEn
              ? 'Focus mute disabled'
              : '已恢复通知提醒',
      });
    } else if (msg.action === 'set_reminder' || msg.action === 'cancel_reminder') {
      const nextList = toggleReminder({
        kind: msg.kind,
        bucketId: msg.bucketId,
        targetAtMs: msg.targetAtMs,
        remove: msg.action === 'cancel_reminder',
        toggle: msg.toggle === true,
      });
      const added = nextList.some((r) => r.id === `${msg.kind}:${msg.bucketId}`);
      void broadcastHudNotify({
        ok: true,
        action: msg.action,
        message: added
          ? isEn
            ? 'Reminder set — desktop notification will alert you when ready'
            : '已订阅提醒，到点将通过系统通知提醒您'
          : isEn
            ? 'Reminder cancelled'
            : '已取消提醒',
      });
    } else if (msg.action === 'snooze_grant') {
      const gid = msg.grantId;
      if (msg.mode === 'dismiss_session') {
        grantMutedSessionIds.add(gid);
      } else {
        grantSnoozeUntilMs.set(gid, Date.now() + 600_000);
      }
      if (activeWin32PopupGrantId === gid && activeWin32PopupAbort) {
        try { activeWin32PopupAbort.abort(); } catch {}
      }
      triggerForcedPush();
    } else if (msg.action === 'refresh') {
      void triggerManualRefresh(locale, true);
    } else if (msg.action === 'identity_probe') {
      void runDetachedAction(['--action', 'identity-probe'], {
        action: 'identity_probe',
        locale,
        notifyClient: true,
        successMessage: isEn ? 'Account identity re-checked' : '已完成账号身份探测',
      }).then(() => triggerForcedPush());
    } else if (msg.action === 'switch_preflight') {
      void runDetachedAction(['--action', 'switch-preflight'], {
        action: 'switch_preflight',
        locale,
        notifyClient: true,
        successMessage: isEn ? 'Switch safety preflight updated' : '切号安全预检已更新',
      }).then(() => triggerForcedPush());
    } else if (msg.action === 'set_account_alias') {
      void runDetachedAction(['--action', 'set-account-alias', msg.profileKey, msg.alias], {
        action: 'set_account_alias',
        locale,
        notifyClient: true,
        successMessage: isEn ? 'Local account alias saved' : '本地账号别名已保存',
      }).then(() => triggerForcedPush());
    } else if (msg.action === 'remove_account_profile') {
      profileRemovalPendingUntilMs = Date.now() + 8_000;
      lastGoodAccountProfiles = null;
      void runDetachedAction(['--action', 'remove-account-profile', msg.profileKey], {
        action: 'remove_account_profile',
        locale,
        notifyClient: true,
        successMessage: isEn ? 'Cached profile removed' : '已移出本地账号缓存',
      }).then(() => triggerForcedPush());
    } else if (msg.action === 'vote_grant') {
      const gid = msg.grantId;
      const vote = msg.vote;
      void runDetachedAction(['--action', 'vote-grant', gid, vote], {
        action: 'vote_grant',
        locale,
        notifyClient: true,
        successMessage:
          vote === 'approve'
            ? isEn
              ? 'Approval vote submitted'
              : '已提交「同意开放」表决'
            : isEn
              ? 'Rejection vote submitted'
              : '已提交「拒绝」表决',
      }).then(() => refreshGrantsListIfEligible(buildFullPayload(), true));
    } else if (msg.action === 'request_grant') {
      const safeExtra = msg.extraPpm;
      const args = ['--action', 'request-grant', msg.bucketId, String(safeExtra)];
      if (msg.reason) args.push(msg.reason);
      void runDetachedAction(args, {
        action: 'request_grant',
        locale,
        notifyClient: true,
        successMessage: isEn
          ? `Submitted +${Math.round(safeExtra / 10_000)}% E2EE override vote`
          : `已发起 +${Math.round(safeExtra / 10_000)}% 加密提额表决`,
      }).then(() => refreshGrantsListIfEligible(buildFullPayload(), true));
    } else if (msg.action === 'self_boost') {
      void runDetachedAction(['--action', 'self-boost', msg.bucketId], {
        action: 'self_boost',
        locale,
        notifyClient: true,
        timeoutMs: 22_000,
        successMessage: isEn
          ? '5h personal share boosted to 50% for this window'
          : '已将本轮 5 小时个人额度提升至 50%',
      }).then(() => triggerForcedPush());
    }
  }

  async function ensureInjectedAndPush(client, payloadJson) {
    if (!client.ready) return;
    loadClientScriptIfNeeded();
    try {
      if (!client.injected || client.injectedScriptMtimeMs !== clientScriptMtimeMs) {
        client.rotateSessionCredentials();
        await client.send('Runtime.enable').catch(() => {});
        await client.send('Runtime.addBinding', { name: client.bindingName }).catch(() => {});
        const bootstrapMeta = JSON.stringify({
          bindingName: client.bindingName,
          sessionToken: client.sessionToken,
        });
        const wrappedExpr = `(function(__agyFcBootstrap){\n${clientScript}\n})(${bootstrapMeta});`;
        const result = await client.send('Runtime.evaluate', { expression: wrappedExpr, returnByValue: false });
        if (result?.exceptionDetails) throw new Error('hud_unavailable');
        if (result?.result?.value === false) throw new Error('workbench_navigated');
        client.injected = true;
        client.injectedScriptMtimeMs = clientScriptMtimeMs;
      }
      const updated = await client.send('Runtime.evaluate', {
        expression: `window.__agyFcHud && window.__agyFcHud.update(${payloadJson})`,
        returnByValue: true,
      });
      if (updated?.exceptionDetails) throw new Error('hud_update_failed');
      const status = updated?.result?.value;
      const visibility = status?.visibility ?? status;
      if (!['background', 'visible'].includes(visibility)) throw new Error('hud_not_mounted');
      // A recreated renderer can miss its initial binding event. Recover the same
      // bounded set of visible IDs from the update acknowledgement on every lease.
      if (validActivity(status)) trackActivity(client, visibility === 'visible' ? status : {ids: [], running: false});
    } catch (err) {
      client.injected = false;
      scheduleCdpDiscover(1500);
      // Report only an allowlisted phase code, never renderer exceptions or payload data.
      hudReason = ['hud_unavailable', 'workbench_navigated', 'hud_update_failed', 'hud_not_mounted',
        'cdp_closed', 'cdp_timeout', 'not_connected'].includes(err?.message) ? err.message : 'bridge_push_failed';
    }
    notifyAttachmentIfChanged();
  }

  // Reload, lease and port notifications can overlap while Windows verifies
  // the host. Never let an older target list tear down a newer connection.
  let discovery = null;
  function discoverAndAttachTargets() {
    if (!discovery) discovery = scanTargets().finally(() => { discovery = null; });
    return discovery;
  }

  async function scanTargets() {
    if (stopped) return;
    const port = readDevToolsPort(env, process.platform, resolvedUserDataDir);
    lastDevToolsPort = port;
    if (!port) {
      hudReason = 'host_not_exposed';
      if (targets.size > 0) {
        for (const client of targets.values()) client.close();
        targets.clear();
      }
      notifyAttachmentIfChanged();
      return;
    }

    let list = [];
    const targetsUrl = `http://127.0.0.1:${port}/json/list`;
    try {
      const res = await fetch(targetsUrl, {
        signal: AbortSignal.timeout(1500), redirect: 'error',
      });
      if (!res.ok) throw new Error('host_unreachable');
      list = await res.json();
      if (!Array.isArray(list)) throw new Error('invalid_targets');
    } catch {
      if (detectLeakedEnvProxyConfig(env).length > 0) {
        try {
          list = await fetchLoopbackJsonDirect(targetsUrl, 1500);
          if (!Array.isArray(list)) throw new Error('invalid_targets');
        } catch {
          hudReason = 'host_unreachable';
          notifyAttachmentIfChanged();
          return;
        }
      } else {
        hudReason = 'host_unreachable';
        notifyAttachmentIfChanged();
        return;
      }
    }
    if (stopped) return;
    hudReason = 'no_eligible_workbench';

    const validIds = new Set();
    for (const item of list) {
      const origin = desktopWorkbenchOrigin(item);
      if (!isAllowedAntigravityCdpTarget(item, port, origin)) continue;
      const prior = targets.get(item.id);
      if (origin && !(prior?.verifiedOrigin === origin && prior.wsUrl === item.webSocketDebuggerUrl) &&
          !(await verifyDesktopWorkbench(origin, port))) {
        hudReason = 'unverified_workbench';
        continue;
      }
      if (stopped || port !== readDevToolsPort(env, process.platform, resolvedUserDataDir)) return;
      if (prior && (prior.verifiedOrigin !== origin || prior.wsUrl !== item.webSocketDebuggerUrl)) {
        targets.delete(item.id);
        prior.close();
      }
      const targetId = String(item.id || item.webSocketDebuggerUrl);
      validIds.add(targetId);
      if (targets.has(targetId)) {
        const existing = targets.get(targetId);
        if (existing.ready && !existing.injected) await ensureInjectedAndPush(existing, JSON.stringify(buildFullPayload()));
        continue;
      }

      const client = new PassiveCdpTargetClient(
        item.webSocketDebuggerUrl,
        handleClientMessage,
        () => {
          if (targets.get(targetId) !== client) return;
          targets.delete(targetId);
          hudReason = 'disconnected';
          scheduleCdpDiscover();
          notifyAttachmentIfChanged();
        }
      );
      client.verifiedOrigin = origin;
      client.onReload = scheduleCdpDiscover;
      targets.set(targetId, client);
      try {
        await client.connect();
        if (stopped || targets.get(targetId) !== client) { client.close(); continue; }
        const payload = buildFullPayload();
        const payloadJson = JSON.stringify(payload);
        await ensureInjectedAndPush(client, payloadJson);
      } catch {
        hudReason = client.ready ? 'bridge_payload_failed' : 'bridge_connect_failed';
        if (targets.get(targetId) === client) targets.delete(targetId);
        client.close();
        notifyAttachmentIfChanged();
      }
    }

    for (const [tid, client] of targets.entries()) {
      if (!validIds.has(tid)) {
        client.close();
        targets.delete(tid);
      }
    }
    notifyAttachmentIfChanged();
  }

  async function evaluateQuotaWarningsAndReminders(payload) {
    if (stopped || payload?.summary?.personalBypass) return;
    const now = Date.now();
    const isEn = payload.locale === 'en';
    const dndSuppressed = isInQuietHoursOrDnd({
      quietHours: payload.quietHours,
      dndUntilMs: payload.dndUntilMs,
      nowMs: now,
    });
    const buckets = Array.isArray(payload?.summary?.buckets) ? payload.summary.buckets : [];

    // 1. Non-focus-stealing HUD & OS Toast for personal 80/95/100% monotonic alerts (Q24 persist-after-delivery)
    if (payload?.summary?.status === 'ok') {
      const accountKey = payload.summary.activeAccountBlindId || 'anon';
      const personalIds = new Set();
      for (const b of personalBudgets) {
        if (!b?.bucketId) continue;
        personalIds.add(b.bucketId);
        const key = buildPersonalAlertStateKey(accountKey, b.bucketId, b.windowResetAtMs);
        const legacyKey = `${accountKey}:${b.bucketId}`;
        const prevState = personalWarnings[key] ?? personalWarnings[legacyKey] ?? null;
        const live = buckets.find(row => row.bucketId === b.bucketId);
        const sampleTime = payload.summary.quotaUpdatedAtMs ?? payload.summary.updatedAtMs ?? 0;
        if (!live || (!live.likelyReset && live.personalRemainingPercent == null) || !sampleTime || now - sampleTime > 900_000) continue;

        const transition = evaluatePersonalAlertTransition(b, prevState, now, live, payload.summary);
        if (transition.kind === 'recovered') {
          if (transition.nextState) {
            personalWarnings[key] = transition.nextState;
          } else {
            delete personalWarnings[key];
          }
          if (legacyKey in personalWarnings) delete personalWarnings[legacyKey];
          for (const k of Object.keys(personalWarnings)) {
            if (personalWarnings[k]?.reset && personalWarnings[k].reset <= now) delete personalWarnings[k];
          }
          try { if (warningsPath) writeFileSync(warningsPath, JSON.stringify(personalWarnings), { mode: 0o600 }); } catch {}
          // Immediately remove expired red alert banners/toasts in HUD without popping stale notices
          void broadcastHudNotify({ ok: true, action: 'clear_alert_banner', bucketId: b.bucketId, message: '' });
          continue;
        }
        if (transition.kind !== 'alert' || !transition.warning || dndSuppressed) continue;

        const warning = transition.warning;
        const label = formatBucketLabel(b.bucketId, payload.locale);
        const usedShown = typeof warning.displayUsedPercent === 'number' ? warning.displayUsedPercent : warning.percent;
        let title = '';
        let body = '';
        if (warning.limitReason === 'elastic_frozen' && (warning.reasonChanged || warning.limitStatus === 'elastic_frozen')) {
          title = isEn ? `${label} · Elastic headroom reclaimed` : `${label} · 弹性额度已收回`;
          body = isEn
            ? 'Family pool fell below the elastic floor; personal ceiling returned to base share.'
            : '家庭池低于弹性警戒线，个人上限已收紧回保底份额。';
        } else if (warning.limitStatus === 'at_exact_limit') {
          title = isEn ? `${label} · Personal share reached (100%)` : `${label} · 本轮份额已用完`;
          const boost = b.bucketId.endsWith('-5h') && warning.cap < 500_000;
          body = boost
            ? isEn
              ? 'One boost to 50% is available in the quota panel. Weekly quota stays fixed.'
              : '可在配额面板一键提额一次至总池的 50%，周限额不变。'
            : isEn
              ? 'Request a temporary increase by vote or wait for reset.'
              : '需要更多额度可申请提额投票，或等待本窗口刷新。';
        } else if (warning.limitStatus === 'exceeded') {
          title = isEn ? `${label} · Over personal share` : `${label} · 已超出本轮份额`;
          body = isEn
            ? 'Request a temporary override vote or wait for the next window reset.'
            : '请发起临时提额投票，或等待本窗口重置后再使用。';
        } else {
          title = isEn
            ? `${label} · ${usedShown}% of personal quota used`
            : `${label} · 个人额度已用 ${usedShown}%`;
          const boost = b.bucketId.endsWith('-5h') && warning.cap < 500_000;
          body = boost
            ? isEn
              ? 'One boost to 50% is available in the quota panel. Weekly quota stays fixed.'
              : '可在配额面板一键提额一次至总池的 50%，周限额不变。'
            : isEn
              ? 'Request a temporary increase by vote or wait for reset.'
              : '需要更多额度可申请提额投票，或等待本窗口刷新。';
        }

        await dispatchPersonalAlertWithPersist({
          warning,
          key,
          legacyKey,
          personalWarnings,
          warningsPath,
          nowMs: now,
          deliverHud: () =>
            broadcastHudNotify(
              {
                ok: true,
                action: 'quota_alert',
                bucketId: b.bucketId,
                tier: warning.tier,
                limitStatus: warning.limitStatus,
                limitReason: warning.limitReason,
                message: `${title} · ${body}`,
              },
              true
            ),
          deliverOs: () =>
            showWin32Toast({
              title,
              body,
              tag: `personal-${accountKey.slice(0, 8)}-${b.bucketId}`,
              silent: warning.tier === 80 && !warning.reasonChanged,
              quietHours: payload.quietHours,
              dndUntilMs: payload.dndUntilMs,
              nowMs: now,
            }),
        });
      }

      if (!dndSuppressed) {
        for (const row of buckets) {
          const b = row?.poolRemainingPercent == null ? row : { ...row, remainingPercent: row.poolRemainingPercent };
          if (!b || b.likelyReset || typeof b.remainingPercent !== 'number') continue;
          if (personalIds.has(b.bucketId) && b.remainingPercent > 1) continue;
          const used = Math.max(0, 100 - Math.round(b.remainingPercent));
          const tierKey =
            payload.summary.zeroCreditBurnLocked || b.remainingPercent <= 0
              ? 'L6'
              : used >= 95
                ? 'L5'
                : used >= 85
                  ? 'L4'
                  : null;
          if (!tierKey) continue;
          const dedupeKey = buildPoolWarnDedupeKey(accountKey, b.bucketId, tierKey, b.resetAtMs || 0);
          const prevMs = quotaWarnToastedAtMs.get(dedupeKey) || 0;
          if (now - prevMs < 30 * 60_000) continue;

          const label = formatBucketLabel(b.bucketId, payload.locale);
          const title =
            tierKey === 'L6'
              ? isEn
                ? 'Quota Locked · Zero-Credit Guard Active'
                : '配额已达上限 · 防扣硬锁保护中'
              : tierKey === 'L5'
                ? isEn
                  ? `Critical Quota Warning (${b.remainingPercent}% left)`
                  : `配额危急告警（剩余 ${b.remainingPercent}%）`
                : isEn
                  ? `Quota Warning (${b.remainingPercent}% left)`
                  : `配额预警提醒（剩余 ${b.remainingPercent}%）`;
          const body = isEn
            ? `${label} has ${b.remainingPercent}% remaining. Pace heavy tasks or request a family override vote.`
            : `${label} 当前仅余 ${b.remainingPercent}%，建议错峰并发或提前发起家庭临时提额表决。`;
          const toastRes = await showWin32Toast({
            title,
            body,
            tag: dedupeKey,
            silent: tierKey === 'L4',
            quietHours: payload.quietHours,
            dndUntilMs: payload.dndUntilMs,
            nowMs: now,
          });
          if (toastRes?.shown === true) {
            quotaWarnToastedAtMs.set(dedupeKey, now);
          }
        }
      }
    }

    // 2. Local reminder timers (`U29`: bucket reset or peer lease release)
    const reminders = currentRemindersList();
    if (reminders.length > 0) {
      const activePeerLeases = Array.isArray(payload?.summary?.peerActiveLeases)
        ? payload.summary.peerActiveLeases.filter(
            (l) => l && !l.isOwnOtherDevice && (typeof l.expiresAtMs !== 'number' || l.expiresAtMs > now)
          )
        : [];
      const remainingReminders = [];
      let changed = false;

      for (const rem of reminders) {
        if (!rem || typeof rem !== 'object') continue;
        let triggered = false;
        let toastTitle = '';
        let toastBody = '';

        if (rem.kind === 'bucket_reset') {
          const matchedBucket = buckets.find(
            (b) => String(b.bucketId || '').toLowerCase() === String(rem.bucketId || '').toLowerCase()
          );
          const timeReached = typeof rem.targetAtMs === 'number' && rem.targetAtMs > 0 && now >= rem.targetAtMs;
          const bucketReset = Boolean(
            matchedBucket && (matchedBucket.likelyReset || (matchedBucket.poolRemainingPercent ?? matchedBucket.remainingPercent) >= 95)
          );
          if (timeReached || bucketReset) {
            triggered = true;
            const bLabel = formatBucketLabel(rem.bucketId, payload.locale);
            toastTitle = isEn ? 'Quota Pool Reset Ready' : '配额池已刷新回血';
            toastBody = isEn
              ? `${bLabel} has reset and is ready to use.`
              : `${bLabel} 已到重置点，现可继续使用。`;
          }
        } else if (rem.kind === 'lease_release') {
          const matchingLeases = activePeerLeases.filter((l) => {
            if (rem.bucketId === '*') return true;
            return String(l.bucketId || '').toLowerCase() === String(rem.bucketId || '').toLowerCase();
          });
          if (matchingLeases.length === 0) {
            triggered = true;
            toastTitle = isEn ? 'Peer Heavy Lease Released' : '同伴重型并发租约已释放';
            toastBody = isEn
              ? 'No active peer heavy tasks remain — clear to start your Swarm or Goal run.'
              : '当前同组重型任务已结束，现在可以错峰启动 /swarm 或 /goal。';
          }
        }

        if (triggered) {
          changed = true;
          void broadcastHudNotify({ ok: true, action: 'reminder', message: `${toastTitle} · ${toastBody}` });
          if (!dndSuppressed) {
            void showWin32Toast({
              title: toastTitle,
              body: toastBody,
              tag: `rem:${rem.id}`,
              silent: false,
              quietHours: payload.quietHours,
              dndUntilMs: payload.dndUntilMs,
              nowMs: now,
            });
          }
        } else {
          remainingReminders.push(rem);
        }
      }

      if (changed && typeof onRemindersChange === 'function') {
        try {
          onRemindersChange(remainingReminders);
        } catch {
          // Non-fatal
        }
      }
    }
  }

  async function maybeNotifyOrShowWin32VoteFallback(payload) {
    if (stopped) return;
    const now = Date.now();
    const grants = Array.isArray(payload?.pendingGrants) ? payload.pendingGrants : [];

    // If a Win32 fallback popup is currently open, auto-close it if resolved externally!
    if (win32PopupInFlight && activeWin32PopupGrantId) {
      const activeGrant = grants.find((g) => g && g.grantId === activeWin32PopupGrantId);
      if (!activeGrant || activeGrant.status !== 'pending' || activeGrant.myVote) {
        if (activeWin32PopupAbort) {
          try { activeWin32PopupAbort.abort(); } catch {}
        }
      }
      return;
    }

    if (payload?.settings?.votePopupEnabled === false) return;
    if (
      isInQuietHoursOrDnd({
        quietHours: payload.quietHours,
        dndUntilMs: payload.dndUntilMs,
        nowMs: now,
      })
    ) {
      return;
    }

    // Exclude self-originated (`isOwnRequest`), already-voted (`myVote`), snoozed, and session-muted grants!
    const nextGrant = grants.find((g) => {
      if (!g || g.status !== 'pending' || g.myVote || g.isOwnRequest) return false;
      if (grantMutedSessionIds.has(g.grantId)) return false;
      const snoozeUntil = grantSnoozeUntilMs.get(g.grantId) || 0;
      if (snoozeUntil > now) return false;
      return true;
    });
    if (!nextGrant) return;

    const locale = payload.locale || 'zh-CN';
    const isEn = locale === 'en';
    const bucketLabel = formatBucketLabel(nextGrant.bucketId, locale);
    const extraPct = Math.round((nextGrant.extraPpm || 0) / 10_000);
    const currentRemainingPct =
      typeof nextGrant.bucketOfficialRemainingPpm === 'number'
        ? Math.round(nextGrant.bucketOfficialRemainingPpm / 10_000)
        : null;
    const requester = nextGrant.requesterName || (isEn ? 'Family Member' : '家庭成员');

    // Always prefer non-focus-stealing Windows Toast first (respecting snooze interval)
    const lastToast = grantToastedAtMs.get(nextGrant.grantId) || 0;
    if (now - lastToast >= 590_000) {
      grantToastedAtMs.set(nextGrant.grantId, now);
      const remLabel = currentRemainingPct !== null ? `${currentRemainingPct}%` : '--%';
      const toastTitle = isEn
        ? `Family Vote: ${requester} (+${extraPct}%)`
        : `家庭提额表决：${requester} 申请 +${extraPct}%`;
      const toastBody = isEn
        ? `${bucketLabel} (${remLabel} left) · ${nextGrant.approveCount}/${nextGrant.requiredApprovals} approved. ${nextGrant.reasonText || ''}`
        : `${bucketLabel}（当前余 ${remLabel}）· 已同意 ${nextGrant.approveCount}/${nextGrant.requiredApprovals} 票。${nextGrant.reasonText || ''}`;
      void showWin32Toast({
        title: toastTitle,
        body: toastBody,
        tag: `vote:${nextGrant.grantId}`,
        silent: false,
        quietHours: payload.quietHours,
        dndUntilMs: payload.dndUntilMs,
        nowMs: now,
      });
    }

    // When in-app CDP HUD is attached, let the in-app modal handle voting
    if (attachmentStatus().hudAttached) return;

    win32PopupInFlight = true;
    activeWin32PopupGrantId = nextGrant.grantId;
    activeWin32PopupAbort = new AbortController();
    try {
      const choice = await showWin32VotePopup({
        locale,
        grantId: nextGrant.grantId,
        requesterName: requester,
        bucketId: bucketLabel,
        currentRemainingPct,
        extraPct,
        reason: nextGrant.reasonText || nextGrant.decryptedReason || '',
        approveCount: nextGrant.approveCount || 0,
        rejectCount: nextGrant.rejectCount || 0,
        requiredApprovals: nextGrant.requiredApprovals || 1,
        eligibleVoterCount: nextGrant.eligibleVoterCount || 1,
        expiresAtMs: nextGrant.expiresAtMs || nextGrant.windowResetAtMs || null,
        watchSignalPath: grantsViewPath,
        maxDurationMs: 120_000,
        signal: activeWin32PopupAbort.signal,
      });

      if (choice === 'approve' || choice === 'reject') {
        await runDetachedAction(['--action', 'vote-grant', nextGrant.grantId, choice], {
          action: 'vote_grant',
          locale,
          notifyClient: false,
        });
        await refreshGrantsListIfEligible(buildFullPayload(), true);
      } else if (choice === 'snooze_10m' || choice === 'timeout') {
        grantSnoozeUntilMs.set(nextGrant.grantId, Date.now() + 600_000);
      } else if (choice === 'dismiss_session') {
        grantMutedSessionIds.add(nextGrant.grantId);
      }
      // `external_closed`: already decided elsewhere — no snooze needed
    } finally {
      win32PopupInFlight = false;
      activeWin32PopupGrantId = '';
      activeWin32PopupAbort = null;
    }
  }

  async function pushStateToAllTargets(force = false) {
    if (stopped) return;
    const now = Date.now();
    const payload = buildFullPayload();
    const nextAccountIdentityKey = `${payload?.summary?.activeAccountBlindId || ''}|${payload?.summary?.mode || ''}`;
    if (lastAccountIdentityKey && nextAccountIdentityKey !== lastAccountIdentityKey) {
      grantSnoozeUntilMs.clear();
      grantMutedSessionIds.clear();
      grantToastedAtMs.clear();
      if (activeWin32PopupAbort) {
        try { activeWin32PopupAbort.abort(); } catch {}
      }
      void broadcastHudNotify({ ok: true, action: 'account_switched', message: '' });
    }
    lastAccountIdentityKey = nextAccountIdentityKey;
    const statsEnabled = payload.settings.composerLocalStatsEnabled && payload.settings.composerHudEnabled;
    if (!statsEnabled) {
      clearTimeout(activityTimer);
      activityTimer = null;
      activityDirty = false;
      lastVisibleStamp = '';
      for (const client of targets.values()) { client.visibleIds = []; client.running = false; client.watching = false; }
    }

    // `U18` / `P1-L5`: Gate `refresh-telemetry` on actual conversation/transcript/hook mtime changes
    // with adaptive idle backoff (45s -> 90s -> 180s).
    if (
      targets.size > 0 &&
      statsEnabled &&
      !telemetryRefreshInFlight
    ) {
      const elapsed = now - lastTelemetryRefreshMs;
      const ids = visibleIds();
      const activityStamp = ids.length ? visibleDatabaseStamp(ids, env) : probeConversationActivityStamp({ env, pluginDataDir });
      const activityChanged = Boolean(activityStamp && activityStamp !== lastTelemetryActivityStamp);
      const shouldRefresh =
        ((activityChanged || activityDirty || [...targets.values()].some(client => client.running)) && elapsed >= TELEMETRY_ACTIVE_MIN_INTERVAL_MS) ||
        elapsed >= telemetryIdleIntervalMs;

      if (shouldRefresh) {
        lastTelemetryRefreshMs = now;
        lastTelemetryActivityStamp = activityStamp;
        lastVisibleStamp = ids.length ? activityStamp : '';
        activityDirty = false;
        telemetryIdleIntervalMs = activityChanged
          ? TELEMETRY_IDLE_INITIAL_INTERVAL_MS
          : Math.min(TELEMETRY_IDLE_MAX_INTERVAL_MS, telemetryIdleIntervalMs * 2);
        telemetryRefreshInFlight = true;
        void runDetachedAction(telemetryArgs(true), {
          action: 'refresh_telemetry',
          locale: payload.locale,
          notifyClient: false,
          timeoutMs: 10_000,
        }).then(async result => {
          // Atomic file replacement can lose fs.watch events. Deliver the
          // completed snapshot even when the host writes nothing else.
          if (result.ok && !stopped) {
            lastRetryStamp = null;
            await pushStateToAllTargets(false);
          } else if (!stopped && ids.length && visibleIds().length && !activityDirty && lastRetryStamp !== activityStamp) {
            // Retry a busy file once. An empty conversation must not spin up workers forever.
            lastRetryStamp = activityStamp;
            activityDirty = true;
          }
        }).catch(() => {}).finally(() => {
          telemetryRefreshInFlight = false;
          if (activityDirty || visibleIds().length) checkLiveTurns();
        });
      }
    }

    // `B-10`: Detect raw pendingGrants changes (e.g. WS nudge) or periodic 30s refresh to decrypt reasons & myVote
    const grantsSig = JSON.stringify(
      (payload.pendingGrants || []).map((g) => `${g.grantId}:${g.status}:${g.approveCount}:${g.rejectCount}:${g.myVote || ''}`)
    );
    const grantsChanged = Boolean(lastRawGrantsSig && grantsSig !== lastRawGrantsSig);
    lastRawGrantsSig = grantsSig;
    if (grantsChanged || now - lastGrantsSyncMs >= 30_000) {
      void refreshGrantsListIfEligible(payload, grantsChanged);
    }
    if (targets.size > 0 && now - lastPolicySyncMs >= 60_000) {
      void refreshFamilyPolicyIfEligible(payload);
    }

    const payloadJson = JSON.stringify(payload);
    if (targets.size > 0 && (force || payloadJson !== lastPayloadJson)) {
      lastPayloadJson = payloadJson;
      for (const client of targets.values()) {
        await ensureInjectedAndPush(client, payloadJson);
      }
    } else if (targets.size === 0) {
      lastPayloadJson = payloadJson;
    }

    await evaluateQuotaWarningsAndReminders(payload);
    await maybeNotifyOrShowWin32VoteFallback(payload);
  }

  // State and workbench events complement the bounded visible-file checks above.
  // 1. Initial attach + push once on startup
  // 2. `fs.watch` on `pluginDataDir` pushes updates immediately when hooks/runtime write state files
  // 3. `fs.watch` on Antigravity user-data dir re-attaches when `DevToolsActivePort` changes
  let stateWatchDebounce = null;
  let cdpWatchDebounce = null;
  let discoveryDue = 0;
  let stateDirWatcher = null;
  let cdpDirWatcher = null;

  const WATCHED_STATE_FILES = new Set([
    'quota-state.json',
    'config.json',
    'local-session-telemetry.json',
    'account-profiles.json',
    'local-grants-view.json',
    'active-identity.json',
  ]);

  const scheduleStatePush = (force = false) => {
    if (stopped) return;
    if (stateWatchDebounce) clearTimeout(stateWatchDebounce);
    stateWatchDebounce = setTimeout(() => {
      stateWatchDebounce = null;
      if (!stopped) void pushStateToAllTargets(force);
    }, 250);
    stateWatchDebounce.unref?.();
  };

  renewLeases();
  let attempts = 0;
  async function refreshTargets() {
    await discoverAndAttachTargets();
    if (stopped) return;
    if (attachmentStatus().hudAttached) attempts = 0;
    else if (lastDevToolsPort) {
      // A workbench may reopen long after the last page closes on the same port.
      // No port-file event occurs in that case. Stop retries as soon as attached.
      attempts = Math.min(6, attempts + 1);
      // A live host can switch pages at any moment. Only back off further
      // for an unreachable endpoint or a failed ownership check.
      const live = hudReason === 'no_eligible_workbench' || hudReason === 'disconnected';
      scheduleCdpDiscover(Math.min(live ? 3000 : 15000, 500 * 2 ** (attempts - 1)));
    }
    await pushStateToAllTargets(false);
  }
  const scheduleCdpDiscover = (delay = 500) => {
    if (stopped) return;
    const due = Date.now() + delay;
    if (cdpWatchDebounce && discoveryDue <= due) return;
    if (cdpWatchDebounce) clearTimeout(cdpWatchDebounce);
    discoveryDue = due;
    cdpWatchDebounce = setTimeout(() => {
      cdpWatchDebounce = null;
      if (!stopped) void refreshTargets();
    }, delay);
    cdpWatchDebounce.unref?.();
  };

  try {
    if (existsSync(pluginDataDir)) {
      stateDirWatcher = fsWatch(pluginDataDir, { persistent: false }, (_eventType, filename) => {
        if (stopped) return;
        const lower = filename ? String(filename).toLowerCase() : '';
        if (!lower || WATCHED_STATE_FILES.has(lower)) {
          scheduleStatePush(false);
        }
      });
      stateDirWatcher.on('error', () => {});
    }
  } catch {
    stateDirWatcher = null;
  }

  try {
    const agyUserDataDir = resolvedUserDataDir;
    if (existsSync(agyUserDataDir)) {
      cdpDirWatcher = fsWatch(agyUserDataDir, { persistent: false }, (_eventType, filename) => {
        if (stopped) return;
        const lower = filename ? String(filename).toLowerCase() : '';
        if (!lower || lower === 'devtoolsactiveport') {
          scheduleCdpDiscover();
        }
      });
      cdpDirWatcher.on('error', () => {});
    }
  } catch {
    cdpDirWatcher = null;
  }

  void refreshTargets();
  const bootAccountsSyncTimer =
    !disableBackgroundSync && !env.NODE_TEST_CONTEXT && !process.env.NODE_TEST_CONTEXT
      ? setTimeout(() => {
          if (!stopped && existsSync(syncDetachedPath)) {
            void runDetachedAction(['--action', 'refresh-accounts'], {
              action: 'refresh_accounts_boot',
              notifyClient: false,
              timeoutMs: 20_000,
            }).then(() => {
              if (!stopped) triggerForcedPush();
            });
          }
        }, 1200)
      : null;
  bootAccountsSyncTimer?.unref?.();

  return {
    isAttached: () => attachmentStatus().hudAttached,
    getAttachedTargetCount: () => attachmentStatus().activeTargets,
    getStatus: attachmentStatus,
    triggerManualRefresh,
    toggleReminder,
    pushNow: () => {
      if (!attachmentStatus().hudAttached) scheduleCdpDiscover();
      else void pushStateToAllTargets(true);
    },
    stop: () => {
      stopped = true;
      clearTimeout(bootAccountsSyncTimer);
      clearTimeout(leaseTimer);
      clearTimeout(activityTimer);
      if (stateWatchDebounce) {
        clearTimeout(stateWatchDebounce);
        stateWatchDebounce = null;
      }
      if (cdpWatchDebounce) {
        clearTimeout(cdpWatchDebounce);
        cdpWatchDebounce = null;
      }
      if (stateDirWatcher) {
        try { stateDirWatcher.close(); } catch {}
        stateDirWatcher = null;
      }
      if (cdpDirWatcher) {
        try { cdpDirWatcher.close(); } catch {}
        cdpDirWatcher = null;
      }
      if (activeWin32PopupAbort) {
        try { activeWin32PopupAbort.abort(); } catch {}
      }
      for (const child of activeDetachedChildren) {
        try { child.kill(); } catch {}
      }
      activeDetachedChildren.clear();
      for (const client of targets.values()) {
        client.close();
      }
      targets.clear();
      notifyAttachmentIfChanged();
      lock.release();
    },
  };
}
