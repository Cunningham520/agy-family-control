import { existsSync, unlinkSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';

import {
  decodeJoinPackage,
  FamilyControlRuntime,
  getDefaultVaultProvider,
  parseEnrollmentPasteInput,
  syncIsolatedHostPluginLinks,
} from '../../core/src/index.ts';

import {
  getUserHome,
  loadHostsStore,
  resolvePluginInstallDir,
  resolveStateDir,
  saveHostsStore,
} from './state.mjs';

const FORBIDDEN_SECRET_FLAGS = new Set([
  'passkey',
  'family-key',
  'family-passkey',
  'code',
]);

const MAX_STDIN_BYTES = 64 * 1024;
const TTY_MULTILINE_PASTE_BURST_MS = 60;

/**
 * Scans raw CLI `argv` for forbidden secret flags (`--passkey`, `--family-key`, `--family-passkey`, `--code`).
 * Returns the matched flag name (without leading `--`) if found, else `null`.
 */
export function findForbiddenSecretArgvFlag(argv) {
  if (!Array.isArray(argv)) return null;
  for (const token of argv) {
    if (token === '--') break;
    if (typeof token !== 'string' || !token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    const key = (eq === -1 ? token.slice(2) : token.slice(2, eq)).toLowerCase();
    if (FORBIDDEN_SECRET_FLAGS.has(key)) {
      return key;
    }
  }
  return null;
}

export function readStdinBounded(stream = process.stdin, maxBytes = MAX_STDIN_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      stream.removeListener('data', onData);
      stream.removeListener('end', onEnd);
      stream.removeListener('error', onError);
      if (err) reject(err);
      else resolve(val);
    };
    const onData = (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      totalBytes += buf.byteLength;
      if (totalBytes > maxBytes) {
        finish(new Error('Stdin input exceeds 64 KiB safety limit'));
        return;
      }
      chunks.push(buf);
    };
    const onEnd = () => finish(null, Buffer.concat(chunks).toString('utf8'));
    const onError = (err) => finish(err);
    stream.on('data', onData);
    stream.on('end', onEnd);
    stream.on('error', onError);
    stream.resume?.();
  });
}

/**
 * Interactive hidden-echo TTY prompt (supports single-line secret input AND multi-line clipboard paste
 * of the 1-Click Pairing Bundle `agy-join://v1/<b64>\n<familyPasskey>`).
 */
export function promptHiddenTty(promptText, { multiLineBundle = false, writePrompt = (s) => process.stderr.write(s) } = {}) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin || !stdin.isTTY) {
      reject(new Error('Interactive hidden prompt requires a TTY. Use --stdin or --stdin-json instead.'));
      return;
    }
    const wasRaw = Boolean(stdin.isRaw);
    let buffer = '';
    let settled = false;
    let burstTimer = null;

    const cleanup = () => {
      if (burstTimer) {
        clearTimeout(burstTimer);
        burstTimer = null;
      }
      stdin.removeListener('data', onData);
      stdin.removeListener('error', onError);
      try {
        if (typeof stdin.setRawMode === 'function') {
          stdin.setRawMode(wasRaw);
        }
      } catch {
        // Ignore raw mode restore error
      }
      stdin.pause();
    };

    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      cleanup();
      writePrompt('\n');
      if (err) reject(err);
      else resolve(val);
    };

    const onError = (err) => finish(err);

    const onData = (chunk) => {
      const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      if (burstTimer) {
        clearTimeout(burstTimer);
        burstTimer = null;
      }

      let sawNewline = false;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '\u0003') {
          finish(new Error('Enrollment cancelled by user'));
          return;
        }
        if (ch === '\u0004') {
          finish(null, buffer);
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          buffer = buffer.slice(0, -1);
          continue;
        }
        if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && text[i + 1] === '\n') {
            i++;
          }
          if (!multiLineBundle) {
            finish(null, buffer);
            return;
          }
          buffer += '\n';
          sawNewline = true;
          continue;
        }
        buffer += ch;
      }

      if (multiLineBundle) {
        const parsed = parseEnrollmentPasteInput(buffer);
        if (parsed.joinPackage && parsed.familyPasskey && parsed.deviceLabel) {
          finish(null, buffer);
          return;
        }
        if (parsed.joinPackage && parsed.familyPasskey) {
          // Briefly debounce to capture an optional 3rd `label: ...` line arriving in the next burst chunk
          burstTimer = setTimeout(() => {
            finish(null, buffer);
          }, TTY_MULTILINE_PASTE_BURST_MS);
          return;
        }
        if (sawNewline) {
          if (parsed.joinPackage) {
            burstTimer = setTimeout(() => {
              finish(null, buffer);
            }, TTY_MULTILINE_PASTE_BURST_MS);
          } else if (buffer.trim().length > 0) {
            finish(null, buffer);
          }
        }
      }
    };

    writePrompt(promptText);
    try {
      if (typeof stdin.setRawMode === 'function') {
        stdin.setRawMode(true);
      }
    } catch {
      // Proceed best-effort if setRawMode is unavailable
    }
    stdin.resume();
    stdin.on('data', onData);
    stdin.on('error', onError);
  });
}

function parseEnrollFlags(argv) {
  const positionals = [];
  const flags = Object.create(null);
  const boolFlags = new Set([
    'json',
    'dry-run',
    'stdin',
    'stdin-json',
    'enroll',
    'allow-localhost-http',
  ]);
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
        if (next && !next.startsWith('-') && !boolFlags.has(key)) {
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

/**
 * 1-step headless / interactive CLI enrollment command:
 *   `agy-family-control enroll [agy-join://v1/...] [--stdin | --stdin-json] [--label <name>] [--allow-localhost-http] [--data-dir <dir>] [--json]`
 * Also invoked by `agy-family-control join <agy-join://v1/...> --enroll`.
 */
export async function cmdEnroll(ctx, argv) {
  const forbiddenFlag = findForbiddenSecretArgvFlag(argv);
  if (forbiddenFlag) {
    ctx.writeErr(
      `[security] Refusing secret flag '--${forbiddenFlag}' on CLI argv: Family Passkeys and enrollment secrets must NEVER be passed as command-line arguments (exposes secrets in shell history and process lists). Use the interactive hidden prompt or pipe via --stdin / --stdin-json instead.\n`
    );
    return 1;
  }

  const { positionals, flags } = parseEnrollFlags(argv);
  const stateDir = resolveStateDir({
    dataDir: typeof flags['data-dir'] === 'string' ? flags['data-dir'] : '',
    env: ctx.env,
    platform: ctx.platform,
  });
  const pluginDir = resolvePluginInstallDir({
    targetDir: typeof flags.target === 'string' ? flags.target : '',
    env: ctx.env,
  });
  const homeDir = getUserHome(ctx.env);

  let rawJoinPackage = typeof positionals[0] === 'string' ? positionals[0].trim() : '';
  let rawPasskey = '';
  let stdinDeviceLabel = '';
  let pastedDeviceLabel = '';
  let allowLocalhostHttp = Boolean(flags['allow-localhost-http']);

  if (rawJoinPackage) {
    const posParsed = parseEnrollmentPasteInput(rawJoinPackage);
    if (posParsed.familyPasskey) {
      ctx.writeErr(
        '[security] Refusing passkey embedded in CLI argv positional argument. Pass only the agy-join://v1/... URI on argv and supply the Family Passkey via hidden prompt or --stdin / --stdin-json.\n'
      );
      return 1;
    }
    if (posParsed.joinPackage) {
      rawJoinPackage = posParsed.joinPackage;
    }
  }

  const useStdin = Boolean(flags.stdin || flags['stdin-json'] || !ctx.isStdinTty);
  if (useStdin) {
    let stdinRaw = '';
    try {
      stdinRaw = await ctx.readStdin();
    } catch (err) {
      ctx.writeErr(`[enroll] Failed reading stdin: ${err instanceof Error ? err.message : String(err)}\n`);
      return 1;
    }
    const trimmedStdin = stdinRaw.trim();
    if (flags['stdin-json'] || trimmedStdin.startsWith('{')) {
      let parsedObj;
      try {
        parsedObj = JSON.parse(trimmedStdin);
      } catch {
        ctx.writeErr('[enroll] Invalid JSON payload on stdin (expected {"joinPackage":"agy-join://v1/...","familyPasskey":"..."}).\n');
        return 1;
      }
      if (!parsedObj || typeof parsedObj !== 'object' || Array.isArray(parsedObj)) {
        ctx.writeErr('[enroll] Stdin JSON payload must be an object.\n');
        return 1;
      }
      if (typeof parsedObj.joinPackage === 'string' && parsedObj.joinPackage.trim()) {
        rawJoinPackage = parsedObj.joinPackage.trim();
      } else if (typeof parsedObj.joinUri === 'string' && parsedObj.joinUri.trim()) {
        rawJoinPackage = parsedObj.joinUri.trim();
      }
      if (typeof parsedObj.familyPasskey === 'string' && parsedObj.familyPasskey.trim()) {
        rawPasskey = parsedObj.familyPasskey.trim();
      }
      if (typeof parsedObj.deviceLabel === 'string' && parsedObj.deviceLabel.trim()) {
        stdinDeviceLabel = parsedObj.deviceLabel.trim();
      } else if (typeof parsedObj.label === 'string' && parsedObj.label.trim()) {
        stdinDeviceLabel = parsedObj.label.trim();
      }
      if (parsedObj.allowLocalhostHttp === true) {
        allowLocalhostHttp = true;
      }
    } else if (trimmedStdin) {
      const pasted = parseEnrollmentPasteInput(stdinRaw);
      if (pasted.joinPackage) {
        rawJoinPackage = pasted.joinPackage;
        if (pasted.familyPasskey) {
          rawPasskey = pasted.familyPasskey;
        }
        if (pasted.deviceLabel) {
          pastedDeviceLabel = pasted.deviceLabel;
        }
      } else if (rawJoinPackage) {
        rawPasskey = trimmedStdin;
      }
    }
  } else {
    try {
      if (!rawJoinPackage) {
        const bundleInput = await ctx.promptHidden(
          'Paste 1-Click Pairing Bundle (agy-join://v1/... + Family Passkey, hidden): ',
          { multiLineBundle: true },
        );
        const pasted = parseEnrollmentPasteInput(bundleInput);
        rawJoinPackage = pasted.joinPackage;
        if (pasted.familyPasskey) {
          rawPasskey = pasted.familyPasskey;
        }
        if (pasted.deviceLabel) {
          pastedDeviceLabel = pasted.deviceLabel;
        }
      }
      if (rawJoinPackage && !rawPasskey) {
        const promptedPasskey = await ctx.promptHidden('Family Passkey: ', {
          multiLineBundle: false,
        });
        rawPasskey = promptedPasskey.trim();
      }
    } catch (err) {
      ctx.writeErr(`[enroll] ${err instanceof Error ? err.message : String(err)}\n`);
      return 1;
    }
  }

  if (!rawJoinPackage) {
    ctx.writeErr(
      'Usage: agy-family-control enroll [agy-join://v1/...] [--stdin | --stdin-json] [--label <name>] [--allow-localhost-http] [--data-dir <dir>] [--json]\n'
    );
    return 1;
  }

  let decoded;
  try {
    decoded = decodeJoinPackage(rawJoinPackage, {
      allowLocalhostHttp,
      lanHttpDataDir: stateDir,
    });
  } catch (err) {
    ctx.writeErr(`[enroll] Invalid join package: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }

  if (!rawPasskey || !rawPasskey.trim()) {
    ctx.writeErr(
      '[enroll] Missing Family Passkey. Paste the 2-line Pairing Bundle, pipe via --stdin / --stdin-json, or enter it at the interactive hidden prompt.\n'
    );
    return 1;
  }

  const deviceLabel =
    (typeof flags.label === 'string' && flags.label.trim().slice(0, 64)) ||
    stdinDeviceLabel.slice(0, 64) ||
    pastedDeviceLabel.slice(0, 64) ||
    hostname().slice(0, 64) ||
    'cli-device';
  const dryRun = Boolean(flags['dry-run']);

  const runtime = new FamilyControlRuntime({
    pluginDataDir: stateDir,
    pluginRootDir: pluginDir,
    userHomeDir: homeDir,
    env: ctx.env,
    allowLocalhostHttp,
    vaultProvider: ctx.vaultProvider ?? getDefaultVaultProvider(),
    ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}),
    enableRealtimeWs: false,
  });

  try {
    const enrollRes = await runtime.enrollFamilyHub({
      endpointUrl: decoded.endpointUrl,
      familyId: decoded.familyId,
      familyPasskey: rawPasskey.trim(),
      enrollmentCode: decoded.enrollmentCode,
      deviceLabel,
      ...(decoded.dashboardUrl ? { dashboardUrl: decoded.dashboardUrl } : {}),
      dryRun,
    });

    const hostLabel =
      (typeof flags.label === 'string' && flags.label.trim().slice(0, 40)) ||
      new URL(decoded.endpointUrl).hostname;
    const hostId = decoded.familyId.slice(0, 8).toLowerCase();
    let linkSummary = null;
    let syncSnapshot = null;

    if (!dryRun && enrollRes.enrolled) {
      const store = loadHostsStore(stateDir);
      const existingIdx = store.hosts.findIndex(
        (h) => h.familyId === decoded.familyId || h.id === hostId,
      );
      const entry = {
        id: hostId,
        label: hostLabel,
        apiUrl: decoded.endpointUrl,
        dashboardUrl: decoded.dashboardUrl || decoded.endpointUrl,
        familyId: decoded.familyId,
        addedAtIso: new Date().toISOString(),
      };
      if (existingIdx >= 0) store.hosts[existingIdx] = { ...store.hosts[existingIdx], ...entry };
      else store.hosts.push(entry);
      store.activeId = entry.id;
      saveHostsStore(stateDir, store);

      const pendingPath = join(stateDir, 'pending-join.json');
      if (existsSync(pendingPath)) {
        try {
          unlinkSync(pendingPath);
        } catch {
          // Best-effort cleanup of staged join hint
        }
      }

      try {
        linkSummary = syncIsolatedHostPluginLinks({
          pluginRootDir: pluginDir,
          env: ctx.env,
          platform: ctx.platform,
          userHomeDir: homeDir,
        });
      } catch {
        linkSummary = null;
      }

      syncSnapshot = await runtime.refreshNow({ leaseAction: { op: 'none' } }).catch(() => null);
    }

    const result = {
      ok: true,
      dryRun,
      enrolled: Boolean(enrollRes.enrolled),
      deviceId: enrollRes.deviceId,
      familyId: decoded.familyId,
      endpointUrl: decoded.endpointUrl,
      dashboardUrl: decoded.dashboardUrl || decoded.endpointUrl,
      deviceLabel,
      stateDir,
      mode: syncSnapshot?.mode ?? null,
      t3SlotLinks: linkSummary
        ? {
            scannedSlots: linkSummary.scannedSlots,
            linked: linkSummary.linked.length,
            alreadyLinked: linkSummary.alreadyLinked.length,
          }
        : null,
    };

    if (flags.json) {
      ctx.writeOut(`${JSON.stringify(result, null, 2)}\n`);
      return 0;
    }

    ctx.writeOut(
      `${dryRun ? '[DryRun] Validated' : '[Enroll] Enrolled'} device '${deviceLabel}' (${enrollRes.deviceId})\n` +
        `  Hub API   : ${decoded.endpointUrl}\n` +
        `  Dashboard : ${result.dashboardUrl}\n` +
        `  Family ID : ${decoded.familyId}\n` +
        `  State Dir : ${stateDir}\n` +
        (syncSnapshot ? `  Sync Mode : ${syncSnapshot.pendingSwitch ? 'identity_pending' : syncSnapshot.mode}\n` : '') +
        (linkSummary && linkSummary.scannedSlots > 0
          ? `  T3 Slots  : ${linkSummary.linked.length} newly linked, ${linkSummary.alreadyLinked.length} already linked (${linkSummary.scannedSlots} total)\n`
          : '')
    );
    return 0;
  } catch (err) {
    ctx.writeErr(`[enroll] Enrollment failed: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  } finally {
    rawPasskey = '';
    runtime.close();
  }
}
