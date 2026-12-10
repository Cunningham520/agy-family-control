/**
 * Optional Passive Loopback Composer HUD Bridge for Antigravity on Windows (`v0.5.0`).
 *
 * HONEST DISCLOSURE (`U02`):
 *   - Core plugin features (Lifecycle Hooks, MCP App control panel, Monitor Sidecar,
 *     and Local LS RPC quota tracking) are 100% native and zero-CDP.
 *   - This bridge is an OPTIONAL UI enhancement layer that passively reads an already-open
 *     `%APPDATA%\Antigravity\DevToolsActivePort` on loopback `127.0.0.1` (zero `.lnk` shortcut
 *     tampering, zero V8 debuggers, zero Google OAuth / credential access) to render inline
 *     composer readouts and in-app vote modals.
 *   - Exposes live `isAttached()` & `activeTargets` status to `/api/quota-status` and
 *     `${PLUGIN_DATA}/sidecar-heartbeat.json` so UIs and Health Doctor always report honestly.
 *   - When no DevTools port is active, degrades silently with zero errors and uses Windows
 *     non-focus-stealing WinRT Toasts + hardened non-focus-stealing WinForms fallback popups.
 */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isInQuietHoursOrDnd, showWin32Toast } from './win32-toast.mjs';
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
  'privacyBlurEnabled',
];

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

function readLocalJsonSafe(filePath) {
  if (!filePath || !existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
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

function readDevToolsPort(env = process.env) {
  if (process.platform !== 'win32') return null;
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
    this.injectedScriptMtimeMs = 0;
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
    const remPct = typeof b.remainingPercent === 'number' ? b.remainingPercent : null;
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

export function startComposerHudBridge({
  pluginDataDir,
  pluginRootDir = resolve(__dirname, '..', '..'),
  env = process.env,
  getHudPayload,
  onSettingsPatch,
  onAttachmentChange,
  onDndChange,
  onRemindersChange,
  getReminders,
} = {}) {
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

  const lock = tryAcquireHudLock(pluginDataDir);
  if (!lock.acquired) {
    return {
      stop: () => {},
      pushNow: () => {},
      isAttached: () => false,
      getAttachedTargetCount: () => 0,
      getStatus: () => ({ hudAttached: false, activeTargets: 0, devToolsPort: null }),
      triggerManualRefresh: () => Promise.resolve({ ok: false, message: 'lock_held' }),
      toggleReminder: () => [],
    };
  }

  const syncDetachedPath = join(pluginRootDir, 'dist', 'hooks', 'sync-detached.mjs');
  const grantsViewPath = pluginDataDir ? join(pluginDataDir, 'local-grants-view.json') : '';
  const targets = new Map(); // targetId -> PassiveCdpTargetClient

  // Snooze & notification dedupe state (`U03`, `U22`)
  const grantSnoozeUntilMs = new Map(); // grantId -> epochMs
  const grantMutedSessionIds = new Set(); // grantId -> muted popup for session (badge stays visible!)
  const grantToastedAtMs = new Map(); // grantId -> epochMs
  const quotaWarnToastedAtMs = new Map(); // `${bucketId}:${tier}` -> epochMs

  let win32PopupInFlight = false;
  let activeWin32PopupGrantId = '';
  let activeWin32PopupAbort = null;
  let telemetryRefreshInFlight = false;
  let grantsSyncInFlight = false;
  let lastDevToolsPort = null;
  let lastAttachedCount = 0;
  let lastPayloadJson = '';
  let lastTelemetryRefreshMs = 0;
  let lastGrantsSyncMs = 0;
  let lastRawGrantsSig = '';

  function notifyAttachmentIfChanged() {
    const count = targets.size;
    if (count !== lastAttachedCount) {
      lastAttachedCount = count;
      if (typeof onAttachmentChange === 'function') {
        try {
          onAttachmentChange({ hudAttached: count > 0, activeTargets: count, devToolsPort: lastDevToolsPort });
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
    const accountProfiles =
      'accountProfiles' in base
        ? base.accountProfiles ?? null
        : readLocalJsonSafe(pluginDataDir ? join(pluginDataDir, 'account-profiles.json') : '');
    const switchPreflight =
      'switchPreflight' in base
        ? base.switchPreflight ?? null
        : readLocalJsonSafe(pluginDataDir ? join(pluginDataDir, 'switch-preflight.json') : '');
    const enrichedGrants = enrichPendingGrants(
      base.pendingGrants,
      base.summary,
      base.activeAccountBlindId || base.summary?.activeAccountBlindId || null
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
      summary: base.summary ?? null,
      localTelemetry: base.localTelemetry ?? null,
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

  async function broadcastHudNotify(notification) {
    if (stopped || targets.size === 0) return;
    const json = JSON.stringify({
      ok: Boolean(notification?.ok),
      action: String(notification?.action || ''),
      message: String(notification?.message || ''),
      errorCode: notification?.errorCode ? String(notification.errorCode) : null,
      atMs: Date.now(),
    });
    for (const client of targets.values()) {
      if (!client.ready || !client.injected) continue;
      await client
        .send('Runtime.evaluate', {
          expression: `window.__agyFcHud && typeof window.__agyFcHud.notify === 'function' && window.__agyFcHud.notify(${json});`,
          returnByValue: false,
        })
        .catch(() => {});
    }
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
        child = spawn(process.execPath, [syncDetachedPath, ...args], {
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: {
            ...env,
            PLUGIN_DATA: pluginDataDir,
            AGY_FC_PLUGIN_DATA: pluginDataDir,
          },
        });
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
      // Lightweight zero-telemetry identity probe to allow personal_bypass -> family recovery (`B-08`)
      const probeRes = await runDetachedAction(['--action', 'identity-probe'], {
        action: 'refresh',
        locale,
        notifyClient,
        successMessage: isEn ? 'Account status checked' : '已检查当前账号状态',
      });
      triggerForcedPush();
      return probeRes;
    }

    const tasks = [
      runDetachedAction([], {
        action: 'refresh',
        locale,
        notifyClient: false,
      }),
    ];
    if (payload?.settings?.composerLocalStatsEnabled !== false && !telemetryRefreshInFlight) {
      telemetryRefreshInFlight = true;
      lastTelemetryRefreshMs = Date.now();
      tasks.push(
        runDetachedAction(['--action', 'refresh-telemetry'], {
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

  function handleClientMessage(rawJson) {
    let msg = null;
    try {
      msg = JSON.parse(rawJson);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const curPayload = buildFullPayload();
    const locale = curPayload.locale || 'zh-CN';
    const isEn = locale === 'en';

    if (msg.action === 'set_settings' && typeof onSettingsPatch === 'function') {
      const patch = {};
      for (const key of SETTING_KEYS) {
        if (typeof msg[key] === 'boolean') patch[key] = msg[key];
      }
      if (Object.keys(patch).length > 0) {
        onSettingsPatch(patch);
      }
      triggerForcedPush();
    } else if (msg.action === 'set_dnd' && typeof onDndChange === 'function') {
      const minutes = Math.max(0, Math.min(480, Number(msg.minutes) || 0));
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
      const added = nextList.some((r) => r.id === `${msg.kind === 'lease_release' ? 'lease_release' : 'bucket_reset'}:${String(msg.bucketId || '*').toLowerCase()}`);
      void broadcastHudNotify({
        ok: true,
        action: msg.action,
        message: added
          ? isEn
            ? 'Reminder set — Windows Toast will alert you when ready'
            : '已订阅提醒，到点将通过 Windows 通知提醒您'
          : isEn
            ? 'Reminder cancelled'
            : '已取消提醒',
      });
    } else if (msg.action === 'snooze_grant' && typeof msg.grantId === 'string' && msg.grantId.trim()) {
      const gid = msg.grantId.trim();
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
    } else if (
      msg.action === 'set_account_alias' &&
      typeof msg.profileKey === 'string' &&
      PROFILE_KEY_RE.test(msg.profileKey.trim()) &&
      typeof msg.alias === 'string'
    ) {
      const profileKey = msg.profileKey.trim().toLowerCase();
      const alias = msg.alias.trim().slice(0, 32);
      void runDetachedAction(['--action', 'set-account-alias', profileKey, alias], {
        action: 'set_account_alias',
        locale,
        notifyClient: true,
        successMessage: isEn ? 'Local account alias saved' : '本地账号别名已保存',
      }).then(() => triggerForcedPush());
    } else if (
      msg.action === 'remove_account_profile' &&
      typeof msg.profileKey === 'string' &&
      PROFILE_KEY_RE.test(msg.profileKey.trim())
    ) {
      const profileKey = msg.profileKey.trim().toLowerCase();
      void runDetachedAction(['--action', 'remove-account-profile', profileKey], {
        action: 'remove_account_profile',
        locale,
        notifyClient: true,
        successMessage: isEn ? 'Cached profile removed' : '已移出本地账号缓存',
      }).then(() => triggerForcedPush());
    } else if (msg.action === 'vote_grant' && typeof msg.grantId === 'string' && msg.grantId.trim()) {
      const gid = msg.grantId.trim();
      const vote = msg.vote === 'reject' ? 'reject' : 'approve';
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
    } else if (msg.action === 'request_grant' && typeof msg.bucketId === 'string' && msg.bucketId.trim()) {
      const rawExtra = Number(msg.extraPpm);
      const safeExtra = Number.isFinite(rawExtra) && rawExtra >= 50_000 && rawExtra <= 1_000_000 ? Math.round(rawExtra) : 200_000;
      const reason = typeof msg.reason === 'string' ? msg.reason.trim().slice(0, 160) : '';
      const args = ['--action', 'request-grant', msg.bucketId.trim(), String(safeExtra)];
      if (reason) args.push(reason);
      void runDetachedAction(args, {
        action: 'request_grant',
        locale,
        notifyClient: true,
        successMessage: isEn
          ? `Submitted +${Math.round(safeExtra / 10_000)}% E2EE override vote`
          : `已发起 +${Math.round(safeExtra / 10_000)}% 加密提额表决`,
      }).then(() => refreshGrantsListIfEligible(buildFullPayload(), true));
    }
  }

  async function ensureInjectedAndPush(client, payloadJson) {
    if (!client.ready) return;
    loadClientScriptIfNeeded();
    try {
      if (!client.injected || client.injectedScriptMtimeMs !== clientScriptMtimeMs) {
        await client.send('Runtime.enable').catch(() => {});
        await client.send('Runtime.addBinding', { name: '__agyFcSend' }).catch(() => {});
        await client.send('Runtime.evaluate', { expression: clientScript, returnByValue: false });
        client.injected = true;
        client.injectedScriptMtimeMs = clientScriptMtimeMs;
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
    lastDevToolsPort = port;
    if (!port) {
      if (targets.size > 0) {
        for (const client of targets.values()) client.close();
        targets.clear();
        notifyAttachmentIfChanged();
      }
      return;
    }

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
          notifyAttachmentIfChanged();
        }
      );
      targets.set(targetId, client);
      try {
        await client.connect();
        notifyAttachmentIfChanged();
        const payload = buildFullPayload();
        const payloadJson = JSON.stringify(payload);
        await ensureInjectedAndPush(client, payloadJson);
      } catch {
        targets.delete(targetId);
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

    // 1. Non-focus-stealing Windows Toast for L4/L5 & Zero-Credit-Burn alerts (30m cooldown per bucket/tier)
    if (!dndSuppressed && payload?.summary?.status === 'ok') {
      for (const b of buckets) {
        if (!b || b.likelyReset || typeof b.remainingPercent !== 'number') continue;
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
        const dedupeKey = `${b.bucketId}:${tierKey}`;
        const prevMs = quotaWarnToastedAtMs.get(dedupeKey) || 0;
        if (now - prevMs < 30 * 60_000) continue;
        quotaWarnToastedAtMs.set(dedupeKey, now);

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
        void showWin32Toast({
          title,
          body,
          tag: dedupeKey,
          silent: tierKey === 'L4',
          quietHours: payload.quietHours,
          dndUntilMs: payload.dndUntilMs,
          nowMs: now,
        });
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
            matchedBucket && (matchedBucket.likelyReset || matchedBucket.remainingPercent >= 95)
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
    if (targets.size > 0) return;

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

    // `U18`: ONLY run local SQLite telemetry refresh when HUD is attached, NOT personalBypass,
    // `composerLocalStatsEnabled !== false`, AND no previous child process is still running!
    if (
      targets.size > 0 &&
      !payload?.summary?.personalBypass &&
      payload?.settings?.composerLocalStatsEnabled !== false &&
      !telemetryRefreshInFlight &&
      now - lastTelemetryRefreshMs >= 8000
    ) {
      lastTelemetryRefreshMs = now;
      telemetryRefreshInFlight = true;
      void runDetachedAction(['--action', 'refresh-telemetry'], {
        action: 'refresh_telemetry',
        locale: payload.locale,
        notifyClient: false,
        timeoutMs: 10_000,
      }).finally(() => {
        telemetryRefreshInFlight = false;
      });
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

  // Initial attach + delayed startup grants sync + light polling loop
  void discoverAndAttachTargets().then(() => pushStateToAllTargets(true));

  const startupGrantsTimer = setTimeout(() => {
    if (!stopped) {
      void refreshGrantsListIfEligible(buildFullPayload(), true);
    }
  }, 2000);
  startupGrantsTimer.unref?.();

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
    getAttachedTargetCount: () => targets.size,
    getStatus: () => ({
      hudAttached: targets.size > 0,
      activeTargets: targets.size,
      devToolsPort: lastDevToolsPort,
    }),
    triggerManualRefresh,
    toggleReminder,
    pushNow: () => void pushStateToAllTargets(true),
    stop: () => {
      stopped = true;
      clearTimeout(startupGrantsTimer);
      clearInterval(discoverTimer);
      clearInterval(pushTimer);
      if (activeWin32PopupAbort) {
        try { activeWin32PopupAbort.abort(); } catch {}
      }
      for (const client of targets.values()) {
        client.close();
      }
      targets.clear();
      notifyAttachmentIfChanged();
      lock.release();
    },
  };
}
