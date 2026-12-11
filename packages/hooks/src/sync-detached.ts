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
  ACTIVE_IDENTITY_FILENAME,
  canRecordQuota,
  checkWindowsAccountSwitchSafety,
  collectLocalSessionTelemetry,
  computeStateSealMac,
  deriveLocalSealKey,
  deriveSubkeysFromMasterKey,
  discoverLocalLanguageServer as discoverCoreLocalLanguageServer,
  extractActiveIdentitySecurityFields,
  extractConfigSecurityFields,
  extractQuotaStateSecurityFields,
  FamilyControlRuntime,
  getDefaultVaultProvider,
  getUserStatusAndBlindIdentity,
  importEd25519PrivateKeyFromPkcs8,
  LocalConfigSchema,
  LocalStateDatabase,
  readAppStorageAccountInfoSync,
  removeLocalAccountProfile,
  resolveDefaultOutboundAuditLogPath,
  retrieveUserQuotaSummary,
  runDetachedSync,
  sanitizeViolationDetailCode,
  saveLocalSessionTelemetry,
  sealUnsignedLegacyStateFilesSync,
  sendAgentIdentityProbe,
  setLocalAccountAlias,
  upsertLocalAccountProfile,
  verifyPluginIntegrity,
  writeLocalSealKeySync,
  type LsClientOptions,
  type LocalConfig,
  type PolicyViolationKind,
  type RuntimeLeaseActionInput,
  type SyncTransportContext,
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
  ActiveIdentitySnapshot,
  QuotaStateSnapshot,
} from "@agy-family-control/core/src/schemas.ts";
import { atomicWriteFileSync } from "@agy-family-control/core/src/win32-fs-safe.ts";

import {
  type DetachedLeaseOp,
  type DetachedSyncMode,
  type DetachedWorkloadArg,
  parseQuotaStateSnapshotFast,
  resolveHookPluginDataDir,
  resolveHookPluginRootDir,
} from "./hook-runner.ts";

const WORKER_MAX_LIFETIME_MS = 25_000;
const LS_RPC_TIMEOUT_MS = 350;
export const SYNC_DETACHED_LOCK_STALE_MS = 60_000;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BUCKET_ID_RE = /^[a-z0-9][a-z0-9._-]{1,47}$/;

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
}

export interface IdentityProbeOnlyResult {
  readonly ok: boolean;
  readonly mode: AccountRuntimeMode;
  readonly recovered: boolean;
  readonly networkProbed: boolean;
  readonly accountMatched?: boolean;
  readonly status: string;
}

/**
 * Lightweight zero-telemetry identity probe (`B-08` & `B-18`):
 * - Checks local LS + `app_storage.json` identity first.
 * - If still a pre-registered personal account -> ZERO network requests!
 * - If unknown account -> calls ONLY `POST /api/v1/agent/identity-probe` (zero quota/events telemetry!).
 * - If switched back from `personal_bypass` to a matched family account -> recovers mode immediately!
 */
export async function identityProbeOnly(
  options: IdentityProbeOnlyOptions = {},
): Promise<IdentityProbeOnlyResult> {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const configPath = path.join(pluginDataDir, "config.json");
  const statePath = path.join(pluginDataDir, "quota-state.json");
  const existing = readExistingSnapshotFast(pluginDataDir);

  if (!fs.existsSync(configPath)) {
    return {
      ok: true,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: false,
      status: "not_enrolled",
    };
  }

  let config: LocalConfig;
  try {
    config = LocalConfigSchema.parse(JSON.parse(fs.readFileSync(configPath, "utf8")));
  } catch {
    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: false,
      status: "config_invalid",
    };
  }

  if (!config.familyId || !config.hubApiBaseUrl) {
    return {
      ok: true,
      mode: "local_only",
      recovered: false,
      networkProbed: false,
      status: "not_enrolled",
    };
  }

  const lsOpts = buildWorkerLsOptions(env, {
    userHomeDir: options.userHomeDir,
    appDataDir: options.appDataDir,
    localAppDataDir: options.localAppDataDir,
    fetchImpl: options.fetchImpl,
  });
  const conn = await discoverCoreLocalLanguageServer(lsOpts);
  if (!conn) {
    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: false,
      status: "ls_offline",
    };
  }

  const vault = options.vaultProvider ?? getDefaultVaultProvider();
  const secrets = vault.loadFamilyVault(config.familyId);
  if (!secrets) {
    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: false,
      status: "vault_missing",
    };
  }

  const derived = await deriveSubkeysFromMasterKey(secrets.kMasterRaw, config.familyId);
  const edPriv = await importEd25519PrivateKeyFromPkcs8(secrets.ed25519PrivateKeyPkcs8);
  const kSeal = deriveLocalSealKey(secrets.kMasterRaw, config.deviceId);
  try {
    sealUnsignedLegacyStateFilesSync(pluginDataDir, kSeal);
    writeLocalSealKeySync(pluginDataDir, kSeal);
  } catch {
    // Non-fatal
  }
  derived.zeroizeMasterKey();
  secrets.kMasterRaw.fill(0);
  secrets.ed25519PrivateKeyPkcs8.fill(0);

  const appStorageInfo = readAppStorageAccountInfoSync(lsOpts);
  const boundaryMs = Math.min(
    appStorageInfo.mtimeMs && appStorageInfo.mtimeMs > 0
      ? appStorageInfo.mtimeMs
      : nowMs,
    nowMs,
  );

  const userStatus = await getUserStatusAndBlindIdentity(conn, {
    kBlind: derived.kBlind,
    personalAccountBlindIds: config.personalAccountBlindIds,
    knownFamilyAccountBlindIds: config.knownFamilyAccountBlindIds,
    lsOptions: lsOpts,
  });

  const persistConfigSigned = (nextCfg: LocalConfig): void => {
    const knownSet = new Set(
      nextCfg.knownFamilyAccountBlindIds.map((id) => id.toLowerCase()),
    );
    const cleaned = LocalConfigSchema.parse({
      ...nextCfg,
      personalAccountBlindIds: nextCfg.personalAccountBlindIds.filter(
        (id) => !knownSet.has(id.toLowerCase()),
      ),
      reportingPaused: false,
    });
    const signed: LocalConfig = {
      ...cleaned,
      sealMac: computeStateSealMac(
        kSeal,
        "config",
        extractConfigSecurityFields(cleaned),
      ),
    };
    atomicWriteFileSync(configPath, JSON.stringify(signed, null, 2));
  };

  const persistActiveIdentity = (
    nextMode: AccountRuntimeMode,
    activeBlindId: string | null,
  ): void => {
    try {
      const base: Omit<ActiveIdentitySnapshot, "sealMac"> = {
        localFingerprint:
          userStatus.localIdentityFingerprint ??
          appStorageInfo.localIdentityFingerprint,
        accountBlindId: nextMode === "personal_bypass" ? null : activeBlindId,
        mode: nextMode,
        detectedAtMs: nowMs,
        appStorageMtimeMs: appStorageInfo.mtimeMs,
      };
      const signed: ActiveIdentitySnapshot = {
        ...base,
        sealMac: computeStateSealMac(
          kSeal,
          "active-identity",
          extractActiveIdentitySecurityFields(base),
        ),
      };
      atomicWriteFileSync(
        path.join(pluginDataDir, ACTIVE_IDENTITY_FILENAME),
        JSON.stringify(signed, null, 2),
      );
    } catch {
      // Non-fatal
    }
  };

  const recordTimelineBoundary = (
    accountOrBypass: string,
    tsMs: number,
  ): void => {
    let db: LocalStateDatabase | null = null;
    try {
      db = new LocalStateDatabase(pluginDataDir);
      db.recordAccountTimelineTransition(accountOrBypass, tsMs);
    } catch {
      // Non-fatal
    } finally {
      db?.close();
    }
  };

  const persistSnapshotMode = (
    nextMode: AccountRuntimeMode,
    activeBlindId: string | null,
  ): void => {
    persistActiveIdentity(nextMode, activeBlindId);
    if (!existing) return;
    const unsignedSnap: QuotaStateSnapshot = {
      ...existing,
      updatedAtMs: nowMs,
      lsVersion: conn.lsVersion ?? existing.lsVersion,
      mode: nextMode,
      activeAccountBlindId: nextMode === "personal_bypass" ? null : activeBlindId,
      confirmedAccountFingerprint: userStatus.storageConfirmedFingerprint,
      storageUnverified: userStatus.storageUnverified,
      reportingPaused: false,
    };
    const nextSnap: QuotaStateSnapshot = {
      ...unsignedSnap,
      sealMac: computeStateSealMac(
        kSeal,
        "quota-state",
        extractQuotaStateSecurityFields(unsignedSnap),
      ),
    };
    atomicWriteFileSync(statePath, JSON.stringify(nextSnap, null, 2));
  };

  if (!userStatus.signedIn || !userStatus.accountBlindId) {
    recordTimelineBoundary("local_bypass", boundaryMs);
    if (existing && existing.mode !== "signed_out") {
      persistSnapshotMode("signed_out", null);
    } else {
      persistActiveIdentity("signed_out", null);
    }
    return {
      ok: true,
      mode: "signed_out",
      recovered: false,
      networkProbed: false,
      status: "signed_out",
    };
  }

  const normalizedBlind = userStatus.accountBlindId.toLowerCase();
  const knownFamilySet = new Set(config.knownFamilyAccountBlindIds.map((id) => id.toLowerCase()));
  const wasBypassOrOffline =
    !existing ||
    existing.mode === "personal_bypass" ||
    existing.mode === "signed_out" ||
    existing.mode === "local_only";

  // v0.5.0 L3: `knownFamilyAccountBlindIds` STRICTLY takes precedence over `personalAccountBlindIds`!
  if (knownFamilySet.has(normalizedBlind)) {
    const nextMode: AccountRuntimeMode =
      existing?.mode === "restricted_family" ? "restricted_family" : "authorized_family";
    recordTimelineBoundary(normalizedBlind, nowMs);
    persistSnapshotMode(nextMode, normalizedBlind);
    if (wasBypassOrOffline && options.triggerSyncOnRecover !== false) {
      await runDetachedSync({
        pluginDataDir,
        localAppDataDir: options.localAppDataDir,
        userHomeDir: options.userHomeDir,
        appDataDir: options.appDataDir,
        vaultProvider: options.vaultProvider,
        fetchImpl: options.fetchImpl,
        allowLocalhostHttp: options.allowLocalhostHttp,
        leaseAction: { op: "none" },
      }).catch(() => {});
    }
    return {
      ok: true,
      mode: nextMode,
      recovered: wasBypassOrOffline,
      networkProbed: false,
      accountMatched: true,
      status: wasBypassOrOffline ? "recovered_known_family" : "already_family",
    };
  }

  if (userStatus.isPreRegisteredPersonalBypass) {
    recordTimelineBoundary("local_bypass", boundaryMs);
    if (existing && existing.mode !== "personal_bypass") {
      persistSnapshotMode("personal_bypass", null);
    } else {
      persistActiveIdentity("personal_bypass", null);
    }
    return {
      ok: true,
      mode: "personal_bypass",
      recovered: false,
      networkProbed: false,
      accountMatched: false,
      status: "still_personal_bypass",
    };
  }

  // Pessimistic boundary BEFORE probing an unconfirmed account so zero non-family tokens spill
  recordTimelineBoundary("local_bypass", boundaryMs);

  // Unknown account: send strictly zero-telemetry `POST /api/v1/agent/identity-probe` (`B-18`)
  const effectiveEnv = options.localAppDataDir
    ? { ...env, LOCALAPPDATA: options.localAppDataDir }
    : env;
  const syncCtx: SyncTransportContext = {
    hubApiBaseUrl: config.hubApiBaseUrl,
    familyId: config.familyId,
    deviceId: config.deviceId,
    ed25519PrivateKey: edPriv,
    kE2ee: derived.kE2ee,
    auditFilePath: resolveDefaultOutboundAuditLogPath(effectiveEnv),
    allowLocalhostHttp: options.allowLocalhostHttp,
    fetchImpl: options.fetchImpl,
    clockOffsetMs: config.clockOffsetMs,
    proxyUrl: config.proxyUrl,
    onClockOffsetUpdated: (nextOffsetMs) => {
      if (config.clockOffsetMs !== nextOffsetMs) {
        config = LocalConfigSchema.parse({ ...config, clockOffsetMs: nextOffsetMs });
        persistConfigSigned(config);
      }
    },
  };

  try {
    const probeRes = await sendAgentIdentityProbe({
      ctx: syncCtx,
      accountBlindId: normalizedBlind,
      nowMs,
    });
    if (probeRes.response) {
      if (!probeRes.response.accountMatched) {
        const nextPersonal = Array.from(
          new Set([...config.personalAccountBlindIds, normalizedBlind]),
        ).slice(0, 32);
        config = LocalConfigSchema.parse({
          ...config,
          personalAccountBlindIds: nextPersonal,
        });
        persistConfigSigned(config);
        persistSnapshotMode("personal_bypass", null);
        return {
          ok: true,
          mode: "personal_bypass",
          recovered: false,
          networkProbed: true,
          accountMatched: false,
          status: "classified_personal_bypass",
        };
      }

      const nextKnown = Array.from(
        new Set([...config.knownFamilyAccountBlindIds, normalizedBlind]),
      ).slice(0, 16);
      config = LocalConfigSchema.parse({
        ...config,
        knownFamilyAccountBlindIds: nextKnown,
      });
      persistConfigSigned(config);

      const nextMode: AccountRuntimeMode =
        probeRes.response.accessPolicy === "restricted"
          ? "restricted_family"
          : "authorized_family";
      recordTimelineBoundary(normalizedBlind, nowMs);
      persistSnapshotMode(nextMode, normalizedBlind);

      if (
        wasBypassOrOffline &&
        nextMode === "authorized_family" &&
        options.triggerSyncOnRecover !== false
      ) {
        await runDetachedSync({
          pluginDataDir,
          localAppDataDir: options.localAppDataDir,
          userHomeDir: options.userHomeDir,
          appDataDir: options.appDataDir,
          vaultProvider: options.vaultProvider,
          fetchImpl: options.fetchImpl,
          allowLocalhostHttp: options.allowLocalhostHttp,
          leaseAction: { op: "none" },
        }).catch(() => {});
      }

      return {
        ok: true,
        mode: nextMode,
        recovered: wasBypassOrOffline,
        networkProbed: true,
        accountMatched: true,
        status: wasBypassOrOffline ? "recovered_via_probe" : "confirmed_family",
      };
    }

    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: true,
      status: probeRes.notSupported404 ? "probe_not_supported" : "probe_empty",
    };
  } catch {
    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: true,
      status: "probe_network_error",
    };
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
  readonly coreRuntimeLoader?: () => Promise<{
    runDetachedSync?: (opts: {
      pluginDataDir: string;
      pluginRootDir?: string;
      localAppDataDir?: string;
      userHomeDir?: string;
      appDataDir?: string;
      transcriptPath?: string;
      conversationId?: string;
      leaseAction?: RuntimeLeaseActionInput;
    }) => Promise<unknown>;
  } | null>;
}

interface DiscoveredLocalLs {
  readonly baseUrl: string;
  readonly csrfToken: string;
  readonly lsVersion: string | null;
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

  const entries: Array<{ fullPath: string; mtimeMs: number }> = [];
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

    // Mode 3: Full delta sync + explicit `leaseAction` (default `{ op: "none" }`, `B-09`)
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
        pluginDataDir,
        ...(pluginRootDir ? { pluginRootDir } : {}),
        ...(localAppDataDir ? { localAppDataDir } : {}),
        ...(userHomeDir !== os.homedir() ? { userHomeDir } : {}),
        ...(appDataDir ? { appDataDir } : {}),
        ...(options.transcriptPath ? { transcriptPath: options.transcriptPath } : {}),
        ...(options.conversationId ? { conversationId: options.conversationId } : {}),
        leaseAction,
      });
      return { delegatedToCore: true, status: "core_sync_completed" };
    }

    const fb = await runFallbackLocalQuotaRefresh(pluginDataDir, env, options.conversationId);
    return { delegatedToCore: false, status: fb.mode };
  } catch {
    return { delegatedToCore: false, status: "swallowed_error" };
  } finally {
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
  const safetyTimer = setTimeout(() => {
    process.exit(0);
  }, WORKER_MAX_LIFETIME_MS);
  safetyTimer.unref?.();

  const parsed = parseDetachedCliArgs(process.argv.slice(2));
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
