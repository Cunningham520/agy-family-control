import { showViews } from './views.mjs';
import {
  cmdEnroll,
  findForbiddenSecretArgvFlag,
  promptHiddenTty,
  readStdinBounded,
} from './enroll.mjs';
import {
  inspectCliAutostartOauthStatusSync,
  inspectIsolatedHostPluginLinks,
} from '../../core/src/index.ts';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants as fsConstants, existsSync, fstatSync, lstatSync, openSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CLI_VERSION,
  getUserHome,
  loadHostsStore,
  parseJoinPackageUri,
  readJsonSafe,
  resolveAuditLogPath,
  resolveLegacyPluginDataDirs,
  resolveOpenBrowserCommand,
  resolvePluginInstallDir,
  resolveStateDir,
  saveHostsStore,
  validateSafeHttpUrl,
  writeJsonAtomic,
} from './state.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT_GUESS = resolve(__dirname, '..', '..', '..');

function parseFlags(argv) {
  const positionals = [];
  const flags = Object.create(null);
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('-') && !['json', 'dry-run', 'force', 'strict', 'print', 'exec', 'from-release', 'uninstall', 'purge-data', 'allow-localhost-http', 'enroll', 'stdin', 'stdin-json'].includes(key)) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (token.startsWith('-') && token.length === 2) {
      flags[token.slice(1)] = true;
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function classifyTierLabel(remainingPct, locked = false) {
  if (locked || remainingPct <= 0) return 'L6 Locked';
  const used = Math.max(0, 100 - remainingPct);
  if (used >= 95) return 'L5 Critical';
  if (used >= 85) return 'L4 Warning';
  if (used >= 70) return 'L3 Notice';
  if (used >= 50) return 'L2 Normal';
  return 'L1 Plenty';
}

function formatResetEta(resetAtMs, nowMs = Date.now()) {
  if (typeof resetAtMs !== 'number' || !Number.isFinite(resetAtMs) || resetAtMs <= 0) return 'untouched';
  const diffMin = Math.round((resetAtMs - nowMs) / 60_000);
  if (diffMin <= 0) return 'likely reset';
  if (diffMin < 60) return `in ${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  if (h < 24) return `in ${h}h ${m}m`;
  return `in ${Math.floor(h / 24)}d ${h % 24}h`;
}

function formatNodeMinCheck(nodeVerStr = process.versions.node) {
  const parts = String(nodeVerStr || '').split('.').map((n) => Number.parseInt(n, 10));
  const ok = parts[0] > 22 || (parts[0] === 22 && parts[1] >= 5);
  return { ok, version: nodeVerStr };
}

export function sidecarAlive(hb, nowMs = Date.now()) {
  if (!Number.isSafeInteger(hb?.heartbeatMs) || hb.heartbeatMs <= 0 || hb.heartbeatMs > nowMs + 5000) return false;
  if (!Number.isSafeInteger(hb.pid) || hb.pid <= 0) return nowMs - hb.heartbeatMs <= 90000;
  try { process.kill(hb.pid, 0); return true; } catch (err) { return err?.code === 'EPERM' || nowMs - hb.heartbeatMs <= 90000; }
}

export function cmdStatus(ctx, argv) {
  const { flags } = parseFlags(argv);
  const stateDir = resolveStateDir({
    dataDir: typeof flags['data-dir'] === 'string' ? flags['data-dir'] : '',
    env: ctx.env,
    platform: ctx.platform,
  });
  const config = readJsonSafe(join(stateDir, 'config.json'));
  const snapshot = readJsonSafe(join(stateDir, 'quota-state.json'));
  const sidecarHb = readJsonSafe(join(stateDir, 'sidecar-heartbeat.json'));
  const hostsStore = loadHostsStore(stateDir);
  const activeHost = hostsStore.hosts.find((h) => h.id === hostsStore.activeId) || null;

  const enrolled = Boolean(config?.familyId && config?.hubApiBaseUrl);
  const mode = snapshot?.personalBypass
    ? 'personal_bypass'
    : typeof snapshot?.mode === 'string'
      ? snapshot.mode
      : enrolled
        ? 'signed_out'
        : 'local_only';

  const rawBuckets = Array.isArray(snapshot?.buckets) ? snapshot.buckets : [];
  const buckets = rawBuckets
    .filter((b) => b && typeof b.bucketId === 'string' && !b.bucketId.toLowerCase().includes('flow'))
    .map((b) => {
      const remPct =
        typeof b.remainingPpm === 'number'
          ? Math.max(0, Math.min(100, Math.round(b.remainingPpm / 10_000)))
          : typeof b.remainingPercent === 'number'
            ? Math.max(0, Math.min(100, Math.round(b.remainingPercent)))
            : null;
      return {
        bucketId: b.bucketId,
        remainingPercent: remPct,
        tier: remPct !== null ? classifyTierLabel(remPct, Boolean(snapshot?.zeroCreditBurnLocked)) : 'standby',
        resetAtMs: typeof b.resetAtMs === 'number' ? b.resetAtMs : null,
      };
    });

  const nowMs = Date.now();
  const peerLeaseCount = Array.isArray(snapshot?.peerActiveLeases)
    ? snapshot.peerActiveLeases.filter((l) => l && !l.isOwnOtherDevice && (typeof l.expiresAtMs !== 'number' || l.expiresAtMs > nowMs)).length
    : 0;
  const sidecarFresh =
    sidecarAlive(sidecarHb, nowMs);

  const payload = {
    version: CLI_VERSION,
    stateDir,
    enrolled,
    mode,
    pendingSwitch: Boolean(snapshot?.pendingSwitch),
    quotaUpdatedAtMs: snapshot?.quotaUpdatedAtMs || null,
    quotaSource: snapshot?.quotaSource || null,
    quotaError: snapshot?.quotaError || null,
    identityError: snapshot?.identityError || null,
    hubApiBaseUrl: config?.hubApiBaseUrl || null,
    dashboardBaseUrl: config?.dashboardBaseUrl || activeHost?.dashboardUrl || null,
    activeHost: activeHost ? { id: activeHost.id, label: activeHost.label, dashboardUrl: activeHost.dashboardUrl } : null,
    zeroCreditBurnEnabled: config?.zeroCreditBurnEnabled !== false,
    zeroCreditBurnLocked: Boolean(snapshot?.zeroCreditBurnLocked),
    peerLeaseCount,
    sidecarOnline: sidecarFresh,
    hudAttached: Boolean(sidecarFresh && sidecarHb?.hudAttached),
    buckets,
    updatedAtMs: (snapshot?.quotaUpdatedAtMs ?? snapshot?.updatedAtMs) || null,
  };

  if (flags.json) {
    ctx.writeOut(`${JSON.stringify(payload, null, 2)}\n`);
    return 0;
  }

  ctx.writeOut(`agy-family-control v${CLI_VERSION} · Status\n`);
  ctx.writeOut(`  State Dir : ${stateDir}\n`);
  ctx.writeOut(`  Mode      : ${payload.pendingSwitch ? 'identity_pending' : mode}${enrolled ? ' (enrolled)' : ' [Local-Only Offline Mode]'}\n`);
  if (payload.hubApiBaseUrl) ctx.writeOut(`  Hub API   : ${payload.hubApiBaseUrl}\n`);
  if (payload.dashboardBaseUrl) ctx.writeOut(`  Dashboard : ${payload.dashboardBaseUrl}\n`);
  ctx.writeOut(`  Hard-Lock : ${payload.zeroCreditBurnLocked ? 'ACTIVE (Locked)' : payload.zeroCreditBurnEnabled ? 'Armed' : 'Disabled'}\n`);
  ctx.writeOut(`  Sidecar   : ${sidecarFresh ? `Online (HUD attached: ${payload.hudAttached ? 'yes' : 'no'})` : 'Offline / Standby'}\n`);
  ctx.writeOut(`  Leases    : ${peerLeaseCount} active peer heavy lease(s)\n`);
  if (buckets.length === 0) {
    ctx.writeOut('  Buckets   : Standby (no local quota snapshot yet)\n');
  } else {
    ctx.writeOut('  Buckets   :\n');
    for (const b of buckets) {
      ctx.writeOut(`    - ${b.bucketId.padEnd(14)} ${String(b.remainingPercent ?? '--').padStart(3)}% left  [${b.tier}]  (${formatResetEta(b.resetAtMs, nowMs)})\n`);
    }
  }
  if (!enrolled) {
    ctx.writeOut('\n  Tip: Local guardrails work offline. To connect a Family Hub, run:\n');
    ctx.writeOut('       agy-family-control join "agy-join://v1/..."\n');
    ctx.writeOut('       or open MCP App "Family Quota Control" -> "Sync & Safety" (绑定与安全) tab.\n');
  }
  return 0;
}

export async function cmdDoctor(ctx, argv) {
  const { flags } = parseFlags(argv);
  const stateDir = resolveStateDir({
    dataDir: typeof flags['data-dir'] === 'string' ? flags['data-dir'] : '',
    env: ctx.env,
    platform: ctx.platform,
  });
  const pluginDir = resolvePluginInstallDir({
    targetDir: typeof flags.target === 'string' ? flags.target : '',
    env: ctx.env,
  });
  const nowMs = Date.now();
  const checks = [];

  // 1. Node version
  const nodeCheck = formatNodeMinCheck(process.versions.node);
  checks.push({
    id: 'node_version',
    status: nodeCheck.ok ? 'ok' : 'error',
    detail: `Node.js v${nodeCheck.version} (requires >=22.5.0)`,
  });

  // 2. Plugin install & integrity-manifest.json verification
  const manifestPath = join(pluginDir, 'integrity-manifest.json');
  const pluginJsonPath = join(pluginDir, 'plugin.json');
  if (!existsSync(pluginJsonPath)) {
    checks.push({
      id: 'plugin_install',
      status: 'warn',
      detail: `Plugin not installed at ${pluginDir} (run 'agy-family-control install')`,
    });
  } else if (!existsSync(manifestPath)) {
    checks.push({
      id: 'plugin_integrity',
      status: 'warn',
      detail: 'integrity-manifest.json missing in installed plugin directory',
    });
  } else {
    const manifest = readJsonSafe(manifestPath);
    const entries = Object.entries(manifest?.files || {});
    let badCount = 0;
    for (const [rel, expectedSha] of entries) {
      const abs = join(pluginDir, ...rel.split('/'));
      if (!existsSync(abs)) {
        badCount++;
        continue;
      }
      const actualSha = createHash('sha256').update(readFileSync(abs)).digest('hex');
      if (actualSha !== expectedSha) badCount++;
    }
    checks.push({
      id: 'plugin_integrity',
      status: badCount === 0 && entries.length > 0 ? 'ok' : 'error',
      detail:
        badCount === 0
          ? `Verified ${entries.length}/${entries.length} manifest SHA-256 hashes (v${manifest?.version || 'unknown'})`
          : `${badCount} file(s) missing or modified vs integrity-manifest.json`,
    });
  }

  // 3. State dir & split-brain check
  const config = readJsonSafe(join(stateDir, 'config.json'));
  const snapshot = readJsonSafe(join(stateDir, 'quota-state.json'));
  checks.push({
    id: 'state_dir',
    status: existsSync(stateDir) ? 'ok' : 'warn',
    detail: existsSync(stateDir)
      ? `Active state dir present (${config ? 'config.json OK' : 'config.json pending'}, ${snapshot ? 'quota-state.json OK' : 'no snapshot yet'})`
      : `State directory not initialized yet: ${stateDir}`,
  });

  const legacyDirs = resolveLegacyPluginDataDirs(ctx.env);
  const distinctDeviceIds = new Set();
  if (typeof config?.deviceId === 'string' && config.deviceId) distinctDeviceIds.add(config.deviceId);
  for (const ldir of legacyDirs) {
    if (resolve(ldir).toLowerCase() === resolve(stateDir).toLowerCase()) continue;
    const lcfg = readJsonSafe(join(ldir, 'config.json'));
    if (typeof lcfg?.deviceId === 'string' && lcfg.deviceId) distinctDeviceIds.add(lcfg.deviceId);
  }
  if (distinctDeviceIds.size > 1) {
    checks.push({
      id: 'split_brain_state',
      status: 'warn',
      detail: `Detected ${distinctDeviceIds.size} distinct deviceId configs across legacy surface dirs; unify under ${stateDir}`,
    });
  }

  // 4. Enrollment status
  const enrolled = Boolean(config?.familyId && config?.hubApiBaseUrl);
  checks.push({
    id: 'hub_enrollment',
    status: enrolled ? 'ok' : 'warn',
    detail: enrolled
      ? `Enrolled in hub ${config.hubApiBaseUrl}`
      : 'Local-only offline mode (unenrolled). Run `agy-family-control join <agy-join://v1/...>` or use MCP App "Sync & Safety" tab.',
  });

  // 5. Heartbeats
  const hookHb = readJsonSafe(join(stateDir, 'hook-heartbeat.json'));
  const hookAt = typeof hookHb?.lastTriggeredAtMs === 'number' ? hookHb.lastTriggeredAtMs : typeof hookHb?.lastHookAtMs === 'number' ? hookHb.lastHookAtMs : typeof hookHb?.updatedAtMs === 'number' ? hookHb.updatedAtMs : 0;
  checks.push({
    id: 'hook_heartbeat',
    status: hookAt > 0 ? 'ok' : 'warn',
    detail: hookAt > 0 ? `Last hook event ${Math.round((nowMs - hookAt) / 1000)}s ago` : 'No hook-heartbeat.json recorded yet',
  });

  const sidecarHb = readJsonSafe(join(stateDir, 'sidecar-heartbeat.json'));
  const sidecarFresh = sidecarAlive(sidecarHb, nowMs);
  checks.push({
    id: 'sidecar_liveness',
    status: sidecarFresh ? 'ok' : 'warn',
    detail: sidecarFresh
      ? `Sidecar alive (v${sidecarHb.version || '?'}, HUD attached: ${Boolean(sidecarHb.hudAttached)})`
      : 'Sidecar not currently active (normal if Antigravity Desktop is closed)',
  });

  // 6. Local Antigravity Language Server daemon discovery (Desktop/IDE/Remote hub_*.json + CLI/ACP cli-server.json)
  const homeDir = getUserHome(ctx.env);
  const defaultGeminiDir = resolve(join(homeDir, '.gemini'));
  const configuredGeminiRaw = typeof ctx.env?.GEMINI_HOME === 'string'
    ? ctx.env.GEMINI_HOME.trim().replace(/^~(?=$|[\\/])/, () => homeDir)
    : '';
  const configuredGeminiDir = configuredGeminiRaw && isAbsolute(configuredGeminiRaw)
    ? resolve(configuredGeminiRaw)
    : '';
  const hubDaemonDirs = [];
  const cliDaemonDirs = [];
  const seenDaemonDirs = new Set();
  const pushDaemonDir = (list, dirPath) => {
    const resolved = resolve(dirPath);
    const key = `${list === cliDaemonDirs ? 'cli' : 'hub'}:${ctx.platform === 'win32' ? resolved.toLowerCase() : resolved}`;
    if (!seenDaemonDirs.has(key)) {
      seenDaemonDirs.add(key);
      list.push(resolved);
    }
  };
  if (configuredGeminiDir) {
    const baseLower = basename(configuredGeminiDir).toLowerCase();
    if (baseLower === 'antigravity-cli' || baseLower === 'antigravity-acp') {
      pushDaemonDir(cliDaemonDirs, join(configuredGeminiDir, 'daemon'));
    } else {
      pushDaemonDir(hubDaemonDirs, join(configuredGeminiDir, 'antigravity', 'daemon'));
      pushDaemonDir(cliDaemonDirs, join(configuredGeminiDir, 'antigravity-cli', 'daemon'));
      pushDaemonDir(cliDaemonDirs, join(configuredGeminiDir, 'antigravity-acp', 'daemon'));
    }
  }
  for (const s of ['antigravity', 'antigravity-ide', 'antigravity-remote']) {
    pushDaemonDir(hubDaemonDirs, join(defaultGeminiDir, s, 'daemon'));
  }
  for (const s of ['antigravity-cli', 'antigravity-acp']) {
    pushDaemonDir(cliDaemonDirs, join(defaultGeminiDir, s, 'daemon'));
  }

  const ports = new Set();
  const inspectDescriptorFile = (fullPath, portKeys) => {
    try {
      const st = lstatSync(fullPath, { throwIfNoEntry: false });
      if (!st || !st.isFile() || st.isSymbolicLink()) return;
      const descriptor = readJsonSafe(fullPath);
      if (!Number.isSafeInteger(descriptor?.pid) || descriptor.pid <= 0) return;
      try { process.kill(descriptor.pid, 0); } catch (e) { if (e.code !== 'EPERM') return; }
      for (const key of portKeys) {
        const port = Number(descriptor[key]);
        if (Number.isInteger(port) && port > 0 && port <= 65535) {
          ports.add(port);
          break;
        }
      }
    } catch { /* ignore unreadable descriptor */ }
  };
  for (const daemonDir of hubDaemonDirs) {
    if (ports.size >= 12 || !existsSync(daemonDir)) continue;
    try {
      const latest = readdirSync(daemonDir).filter(name => /^hub_\d+\.json$/i.test(name))
        .map(name => ({ name, mtime: lstatSync(join(daemonDir, name)).mtimeMs })).sort((a, b) => b.mtime - a.mtime);
      for (const { name } of latest) {
        inspectDescriptorFile(join(daemonDir, name), ['httpPort']);
        if (ports.size >= 12) break;
      }
    } catch { /* Report unavailable below */ }
  }
  for (const daemonDir of cliDaemonDirs) {
    if (ports.size >= 12 || !existsSync(daemonDir)) continue;
    inspectDescriptorFile(join(daemonDir, 'cli-server.json'), ['port', 'httpPort']);
  }
  const checksByPort = await Promise.all([...ports].map(async port => {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/healthz`, {redirect:'error',signal:AbortSignal.timeout(750)});
      await res.body?.cancel();
      return res.ok;
    } catch { return false; }
  }));
  const liveDaemons = checksByPort.filter(Boolean).length;
  checks.push({id:'local_ls_discovery',status:liveDaemons ? 'ok':'warn',
    detail:`${liveDaemons} healthy Language Server endpoint(s), ${ports.size} distinct descriptor port(s)`});

  // 6b. T3 Code isolated provider slot plugin links & headless CLI OAuth auto-bridge status
  const t3LinkReport = inspectIsolatedHostPluginLinks({
    pluginRootDir: pluginDir,
    env: ctx.env,
    platform: ctx.platform,
    userHomeDir: homeDir,
  });
  if (t3LinkReport.scannedSlots > 0) {
    const unlinkedCount = t3LinkReport.missing.length + t3LinkReport.wrongTarget.length;
    checks.push({
      id: 't3_slot_links',
      status: unlinkedCount === 0 ? 'ok' : 'warn',
      detail:
        unlinkedCount === 0
          ? `All ${t3LinkReport.scannedSlots}/${t3LinkReport.scannedSlots} T3 Code slot(s) linked to ${pluginDir}`
          : `${unlinkedCount} of ${t3LinkReport.scannedSlots} T3 Code slot(s) missing or mislinked (re-run installer or 'agy-family-control enroll' to auto-link)`,
    });
  } else {
    checks.push({
      id: 't3_slot_links',
      status: 'ok',
      detail: 'No T3 Code isolated provider slots detected',
    });
  }

  const cliOauthStatus = inspectCliAutostartOauthStatusSync({
    env: ctx.env,
    platform: ctx.platform,
    userHomeDir: homeDir,
  });
  if (!cliOauthStatus.hasSharedCliToken && cliOauthStatus.t3SlotTokenCount > 0) {
    if (!cliOauthStatus.ambiguousT3Slots && cliOauthStatus.autostartTarget?.kind === 't3_slot') {
      checks.push({
        id: 'cli_oauth_shared',
        status: 'ok',
        detail:
          cliOauthStatus.t3SlotTokenCount === 1
            ? 'Single T3 Code OAuth slot detected (single-slot auto-bridge ready): headless `agy server` auto-start works without separate `~/.gemini/antigravity-cli` login.'
            : `Explicit T3 Code OAuth slot selected via env (${cliOauthStatus.t3SlotTokenCount} slot(s) present): headless \`agy server\` auto-bridge ready.`,
      });
    } else {
      checks.push({
        id: 'cli_oauth_shared',
        status: 'warn',
        detail: `OAuth tokens found in ${cliOauthStatus.t3SlotTokenCount} isolated T3 Code slots without shared ~/.gemini/antigravity-cli login (ambiguous). Run \`agy login\` once or set GEMINI_HOME to enable headless \`agy server\` auto-start and quota sync.`,
      });
    }
  }

  const hudDetails = new Map([
    ['host_not_exposed', 'Host has no available composer endpoint'],
    ['host_unreachable', 'Composer endpoint is not responding'],
    ['no_eligible_workbench', 'Host responded without an eligible workbench. The sidebar remains available.'],
    ['bridge_failed', 'Composer bridge could not start. The sidebar remains available.'],
    ['disconnected', 'Workbench closed. Reopen the workspace and refresh.'],
  ]);
  checks.push({
    id: 'composer_hud', status: sidecarFresh && sidecarHb.hudAttached ? 'ok' : 'warn',
    detail: !sidecarFresh ? 'Sidecar offline' : sidecarHb.hudAttached ? 'Composer connected'
      : hudDetails.get(sidecarHb.hudReason) || 'Composer detached. The sidebar remains available.',
  });

  // 7. Outbound privacy audit log
  const auditPath = resolveAuditLogPath(ctx.env, ctx.platform);
  const auditExists = existsSync(auditPath);
  let auditByteSize = 0;
  if (auditExists) {
    let auditFd;
    try {
      auditFd = openSync(auditPath, fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0));
      auditByteSize = fstatSync(auditFd).size;
    } catch {
      try { auditByteSize = statSync(auditPath).size; } catch { auditByteSize = 0; }
    } finally {
      if (auditFd !== undefined) {
        try { closeSync(auditFd); } catch { /* ignore */ }
      }
    }
  }
  checks.push({
    id: 'outbound_audit_log',
    status: 'ok',
    detail: auditExists
      ? `Audit log present (${auditByteSize} bytes)`
      : 'Zero outbound traffic recorded yet (audit log not created)',
  });

  const hasError = checks.some((c) => c.status === 'error');
  const hasWarn = checks.some((c) => c.status === 'warn');
  const overallStatus = hasError ? 'error' : hasWarn ? 'warn' : 'ok';

  const report = {
    version: CLI_VERSION,
    platform: ctx.platform,
    overallStatus,
    stateDir,
    pluginDir,
    checks,
    generatedAtIso: new Date().toISOString(),
  };

  if (flags.json) {
    ctx.writeOut(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    ctx.writeOut(`agy-family-control v${CLI_VERSION} · Health Doctor [${overallStatus.toUpperCase()}]\n`);
    for (const c of checks) {
      const badge = c.status === 'ok' ? '[OK]  ' : c.status === 'warn' ? '[WARN]' : '[ERR] ';
      ctx.writeOut(`  ${badge} ${c.id}: ${c.detail}\n`);
    }
  }

  if (hasError || (flags.strict && hasWarn)) return 1;
  return 0;
}

export { cmdEnroll };

export function cmdJoin(ctx, argv) {
  const forbiddenFlag = findForbiddenSecretArgvFlag(argv);
  if (forbiddenFlag) {
    ctx.writeErr(
      `[security] Refusing secret flag '--${forbiddenFlag}' on CLI argv: Family Passkeys and enrollment secrets must NEVER be passed as command-line arguments. Use 'agy-family-control enroll' with interactive hidden prompt or --stdin / --stdin-json.\n`
    );
    return 1;
  }
  const { positionals, flags } = parseFlags(argv);
  if (flags.enroll) {
    return cmdEnroll(ctx, argv);
  }
  const rawUri = positionals[0] || '';
  if (!rawUri) {
    ctx.writeErr('Usage: agy-family-control join <agy-join://v1/...> [--label <name>] [--dry-run] [--json]\n');
    return 1;
  }

  let decoded;
  try {
    decoded = parseJoinPackageUri(rawUri, {
      allowLocalhostHttp: Boolean(flags['allow-localhost-http']),
    });
  } catch (err) {
    ctx.writeErr(`[join] Invalid join package: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }

  const stateDir = resolveStateDir({
    dataDir: typeof flags['data-dir'] === 'string' ? flags['data-dir'] : '',
    env: ctx.env,
    platform: ctx.platform,
  });
  const label =
    (typeof flags.label === 'string' && flags.label.trim().slice(0, 40)) ||
    new URL(decoded.endpointUrl).hostname;
  const hostId = decoded.familyId.slice(0, 8).toLowerCase();

  if (!flags['dry-run']) {
    const pendingPath = join(stateDir, 'pending-join.json');
    // Strictly NEVER store Family Passkey on disk or accept it on CLI argv!
    writeJsonAtomic(pendingPath, {
      version: 1,
      joinUri: decoded.joinUri,
      endpointUrl: decoded.endpointUrl,
      familyId: decoded.familyId,
      ...(decoded.dashboardUrl ? { dashboardUrl: decoded.dashboardUrl } : {}),
      stagedAtIso: new Date().toISOString(),
    });

    const store = loadHostsStore(stateDir);
    const existingIdx = store.hosts.findIndex((h) => h.familyId === decoded.familyId || h.id === hostId);
    const entry = {
      id: hostId,
      label,
      apiUrl: decoded.endpointUrl,
      dashboardUrl: decoded.dashboardUrl || decoded.endpointUrl,
      familyId: decoded.familyId,
      addedAtIso: new Date().toISOString(),
    };
    if (existingIdx >= 0) store.hosts[existingIdx] = { ...store.hosts[existingIdx], ...entry };
    else store.hosts.push(entry);
    store.activeId = entry.id;
    saveHostsStore(stateDir, store);
  }

  const result = {
    ok: true,
    dryRun: Boolean(flags['dry-run']),
    hostId,
    label,
    endpointUrl: decoded.endpointUrl,
    dashboardUrl: decoded.dashboardUrl || decoded.endpointUrl,
    familyId: decoded.familyId,
    stateDir,
    passkeyRequiredOutOfBand: true,
  };

  if (flags.json) {
    ctx.writeOut(`${JSON.stringify(result, null, 2)}\n`);
    return 0;
  }

  ctx.writeOut(
    `${flags['dry-run'] ? '[DryRun] Validated' : '[Join] Staged'} join package for hub '${label}'\n` +
      `  Endpoint  : ${decoded.endpointUrl}\n` +
      `  Dashboard : ${result.dashboardUrl}\n` +
      `  Family ID : ${decoded.familyId}\n` +
      `  Security  : Zero-Knowledge — Family Passkey is NEVER stored in the URI or CLI history.\n` +
      `\nNext step to complete device enrollment:\n` +
      `  Open Antigravity -> MCP App "Family Quota Control" (家庭配额控制) -> "Sync & Safety" (绑定与安全) tab,\n` +
      `  paste the join string + your out-of-band Family Passkey, and click Enroll.\n`
  );
  return 0;
}

export function cmdHost(ctx, argv) {
  const { positionals, flags } = parseFlags(argv);
  const sub = (positionals[0] || 'ls').toLowerCase();
  const stateDir = resolveStateDir({
    dataDir: typeof flags['data-dir'] === 'string' ? flags['data-dir'] : '',
    env: ctx.env,
    platform: ctx.platform,
  });
  const store = loadHostsStore(stateDir);

  if (sub === 'overview') return showViews(ctx,store,positionals.slice(1),flags.json);
  if (sub === 'ls' || sub === 'list') {
    if (flags.json) {
      ctx.writeOut(`${JSON.stringify({ activeId: store.activeId, hosts: store.hosts }, null, 2)}\n`);
      return 0;
    }
    if (store.hosts.length === 0) {
      ctx.writeOut('No saved Family Hub profiles yet. Add one with `agy-family-control join <agy-join://v1/...>` or `agy-family-control host add <label> --api <url>`.\n');
      return 0;
    }
    ctx.writeOut('Configured Family Hub Profiles:\n');
    for (const h of store.hosts) {
      const mark = h.id === store.activeId ? '*' : ' ';
      ctx.writeOut(`  ${mark} ${h.id}  ${h.label}  api=${h.apiUrl}  dashboard=${h.dashboardUrl || h.apiUrl}\n`);
    }
    return 0;
  }

  if (sub === 'add') {
    const label = (positionals[1] || '').trim();
    const rawApi = typeof flags.api === 'string' ? flags.api : '';
    if (!label || !rawApi) {
      ctx.writeErr('Usage: agy-family-control host add <label> --api <https://...> [--dashboard <https://...>] [--family-id <uuid>]\n');
      return 1;
    }
    let apiUrl;
    let dashboardUrl;
    try {
      const opts = { allowLocalhostHttp: Boolean(flags['allow-localhost-http']) };
      apiUrl = validateSafeHttpUrl(rawApi, 'api', opts);
      dashboardUrl = typeof flags.dashboard === 'string' ? validateSafeHttpUrl(flags.dashboard, 'dashboard', opts) : apiUrl;
    } catch (err) {
      ctx.writeErr(`[host add] ${err instanceof Error ? err.message : String(err)}\n`);
      return 1;
    }
    const id = createHash('sha256').update(`${label}:${apiUrl}`).digest('hex').slice(0, 8);
    const entry = {
      id,
      label: label.slice(0, 40),
      apiUrl,
      dashboardUrl,
      familyId: typeof flags['family-id'] === 'string' ? flags['family-id'].trim() : null,
      addedAtIso: new Date().toISOString(),
    };
    const idx = store.hosts.findIndex((h) => h.id === id || h.label.toLowerCase() === label.toLowerCase());
    if (idx >= 0) store.hosts[idx] = entry;
    else store.hosts.push(entry);
    store.activeId = entry.id;
    saveHostsStore(stateDir, store);
    if (flags.json) ctx.writeOut(`${JSON.stringify({ ok: true, host: entry }, null, 2)}\n`);
    else ctx.writeOut(`[host] Added & selected '${entry.label}' (${entry.id}) -> ${entry.dashboardUrl}\n`);
    return 0;
  }

  if (sub === 'use') {
    const selector = (positionals[1] || '').trim().toLowerCase();
    if (!selector) {
      ctx.writeErr('Usage: agy-family-control host use <id|label>\n');
      return 1;
    }
    const match = store.hosts.find(
      (h) => h.id.toLowerCase() === selector || h.label.toLowerCase() === selector
    );
    if (!match) {
      ctx.writeErr(`[host use] Host '${positionals[1]}' not found. Run 'agy-family-control host ls'.\n`);
      return 1;
    }
    store.activeId = match.id;
    saveHostsStore(stateDir, store);
    if (flags.json) ctx.writeOut(`${JSON.stringify({ ok: true, activeId: match.id, host: match }, null, 2)}\n`);
    else ctx.writeOut(`[host] Selected dashboard (reporting binding unchanged) '${match.label}' (${match.id}) -> ${match.dashboardUrl || match.apiUrl}\n`);
    return 0;
  }

  if (sub === 'rm' || sub === 'remove') {
    const selector = (positionals[1] || '').trim().toLowerCase();
    if (!selector) {
      ctx.writeErr('Usage: agy-family-control host rm <id|label>\n');
      return 1;
    }
    const match = store.hosts.find(
      (h) => h.id.toLowerCase() === selector || h.label.toLowerCase() === selector
    );
    if (!match) {
      ctx.writeErr(`[host rm] Host '${positionals[1]}' not found.\n`);
      return 1;
    }
    store.hosts = store.hosts.filter((h) => h.id !== match.id);
    if (store.activeId === match.id) {
      store.activeId = store.hosts[0]?.id || null;
    }
    saveHostsStore(stateDir, store);
    if (flags.json) ctx.writeOut(`${JSON.stringify({ ok: true, removedId: match.id, activeId: store.activeId }, null, 2)}\n`);
    else ctx.writeOut(`[host] Removed '${match.label}' (${match.id}).\n`);
    return 0;
  }

  ctx.writeErr(`Unknown host subcommand '${sub}'. Expected: ls | add | use | rm\n`);
  return 1;
}

export function cmdOpen(ctx, argv) {
  const { positionals, flags } = parseFlags(argv);
  const stateDir = resolveStateDir({
    dataDir: typeof flags['data-dir'] === 'string' ? flags['data-dir'] : '',
    env: ctx.env,
    platform: ctx.platform,
  });
  const store = loadHostsStore(stateDir);
  const config = readJsonSafe(join(stateDir, 'config.json'));

  let targetUrl = '';
  const selector = (positionals[0] || '').trim().toLowerCase();
  if (selector) {
    const matched = store.hosts.find(
      (h) => h.id.toLowerCase() === selector || h.label.toLowerCase() === selector
    );
    if (!matched) {
      ctx.writeErr(`[open] Host '${positionals[0]}' not found.\n`);
      return 1;
    }
    targetUrl = matched.dashboardUrl || matched.apiUrl;
  } else {
    const active = store.hosts.find((h) => h.id === store.activeId) || store.hosts[0];
    targetUrl = active?.dashboardUrl || config?.dashboardBaseUrl || '';
  }

  if (!targetUrl) {
    ctx.writeErr('[open] No dashboard URL configured. Run `agy-family-control join <agy-join://v1/...>` or `host add` first.\n');
    return 1;
  }

  let safeUrl;
  try {
    safeUrl = validateSafeHttpUrl(targetUrl, 'dashboardUrl', { allowLocalhostHttp: true });
  } catch (err) {
    ctx.writeErr(`[open] Refusing unsafe URL: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }

  const launcher = resolveOpenBrowserCommand(safeUrl, ctx.platform, ctx.env);
  if (flags['dry-run'] || flags.print) {
    if (flags.json) {
      ctx.writeOut(`${JSON.stringify({ ok: true, url: safeUrl, command: launcher.command, args: launcher.args, opened: false }, null, 2)}\n`);
    } else {
      ctx.writeOut(`${safeUrl}\n`);
    }
    return 0;
  }

  const res = ctx.spawn(launcher.command, launcher.args, {
    stdio: 'ignore',
    shell: false,
    windowsHide: true,
  });
  if (res.error) {
    ctx.writeErr(`[open] Could not launch browser automatically (${res.error.message}). Open manually: ${safeUrl}\n`);
    return 1;
  }
  if (flags.json) {
    ctx.writeOut(`${JSON.stringify({ ok: true, url: safeUrl, opened: true }, null, 2)}\n`);
  } else {
    ctx.writeOut(`[open] Opened ${safeUrl}\n`);
  }
  return 0;
}

export function cmdDeploy(ctx, argv) {
  const { flags } = parseFlags(argv);
  const target = String(flags.target || 'cloudflare').trim().toLowerCase();
  const repoRoot = existsSync(join(ctx.cwd, 'packages', 'cf-hub'))
    ? ctx.cwd
    : existsSync(join(REPO_ROOT_GUESS, 'packages', 'cf-hub'))
      ? REPO_ROOT_GUESS
      : ctx.cwd;

  if (target === 'cloudflare' || target === 'cf') {
    const psWizard = join(repoRoot, 'scripts', 'setup-cloudflare.ps1');
    const cfHubDir = join(repoRoot, 'packages', 'cf-hub');
    const plan = {
      target: 'cloudflare',
      recommendedWindowsCommand: `powershell -ExecutionPolicy Bypass -File "${psWizard}"`,
      crossOsWranglerSteps: [
        'cd packages/cf-hub',
        'cp wrangler.jsonc.example wrangler.jsonc  # edit hostnames or enable optional workers.dev lightweight profile',
        'npx wrangler d1 create agy-family-control-db',
        'npx wrangler d1 migrations apply agy-family-control-db --remote',
        'npx wrangler deploy',
        'npx wrangler secret put SERVER_ACCESS_PEPPER',
        'npx wrangler secret put EPHEMERAL_RL_SECRET',
        'npx wrangler secret put DASHBOARD_ADMIN_TOKEN',
      ],
      postDeployEnroll: 'Open dashboard -> First-Run Bootstrap -> copy agy-join://v1/... -> run `agy-family-control join "<uri>"`',
    };

    if (flags.exec && !flags['dry-run']) {
      if (ctx.platform === 'win32' && existsSync(psWizard)) {
        const res = ctx.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psWizard], {
          cwd: repoRoot,
          stdio: 'inherit',
          shell: false,
        });
        return typeof res.status === 'number' ? res.status : 1;
      }
      const res = ctx.spawn('npx', ['wrangler', 'deploy'], {
        cwd: cfHubDir,
        stdio: 'inherit',
        shell: false,
      });
      return typeof res.status === 'number' ? res.status : 1;
    }

    if (flags.json) {
      ctx.writeOut(`${JSON.stringify({ ok: true, dryRun: Boolean(flags['dry-run']), ...plan }, null, 2)}\n`);
      return 0;
    }
    ctx.writeOut('agy-family-control · Deploy Self-Hosted Cloudflare Hub (Workers + D1 + FamilyHubDO)\n\n');
    ctx.writeOut(`  Windows interactive wizard:\n    ${plan.recommendedWindowsCommand}\n\n`);
    ctx.writeOut('  macOS / Linux Wrangler steps (supports dual-subdomain OR optional workers.dev mode):\n');
    for (const s of plan.crossOsWranglerSteps) ctx.writeOut(`    ${s}\n`);
    ctx.writeOut(`\n  Post-deploy enrollment:\n    ${plan.postDeployEnroll}\n`);
    ctx.writeOut('\n  Pass `--exec` to invoke deployment directly, or `--target docker` for Docker/Node 22 SQLite self-hosting.\n');
    return 0;
  }

  if (target === 'docker') {
    const composePath = join(repoRoot, 'docker-compose.yml');
    const plan = {
      target: 'docker',
      composeFilePresent: existsSync(composePath),
      commands: [
        'export DASHBOARD_ADMIN_TOKEN="$(node -e "console.log(require(\'node:crypto\').randomBytes(32).toString(\'base64url\'))")"',
        'docker compose up -d --build',
      ],
      defaultUrl: 'http://127.0.0.1:8787',
      note: 'Zero Cloudflare account required; persists SQLite WAL state in a mounted volume (packages/server-node).',
    };

    if (flags.exec && !flags['dry-run']) {
      const res = ctx.spawn('docker', ['compose', 'up', '-d', '--build'], {
        cwd: repoRoot,
        stdio: 'inherit',
        shell: false,
      });
      return typeof res.status === 'number' ? res.status : 1;
    }

    if (flags.json) {
      ctx.writeOut(`${JSON.stringify({ ok: true, dryRun: Boolean(flags['dry-run']), ...plan }, null, 2)}\n`);
      return 0;
    }
    ctx.writeOut('agy-family-control · Deploy Self-Hosted Docker / SQLite Hub\n\n');
    for (const c of plan.commands) ctx.writeOut(`    ${c}\n`);
    ctx.writeOut(`\n  Local URL : ${plan.defaultUrl}\n  Note      : ${plan.note}\n`);
    return 0;
  }

  if (target === 'node') {
    const plan = {
      target: 'node',
      commands: [
        'pnpm --filter @agy-family-control/server-node start',
      ],
      note: 'Standalone Node.js >= 22.5 built-in node:sqlite hub server (zero external database required).',
    };
    if (flags.json) {
      ctx.writeOut(`${JSON.stringify({ ok: true, dryRun: Boolean(flags['dry-run']), ...plan }, null, 2)}\n`);
      return 0;
    }
    ctx.writeOut('agy-family-control · Standalone Node 22 SQLite Hub\n\n');
    ctx.writeOut(`    ${plan.commands[0]}\n\n  ${plan.note}\n`);
    return 0;
  }

  ctx.writeErr(`[deploy] Unknown target '${target}'. Expected: cloudflare | docker | node\n`);
  return 1;
}

export function cmdInstall(ctx, argv) {
  const { flags } = parseFlags(argv);
  const isWin = ctx.platform === 'win32';
  const repoRoot = existsSync(join(ctx.cwd, 'plugin.json'))
    ? ctx.cwd
    : existsSync(join(REPO_ROOT_GUESS, 'plugin.json'))
      ? REPO_ROOT_GUESS
      : ctx.cwd;

  const targetDir = resolvePluginInstallDir({
    targetDir: typeof flags.target === 'string' ? flags.target : '',
    env: ctx.env,
  });
  const dataDir = resolveStateDir({
    dataDir: typeof flags['data-dir'] === 'string' ? flags['data-dir'] : '',
    env: ctx.env,
    platform: ctx.platform,
  });

  const isUninstall = Boolean(flags.uninstall);
  const fromRelease = Boolean(flags['from-release']);

  let command;
  let cmdArgs;
  if (isWin) {
    const scriptPath = isUninstall
      ? join(repoRoot, 'uninstall.ps1')
      : fromRelease
        ? join(repoRoot, 'scripts', 'install-from-release.ps1')
        : join(repoRoot, 'install.ps1');
    command = 'powershell.exe';
    cmdArgs = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-TargetDir', targetDir, '-DataDir', dataDir];
    if (!isUninstall && flags.force) cmdArgs.push('-Force');
    if (isUninstall && flags['purge-data']) cmdArgs.push('-PurgeData');
    if (flags['dry-run']) cmdArgs.push('-DryRun');
  } else {
    const scriptPath = join(repoRoot, 'scripts', 'install.sh');
    command = 'bash';
    cmdArgs = [scriptPath, '--target', targetDir, '--data-dir', dataDir];
    if (isUninstall) cmdArgs.push('--uninstall');
    if (fromRelease) cmdArgs.push('--from-release');
    if (flags.force) cmdArgs.push('--force');
    if (flags['purge-data']) cmdArgs.push('--purge-data');
    if (flags['dry-run']) cmdArgs.push('--dry-run');
  }

  if (flags['dry-run'] || !flags.exec) {
    const payload = {
      ok: true,
      platform: ctx.platform,
      dryRun: Boolean(flags['dry-run']),
      executed: false,
      command,
      args: cmdArgs,
      targetDir,
      dataDir,
    };
    if (flags.json) {
      ctx.writeOut(`${JSON.stringify(payload, null, 2)}\n`);
    } else {
      ctx.writeOut(`agy-family-control · ${isUninstall ? 'Uninstall' : 'Install'} Plan (${ctx.platform})\n`);
      ctx.writeOut(`  Target : ${targetDir}\n`);
      ctx.writeOut(`  State  : ${dataDir}\n`);
      ctx.writeOut(`  Run    : ${command} ${cmdArgs.map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ')}\n`);
      if (!flags['dry-run']) {
        ctx.writeOut('  Pass `--exec` to execute the installer immediately.\n');
      }
    }
    return 0;
  }

  const res = ctx.spawn(command, cmdArgs, {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: false,
  });
  return typeof res.status === 'number' ? res.status : 1;
}

export function createDefaultContext(overrides = {}) {
  return {
    env: overrides.env ?? process.env,
    platform: overrides.platform ?? process.platform,
    cwd: overrides.cwd ?? process.cwd(),
    writeOut: overrides.writeOut ?? ((s) => process.stdout.write(s)),
    writeErr: overrides.writeErr ?? ((s) => process.stderr.write(s)),
    spawn: overrides.spawn ?? spawnSync,
    isStdinTty: overrides.isStdinTty ?? Boolean(process.stdin?.isTTY),
    readStdin: overrides.readStdin ?? (() => readStdinBounded(process.stdin)),
    promptHidden:
      overrides.promptHidden ??
      ((promptText, opts) =>
        promptHiddenTty(promptText, {
          ...opts,
          writePrompt: overrides.writeErr ?? ((s) => process.stderr.write(s)),
        })),
    ...(overrides.fetchImpl ? { fetchImpl: overrides.fetchImpl } : {}),
    ...(overrides.vaultProvider ? { vaultProvider: overrides.vaultProvider } : {}),
  };
}
