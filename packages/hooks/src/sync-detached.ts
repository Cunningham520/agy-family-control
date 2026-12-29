/**
 * Detached Background Telemetry, Identity-Probe, Grants & Lease Worker (`./dist/hooks/sync-detached.mjs`).
 *
 * Spawned asynchronously (`detached: true, stdio: 'ignore', windowsHide: true`) by lifecycle hooks
 * (`SessionStart`, `PreInvocation`, `PostToolUse`, `PostInvocation`, `Stop`) or invoked by the local
 * Sidecar/HUD bridge via `--action <name> [...args]`.
 *
 * v0.4.0 upgrades (`B-08`, `B-09`, `B-10`, `B-18`, `B-29`, `B-31`):
 *   - Per-mode atomic mutex lock files (`${PLUGIN_DATA}/sync-detached.lock`, stale after 60s)
 *     to prevent concurrent spawn storms.
 *   - `--mode identity-probe`: lightweight zero-telemetry `identityProbeOnly()` for `personal_bypass` recovery.
 *   - `--mode list-grants`: refreshes decrypted pending grants without touching `quotaUpdatedAtMs`.
 *   - `--lease-op <none|acquire|renew|release>` + `--workload <heavy_swarm|heavy_goal|standard>`
 *     + `--lease-id <id>` + `--bucket-id <id>`: passes real `leaseAction` to `runDetachedSync()` (default `none`).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { suppressSqliteExperimentalWarning } from "@agy-family-control/core/quiet-sqlite-warning";
import {
  canRecordQuota,
  checkWindowsAccountSwitchSafety,
  collectLocalSessionTelemetry,
  completeAddLocalAccount,
  discoverLocalLanguageServer as discoverCoreLocalLanguageServer,
  FamilyControlRuntime,
  getUserStatusAndBlindIdentity,
  hasAliveDesktopHubFileSync,
  hasExplicitCliOrAcpEnvHints,
  isRealDirNoSymlinkSync,
  prepareAddLocalAccount,
  readAppStorageAccountInfoSync,
  reconcileFiveHourQuotaWithUserStatus,
  removeLocalAccountProfile,
  readLocalAccountProfiles,
  resolveT3CodeHomeFast,
  retrieveUserQuotaSummary,
  runDetachedSync,
  runRelaunchWorkerJob,
  readLocalTamperStateSync,
  sanitizeViolationDetailCode,
  saveLocalSessionTelemetry,
  setLocalAccountAlias,
  switchLocalAccount,
  syncIsolatedHostPluginLinks,
  syncLocalAccountVaultAndPowertoolsInterop,
  upsertLocalAccountProfile,
  verifyPluginIntegrity,
  type ExecuteDeviceRefreshJobResult,
  type LsClientOptions,
  type PolicyViolationKind,
  type RuntimeLeaseActionInput,
  type VaultProvider,
  type WorkloadKind,
} from "@agy-family-control/core";

suppressSqliteExperimentalWarning();
import {
  normalizeOfficialQuotaBuckets,
  type RawLsQuotaSummaryLike,
} from "@agy-family-control/core/src/quota-engine.ts";
import type {
  AccountRuntimeMode,
  QuotaStateSnapshot,
} from "@agy-family-control/core/src/schemas.ts";
import {
  atomicWriteFileSync,
  defaultFastStateRetryDelays,
  readBoundedUtf8FileSync,
} from "@agy-family-control/core/src/win32-fs-safe.ts";

import {
  type DetachedLeaseOp,
  type DetachedSyncMode,
  type DetachedWorkloadArg,
  PERSONAL_BYPASS_LOCAL_QUOTA_STALE_MS,
  parseQuotaStateSnapshotFast,
  resolveHookPluginDataDir,
  resolveHookPluginRootDir,
} from "./hook-runner.ts";

const WORKER_MAX_LIFETIME_MS = 25_000;
const LS_RPC_TIMEOUT_MS = 2000;
export const SYNC_DETACHED_LOCK_STALE_MS = 60_000;
export const SYNC_LOCK_LEASE_WAIT_MS = 2_500;
export const SYNC_LOCK_LEASE_RETRY_MS = 50;
export const T3_SLOT_LINKS_HEAL_STAMP_FILENAME = ".t3-slot-links.stamp";
export const T3_SLOT_LINKS_HEAL_MIN_INTERVAL_MS = 5 * 60_000;

/**
 * Mtime-throttled auto-heal for T3 Code `<64-hex>` isolated host plugin links.
 * Skips when T3 Code is absent or within `minIntervalMs` unless a T3 providers directory
 * was modified more recently than the last heal stamp (instant pickup of newly created slots).
 */
export function maybeHealIsolatedHostPluginLinks(params: {
  readonly pluginDataDir: string;
  readonly pluginRootDir?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
  readonly userHomeDir?: string;
  readonly nowMs?: number;
  readonly minIntervalMs?: number;
}): { readonly ran: boolean; readonly linkedCount: number; readonly scannedSlots: number } {
  const pluginRootDir = params.pluginRootDir?.trim();
  if (!pluginRootDir || !isRealDirNoSymlinkSync(pluginRootDir)) {
    return { ran: false, linkedCount: 0, scannedSlots: 0 };
  }
  const env = params.env ?? process.env;
  const platform = params.platform ?? process.platform;
  const home = params.userHomeDir ?? resolveWorkerUserHomeDir(env);
  const t3 = resolveT3CodeHomeFast(env, home);
  if (!t3) {
    return { ran: false, linkedCount: 0, scannedSlots: 0 };
  }

  let latestProvidersMtimeMs: number | null = null;
  for (const state of t3.states) {
    const providersDir = path.join(t3.t3Home, state, "providers", "antigravity");
    if (!isRealDirNoSymlinkSync(providersDir)) continue;
    try {
      const mt = Math.trunc(fs.statSync(providersDir).mtimeMs);
      if (latestProvidersMtimeMs === null || mt > latestProvidersMtimeMs) {
        latestProvidersMtimeMs = mt;
      }
    } catch {
      // Ignore transient stat error
    }
  }
  if (latestProvidersMtimeMs === null) {
    return { ran: false, linkedCount: 0, scannedSlots: 0 };
  }

  const nowMs = params.nowMs ?? Date.now();
  const minIntervalMs = params.minIntervalMs ?? T3_SLOT_LINKS_HEAL_MIN_INTERVAL_MS;
  const stampPath = path.join(params.pluginDataDir, T3_SLOT_LINKS_HEAL_STAMP_FILENAME);
  let lastCheckedMs: number | null = null;
  try {
    const st = fs.lstatSync(stampPath, { throwIfNoEntry: false });
    if (st && st.isFile() && !st.isSymbolicLink()) {
      const raw = readBoundedUtf8FileSync(stampPath, 1024, defaultFastStateRetryDelays());
      const parsed = raw ? (JSON.parse(raw) as { checkedAtMs?: unknown } | null) : null;
      lastCheckedMs =
        typeof parsed?.checkedAtMs === "number" && Number.isFinite(parsed.checkedAtMs)
          ? Math.trunc(parsed.checkedAtMs)
          : Math.trunc(st.mtimeMs);
    }
  } catch {
    lastCheckedMs = null;
  }

  if (
    lastCheckedMs !== null &&
    nowMs - lastCheckedMs >= 0 &&
    nowMs - lastCheckedMs < minIntervalMs &&
    latestProvidersMtimeMs <= lastCheckedMs
  ) {
    return { ran: false, linkedCount: 0, scannedSlots: 0 };
  }

  const res = syncIsolatedHostPluginLinks({
    pluginRootDir,
    env,
    platform,
    userHomeDir: home,
  });
  try {
    fs.mkdirSync(params.pluginDataDir, { recursive: true });
    atomicWriteFileSync(
      stampPath,
      JSON.stringify({
        checkedAtMs: nowMs,
        scannedSlots: res.scannedSlots,
        linkedCount: res.linked.length,
      }),
    );
  } catch {
    // Best-effort stamp update
  }
  return {
    ran: true,
    linkedCount: res.linked.length,
    scannedSlots: res.scannedSlots,
  };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BUCKET_ID_RE = /^[a-z0-9][a-z0-9._-]{1,47}$/;

function resolveWorkerUserHomeDir(env: NodeJS.ProcessEnv): string {
  const envHome =
    process.platform === "win32"
      ? (env.USERPROFILE?.trim() || env.HOME?.trim())
      : (env.HOME?.trim() || env.USERPROFILE?.trim());
  return envHome || os.homedir();
}

function readExistingSnapshotFast(pluginDataDir: string): QuotaStateSnapshot | null {
  const statePath = path.join(pluginDataDir, "quota-state.json");
  try {
    const content = readBoundedUtf8FileSync(
      statePath,
      512 * 1024,
      defaultFastStateRetryDelays(),
    );
    if (content === null) {
      return null;
    }
    return parseQuotaStateSnapshotFast(content);
  } catch {
    return null;
  }
}

function buildWorkerLsOptions(
  env: NodeJS.ProcessEnv,
  overrides?: {
    userHomeDir?: string;
    appDataDir?: string;
    localAppDataDir?: string;
    fetchImpl?: typeof globalThis.fetch;
  },
): LsClientOptions {
  const userHomeDir = overrides?.userHomeDir ?? resolveWorkerUserHomeDir(env);
  const appDataDir =
    overrides?.appDataDir ??
    (typeof env.APPDATA === "string" && env.APPDATA.trim() ? env.APPDATA.trim() : undefined);
  const localAppDataDir =
    overrides?.localAppDataDir ??
    (typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim()
      ? env.LOCALAPPDATA.trim()
      : undefined);
  return {
    env,
    userHomeDir,
    ...(appDataDir ? { appDataDir } : {}),
    ...(localAppDataDir ? { localAppDataDir } : {}),
    ...(overrides?.fetchImpl ? { fetchImpl: overrides.fetchImpl } : {}),
    rpcTimeoutMs: LS_RPC_TIMEOUT_MS,
  };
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

/**
 * Resolves the per-mode mutex lock file path (`${PLUGIN_DATA}/sync-detached.lock` for default sync,
 * and dedicated mode/lease locks so background sync never blocks explicit lease or identity-probe ops).
 */
export function resolveSyncLockFilePath(
  pluginDataDir: string,
  mode: DetachedSyncMode = "sync",
  leaseOp: DetachedLeaseOp = "none",
): string {
  if (mode === "identity-probe") {
    return path.join(pluginDataDir, "sync-detached.identity-probe.lock");
  }
  if (mode === "list-grants") {
    return path.join(pluginDataDir, "sync-detached.list-grants.lock");
  }
  if (mode === "report-violation") {
    return path.join(pluginDataDir, "sync-detached.report-violation.lock");
  }
  if (leaseOp !== "none") {
    return path.join(pluginDataDir, "sync-detached.lease.lock");
  }
  return path.join(pluginDataDir, "sync-detached.lock");
}

interface LockGuard {
  readonly acquired: boolean;
  readonly lockPath: string;
  readonly release: () => void;
}

function tryAcquireSyncLock(
  lockPath: string,
  mode: string,
  nowMs: number = Date.now(),
): LockGuard {
  const token = `${process.pid}-${nowMs}-${Math.random().toString(16).slice(2, 10)}`;
  const payload = JSON.stringify({ pid: process.pid, mode, acquiredAtMs: nowMs, token });

  const createExclusive = (): boolean => {
    try {
      fs.mkdirSync(path.dirname(lockPath), { recursive: true });
      const fd = fs.openSync(lockPath, "wx");
      try {
        fs.writeSync(fd, payload, 0, "utf8");
      } finally {
        fs.closeSync(fd);
      }
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "EEXIST") {
        return false;
      }
      // Fail-open if directory is unwritable
      return true;
    }
  };

  let acquired = createExclusive();
  if (!acquired) {
    // Inspect existing lock for >60s staleness or dead PID
    let isStale = false;
    try {
      const raw = fs.readFileSync(lockPath, "utf8");
      const parsed = JSON.parse(raw) as { pid?: unknown; acquiredAtMs?: unknown } | null;
      const existingAt =
        typeof parsed?.acquiredAtMs === "number" && Number.isFinite(parsed.acquiredAtMs)
          ? parsed.acquiredAtMs
          : fs.statSync(lockPath).mtimeMs;
      const existingPid =
        typeof parsed?.pid === "number" && Number.isInteger(parsed.pid) && parsed.pid > 0
          ? parsed.pid
          : null;

      if (nowMs - existingAt > SYNC_DETACHED_LOCK_STALE_MS) {
        isStale = true;
      } else if (existingPid !== null && existingPid !== process.pid && !isProcessAlive(existingPid)) {
        isStale = true;
      }
    } catch {
      try {
        const st = fs.statSync(lockPath);
        if (nowMs - st.mtimeMs > SYNC_DETACHED_LOCK_STALE_MS) {
          isStale = true;
        }
      } catch {
        isStale = true;
      }
    }

    if (isStale) {
      try {
        fs.unlinkSync(lockPath);
      } catch {
        // Racing cleanup
      }
      acquired = createExclusive();
    }
  }

  return {
    acquired,
    lockPath,
    release: () => {
      if (!acquired) return;
      try {
        const current = fs.readFileSync(lockPath, "utf8");
        if (current.includes(token)) {
          fs.unlinkSync(lockPath);
        }
      } catch {
        // Already removed
      }
    },
  };
}

async function acquireSyncLockWithRetry(
  lockPath: string,
  mode: string,
  nowMs: number,
  maxWaitMs: number,
  retryIntervalMs: number = SYNC_LOCK_LEASE_RETRY_MS,
): Promise<LockGuard> {
  const startedAt = Date.now();
  let guard = tryAcquireSyncLock(lockPath, mode, nowMs);
  while (!guard.acquired) {
    const elapsedMs = Date.now() - startedAt;
    if (elapsedMs >= maxWaitMs) {
      break;
    }
    const waitMs = Math.min(retryIntervalMs, Math.max(1, maxWaitMs - elapsedMs));
    await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
    guard = tryAcquireSyncLock(lockPath, mode, nowMs + (Date.now() - startedAt));
  }
  return guard;
}

function mapWorkloadArg(arg: DetachedWorkloadArg | WorkloadKind | undefined): WorkloadKind {
  if (arg === "heavy_swarm") return "heavy_swarm";
  if (arg === "heavy_goal") return "heavy_goal";
  return "interactive";
}

export function buildRuntimeLeaseAction(params: {
  leaseOp?: DetachedLeaseOp;
  workload?: DetachedWorkloadArg | WorkloadKind;
  leaseId?: string;
  bucketId?: string;
}): RuntimeLeaseActionInput {
  const op = params.leaseOp ?? "none";
  if (op === "none") {
    return { op: "none" };
  }
  const cleanLeaseId =
    typeof params.leaseId === "string" && UUID_RE.test(params.leaseId.trim())
      ? params.leaseId.trim()
      : undefined;
  const cleanBucketId =
    typeof params.bucketId === "string" && BUCKET_ID_RE.test(params.bucketId.trim())
      ? params.bucketId.trim()
      : undefined;

  if (op === "release") {
    return {
      op: "release",
      ...(cleanLeaseId ? { leaseId: cleanLeaseId } : {}),
      ...(cleanBucketId ? { bucketId: cleanBucketId } : {}),
    };
  }

  return {
    op,
    workloadKind: mapWorkloadArg(params.workload),
    ...(cleanLeaseId ? { leaseId: cleanLeaseId } : {}),
    ...(cleanBucketId ? { bucketId: cleanBucketId } : {}),
  };
}

export interface ParsedDetachedCliArgs {
  readonly kind: "action" | "worker";
  readonly actionArgs?: readonly string[];
  readonly mode?: DetachedSyncMode;
  readonly leaseOp?: DetachedLeaseOp;
  readonly workload?: DetachedWorkloadArg;
  readonly leaseId?: string;
  readonly bucketId?: string;
  readonly violationKind?: PolicyViolationKind;
  readonly detailCode?: string;
  readonly transcriptPath?: string;
  readonly conversationId?: string;
  readonly triggeredAtMs?: number;
  readonly triggeredAtMac?: string;
  readonly desktopFpVerified?: boolean;
}

const VALID_VIOLATION_KINDS = new Set<PolicyViolationKind>([
  "restricted_usage_attempt",
  "restricted_usage_recorded",
  "integrity_mismatch",
  "state_tamper_detected",
  "hook_bypass_suspect",
]);

/**
 * Parses CLI argv (`process.argv.slice(2)`) supporting:
 *   - `--action <name> [...args]` (Sidecar/HUD bridge)
 *   - `--mode <sync|identity-probe|list-grants|report-violation>`
 *   - `--violation-kind <restricted_usage_attempt|...>` & `--detail-code <code>`
 *   - `--lease-op <none|acquire|renew|release>`
 *   - `--workload <heavy_swarm|heavy_goal|standard>`
 *   - `--lease-id <uuid>` & `--bucket-id <bucketId>`
 *   - `--transcript <path>` & `--conversation-id <id>` (plus legacy positional `<transcriptPath> <conversationId>`)
 */
export function parseDetachedCliArgs(argv: readonly string[]): ParsedDetachedCliArgs {
  if (argv[0] === "--action") {
    return {
      kind: "action",
      actionArgs: argv.slice(1),
    };
  }

  let mode: DetachedSyncMode = "sync";
  let leaseOp: DetachedLeaseOp = "none";
  let workload: DetachedWorkloadArg | undefined;
  let leaseId: string | undefined;
  let bucketId: string | undefined;
  let violationKind: PolicyViolationKind | undefined;
  let detailCode: string | undefined;
  let transcriptPath: string | undefined;
  let conversationId: string | undefined;
  let triggeredAtMs: number | undefined;
  let triggeredAtMac: string | undefined;
  let desktopFpVerified = false;
  const positionals: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] ?? "";
    const nextVal = (): string => {
      i += 1;
      return (argv[i] ?? "").trim();
    };

    if (token === "--mode") {
      const v = nextVal();
      if (
        v === "identity-probe" ||
        v === "list-grants" ||
        v === "report-violation" ||
        v === "sync"
      ) {
        mode = v;
      }
    } else if (token === "--violation-kind") {
      const v = nextVal();
      if (VALID_VIOLATION_KINDS.has(v as PolicyViolationKind)) {
        violationKind = v as PolicyViolationKind;
      }
    } else if (token === "--detail-code") {
      const v = nextVal();
      if (v) detailCode = sanitizeViolationDetailCode(v) ?? undefined;
    } else if (token === "--lease-op") {
      const v = nextVal();
      if (v === "none" || v === "acquire" || v === "renew" || v === "release") {
        leaseOp = v;
      }
    } else if (token === "--workload") {
      const v = nextVal();
      if (v === "heavy_swarm" || v === "heavy_goal" || v === "standard") {
        workload = v;
      } else if (v === "interactive") {
        workload = "standard";
      }
    } else if (token === "--lease-id") {
      const v = nextVal();
      if (v) leaseId = v;
    } else if (token === "--bucket-id") {
      const v = nextVal();
      if (v) bucketId = v;
    } else if (token === "--transcript") {
      const v = nextVal();
      if (v) transcriptPath = v;
    } else if (token === "--conversation-id") {
      const v = nextVal();
      if (v) conversationId = v;
    } else if (token === "--triggered-at") {
      const v = nextVal();
      if (/^\d{10,16}$/.test(v)) {
        const num = Number(v);
        if (Number.isSafeInteger(num) && num > 0) {
          triggeredAtMs = num;
        }
      }
    } else if (token === "--triggered-at-mac") {
      const v = nextVal();
      if (/^[0-9a-f]{64}$/i.test(v)) {
        triggeredAtMac = v.toLowerCase();
      }
    } else if (token === "--desktop-fp-verified") {
      desktopFpVerified = true;
    } else if (!token.startsWith("--")) {
      positionals.push(token);
    }
  }

  if (!transcriptPath && positionals[0]) {
    transcriptPath = positionals[0];
  }
  if (!conversationId && positionals[1]) {
    conversationId = positionals[1];
  }

  return {
    kind: "worker",
    mode,
    leaseOp,
    ...(workload ? { workload } : {}),
    ...(leaseId ? { leaseId } : {}),
    ...(bucketId ? { bucketId } : {}),
    ...(violationKind ? { violationKind } : {}),
    ...(detailCode ? { detailCode } : {}),
    ...(transcriptPath ? { transcriptPath } : {}),
    ...(conversationId ? { conversationId } : {}),
    ...(typeof triggeredAtMs === "number" ? { triggeredAtMs } : {}),
    ...(triggeredAtMac ? { triggeredAtMac } : {}),
    ...(desktopFpVerified ? { desktopFpVerified: true } : {}),
  };
}

export interface IdentityProbeOnlyOptions {
  readonly pluginDataDir?: string;
  readonly localAppDataDir?: string;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly vaultProvider?: VaultProvider;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly allowLocalhostHttp?: boolean;
  readonly nowMs?: number;
  readonly triggerSyncOnRecover?: boolean;
  readonly hookTriggeredAtMs?: number;
  readonly hookTriggeredAtMac?: string;
  readonly hookDesktopFpVerified?: boolean;
  /** When in `personal_bypass` and local LS quota cache is older than this threshold (default 10m), run strictly local-only LS refresh (0 cloud bytes). */
  readonly localQuotaRefreshIfStaleMs?: number;
}

export interface IdentityProbeOnlyResult {
  readonly ok: boolean;
  readonly mode: AccountRuntimeMode;
  readonly recovered: boolean;
  readonly networkProbed: boolean;
  readonly accountMatched?: boolean;
  readonly localQuotaRefreshed?: boolean;
  readonly status: string;
}

/**
 * Lightweight zero-telemetry identity probe (`B-08` & `B-18`):
 * - Checks local LS + `app_storage.json` / IDE `state.vscdb` identity first.
 * - If still a pre-registered personal account -> ZERO network requests!
 * - If `personal_bypass` local quota cache is stale (>10m), refreshes local 127.0.0.1 LS quota only (strictly 0 cloud bytes).
 * - If unknown account -> calls ONLY `POST /api/v1/agent/identity-probe` (zero quota/events telemetry!).
 * - If switched back from `personal_bypass` to a matched family account -> recovers mode immediately!
 */
export async function identityProbeOnly(
  options: IdentityProbeOnlyOptions = {},
): Promise<IdentityProbeOnlyResult> {
  const env = options.env ?? process.env;
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const runtime = new FamilyControlRuntime({...options, pluginDataDir, env});
  try {
    const before = await runtime.getSnapshot();
    let networkProbed = false;
    const next = await runtime.refreshNow({
      identityOnly: true,
      onIdentityProbe: () => {
        networkProbed = true;
      },
      ...(typeof options.hookTriggeredAtMs === "number"
        ? { hookTriggeredAtMs: options.hookTriggeredAtMs }
        : {}),
      ...(typeof options.hookTriggeredAtMac === "string"
        ? { hookTriggeredAtMac: options.hookTriggeredAtMac }
        : {}),
      ...(options.hookDesktopFpVerified ? { hookDesktopFpVerified: true } : {}),
    });
    const accountMatched = !next.pendingSwitch && (next.mode === "authorized_family" || next.mode === "restricted_family");
    const recovered = accountMatched && (before.pendingSwitch || before.mode !== next.mode ||
      before.activeAccountBlindId !== next.activeAccountBlindId);
    const switched = before.identityGeneration !== next.identityGeneration || before.pendingSwitch ||
      (!next.quotaUpdatedAtMs && Boolean(next.confirmedAccountFingerprint));
    let localQuotaRefreshed = false;
    if (
      (recovered || switched) &&
      !next.pendingSwitch &&
      next.mode !== "signed_out" &&
      next.mode !== "personal_bypass" &&
      options.triggerSyncOnRecover !== false
    ) {
      const syncLockPath = resolveSyncLockFilePath(pluginDataDir, "sync", "none");
      const syncLock = tryAcquireSyncLock(syncLockPath, "sync", options.nowMs ?? Date.now());
      if (syncLock.acquired) {
        try {
          await runtime.refreshNow({leaseAction:{op:"none"}}).catch(()=>{});
        } finally {
          syncLock.release();
        }
      }
    } else if (next.mode === "personal_bypass" && !next.pendingSwitch) {
      const effectiveNowMs = options.nowMs ?? Date.now();
      const staleMs = options.localQuotaRefreshIfStaleMs ?? PERSONAL_BYPASS_LOCAL_QUOTA_STALE_MS;
      const quotaTs = next.quotaUpdatedAtMs ?? 0;
      const shouldRefreshLocal =
        switched || (staleMs >= 0 && (quotaTs === 0 || effectiveNowMs - quotaTs > staleMs));
      if (shouldRefreshLocal) {
        const refreshed = await runtime
          .refreshNow({ localOnlyQuotaRefresh: true })
          .catch(() => null);
        if (refreshed && (refreshed.quotaUpdatedAtMs ?? 0) > quotaTs) {
          localQuotaRefreshed = true;
        }
      }
    }
    return {
      ok: !next.pendingSwitch,
      mode: next.mode,
      recovered,
      networkProbed,
      accountMatched,
      localQuotaRefreshed,
      status: next.identityError ?? (recovered ? "recovered_family" : next.mode),
    };
  } finally {
    runtime.close();
  }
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
    let avatarDataUrl: string | null = null;
    let planTier: string | null = null;
    const status = await getUserStatusAndBlindIdentity(conn, {
      lsOptions: lsOpts,
      onLocalIdentityResolved: (identity) => {
        email = identity.email;
        displayName = identity.displayName;
        avatarDataUrl = identity.avatarDataUrl;
        planTier = identity.planTier;
      },
    });
    if (!status.signedIn || !email) {
      return false;
    }
    const isStandaloneVerifiedLs =
      (conn.source === "cli_daemon" && !hasAliveDesktopHubFileSync(lsOpts)) ||
      (conn.source === "env" &&
        (!status.storageConfirmedFingerprint ||
          (hasExplicitCliOrAcpEnvHints(env) && !hasAliveDesktopHubFileSync(lsOpts))));
    const safeToRecord = canRecordQuota({
      pendingSwitch: false,
      lsAccountBlindId: status.localIdentityFingerprint,
      confirmedStorageAccountBlindId: isStandaloneVerifiedLs
        ? status.localIdentityFingerprint
        : status.storageConfirmedFingerprint,
    });
    if (!safeToRecord) {
      return false;
    }
    const existing = readExistingSnapshotFast(pluginDataDir);
    if (existing?.pendingSwitch || (existing?.confirmedAccountFingerprint && existing.confirmedAccountFingerprint !== status.localIdentityFingerprint)) return false;
    const mode = existing?.mode ?? "local_only";
    const rawBuckets = await retrieveUserQuotaSummary(conn, { ...lsOpts, nowMs });
    const buckets = reconcileFiveHourQuotaWithUserStatus(
      rawBuckets,
      status.fiveHourQuotaHints,
      nowMs,
    );
    if (!buckets.length) return false;
    if (isStandaloneVerifiedLs) {
      const recheck = await getUserStatusAndBlindIdentity(conn, { lsOptions: lsOpts }).catch(() => null);
      if (!recheck?.signedIn || recheck.localIdentityFingerprint !== status.localIdentityFingerprint) {
        return false;
      }
    } else if (readAppStorageAccountInfoSync(lsOpts).localIdentityFingerprint !== status.localIdentityFingerprint) {
      return false;
    }
    upsertLocalAccountProfile(
      path.join(pluginDataDir, "account-profiles.json"),
      {
        email,
        displayName,
        avatarDataUrl,
        planTier: planTier ?? status.credits.userTierName ?? status.credits.userTierId ?? "",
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
    syncLocalAccountVaultAndPowertoolsInterop({
      pluginDataDir,
      userHomeDir: resolveWorkerUserHomeDir(env),
      activeEmailHint: email,
      env,
      nowMs,
    });
    return true;
  } catch {
    return false;
  }
}

export interface DetachedWorkerOptions {
  readonly pluginDataDir?: string;
  readonly pluginRootDir?: string;
  readonly localAppDataDir?: string;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly transcriptPath?: string;
  readonly conversationId?: string;
  readonly mode?: DetachedSyncMode;
  readonly leaseOp?: DetachedLeaseOp;
  readonly workload?: DetachedWorkloadArg | WorkloadKind;
  readonly leaseId?: string;
  readonly bucketId?: string;
  readonly violationKind?: PolicyViolationKind;
  readonly detailCode?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly vaultProvider?: VaultProvider;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly allowLocalhostHttp?: boolean;
  readonly nowMs?: number;
  readonly triggerSyncOnRecover?: boolean;
  readonly hookTriggeredAtMs?: number;
  readonly hookTriggeredAtMac?: string;
  readonly hookDesktopFpVerified?: boolean;
  readonly syncLockWaitMs?: number;
  readonly coreRuntimeLoader?: () => Promise<{
    runDetachedSync?: (opts: {
      env?: NodeJS.ProcessEnv;
      pluginDataDir: string;
      pluginRootDir?: string;
      localAppDataDir?: string;
      userHomeDir?: string;
      appDataDir?: string;
      transcriptPath?: string;
      conversationId?: string;
      leaseAction?: RuntimeLeaseActionInput;
      vaultProvider?: VaultProvider;
      fetchImpl?: typeof globalThis.fetch;
      allowLocalhostHttp?: boolean;
      hookTriggeredAtMs?: number;
      hookTriggeredAtMac?: string;
      hookDesktopFpVerified?: boolean;
    }) => Promise<unknown>;
  } | null>;
}

async function defaultLoadCoreRuntime(): Promise<{
  runDetachedSync?: (opts: {
    env?: NodeJS.ProcessEnv;
    pluginDataDir: string;
    pluginRootDir?: string;
    localAppDataDir?: string;
    userHomeDir?: string;
    appDataDir?: string;
    transcriptPath?: string;
    conversationId?: string;
    leaseAction?: RuntimeLeaseActionInput;
  }) => Promise<unknown>;
} | null> {
  return { runDetachedSync };
}

async function runFallbackLocalQuotaRefresh(
  pluginDataDir: string,
  env: NodeJS.ProcessEnv,
  userHomeDir: string,
  conversationId?: string,
): Promise<{ mode: "fallback_bypass_skip" | "fallback_ls_updated" | "fallback_noop" }> {
  const statePath = path.join(pluginDataDir, "quota-state.json");
  const existing = readExistingSnapshotFast(pluginDataDir);

  // Strict privacy rule: zero background sampling while in personal_bypass mode
  if (existing?.mode === "personal_bypass") {
    return { mode: "fallback_bypass_skip" };
  }

  // Only the core runtime can verify and replace a sealed snapshot.
  const sealed = () => fs.existsSync(path.join(pluginDataDir, "local-seal.key")) ||
    Boolean(readExistingSnapshotFast(pluginDataDir)?.sealMac);
  if (sealed()) return {mode:"fallback_noop"};
  const ls = await discoverCoreLocalLanguageServer(buildWorkerLsOptions(env, { userHomeDir }));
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
  if (!buckets.length || existing?.pendingSwitch || (existing && existing.mode !== "local_only")) return {mode:"fallback_noop"};

  const nextSnapshot: QuotaStateSnapshot = existing
    ? {
        ...existing,
        updatedAtMs: nowMs,
        quotaUpdatedAtMs: nowMs,
        lsVersion: ls.lsVersion ?? existing.lsVersion,
        buckets: buckets.length > 0 ? buckets : existing.buckets,
      }
    : {
        schemaVersion: 2,
        locale: "zh-CN",
        updatedAtMs: nowMs,
        quotaUpdatedAtMs: nowMs,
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

  if (sealed()) return {mode:"fallback_noop"};
  atomicWriteFileSync(statePath, JSON.stringify(nextSnapshot, null, 2));

  // Best-effort strictly local-only telemetry (including `byConversation`) and account profile cache refresh
  try {
    const telemetry = nextSnapshot.composerLocalStatsEnabled !== false && collectLocalSessionTelemetry({
      conversationId: conversationId ?? null,
      userHomeDir: resolveWorkerUserHomeDir(env),
      env,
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
 * Executes detached background worker cleanly under a per-mode 60s stale-reclaimable mutex lock.
 * Never throws an uncaught error.
 */
export async function executeDetachedSyncWorker(
  options: DetachedWorkerOptions = {},
): Promise<{ delegatedToCore: boolean; status: string; grantCount?: number }> {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();
  const mode: DetachedSyncMode = options.mode ?? "sync";
  const leaseOp: DetachedLeaseOp = options.leaseOp ?? "none";
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const pluginRootDir = options.pluginRootDir ?? resolveHookPluginRootDir(env);
  const localAppDataDir =
    options.localAppDataDir ??
    (typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim()
      ? env.LOCALAPPDATA.trim()
      : undefined);
  const userHomeDir = options.userHomeDir ?? resolveWorkerUserHomeDir(env);
  const appDataDir =
    options.appDataDir ??
    (typeof env.APPDATA === "string" && env.APPDATA.trim() ? env.APPDATA.trim() : undefined);

  const lockPath = resolveSyncLockFilePath(pluginDataDir, mode, leaseOp);
  const lock = tryAcquireSyncLock(lockPath, mode, nowMs);
  if (!lock.acquired) {
    return { delegatedToCore: false, status: "skipped_locked" };
  }

  try {
    // Mode 1: Lightweight zero-telemetry `identity-probe` (`B-08` / `B-18`)
    if (mode === "identity-probe") {
      const res = await identityProbeOnly({
        pluginDataDir,
        localAppDataDir,
        userHomeDir,
        appDataDir,
        env,
        vaultProvider: options.vaultProvider,
        fetchImpl: options.fetchImpl,
        allowLocalhostHttp: options.allowLocalhostHttp,
        nowMs,
        triggerSyncOnRecover: options.triggerSyncOnRecover,
        ...(typeof options.hookTriggeredAtMs === "number"
          ? { hookTriggeredAtMs: options.hookTriggeredAtMs }
          : {}),
        ...(typeof options.hookTriggeredAtMac === "string"
          ? { hookTriggeredAtMac: options.hookTriggeredAtMac }
          : {}),
        ...(options.hookDesktopFpVerified ? { hookDesktopFpVerified: true } : {}),
      });
      return { delegatedToCore: true, status: res.status };
    }

    // Mode 2: Decrypted grants refresh without touching `quotaUpdatedAtMs` (`B-10` / `B-29`)
    if (mode === "list-grants") {
      const runtime = new FamilyControlRuntime({
        pluginDataDir,
        localAppDataDir,
        userHomeDir,
        appDataDir,
        env,
        vaultProvider: options.vaultProvider,
        fetchImpl: options.fetchImpl,
        allowLocalhostHttp: options.allowLocalhostHttp,
        enableRealtimeWs: false,
      });
      try {
        const grants = await runtime.listGrantsDecrypted();
        atomicWriteFileSync(
          path.join(pluginDataDir, "local-grants-view.json"),
          JSON.stringify({ updatedAtMs: nowMs, grants }, null, 2),
        );
        return {
          delegatedToCore: true,
          status: "list_grants_completed",
          grantCount: grants.length,
        };
      } finally {
        runtime.close();
      }
    }

    // Mode 2b: Policy Violation / Anti-Tamper Report (`v0.5.0` Option A Fairness & L2)
    if (mode === "report-violation") {
      // A concurrent full sync may have already verified and retired this alert.
      if (env.AGY_FC_SYNC_REASON === "state_tamper_violation" &&
          options.violationKind === "state_tamper_detected" &&
          readLocalTamperStateSync(pluginDataDir).stateTamperCount === 0) {
        return {delegatedToCore:false, status:"violation_skipped"};
      }
      const runtime = new FamilyControlRuntime({
        pluginDataDir,
        pluginRootDir,
        localAppDataDir,
        userHomeDir,
        appDataDir,
        env,
        vaultProvider: options.vaultProvider,
        fetchImpl: options.fetchImpl,
        allowLocalhostHttp: options.allowLocalhostHttp,
        enableRealtimeWs: false,
      });
      try {
        const res = await runtime.reportPolicyViolation({
          violationKind: options.violationKind ?? "restricted_usage_attempt",
          ...(options.bucketId ? { bucketId: options.bucketId } : {}),
          ...(options.detailCode ? { detailCode: options.detailCode } : {}),
        });
        return {
          delegatedToCore: true,
          status: res?.ok ? "violation_reported" : "violation_skipped",
        };
      } finally {
        runtime.close();
      }
    }

    // Mode 3: Full delta sync + explicit `leaseAction` (default `{ op: "none" }`, `B-09`).
    // Coordinate ALL full `runDetachedSync` calls through the primary `sync-detached.lock`;
    // explicit `--lease-op` callers retry briefly so they run sequentially right after any
    // in-flight sync instead of racing `quota-state.json`.
    const primarySyncLock =
      leaseOp !== "none"
        ? await acquireSyncLockWithRetry(
            resolveSyncLockFilePath(pluginDataDir, "sync", "none"),
            "sync-lease",
            nowMs,
            options.syncLockWaitMs ?? SYNC_LOCK_LEASE_WAIT_MS,
          )
        : null;
    if (primarySyncLock && !primarySyncLock.acquired) {
      return { delegatedToCore: false, status: "skipped_locked" };
    }

    try {
      try {
        maybeHealIsolatedHostPluginLinks({
          pluginDataDir,
          pluginRootDir,
          env,
          userHomeDir,
          nowMs,
        });
      } catch {
        // Non-fatal auto-heal
      }

      const leaseAction = buildRuntimeLeaseAction({
        leaseOp,
        workload: options.workload,
        leaseId: options.leaseId,
        bucketId: options.bucketId,
      });

      const loader = options.coreRuntimeLoader ?? defaultLoadCoreRuntime;
      const coreMod = await loader();
      if (coreMod && typeof coreMod.runDetachedSync === "function") {
        await coreMod.runDetachedSync({
          ...(options.env ? { env } : {}),
          pluginDataDir,
          ...(pluginRootDir ? { pluginRootDir } : {}),
          ...(localAppDataDir ? { localAppDataDir } : {}),
          ...(userHomeDir !== os.homedir() ? { userHomeDir } : {}),
          ...(appDataDir ? { appDataDir } : {}),
          ...(options.transcriptPath ? { transcriptPath: options.transcriptPath } : {}),
          ...(options.conversationId ? { conversationId: options.conversationId } : {}),
          ...(options.vaultProvider ? { vaultProvider: options.vaultProvider } : {}),
          ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
          ...(options.allowLocalhostHttp !== undefined
            ? { allowLocalhostHttp: options.allowLocalhostHttp }
            : {}),
          ...(typeof options.hookTriggeredAtMs === "number"
            ? { hookTriggeredAtMs: options.hookTriggeredAtMs }
            : {}),
          ...(typeof options.hookTriggeredAtMac === "string"
            ? { hookTriggeredAtMac: options.hookTriggeredAtMac }
            : {}),
          ...(options.hookDesktopFpVerified ? { hookDesktopFpVerified: true } : {}),
          leaseAction,
        });
        return { delegatedToCore: true, status: "core_sync_completed" };
      }

      const fb = await runFallbackLocalQuotaRefresh(pluginDataDir, env, userHomeDir, options.conversationId);
      return { delegatedToCore: false, status: fb.mode };
    } finally {
      primarySyncLock?.release();
    }
  } catch {
    return { delegatedToCore: false, status: "swallowed_error" };
  } finally {
    lock.release();
  }
}

export interface ExecuteRefreshJobActionOptions {
  readonly pluginDataDir?: string;
  readonly pluginRootDir?: string;
  readonly localAppDataDir?: string;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly jobId?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly vaultProvider?: VaultProvider;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly allowLocalhostHttp?: boolean;
  readonly nowMs?: number;
}

/**
 * Claims and executes a single owner-requested remote device refresh job under a dedicated
 * lock file (`sync-detached.refresh-job.lock`) so normal background syncs never block urgent refresh jobs.
 */
export async function executeRefreshJobAction(
  options: ExecuteRefreshJobActionOptions = {},
): Promise<ExecuteDeviceRefreshJobResult & { readonly skippedLocked?: boolean }> {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const pluginRootDir = options.pluginRootDir ?? resolveHookPluginRootDir(env);
  const localAppDataDir =
    options.localAppDataDir ??
    (typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim()
      ? env.LOCALAPPDATA.trim()
      : undefined);
  const userHomeDir = options.userHomeDir ?? resolveWorkerUserHomeDir(env);
  const appDataDir =
    options.appDataDir ??
    (typeof env.APPDATA === "string" && env.APPDATA.trim() ? env.APPDATA.trim() : undefined);

  const lockPath = path.join(pluginDataDir, "sync-detached.refresh-job.lock");
  const lock = tryAcquireSyncLock(lockPath, "execute-refresh-job", nowMs);
  if (!lock.acquired) {
    return {
      ok: false,
      claimed: false,
      status: "no_job",
      skippedLocked: true,
    };
  }

  const runtime = new FamilyControlRuntime({
    pluginDataDir,
    pluginRootDir,
    localAppDataDir,
    userHomeDir,
    appDataDir,
    env,
    vaultProvider: options.vaultProvider,
    fetchImpl: options.fetchImpl,
    allowLocalhostHttp: options.allowLocalhostHttp,
    enableRealtimeWs: false,
  });
  try {
    const cleanJobId =
      typeof options.jobId === "string" && UUID_RE.test(options.jobId.trim())
        ? options.jobId.trim()
        : undefined;
    return await runtime.executeDeviceRefreshJob({
      ...(cleanJobId ? { jobId: cleanJobId } : {}),
      nowMs,
    });
  } finally {
    runtime.close();
    lock.release();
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

  if (action === "refresh-telemetry" || action === "refresh-live-telemetry") {
    const live = action === "refresh-live-telemetry";
    if (readExistingSnapshotFast(pluginDataDir)?.composerLocalStatsEnabled === false) {
      return {ok:false, conversationCount:0, profileUpdated:false};
    }
    const visibleConversationIds = actionArgs.slice(1, 13).filter(id => /^[a-z0-9_-]{8,128}$/i.test(id));
    if (live && (!visibleConversationIds.length || visibleConversationIds.some(id => !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)))) {
      return {ok:false, conversationCount:0, profileUpdated:false};
    }
    const conversationId = visibleConversationIds[0] ?? null;
    const nowMs = Date.now();
    const telemetry = collectLocalSessionTelemetry({
      conversationId,
      visibleConversationIds,
      visibleOnly: live,
      userHomeDir,
      env,
      nowMs,
    });
    if (live) {
      if (!telemetry || readExistingSnapshotFast(pluginDataDir)?.composerLocalStatsEnabled === false) {
        return {ok:false, conversationCount:0, profileUpdated:false};
      }
      saveLocalSessionTelemetry(pluginDataDir, telemetry);
      return {ok:true, conversationCount:Object.keys(telemetry.byConversation ?? {}).length, profileUpdated:false};
    }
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
    const targetMode = actionArgs[1] === "personal" ? "personal" : "family";
    const result = await checkWindowsAccountSwitchSafety({
      conn,
      lsOptions: lsOpts,
      peerActiveLeases: existing?.peerActiveLeases,
      targetMode,
      storageUnverified: existing?.storageUnverified ?? false,
      locale,
    });
    const payload = { ...result, checkedAtMs: Date.now() };
    atomicWriteFileSync(
      path.join(pluginDataDir, "switch-preflight.json"),
      JSON.stringify(payload, null, 2),
    );
    return { ok: true, ...payload };
  }

  if (action === "select-target") {
    const target = (actionArgs[1] ?? "").toLowerCase();
    const store = readLocalAccountProfiles(profilesPath);
    if (!/^[a-f0-9]{16}$/.test(target) || !store.profiles.some(p => p.profileKey === target)) {
      return {ok:false, error:"unknown_profile"};
    }
    atomicWriteFileSync(path.join(pluginDataDir, "switch-intent.json"), JSON.stringify({
      target, from:store.activeProfileKey, startedAtMs:Date.now(),
    }));
    return {ok:true};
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
      enableRealtimeWs: false,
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
      enableRealtimeWs: false,
    });
    try {
      const res = await runtime.requestQuotaOverride({ bucketId, extraPpm, reason });
      return { ...res };
    } finally {
      runtime.close();
    }
  }

  if (action === "self-boost") {
    const rawBucket = (actionArgs[1] ?? "3p-5h").trim();
    const bucketId = BUCKET_ID_RE.test(rawBucket) ? rawBucket : "3p-5h";
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env,
      enableRealtimeWs: false,
    });
    try {
      const res = await runtime.requestQuotaOverride({
        bucketId,
        extraPpm: 500_000,
        selfBoost: true,
      });
      return { ...res };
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
      enableRealtimeWs: false,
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

  if (action === "identity-probe") {
    const res = await identityProbeOnly({
      pluginDataDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env,
    });
    return { ...res };
  }

  if (action === "execute-refresh-job") {
    const rawJobId = (actionArgs[1] ?? "").trim();
    const jobId = rawJobId && UUID_RE.test(rawJobId) ? rawJobId : undefined;
    const res = await executeRefreshJobAction({
      pluginDataDir,
      pluginRootDir: resolveHookPluginRootDir(env),
      localAppDataDir,
      userHomeDir,
      appDataDir,
      ...(jobId ? { jobId } : {}),
      env,
    });
    return { ...res };
  }

  if (action === "refresh-accounts") {
    const nowMs = Date.now();
    const pluginRootDir = resolveHookPluginRootDir(env);
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      pluginRootDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env,
      enableRealtimeWs: false,
    });
    try {
      const snap = await runtime
        .refreshNow({ leaseAction: { op: "none" } })
        .catch(() => null);
      const synced = syncLocalAccountVaultAndPowertoolsInterop({
        pluginDataDir,
        userHomeDir,
        env,
        nowMs,
      });
      return {
        ok: true,
        mode: snap?.mode ?? readExistingSnapshotFast(pluginDataDir)?.mode ?? "local_only",
        activeProfileKey: synced.store.activeProfileKey,
        count: synced.store.profiles.length,
        activeBackedUp: synced.activeBackedUp,
        importedFromPowertools: synced.importedFromPowertools,
        updatedResetBuckets: synced.updatedResetBuckets,
      };
    } finally {
      runtime.close();
    }
  }

  if (action === "switch-account") {
    const profileKey = (actionArgs[1] ?? "").trim().toLowerCase();
    const pluginRootDir = resolveHookPluginRootDir(env);
    const res = await switchLocalAccount({
      pluginDataDir,
      pluginRootDir,
      profileKey,
      userHomeDir,
      appDataDir,
      env,
    });
    return {
      ok: res.ok,
      profileKey: res.profileKey,
      unchanged: res.unchanged ?? false,
      relaunching: res.relaunching ?? false,
      manualRestartRequired: res.manualRestartRequired ?? false,
      needsRelogin: res.needsRelogin ?? false,
      ...(res.errorCode ? { error: res.errorCode, errorCode: res.errorCode } : {}),
      ...(res.message ? { message: res.message } : {}),
      count: res.store.profiles.length,
    };
  }

  if (action === "prepare-add-account") {
    const pendingAlias = actionArgs.slice(1).join(" ").trim().slice(0, 32);
    const res = prepareAddLocalAccount({
      pluginDataDir,
      pendingAlias,
      userHomeDir,
      env,
    });
    return { ...res };
  }

  if (action === "complete-add-account") {
    const pluginRootDir = resolveHookPluginRootDir(env);
    const res = await completeAddLocalAccount({
      pluginDataDir,
      pluginRootDir,
      userHomeDir,
      appDataDir,
      env,
    });
    return {
      ok: res.ok,
      profileKey: res.profileKey,
      accountChanged: res.accountChanged,
      relaunching: res.relaunching,
      manualRestartRequired: res.manualRestartRequired,
      ...(res.errorCode ? { error: res.errorCode, errorCode: res.errorCode } : {}),
      ...(res.message ? { message: res.message } : {}),
      count: res.store.profiles.length,
    };
  }

  if (action === "relaunch-worker") {
    const jobPath = (actionArgs[1] ?? "").trim();
    const res = await runRelaunchWorkerJob(jobPath, { env });
    return { ...res };
  }

  if (action === "verify-integrity") {
    const rootDir = resolveHookPluginRootDir(env);
    const res = await verifyPluginIntegrity(rootDir);
    return { ok: true, ...res };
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
  const parsed = parseDetachedCliArgs(process.argv.slice(2));
  const isRelaunchWorker =
    parsed.kind === "action" && parsed.actionArgs?.[0] === "relaunch-worker";
  const safetyTimer = setTimeout(
    () => {
      process.exit(0);
    },
    isRelaunchWorker ? 65_000 : WORKER_MAX_LIFETIME_MS,
  );
  safetyTimer.unref?.();

  try {
    if (parsed.kind === "action") {
      const result = await executeDetachedAction(parsed.actionArgs ?? [], process.env);
      process.stdout.write(JSON.stringify(result) + "\n");
    } else {
      await executeDetachedSyncWorker({
        mode: parsed.mode,
        leaseOp: parsed.leaseOp,
        workload: parsed.workload,
        leaseId: parsed.leaseId,
        bucketId: parsed.bucketId,
        violationKind: parsed.violationKind,
        detailCode: parsed.detailCode,
        transcriptPath: parsed.transcriptPath,
        conversationId: parsed.conversationId,
        ...(typeof parsed.triggeredAtMs === "number"
          ? { hookTriggeredAtMs: parsed.triggeredAtMs }
          : {}),
        ...(parsed.triggeredAtMac
          ? { hookTriggeredAtMac: parsed.triggeredAtMac }
          : {}),
        ...(parsed.desktopFpVerified ? { hookDesktopFpVerified: true } : {}),
      });
    }
  } catch (err) {
    if (parsed.kind === "action") {
      process.stdout.write(
        JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "action_failed" }) + "\n",
      );
    }
  } finally {
    clearTimeout(safetyTimer);
    process.exitCode = 0;
  }
}
