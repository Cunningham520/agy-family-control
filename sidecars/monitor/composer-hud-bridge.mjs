/**
 * Passive Antigravity Composer HUD Bridge (Pure UI, Zero `.lnk` Tampering, Zero V8 Debugger).
 *
 * Reads `%APPDATA%\Antigravity\DevToolsActivePort` passively (if available), attaches via
 * Node's built-in loopback WebSocket (`127.0.0.1`), registers `Runtime.addBinding("__agyFcSend")`,
 * injects `composer-hud-client.js`, and pushes live:
 *   - 6-tier Antigravity quota summary (zero Flow credits)
 *   - Strictly local-only Context Window & Session Speed telemetry (`local-session-telemetry.json`)
 *   - Strictly local-only saved account profiles cache (`account-profiles.json`, zero OAuth tokens)
 *   - Live Windows 4-point compliant account switch preflight (`switch-preflight.json`)
 *   - Pending majority-vote grant requests (authorized members only)
 *   - User toggle settings (`composerHudEnabled`, `composerLocalStatsEnabled`,
 *     `composerCoexistCompact`, `sidebarAccountSwitcherEnabled`, `votePopupEnabled`)
 *
 * If Antigravity's DevTools port is not active, degrades silently with zero errors, and
 * falls back to `showWin32VotePopup` for urgent majority-vote grants when enabled.
 */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { showWin32VotePopup } from './win32-vote-popup.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLIENT_SCRIPT_PATH = join(__dirname, 'composer-hud-client.js');
const PROFILE_KEY_RE = /^[a-f0-9]{8,64}$/i;
const SETTING_KEYS = [
  'composerHudEnabled',
  'composerLocalStatsEnabled',
  'composerCoexistCompact',
  'sidebarAccountSwitcherEnabled',
  'votePopupEnabled',
];

function readLocalJsonSafe(filePath) {
  if (!filePath || !existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function formatWin32BucketLabel(bucketId, locale) {
  const isEn = locale === 'en';
  const key = String(bucketId || '').trim().toLowerCase();
  const table = isEn
    ? {
        'gemini-5h': 'Gemini · 5-Hour Limit',
        'gemini-weekly': 'Gemini · Weekly Limit (7d)',
        '3p-5h': 'Claude / GPT · 5-Hour Limit',
        '3p-weekly': 'Claude / GPT · Weekly Limit (7d)',
        'argon-5h': 'Frontier Lab · 5-Hour Limit',
        'argon-weekly': 'Frontier Lab · Weekly Limit (7d)',
      }
    : {
        'gemini-5h': 'Gemini 模型（5小时限额）',
        'gemini-weekly': 'Gemini 模型（周限额，7天滚动）',
        '3p-5h': 'Claude / GPT 第三方模型（5小时限额）',
        '3p-weekly': 'Claude / GPT 第三方模型（周限额，7天滚动）',
        'argon-5h': '前沿实验模型（5小时限额）',
        'argon-weekly': '前沿实验模型（周限额，7天滚动）',
      };
  if (table[key]) return table[key];
  const isWeekly = key.endsWith('-weekly') || key.endsWith('-7d');
  const is5h = key.endsWith('-5h');
  const base = key
    .replace(/^3p[-_]?/, isEn ? 'Third-Party ' : '第三方模型 ')
    .replace(/-(5h|weekly|7d)$/, '')
    .trim();
  const labelBase = base || (isEn ? 'Antigravity Pool' : 'Antigravity 配额池');
  if (isWeekly) return isEn ? `${labelBase} · Weekly` : `${labelBase}（周限额）`;
  if (is5h) return isEn ? `${labelBase} · 5h` : `${labelBase}（5小时限额）`;
  return labelBase;
}

function readDevToolsPort(env = process.env) {
  const appData =
    (typeof env.APPDATA === 'string' && env.APPDATA.trim()) ||
    join(homedir(), 'AppData', 'Roaming');
  const candidates = [
    join(appData, 'Antigravity', 'DevToolsActivePort'),
    join(appData, 'Antigravity - Insiders', 'DevToolsActivePort'),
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
            msg.params?.name === '__agyFcSend'
          ) {
            this.onBindingCalled(String(msg.params.payload || ''));
          } else if (msg.method === 'Runtime.executionContextDestroyed') {
            this.injected = false;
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

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

function tryAcquireHudLock(pluginDataDir) {
  if (!pluginDataDir) return { acquired: true, release: () => {} };
  const lockPath = join(pluginDataDir, 'composer-hud.lock');
  if (existsSync(lockPath)) {
    try {
      const parsed = JSON.parse(readFileSync(lockPath, 'utf8'));
      const ownerPid = Number(parsed?.pid);
      if (ownerPid && ownerPid !== process.pid && isProcessAlive(ownerPid)) {
        return { acquired: false, release: () => {} };
      }
    } catch {
      // Stale or corrupt lockfile — reclaim safely
    }
  }
  try {
    writeFileSync(lockPath, JSON.stringify({ pid: process.pid, startedAtMs: Date.now() }), 'utf8');
  } catch {
    return { acquired: true, release: () => {} };
  }
  const release = () => {
    try {
      if (existsSync(lockPath)) {
        const cur = JSON.parse(readFileSync(lockPath, 'utf8'));
        if (Number(cur?.pid) === process.pid) unlinkSync(lockPath);
      }
    } catch {
      // Ignore cleanup error
    }
  };
  process.once('exit', release);
  return { acquired: true, release };
}

export function startComposerHudBridge({
  pluginDataDir,
  pluginRootDir = resolve(__dirname, '..', '..'),
  env = process.env,
  getHudPayload,
  onSettingsPatch,
} = {}) {
  let stopped = false;
  let clientScript = '';
  try {
    clientScript = readFileSync(CLIENT_SCRIPT_PATH, 'utf8');
  } catch {
    return { stop: () => {}, pushNow: () => {}, isAttached: () => false };
  }

  const lock = tryAcquireHudLock(pluginDataDir);
  if (!lock.acquired) {
    return { stop: () => {}, pushNow: () => {}, isAttached: () => false };
  }

  const syncDetachedPath = join(pluginRootDir, 'dist', 'hooks', 'sync-detached.mjs');
  const targets = new Map(); // targetId -> PassiveCdpTargetClient
  const win32PromptedGrantIds = new Set();
  let win32PopupInFlight = false;
  let lastPayloadJson = '';
  let lastTelemetryRefreshMs = 0;

  function buildFullPayload() {
    const raw = typeof getHudPayload === 'function' ? getHudPayload() : {};
    const base = raw && typeof raw === 'object' ? raw : {};
    const accountProfiles =
      'accountProfiles' in base
        ? base.accountProfiles ?? null
        : readLocalJsonSafe(pluginDataDir ? join(pluginDataDir, 'account-profiles.json') : '');
    const switchPreflight =
      'switchPreflight' in base
        ? base.switchPreflight ?? null
        : readLocalJsonSafe(pluginDataDir ? join(pluginDataDir, 'switch-preflight.json') : '');
    return {
      locale: base.locale === 'en' ? 'en' : 'zh-CN',
      settings: {
        composerHudEnabled: true,
        composerLocalStatsEnabled: true,
        composerCoexistCompact: true,
        sidebarAccountSwitcherEnabled: true,
        votePopupEnabled: true,
        ...(base.settings && typeof base.settings === 'object' ? base.settings : {}),
      },
      summary: base.summary ?? null,
      localTelemetry: base.localTelemetry ?? null,
      accountProfiles,
      switchPreflight,
      pendingGrants: Array.isArray(base.pendingGrants) ? base.pendingGrants : [],
      reconciliation: Array.isArray(base.reconciliation) ? base.reconciliation : [],
    };
  }

  function triggerForcedPush() {
    if (stopped) return;
    lastPayloadJson = '';
    void pushStateToAllTargets(true);
  }

  function runDetachedAction(args, onExit = null) {
    if (!existsSync(syncDetachedPath)) {
      if (typeof onExit === 'function') onExit();
      return;
    }
    try {
      const child = spawn(process.execPath, [syncDetachedPath, ...args], {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
        env: {
          ...env,
          PLUGIN_DATA: pluginDataDir,
          AGY_FC_PLUGIN_DATA: pluginDataDir,
        },
      });
      if (typeof onExit === 'function') {
        let settled = false;
        const done = () => {
          if (settled || stopped) return;
          settled = true;
          onExit();
        };
        child.once('exit', done);
        child.once('error', done);
      }
      child.unref?.();
    } catch {
      if (typeof onExit === 'function') onExit();
    }
  }

  function handleClientMessage(rawJson) {
    let msg = null;
    try {
      msg = JSON.parse(rawJson);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.action === 'set_settings' && typeof onSettingsPatch === 'function') {
      const patch = {};
      for (const key of SETTING_KEYS) {
        if (typeof msg[key] === 'boolean') patch[key] = msg[key];
      }
      if (Object.keys(patch).length > 0) {
        onSettingsPatch(patch);
      }
      triggerForcedPush();
    } else if (msg.action === 'refresh') {
      runDetachedAction(['--action', 'refresh-telemetry'], triggerForcedPush);
      runDetachedAction([], triggerForcedPush);
    } else if (msg.action === 'switch_preflight') {
      runDetachedAction(['--action', 'switch-preflight'], triggerForcedPush);
    } else if (
      msg.action === 'set_account_alias' &&
      typeof msg.profileKey === 'string' &&
      PROFILE_KEY_RE.test(msg.profileKey.trim()) &&
      typeof msg.alias === 'string'
    ) {
      const profileKey = msg.profileKey.trim().toLowerCase();
      const alias = msg.alias.trim().slice(0, 32);
      runDetachedAction(['--action', 'set-account-alias', profileKey, alias], triggerForcedPush);
    } else if (
      msg.action === 'remove_account_profile' &&
      typeof msg.profileKey === 'string' &&
      PROFILE_KEY_RE.test(msg.profileKey.trim())
    ) {
      const profileKey = msg.profileKey.trim().toLowerCase();
      runDetachedAction(['--action', 'remove-account-profile', profileKey], triggerForcedPush);
    } else if (msg.action === 'vote_grant' && typeof msg.grantId === 'string' && msg.grantId.trim()) {
      const vote = msg.vote === 'reject' ? 'reject' : 'approve';
      runDetachedAction(['--action', 'vote-grant', msg.grantId.trim(), vote], triggerForcedPush);
    } else if (msg.action === 'request_grant' && typeof msg.bucketId === 'string' && msg.bucketId.trim()) {
      const extraPpm = String(Number(msg.extraPpm) || 200000);
      const reason = typeof msg.reason === 'string' ? msg.reason.trim().slice(0, 160) : '';
      const args = ['--action', 'request-grant', msg.bucketId.trim(), extraPpm];
      if (reason) args.push(reason);
      runDetachedAction(args, triggerForcedPush);
    }
  }

  async function ensureInjectedAndPush(client, payloadJson) {
    if (!client.ready) return;
    try {
      if (!client.injected) {
        await client.send('Runtime.enable').catch(() => {});
        await client.send('Runtime.addBinding', { name: '__agyFcSend' }).catch(() => {});
        await client.send('Runtime.evaluate', { expression: clientScript, returnByValue: false });
        client.injected = true;
      }
      await client.send('Runtime.evaluate', {
        expression: `window.__agyFcHud && window.__agyFcHud.update(${payloadJson});`,
        returnByValue: false,
      });
    } catch {
      client.injected = false;
    }
  }

  async function discoverAndAttachTargets() {
    if (stopped) return;
    const port = readDevToolsPort(env);
    if (!port) return;

    let list = [];
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) return;
      list = await res.json();
    } catch {
      return;
    }
    if (!Array.isArray(list)) return;

    const validIds = new Set();
    for (const item of list) {
      if (!item || item.type !== 'page' || typeof item.webSocketDebuggerUrl !== 'string') continue;
      const url = String(item.url || '');
      const title = String(item.title || '');
      // Attach only to Antigravity app pages (https://127.0.0.1:<port>/..., vscode-file://, etc.)
      if (
        url.startsWith('devtools://') ||
        url.startsWith('chrome-extension://') ||
        url.startsWith('data:') ||
        url.startsWith('about:') ||
        url.startsWith('blob:') ||
        url.startsWith('plugin://')
      ) {
        continue;
      }
      if (
        !url.startsWith('https://127.0.0.1:') &&
        !url.startsWith('http://127.0.0.1:') &&
        !url.startsWith('https://localhost:') &&
        !url.startsWith('http://localhost:') &&
        !url.startsWith('vscode-file://') &&
        !title.toLowerCase().includes('antigravity')
      ) {
        continue;
      }
      const targetId = String(item.id || item.webSocketDebuggerUrl);
      validIds.add(targetId);
      if (targets.has(targetId)) continue;

      const client = new PassiveCdpTargetClient(
        item.webSocketDebuggerUrl,
        handleClientMessage,
        () => {
          targets.delete(targetId);
        }
      );
      targets.set(targetId, client);
      try {
        await client.connect();
        const payload = buildFullPayload();
        const payloadJson = JSON.stringify(payload);
        await ensureInjectedAndPush(client, payloadJson);
      } catch {
        targets.delete(targetId);
        client.close();
      }
    }

    for (const [tid, client] of targets.entries()) {
      if (!validIds.has(tid)) {
        client.close();
        targets.delete(tid);
      }
    }
  }

  async function maybeShowWin32VoteFallback(payload) {
    if (stopped || win32PopupInFlight) return;
    if (targets.size > 0) return; // In-app CDP modal handles it when attached
    if (payload?.settings?.votePopupEnabled === false) return;
    const grants = Array.isArray(payload?.pendingGrants) ? payload.pendingGrants : [];
    const nextGrant = grants.find(
      (g) => g && g.status === 'pending' && !g.myVote && !win32PromptedGrantIds.has(g.grantId)
    );
    if (!nextGrant) return;

    win32PromptedGrantIds.add(nextGrant.grantId);
    win32PopupInFlight = true;
    try {
      const choice = await showWin32VotePopup({
        locale: payload.locale || 'zh-CN',
        bucketId: formatWin32BucketLabel(nextGrant.bucketId, payload.locale || 'zh-CN'),
        extraPct: Math.round((nextGrant.extraPpm || 0) / 10000),
        reason: nextGrant.reasonText || nextGrant.decryptedReason || '',
        approveCount: nextGrant.approveCount || 0,
        requiredApprovals: nextGrant.requiredApprovals || 1,
        eligibleVoterCount: nextGrant.eligibleVoterCount || 1,
      });
      if (choice === 'approve' || choice === 'reject') {
        runDetachedAction(['--action', 'vote-grant', nextGrant.grantId, choice]);
      }
    } finally {
      win32PopupInFlight = false;
    }
  }

  async function pushStateToAllTargets(force = false) {
    if (stopped) return;
    const now = Date.now();
    // Periodically refresh local-only SQLite session telemetry (zero network bytes!)
    if (now - lastTelemetryRefreshMs >= 8000) {
      lastTelemetryRefreshMs = now;
      runDetachedAction(['--action', 'refresh-telemetry']);
    }

    const payload = buildFullPayload();
    const payloadJson = JSON.stringify(payload);
    if (!force && payloadJson === lastPayloadJson && targets.size > 0) {
      return;
    }
    lastPayloadJson = payloadJson;

    for (const client of targets.values()) {
      await ensureInjectedAndPush(client, payloadJson);
    }
    await maybeShowWin32VoteFallback(payload);
  }

  // Initial attach + light polling loop
  void discoverAndAttachTargets().then(() => pushStateToAllTargets(true));
  const discoverTimer = setInterval(() => {
    void discoverAndAttachTargets();
  }, 6000);
  discoverTimer.unref?.();

  const pushTimer = setInterval(() => {
    void pushStateToAllTargets(false);
  }, 2500);
  pushTimer.unref?.();

  return {
    isAttached: () => targets.size > 0,
    pushNow: () => void pushStateToAllTargets(true),
    stop: () => {
      stopped = true;
      clearInterval(discoverTimer);
      clearInterval(pushTimer);
      for (const client of targets.values()) {
        client.close();
      }
      targets.clear();
      lock.release();
    },
  };
}
