/**
 * Detached Background Telemetry & Sync Worker (`./dist/hooks/sync-detached.mjs`).
 *
 * Spawned asynchronously (`detached: true, stdio: 'ignore', windowsHide: true`) by `Stop`,
 * `PostInvocation`, or `SessionStart` hooks so the IDE never waits on incremental JSONL/SQLite
 * scanning, LS RPC sampling, or Cloudflare HTTP `/api/v1/sync/pulse` uploads.
 *
 * Dynamically delegates to `runDetachedSync` from `@agy-family-control/core` when available,
 * and falls back gracefully to a lightweight `<15ms` local Language Server Connect RPC refresh
 * (`RetrieveUserQuotaSummary`) so `quota-state.json` stays fresh even in pre-Wave-2A or minimal mode.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  canRecordQuota,
  checkWindowsAccountSwitchSafety,
  collectLocalSessionTelemetry,
  discoverLocalLanguageServer as discoverCoreLocalLanguageServer,
  FamilyControlRuntime,
  getUserStatusAndBlindIdentity,
  removeLocalAccountProfile,
  retrieveUserQuotaSummary,
  runDetachedSync,
  saveLocalSessionTelemetry,
  setLocalAccountAlias,
  upsertLocalAccountProfile,
  type LsClientOptions,
} from "@agy-family-control/core";
import {
  normalizeOfficialQuotaBuckets,
  type RawLsQuotaSummaryLike,
} from "@agy-family-control/core/src/quota-engine.ts";
import type { QuotaStateSnapshot } from "@agy-family-control/core/src/schemas.ts";
import { atomicWriteFileSync } from "@agy-family-control/core/src/win32-fs-safe.ts";

import {
  parseQuotaStateSnapshotFast,
  resolveHookPluginDataDir,
} from "./hook-runner.ts";

const WORKER_MAX_LIFETIME_MS = 25_000;
const LS_RPC_TIMEOUT_MS = 350;

function resolveWorkerUserHomeDir(env: NodeJS.ProcessEnv): string {
  return (typeof env.USERPROFILE === "string" && env.USERPROFILE.trim()) || os.homedir();
}

function readExistingSnapshotFast(pluginDataDir: string): QuotaStateSnapshot | null {
  const statePath = path.join(pluginDataDir, "quota-state.json");
  if (!fs.existsSync(statePath)) {
    return null;
  }
  try {
    return parseQuotaStateSnapshotFast(fs.readFileSync(statePath, "utf8"));
  } catch {
    return null;
  }
}

function buildWorkerLsOptions(env: NodeJS.ProcessEnv): LsClientOptions {
  const userHomeDir = resolveWorkerUserHomeDir(env);
  const appDataDir =
    typeof env.APPDATA === "string" && env.APPDATA.trim() ? env.APPDATA.trim() : undefined;
  const localAppDataDir =
    typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim()
      ? env.LOCALAPPDATA.trim()
      : undefined;
  return {
    env,
    userHomeDir,
    ...(appDataDir ? { appDataDir } : {}),
    ...(localAppDataDir ? { localAppDataDir } : {}),
    rpcTimeoutMs: LS_RPC_TIMEOUT_MS,
  };
}

async function refreshLocalAccountProfileFromLs(
  pluginDataDir: string,
  env: NodeJS.ProcessEnv,
  nowMs: number = Date.now(),
): Promise<boolean> {
  try {
    const lsOpts = buildWorkerLsOptions(env);
    const conn = await discoverCoreLocalLanguageServer(lsOpts);
    if (!conn) {
      return false;
    }
    let email: string | null = null;
    let displayName: string | null = null;
    const status = await getUserStatusAndBlindIdentity(conn, {
      lsOptions: lsOpts,
      onLocalIdentityResolved: (identity) => {
        email = identity.email;
        displayName = identity.displayName;
      },
    });
    if (!status.signedIn || !email) {
      return false;
    }
    const safeToRecord = canRecordQuota({
      pendingSwitch: false,
      lsAccountBlindId: status.localIdentityFingerprint,
      confirmedStorageAccountBlindId: status.storageConfirmedFingerprint,
    });
    if (!safeToRecord) {
      return false;
    }
    const existing = readExistingSnapshotFast(pluginDataDir);
    const mode = existing?.mode ?? "local_only";
    const buckets = await retrieveUserQuotaSummary(conn, { ...lsOpts, nowMs });
    upsertLocalAccountProfile(
      path.join(pluginDataDir, "account-profiles.json"),
      {
        email,
        displayName,
        planTier: status.credits.userTierName ?? status.credits.userTierId ?? "",
        isFamilyAccount: mode === "authorized_family" || mode === "restricted_family",
        mode,
        needsRelogin: false,
        buckets: buckets.map((b) => ({
          bucketId: b.bucketId,
          window: b.window,
          remainingPpm: b.remainingPpm,
          resetAtMs: b.resetAtMs,
        })),
      },
      nowMs,
    );
    return true;
  } catch {
    return false;
  }
}

export interface DetachedWorkerOptions {
  readonly pluginDataDir?: string;
  readonly localAppDataDir?: string;
  readonly transcriptPath?: string;
  readonly conversationId?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly coreRuntimeLoader?: () => Promise<{
    runDetachedSync?: (opts: {
      pluginDataDir: string;
      localAppDataDir?: string;
      transcriptPath?: string;
      conversationId?: string;
    }) => Promise<unknown>;
  } | null>;
}

interface DiscoveredLocalLs {
  readonly baseUrl: string;
  readonly csrfToken: string;
  readonly lsVersion: string | null;
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

async function discoverLocalLanguageServer(
  env: NodeJS.ProcessEnv,
): Promise<DiscoveredLocalLs | null> {
  const envAddr = env.ANTIGRAVITY_LS_ADDRESS?.trim();
  const envCsrf = env.ANTIGRAVITY_CSRF_TOKEN?.trim();
  if (envAddr && envCsrf) {
    const baseUrl = /^https?:\/\//i.test(envAddr) ? envAddr : `http://${envAddr}`;
    return {
      baseUrl: baseUrl.replace(/\/+$/, ""),
      csrfToken: envCsrf,
      lsVersion: null,
    };
  }

  const home =
    (typeof env.USERPROFILE === "string" && env.USERPROFILE.trim()) || os.homedir();
  const daemonDir = path.join(home, ".gemini", "antigravity", "daemon");
  if (!fs.existsSync(daemonDir)) {
    return null;
  }

  let entries: Array<{ fullPath: string; mtimeMs: number }> = [];
  try {
    for (const name of fs.readdirSync(daemonDir)) {
      if (!/^hub_\d+\.json$/i.test(name)) continue;
      const fullPath = path.join(daemonDir, name);
      try {
        const st = fs.statSync(fullPath);
        if (st.isFile() && st.size <= 16 * 1024) {
          entries.push({ fullPath, mtimeMs: st.mtimeMs });
        }
      } catch {
        // Ignore racing hub file deletion
      }
    }
  } catch {
    return null;
  }

  entries.sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const item of entries) {
    try {
      const parsed = JSON.parse(fs.readFileSync(item.fullPath, "utf8")) as {
        pid?: number;
        httpPort?: number;
        lsVersion?: string;
        csrfToken?: string;
      };
      if (
        typeof parsed.pid !== "number" ||
        typeof parsed.httpPort !== "number" ||
        parsed.httpPort <= 0 ||
        parsed.httpPort > 65535 ||
        typeof parsed.csrfToken !== "string" ||
        !parsed.csrfToken.trim()
      ) {
        continue;
      }
      if (!isProcessAlive(parsed.pid)) {
        continue;
      }

      const baseUrl = `http://127.0.0.1:${parsed.httpPort}`;
      const healthRes = await fetch(`${baseUrl}/healthz`, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(200),
      }).catch(() => null);

      if (healthRes && healthRes.ok) {
        return {
          baseUrl,
          csrfToken: parsed.csrfToken.trim(),
          lsVersion: typeof parsed.lsVersion === "string" ? parsed.lsVersion : null,
        };
      }
    } catch {
      // Continue scanning next candidate
    }
  }

  return null;
}

async function defaultLoadCoreRuntime(): Promise<{
  runDetachedSync?: (opts: {
    pluginDataDir: string;
    localAppDataDir?: string;
    userHomeDir?: string;
    appDataDir?: string;
    transcriptPath?: string;
    conversationId?: string;
  }) => Promise<unknown>;
} | null> {
  return { runDetachedSync };
}

async function runFallbackLocalQuotaRefresh(
  pluginDataDir: string,
  env: NodeJS.ProcessEnv,
  conversationId?: string,
): Promise<{ mode: "fallback_bypass_skip" | "fallback_ls_updated" | "fallback_noop" }> {
  const statePath = path.join(pluginDataDir, "quota-state.json");
  const existing = readExistingSnapshotFast(pluginDataDir);

  // Strict privacy rule: zero background sampling while in personal_bypass mode
  if (existing?.mode === "personal_bypass") {
    return { mode: "fallback_bypass_skip" };
  }

  const ls = await discoverLocalLanguageServer(env);
  if (!ls) {
    return { mode: "fallback_noop" };
  }

  const quotaRes = await fetch(
    `${ls.baseUrl}/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "x-codeium-csrf-token": ls.csrfToken,
      },
      body: "{}",
      redirect: "error",
      signal: AbortSignal.timeout(LS_RPC_TIMEOUT_MS),
    },
  ).catch(() => null);

  if (!quotaRes || !quotaRes.ok) {
    return { mode: "fallback_noop" };
  }

  const rawJson = (await quotaRes.json().catch(() => null)) as RawLsQuotaSummaryLike | null;
  if (!rawJson) {
    return { mode: "fallback_noop" };
  }

  const nowMs = Date.now();
  const buckets = normalizeOfficialQuotaBuckets(rawJson, nowMs);

  const nextSnapshot: QuotaStateSnapshot = existing
    ? {
        ...existing,
        updatedAtMs: nowMs,
        lsVersion: ls.lsVersion ?? existing.lsVersion,
        buckets: buckets.length > 0 ? buckets : existing.buckets,
      }
    : {
        schemaVersion: 2,
        locale: "zh-CN",
        updatedAtMs: nowMs,
        lsVersion: ls.lsVersion,
        mode: "local_only",
        activeAccountBlindId: null,
        confirmedAccountFingerprint: null,
        pendingSwitch: false,
        zeroCreditBurnEnabled: true,
        economyAutopilotEnabled: false,
        economyAutoActivateBelowPpm: 150_000,
        economyTargetModel: "gemini-2.5-pro",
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
        credits: null,
        buckets,
        myBucketBudgets: [],
        peerActiveLeases: [],
      };

  atomicWriteFileSync(statePath, JSON.stringify(nextSnapshot, null, 2));

  // Best-effort strictly local-only telemetry (including `byConversation`) and account profile cache refresh
  try {
    const telemetry = collectLocalSessionTelemetry({
      conversationId: conversationId ?? null,
      userHomeDir: resolveWorkerUserHomeDir(env),
      nowMs,
    });
    if (telemetry) {
      saveLocalSessionTelemetry(pluginDataDir, telemetry);
    }
  } catch {
    // Non-fatal
  }
  await refreshLocalAccountProfileFromLs(pluginDataDir, env, nowMs);

  return { mode: "fallback_ls_updated" };
}

/**
 * Executes detached background sync cleanly without ever throwing an uncaught error.
 */
export async function executeDetachedSyncWorker(
  options: DetachedWorkerOptions = {},
): Promise<{ delegatedToCore: boolean; status: string }> {
  const env = options.env ?? process.env;
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const localAppDataDir =
    options.localAppDataDir ??
    (typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim()
      ? env.LOCALAPPDATA.trim()
      : undefined);

  try {
    const loader = options.coreRuntimeLoader ?? defaultLoadCoreRuntime;
    const coreMod = await loader();
    if (coreMod && typeof coreMod.runDetachedSync === "function") {
      const userHomeDir = resolveWorkerUserHomeDir(env);
      const appDataDir =
        typeof env.APPDATA === "string" && env.APPDATA.trim() ? env.APPDATA.trim() : undefined;
      await (
        coreMod.runDetachedSync as (opts: {
          pluginDataDir: string;
          localAppDataDir?: string;
          userHomeDir?: string;
          appDataDir?: string;
          transcriptPath?: string;
          conversationId?: string;
        }) => Promise<unknown>
      )({
        pluginDataDir,
        ...(localAppDataDir ? { localAppDataDir } : {}),
        ...(userHomeDir !== os.homedir() ? { userHomeDir } : {}),
        ...(appDataDir ? { appDataDir } : {}),
        ...(options.transcriptPath ? { transcriptPath: options.transcriptPath } : {}),
        ...(options.conversationId ? { conversationId: options.conversationId } : {}),
      });
      return { delegatedToCore: true, status: "core_sync_completed" };
    }

    const fb = await runFallbackLocalQuotaRefresh(pluginDataDir, env, options.conversationId);
    return { delegatedToCore: false, status: fb.mode };
  } catch {
    return { delegatedToCore: false, status: "swallowed_error" };
  }
}

/**
 * Executes explicit CLI `--action <name> [...args]` bridge commands used by local sidecar / UI scripts.
 */
export async function executeDetachedAction(
  actionArgs: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<Record<string, unknown>> {
  const action = (actionArgs[0] ?? "").trim();
  const pluginDataDir = resolveHookPluginDataDir(env);
  const userHomeDir = resolveWorkerUserHomeDir(env);
  const appDataDir =
    typeof env.APPDATA === "string" && env.APPDATA.trim() ? env.APPDATA.trim() : undefined;
  const localAppDataDir =
    typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim()
      ? env.LOCALAPPDATA.trim()
      : undefined;
  const profilesPath = path.join(pluginDataDir, "account-profiles.json");

  if (action === "refresh-telemetry") {
    const conversationId = (actionArgs[1] ?? "").trim() || null;
    const nowMs = Date.now();
    const telemetry = collectLocalSessionTelemetry({
      conversationId,
      userHomeDir,
      nowMs,
    });
    if (telemetry) {
      saveLocalSessionTelemetry(pluginDataDir, telemetry);
    }
    const profileUpdated = await refreshLocalAccountProfileFromLs(pluginDataDir, env, nowMs);
    return {
      ok: Boolean(telemetry),
      conversationCount: telemetry?.byConversation
        ? Object.keys(telemetry.byConversation).length
        : 0,
      profileUpdated,
    };
  }

  if (action === "switch-preflight") {
    const lsOpts = buildWorkerLsOptions(env);
    const conn = await discoverCoreLocalLanguageServer(lsOpts);
    const existing = readExistingSnapshotFast(pluginDataDir);
    const locale = existing?.locale === "en" ? "en" : "zh-CN";
    const result = await checkWindowsAccountSwitchSafety({
      conn,
      lsOptions: lsOpts,
      peerActiveLeases: existing?.peerActiveLeases,
      locale,
    });
    const payload = { ...result, checkedAtMs: Date.now() };
    atomicWriteFileSync(
      path.join(pluginDataDir, "switch-preflight.json"),
      JSON.stringify(payload, null, 2),
    );
    return { ok: true, ...payload };
  }

  if (action === "set-account-alias") {
    const profileKey = (actionArgs[1] ?? "").trim();
    if (!profileKey) {
      return { ok: false, error: "profileKey is required" };
    }
    const alias = actionArgs.slice(2).join(" ");
    const store = setLocalAccountAlias(profilesPath, profileKey, alias);
    return {
      ok: true,
      profileKey: profileKey.toLowerCase(),
      activeProfileKey: store.activeProfileKey,
      count: store.profiles.length,
    };
  }

  if (action === "remove-account-profile") {
    const profileKey = (actionArgs[1] ?? "").trim();
    if (!profileKey) {
      return { ok: false, error: "profileKey is required" };
    }
    const force = actionArgs[2] === "--force";
    const store = removeLocalAccountProfile(profilesPath, profileKey, { force });
    return {
      ok: true,
      profileKey: profileKey.toLowerCase(),
      activeProfileKey: store.activeProfileKey,
      count: store.profiles.length,
    };
  }

  if (action === "vote-grant") {
    const grantId = actionArgs[1] ?? "";
    const vote = actionArgs[2] === "reject" ? "reject" : "approve";
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env,
    });
    try {
      return await runtime.voteOnGrant({ grantId, vote });
    } finally {
      runtime.close();
    }
  }

  if (action === "request-grant") {
    const bucketId = actionArgs[1] ?? "3p-5h";
    const extraPpm = Number.parseInt(actionArgs[2] ?? "200000", 10) || 200_000;
    const reason = actionArgs[3] ? actionArgs.slice(3).join(" ").slice(0, 200) : undefined;
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env,
    });
    try {
      return await runtime.requestQuotaOverride({ bucketId, extraPpm, reason });
    } finally {
      runtime.close();
    }
  }

  if (action === "list-grants") {
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env,
    });
    try {
      const grants = await runtime.listGrantsDecrypted();
      atomicWriteFileSync(
        path.join(pluginDataDir, "local-grants-view.json"),
        JSON.stringify({ updatedAtMs: Date.now(), grants }, null, 2),
      );
      return { ok: true, count: grants.length };
    } finally {
      runtime.close();
    }
  }

  return { ok: false, error: `unknown_action:${action}` };
}

const isDirectCliExecution = (() => {
  const entryArg = process.argv[1];
  if (!entryArg) {
    return false;
  }
  const normalize = (p: string): string => {
    let resolved = path.resolve(p);
    try {
      resolved = fs.realpathSync(resolved);
    } catch {
      // Keep path.resolve fallback
    }
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(fileURLToPath(import.meta.url)) === normalize(entryArg);
})();

if (isDirectCliExecution) {
  const safetyTimer = setTimeout(() => {
    process.exit(0);
  }, WORKER_MAX_LIFETIME_MS);
  safetyTimer.unref?.();

  const arg2 = process.argv[2] ?? "";
  try {
    if (arg2 === "--action") {
      const result = await executeDetachedAction(process.argv.slice(3), process.env);
      process.stdout.write(JSON.stringify(result) + "\n");
    } else {
      const transcriptPath = arg2;
      const conversationId = process.argv[3] ?? "";
      await executeDetachedSyncWorker({
        transcriptPath: transcriptPath || undefined,
        conversationId: conversationId || undefined,
      });
    }
  } catch (err) {
    if (arg2 === "--action") {
      process.stdout.write(
        JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "action_failed" }) + "\n",
      );
    }
  } finally {
    clearTimeout(safetyTimer);
    process.exitCode = 0;
  }
}
