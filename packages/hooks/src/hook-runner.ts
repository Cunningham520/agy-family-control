/**
 * Antigravity Lifecycle Hook Runner v0.7.0
 * (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, `Stop`).
 *
 * Enforces the Unbreakable Hook Engineering Rules (`02-TECHNICAL-MAINTENANCE` #3):
 *   1. Fail-Open `exit 0`: Any error, corrupt state, unknown event, or timeout outputs the strict
 *      event-aware pass-through payload (`{"decision":"allow"}` for `PreToolUse`/`Stop`, `{}` otherwise) and exits `0`.
 *   2. `<20ms` Hot Path & `280ms` Hard Internal Timeout (well under `hooks.json` 5s timeout, resisting Windows Defender spikes):
 *      Zero external HTTP calls, ZERO `node:sqlite`, ZERO `node:net`, ZERO `zod`; reads only `${PLUGIN_DATA}/quota-state.json`.
 *   3. ProtoJSON Safety & Zero-Token UX:
 *      NEVER emits `systemMessage.metadata` (prevents Antigravity protobuf map-walker panic / fail-open),
 *      NEVER emits `additionalContext`, NEVER auto-downgrades models (`overwrite.model` permanently removed),
 *      evaluates guardrails BEFORE throttled non-fsync heartbeat writes, supports 0-token `/fc` slash commands,
 *      enforces per-pool `lockedBuckets` alongside account-wide Paid Prompt Credits hard-lock, and isolates debounce keys in
 *      `<artifactDirectoryPath>/scratch/.agy-fc-notified.json` (`${conversationId}:${bucketId}` & `lease:${conversationId}`).
 */

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  hasAliveDesktopHubFileFastSync,
  hasExplicitCliOrAcpEnvHints,
  hasSafeStateFilesSync,
  isValidActiveCliProbeLockSync,
  readActiveIdentityFastSync,
  readAppStorageAccountInfoFastSync,
  readCliDaemonMtimeFastSync,
  SURFACE_SCOPED_PLUGIN_DATA_RE,
} from "@agy-family-control/core/app-storage-fast";
import {
  formatBucketTitle,
  formatDualResetTime,
  isFlowBucket,
} from "@agy-family-control/core/src/bucket-labels.ts";
import {
  computeStateSealMac,
  extractHookHeartbeatSecurityFields,
  extractHookTriggerSecurityFields,
  extractQuotaStateSecurityFields,
  verifyStateSealMac,
} from "@agy-family-control/core/src/crypto-e2ee.ts";
import {
  classifyModelBucketGroup,
  defaultFiveHourBucketForGroup,
  defaultWeeklyBucketForGroup,
} from "@agy-family-control/core/src/pricing-catalog.ts";
import {
  classifyQuotaAlertTier,
  computeEffectiveMemberBudget,
  doesBucketLockApply,
  evaluateTurnGuardrail,
  formatQuotaTierLabel,
  currentBucketLocks,
  currentMemberBudget,
  PPM_SCALE,
  QUOTA_ALERT_TIERS,
} from "@agy-family-control/core/src/quota-engine.ts";
import type {
  AccountRuntimeMode,
  ActiveLease,
  LocalQuotaBucketState,
  MemberBucketBudgetView,
  PolicyViolationKind,
  QuietHoursConfig,
  QuotaStateSnapshot,
} from "@agy-family-control/core/src/schemas.ts";
import {
  defaultFastStateRetryDelays,
  readBoundedUtf8File,
  readBoundedUtf8FileSync,
  resolveSafeNodeExecutable,
} from "@agy-family-control/core/src/win32-fs-safe.ts";

export const HOOK_CLIENT_VERSION = "0.9.1";
export const HOOK_INTERNAL_TIMEOUT_MS = 280;
export const HOOK_HEARTBEAT_THROTTLE_MS = 5_000;
export const SIDECAR_HEARTBEAT_STALE_MS = 90_000;
export const LEASE_RENEW_INTERVAL_MS = 50_000;
const HOOK_HEARTBEAT_FILENAME = "hook-heartbeat.json";
const LOCAL_SEAL_KEY_FILENAME = "local-seal.key";
const TAMPER_STATE_FILENAME = "tamper-state.json";
const SEAL_MIGRATED_MARKER_FILENAME = ".seal-v1-migrated";
const LEASE_MAX_TTL_MS = 180_000;
const MAX_STATE_FILE_BYTES = 128 * 1024;
const MAX_HEARTBEAT_FILE_BYTES = 8 * 1024;
const MAX_STDIN_BYTES = 256 * 1024;
const SESSION_WARMUP_STALE_MS = 60_000;
const POST_INVOCATION_REFRESH_STALE_MS = 30_000;
const STOP_IDLE_COALESCE_MS = 3_000;
const IDENTITY_PROBE_COALESCE_MS = 5_000;
export const PERSONAL_BYPASS_LOCAL_QUOTA_STALE_MS = 10 * 60_000;
const RUNAWAY_LOOP_MIN_INVOCATIONS = 10;

const HEAVY_INTENT_RE = /(?:^|\s)\/(?:swarm|goal)\b/i;
const SWARM_INTENT_RE = /(?:^|\s)\/swarm\b/i;
const FC_SLASH_CMD_RE = /^\/fc(?:\s+(status|leases|doctor|open|help|\?))?\s*$/i;

/**
 * Hard-lock, per-pool lock, and restricted reason codes that MUST block immediately on ANY `invocationNum >= 0`
 * in BOTH `PreInvocation` and `PostInvocation` (`B-14c`, `01-P1-14`).
 */
const IMMEDIATE_HARD_BLOCK_REASONS = new Set<string>([
  "ZERO_CREDIT_BURN_HARD_LOCK",
  "PROMPT_CREDITS_DROP_LOCK",
  "RESTRICTED_ZERO_QUOTA_ACCOUNT",
  "POOL_BUCKET_LOCKED",
]);

export type SupportedHookEventName =
  | "SessionStart"
  | "PreInvocation"
  | "PreToolUse"
  | "PostToolUse"
  | "PostInvocation"
  | "Stop";

export type DetachedSyncMode =
  | "sync"
  | "identity-probe"
  | "list-grants"
  | "report-violation";
export type DetachedLeaseOp = "none" | "acquire" | "renew" | "release";
export type DetachedWorkloadArg = "heavy_swarm" | "heavy_goal" | "standard";

export interface HookToolCallPayload {
  readonly id?: string;
  readonly name?: string;
  readonly args?: Record<string, unknown>;
}

export interface HookStdinPayload {
  readonly conversationId?: string;
  readonly workspacePaths?: readonly string[];
  readonly transcriptPath?: string;
  readonly artifactDirectoryPath?: string;
  readonly modelName?: string;
  readonly lastUserInput?: string;
  readonly hookEventName?: string;
  readonly cwd?: string;
  // PreInvocation & PostInvocation
  readonly invocationNum?: number;
  readonly initialNumSteps?: number;
  // PreToolUse & PostToolUse
  readonly toolCall?: HookToolCallPayload;
  readonly stepIdx?: number;
  // PostToolUse & Stop
  readonly error?: string;
  // Stop
  readonly executionNum?: number;
  readonly terminationReason?: string;
  readonly fullyIdle?: boolean;
  readonly continuationActive?: boolean;
}

export interface InjectStepItem {
  readonly errorMessage?: {
    readonly userMessage: string;
  };
  readonly systemMessage?: {
    readonly systemMessage: string;
  };
}

export interface HookProtoJsonOutput {
  readonly injectSteps?: readonly InjectStepItem[];
  readonly terminationBehavior?: "" | "terminate";
  readonly decision?: "allow" | "deny" | "ask" | "force_ask";
  readonly reason?: string;
  readonly overwrite?: Record<string, unknown>;
  readonly overwriteResult?: string;
}

export interface DetachedSpawnRequest {
  readonly transcriptPath: string;
  readonly conversationId: string;
  readonly pluginDataDir: string;
  readonly pluginRootDir: string;
  readonly reason:
    | "session_start"
    | "session_start_identity_probe"
    | "account_switch_identity_probe"
    | "personal_bypass_local_quota_refresh"
    | "pre_invocation_refresh"
    | "pre_invocation_lease"
    | "post_tool_use_lease"
    | "post_invocation"
    | "post_invocation_lease_renew"
    | "stop_idle"
    | "restricted_violation"
    | "state_tamper_refresh"
    | "state_tamper_violation";
  readonly mode?: DetachedSyncMode;
  readonly leaseOp?: DetachedLeaseOp;
  readonly workload?: DetachedWorkloadArg;
  readonly leaseId?: string;
  readonly bucketId?: string;
  readonly violationKind?: PolicyViolationKind;
  readonly detailCode?: string;
  readonly triggeredAtMs?: number;
  readonly triggeredAtMac?: string;
  readonly desktopFpVerified?: boolean;
}

export interface LocalActiveLeaseState {
  readonly leaseId: string;
  readonly conversationId: string;
  readonly bucketId: string;
  readonly workloadKind: "heavy_swarm" | "heavy_goal";
  readonly acquiredAtMs: number;
  readonly lastRenewedAtMs: number;
  readonly activeWorkers: number;
}

export interface HookHeartbeatRecord {
  readonly version: string;
  readonly hookSeq: number;
  readonly lastTriggeredAtMs: number;
  readonly lastEvent: string;
  readonly pid: number;
  readonly sealMac?: string;
}

export interface ExecuteHookOptions {
  readonly eventName: string;
  readonly input: HookStdinPayload;
  readonly pluginDataDir?: string;
  readonly pluginRootDir?: string;
  readonly nowMs?: number;
  readonly timeoutMs?: number;
  readonly stdinOverflowed?: boolean;
  readonly readStateFileAsync?: (stateFilePath: string) => Promise<string | null>;
  readonly onSpawnDetached?: (req: DetachedSpawnRequest) => void;
  readonly env?: NodeJS.ProcessEnv;
}

interface ConversationNotifiedRecord {
  notifiedBands: string[];
  windowResetAtMs: number | null;
  updatedAtMs: number;
}

type NotifiedStoreMap = Record<string, ConversationNotifiedRecord>;

/**
 * Returns the strict fail-open / pass-through ProtoJSON payload for a given hook event.
 * Per `hooks.md` (§1 line 221 & §6 line 464), `PreToolUse` and `Stop` require an explicit
 * non-empty `decision` string (`"allow"`), whereas `SessionStart`, `PreInvocation`,
 * `PostToolUse`, and `PostInvocation` accept `{}`.
 */
export function defaultPassThroughOutput(
  eventName: string | null | undefined,
): HookProtoJsonOutput {
  const normalized = typeof eventName === "string" ? eventName.trim() : "";
  if (normalized === "PreToolUse" || normalized === "Stop") {
    return { decision: "allow" };
  }
  return {};
}

/**
 * Resolves the unified canonical user-level plugin data directory (`P1-L3`),
 * matching `@agy-family-control/core`'s `resolveCanonicalPluginDataDir`:
 *   - Windows: `%LOCALAPPDATA%\agy-family-control\state`
 *   - macOS: `~/Library/Application Support/agy-family-control`
 *   - Linux: `$XDG_CONFIG_HOME/agy-family-control` or `~/.config/agy-family-control`
 */
export function resolveCanonicalHookDataDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string {
  const override =
    env.AGY_FC_DATA_DIR_OVERRIDE?.trim() || env.AGY_FC_STATE_DIR?.trim();
  if (override) {
    return path.resolve(override);
  }
  const home = (platform === "win32" ? env.USERPROFILE?.trim() : env.HOME?.trim()) ||
    env.HOME?.trim() || env.USERPROFILE?.trim() || os.homedir();
  if (platform === "win32") {
    const localAppData =
      (typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim().length > 0
        ? env.LOCALAPPDATA.trim()
        : "") || path.join(home, "AppData", "Local");
    return path.join(localAppData, "agy-family-control", "state");
  }
  if (platform === "darwin") {
    return path.join(
      home,
      "Library",
      "Application Support",
      "agy-family-control",
      "state",
    );
  }
  const xdgState =
    typeof env.XDG_STATE_HOME === "string" && path.isAbsolute(env.XDG_STATE_HOME.trim())
      ? env.XDG_STATE_HOME.trim()
      : path.join(home, ".local", "state");
  return path.join(xdgState, "agy-family-control");
}

/**
 * Resolves `${PLUGIN_DATA}` directory consistently across Hook, MCP Server, CLI, and Sidecar environments.
 * Redirects surface-scoped Antigravity `plugin_data` dirs (Desktop `antigravity`, CLI `antigravity-cli`,
 * IDE `antigravity-ide`, hosted ACP `antigravity-acp`, Remote-SSH `antigravity-remote`, T3 Code profiles,
 * and Orca `agy-sessions` / `.gemini/sessions`) to the unified canonical data directory to eliminate
 * cross-surface split-brain (`P1-L3`), while preserving populated legacy/pre-v0.9.0 enrollments until
 * canonical state is initialized and honoring explicit overrides or custom test sandboxes.
 */
export function resolveHookPluginDataDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string {
  const override =
    env.AGY_FC_DATA_DIR_OVERRIDE?.trim() || env.AGY_FC_STATE_DIR?.trim();
  if (override) {
    return path.resolve(override);
  }
  let redirectedSourceDir: string | null = null;
  const candidates = [env.AGY_FC_PLUGIN_DATA, env.PLUGIN_DATA];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      const trimmed = c.trim();
      if (!SURFACE_SCOPED_PLUGIN_DATA_RE.test(trimmed)) {
        return path.resolve(trimmed);
      }
      redirectedSourceDir = trimmed;
      break;
    }
  }
  const canonical = resolveCanonicalHookDataDir(env, platform);
  if (hasSafeStateFilesSync(canonical)) {
    return canonical;
  }
  const home =
    (platform === "win32" ? env.USERPROFILE?.trim() : env.HOME?.trim()) ||
    env.HOME?.trim() ||
    env.USERPROFILE?.trim() ||
    os.homedir();
  const legacyDir = path.join(home, ".gemini", "antigravity", "plugin_data", "agy-family-control");
  if (hasSafeStateFilesSync(legacyDir)) {
    return legacyDir;
  }
  if (
    redirectedSourceDir &&
    path.isAbsolute(redirectedSourceDir) &&
    hasSafeStateFilesSync(redirectedSourceDir)
  ) {
    return path.resolve(redirectedSourceDir);
  }
  return canonical;
}

export function resolveHookPluginRootDir(env: NodeJS.ProcessEnv = process.env): string {
  const candidates = [env.AGY_FC_PLUGIN_ROOT, env.PLUGIN_ROOT];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  // Detached workers may run in a project directory outside the plugin.
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
}

/**
 * Checks whether `sidecars/monitor/main.mjs` has written a fresh heartbeat within 90s (`D-07`).
 * Per `ui-plugin-navigation/SKILL.md`, `sidecar://` pills MUST ONLY be emitted when the sidecar is live!
 */
export function isSidecarHeartbeatFresh(
  pluginDataDir: string,
  nowMs: number = Date.now(),
): boolean {
  try {
    const hbPath = path.join(pluginDataDir, "sidecar-heartbeat.json");
    const content = readBoundedUtf8FileSync(
      hbPath,
      MAX_HEARTBEAT_FILE_BYTES,
      defaultFastStateRetryDelays(),
    );
    if (content === null) {
      return false;
    }
    const parsed = JSON.parse(content) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return false;
    }
    const rawPid = typeof parsed.pid === "number" ? parsed.pid : null;
    if (rawPid !== null && Number.isInteger(rawPid) && rawPid > 0) {
      try {
        process.kill(rawPid, 0);
        return true;
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code === "EPERM") {
          return true;
        }
        // Fall through to timestamp freshness check (e.g. synthetic test fixtures)
      }
    }
    const rawTs =
      typeof parsed.heartbeatMs === "number"
        ? parsed.heartbeatMs
        : typeof parsed.heartbeatAtMs === "number"
          ? parsed.heartbeatAtMs
          : typeof parsed.updatedAtMs === "number"
            ? parsed.updatedAtMs
            : null;
    if (rawTs === null || !Number.isFinite(rawTs)) {
      return false;
    }
    return nowMs - rawTs < SIDECAR_HEARTBEAT_STALE_MS && rawTs <= nowMs + 60_000;
  } catch {
    return false;
  }
}

// Re-read this small key on every check, including after a same-size replacement.
function readLocalSealKeyFastSync(pluginDataDir: string): Buffer | null {
  const keyPath = path.join(pluginDataDir, LOCAL_SEAL_KEY_FILENAME);
  const content = readBoundedUtf8FileSync(
    keyPath,
    256,
    defaultFastStateRetryDelays(),
  );
  if (content === null) {
    return null;
  }
  const raw = content.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(raw)) {
    return null;
  }
  return Buffer.from(raw, "hex");
}

function readLocalTamperCountFastSync(pluginDataDir: string): {
  stateTamperCount: number;
  lastTamperAtMs: number | null;
  lastDetailCode: string | null;
} {
  const filePath = path.join(pluginDataDir, TAMPER_STATE_FILENAME);
  try {
    const content = readBoundedUtf8FileSync(
      filePath,
      16 * 1024,
      defaultFastStateRetryDelays(),
    );
    if (content === null) {
      return { stateTamperCount: 0, lastTamperAtMs: null, lastDetailCode: null };
    }
    const parsed = JSON.parse(content) as Record<
      string,
      unknown
    > | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { stateTamperCount: 0, lastTamperAtMs: null, lastDetailCode: null };
    }
    return {
      stateTamperCount:
        typeof parsed.stateTamperCount === "number" &&
        Number.isInteger(parsed.stateTamperCount) &&
        parsed.stateTamperCount >= 0
          ? parsed.stateTamperCount
          : 0,
      lastTamperAtMs:
        typeof parsed.lastTamperAtMs === "number" &&
        Number.isFinite(parsed.lastTamperAtMs)
          ? Math.trunc(parsed.lastTamperAtMs)
          : null,
      lastDetailCode:
        typeof parsed.lastDetailCode === "string"
          ? parsed.lastDetailCode.slice(0, 64)
          : null,
    };
  } catch {
    return { stateTamperCount: 0, lastTamperAtMs: null, lastDetailCode: null };
  }
}

function recordLocalTamperEventFastSync(
  pluginDataDir: string,
  detailCode: string,
  nowMs: number = Date.now(),
): void {
  const current = readLocalTamperCountFastSync(pluginDataDir);
  const next = {
    stateTamperCount: current.stateTamperCount + 1,
    lastTamperAtMs: Math.trunc(nowMs),
    lastDetailCode: detailCode.slice(0, 64),
  };
  try {
    if (fs.existsSync(pluginDataDir)) {
      writeHeartbeatFastNoFsync(
        path.join(pluginDataDir, TAMPER_STATE_FILENAME),
        JSON.stringify(next),
      );
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Fast non-fsync tmp+rename write for high-frequency hook metadata (`hook-heartbeat.json`,
 * `tamper-state.json`, active lease state, and debounce stores).
 * Deliberately avoids `fs.fsyncSync` and `Atomics.wait` sleep backoff so concurrent `/swarm`
 * hook invocations NEVER hit the 280ms internal fail-open deadline (`P1-L2`).
 */
function writeHeartbeatFastNoFsync(targetPath: string, jsonPayload: string, mode: number = 0o600): void {
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}.tmp`;
  try {
    fs.writeFileSync(tmpPath, jsonPayload, { encoding: "utf8", mode });
    try {
      fs.renameSync(tmpPath, targetPath);
    } catch {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
      // Leave the previous complete record in place on sharing violations.
    }
  } catch {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Ignore cleanup failure
    }
  }
}

function hasCompletedSealMigration(pluginDataDir: string): boolean {
  const markerPath = path.join(pluginDataDir, SEAL_MIGRATED_MARKER_FILENAME);
  if (fs.existsSync(markerPath)) {
    return true;
  }
  const hbPath = path.join(pluginDataDir, HOOK_HEARTBEAT_FILENAME);
  try {
    const content = readBoundedUtf8FileSync(
      hbPath,
      MAX_HEARTBEAT_FILE_BYTES,
      defaultFastStateRetryDelays(),
    );
    if (content !== null) {
      const parsed = JSON.parse(content) as Record<
        string,
        unknown
      > | null;
      if (parsed && typeof parsed.sealMac === "string" && /^[0-9a-f]{64}$/.test(parsed.sealMac)) {
        return true;
      }
    }
  } catch {
    // Ignore corrupt heartbeat
  }
  return false;
}

function markSealMigrationCompletedBestEffort(pluginDataDir: string): void {
  try {
    if (!fs.existsSync(pluginDataDir)) return;
    const markerPath = path.join(pluginDataDir, SEAL_MIGRATED_MARKER_FILENAME);
    if (!fs.existsSync(markerPath)) {
      writeHeartbeatFastNoFsync(markerPath, `v1\n`);
    }
  } catch {
    // Non-fatal
  }
}

function migrateUnsignedLegacyQuotaStateOnDiskBestEffort(
  pluginDataDir: string,
  sealKey: Buffer,
  state: QuotaStateSnapshot,
): void {
  try {
    const statePath = path.join(pluginDataDir, "quota-state.json");
    const content = readBoundedUtf8FileSync(
      statePath,
      MAX_STATE_FILE_BYTES,
      defaultFastStateRetryDelays(),
    );
    if (content === null) return;
    const raw = JSON.parse(content) as Record<
      string,
      unknown
    > | null;
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || typeof raw.sealMac === "string") {
      return;
    }
    const sealMac = computeStateSealMac(
      sealKey,
      "quota-state",
      extractQuotaStateSecurityFields(state),
    );
    writeHeartbeatFastNoFsync(statePath, JSON.stringify({ ...raw, sealMac }, null, 2));
  } catch {
    // Non-fatal one-time migration
  }
}

/**
 * Verifies the local DPAPI-HMAC seal on `quota-state.json` in `<0.3ms` (`v0.7.0` L2 anti-tamper).
 * - Preserves backward compatibility with unsigned legacy v0.4.0 fixtures (no `local-seal.key` and no `sealMac`).
 * - Implements `P0-8` one-time v0.4 -> v0.5+/v0.7 seal migration grace: when `local-seal.key` exists and
 *   a first-seen legacy `quota-state.json` has no `sealMac` before migration has completed, seals it in place
 *   instead of permanently latching `quota_state_seal_stripped`. Subsequent stripping IS detected as tamper!
 */
export function verifyQuotaStateSealFast(
  state: QuotaStateSnapshot,
  pluginDataDir: string,
): { valid: boolean; detailCode: string | null; legacyMigrated?: boolean } {
  const sealKey = readLocalSealKeyFastSync(pluginDataDir);
  if (sealKey) {
    if (!state.sealMac) {
      if (!hasCompletedSealMigration(pluginDataDir)) {
        migrateUnsignedLegacyQuotaStateOnDiskBestEffort(pluginDataDir, sealKey, state);
        markSealMigrationCompletedBestEffort(pluginDataDir);
        return { valid: true, detailCode: null, legacyMigrated: true };
      }
      return { valid: false, detailCode: "quota_state_seal_stripped" };
    }
    const ok = verifyStateSealMac(
      sealKey,
      "quota-state",
      extractQuotaStateSecurityFields(state),
      state.sealMac,
    );
    if (ok) {
      return { valid: true, detailCode: null };
    }
    return { valid: false, detailCode: "quota_state_seal_mismatch" };
  }
  if (state.sealMac) {
    return { valid: false, detailCode: "local_seal_key_missing" };
  }
  return { valid: true, detailCode: null };
}

/**
 * Records signed monotonic `hookSeq` and last hook trigger timestamp in `${PLUGIN_DATA}/hook-heartbeat.json`
 * (`v0.7.0` L4 Hook liveness attestation + Health Doctor `U23`).
 * Runs POST-evaluation with zero `fsyncSync` and 5s throttling on high-frequency non-blocking hooks (`P1-L2`).
 */
function recordHookHeartbeatBestEffort(
  pluginDataDir: string,
  eventName: string,
  nowMs: number,
  sealKey: Buffer | null,
  opts?: {
    readonly isBlockingDecision?: boolean;
    readonly invocationNum?: number;
  },
): void {
  if (!eventName) {
    return;
  }
  try {
    if (!fs.existsSync(pluginDataDir)) {
      return;
    }
    const hbPath = path.join(pluginDataDir, HOOK_HEARTBEAT_FILENAME);
    let prevSeq = 0;
    let previousWasTurnStart = false;
    let prevLastTriggeredAtMs: number | null = null;
    const prevContent = readBoundedUtf8FileSync(
      hbPath,
      MAX_HEARTBEAT_FILE_BYTES,
      defaultFastStateRetryDelays(),
    );
    if (prevContent !== null) {
      try {
        const prev = JSON.parse(prevContent) as Record<
          string,
          unknown
        > | null;
        if (prev && typeof prev === "object" && !Array.isArray(prev)) {
          const rawSeq =
            typeof prev.hookSeq === "number" &&
            Number.isSafeInteger(prev.hookSeq) &&
            prev.hookSeq >= 0 && prev.hookSeq < Number.MAX_SAFE_INTEGER
              ? prev.hookSeq
              : 0;
          const rawTs =
            typeof prev.lastTriggeredAtMs === "number" &&
            Number.isFinite(prev.lastTriggeredAtMs)
              ? prev.lastTriggeredAtMs
              : null;
          previousWasTurnStart = prev.lastEvent === "PreInvocation" && prev.version === HOOK_CLIENT_VERSION;
          prevLastTriggeredAtMs = sealKey && !prev.sealMac ? null : rawTs;
          if (sealKey && typeof prev.sealMac === "string") {
            const validPrev = verifyStateSealMac(
              sealKey,
              "hook-heartbeat",
              extractHookHeartbeatSecurityFields({
                version:
                  typeof prev.version === "string"
                    ? prev.version
                    : HOOK_CLIENT_VERSION,
                hookSeq: rawSeq,
                lastTriggeredAtMs: rawTs ?? 0,
                lastEvent:
                  typeof prev.lastEvent === "string" ? prev.lastEvent : "",
              }),
              prev.sealMac,
            );
            if (!validPrev) {
              // Old enrollment keys can leave a stale heartbeat. Never trust its
              // timestamp to suppress this write. Liveness is checked independently by the hub.
              prevLastTriggeredAtMs = null;
            }
          }
          prevSeq = rawSeq;
        }
      } catch {
        // Ignore corrupt previous heartbeat
      }
    }

    const isCriticalEvent =
      eventName === "SessionStart" ||
      eventName === "Stop" ||
      (eventName === "PreInvocation" && !previousWasTurnStart && (opts?.invocationNum ?? 0) === 0);
    const isBlockingDecision = Boolean(opts?.isBlockingDecision);
    const elapsedMs =
      prevLastTriggeredAtMs !== null
        ? nowMs - prevLastTriggeredAtMs
        : Number.POSITIVE_INFINITY;
    const shouldWrite =
      prevLastTriggeredAtMs === null ||
      isCriticalEvent ||
      isBlockingDecision ||
      elapsedMs >= HOOK_HEARTBEAT_THROTTLE_MS ||
      elapsedMs < 0;
    if (!shouldWrite) {
      return;
    }

    const nextSeq = prevSeq + 1;
    const baseRecord: Omit<HookHeartbeatRecord, "sealMac"> = {
      version: HOOK_CLIENT_VERSION,
      hookSeq: nextSeq,
      lastTriggeredAtMs: nowMs,
      lastEvent: eventName,
      pid: process.pid,
    };
    const record: HookHeartbeatRecord = sealKey
      ? {
          ...baseRecord,
          sealMac: computeStateSealMac(
            sealKey,
            "hook-heartbeat",
            extractHookHeartbeatSecurityFields(baseRecord),
          ),
        }
      : baseRecord;
    writeHeartbeatFastNoFsync(hbPath, JSON.stringify(record));
  } catch {
    // Non-fatal: heartbeat write failure must never disrupt a hook
  }
}

function resolveActiveLeaseFilePath(pluginDataDir: string): string {
  return path.join(pluginDataDir, "active-lease-state.json");
}

function readLocalActiveLease(
  pluginDataDir: string,
  nowMs: number,
  includeExpired = false,
): LocalActiveLeaseState | null {
  try {
    const filePath = resolveActiveLeaseFilePath(pluginDataDir);
    const content = readBoundedUtf8FileSync(
      filePath,
      MAX_HEARTBEAT_FILE_BYTES,
      defaultFastStateRetryDelays(),
    );
    if (content === null) {
      return null;
    }
    const parsed = JSON.parse(content) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    if (
      typeof parsed.leaseId !== "string" ||
      typeof parsed.bucketId !== "string" ||
      typeof parsed.lastRenewedAtMs !== "number" ||
      !Number.isFinite(parsed.lastRenewedAtMs)
    ) {
      return null;
    }
    if (!includeExpired && nowMs - parsed.lastRenewedAtMs > LEASE_MAX_TTL_MS) {
      return null;
    }
    const workloadKind: "heavy_swarm" | "heavy_goal" =
      parsed.workloadKind === "heavy_goal" ? "heavy_goal" : "heavy_swarm";
    return {
      leaseId: parsed.leaseId,
      conversationId: typeof parsed.conversationId === "string" ? parsed.conversationId : "",
      bucketId: parsed.bucketId,
      workloadKind,
      acquiredAtMs:
        typeof parsed.acquiredAtMs === "number" && Number.isFinite(parsed.acquiredAtMs)
          ? parsed.acquiredAtMs
          : parsed.lastRenewedAtMs,
      lastRenewedAtMs: parsed.lastRenewedAtMs,
      activeWorkers:
        typeof parsed.activeWorkers === "number" && Number.isFinite(parsed.activeWorkers)
          ? Math.max(0, Math.floor(parsed.activeWorkers))
          : 1,
    };
  } catch {
    return null;
  }
}

function writeLocalActiveLease(pluginDataDir: string, lease: LocalActiveLeaseState): void {
  try {
    if (!fs.existsSync(pluginDataDir)) {
      return;
    }
    writeHeartbeatFastNoFsync(resolveActiveLeaseFilePath(pluginDataDir), JSON.stringify(lease));
  } catch {
    // Non-fatal
  }
}

function clearLocalActiveLease(pluginDataDir: string): void {
  try {
    const filePath = resolveActiveLeaseFilePath(pluginDataDir);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Feature gate for `systemMessage.metadata.user_markdown` (`docs/03` §2.1 Rule 3):
 * returns `true` ONLY when `lsVersion` parses cleanly to `>= 2.38`.
 */
export function supportsUserMarkdownMetadata(
  lsVersion: string | null | undefined,
): boolean {
  if (typeof lsVersion !== "string") {
    return false;
  }
  const match = /^v?(\d+)\.(\d+)/.exec(lsVersion.trim());
  if (!match) {
    return false;
  }
  const major = Number.parseInt(match[1]!, 10);
  const minor = Number.parseInt(match[2]!, 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) {
    return false;
  }
  return major > 2 || (major === 2 && minor >= 38);
}

const VALID_MODES = new Set<AccountRuntimeMode>([
  "local_only",
  "signed_out",
  "personal_bypass",
  "authorized_family",
  "restricted_family",
]);

/**
 * Lightweight `<0.2ms` defensive parser normalizing `${PLUGIN_DATA}/quota-state.json`
 * into a guaranteed `QuotaStateSnapshot` (returns `null` on corrupt/invalid JSON).
 * Preserves all v0.4.0 fields (`promptCreditsUnexpectedDrop`, `isOwnOtherDevice`,
 * `elasticFreezeFloorPpm`, `quotaUpdatedAtMs`, `inFlightReservedPpm`, `quietHours`, etc.).
 */
export function parseQuotaStateSnapshotFast(rawText: string): QuotaStateSnapshot | null {
  if (!rawText || rawText.length > MAX_STATE_FILE_BYTES) {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== undefined && obj.schemaVersion !== 2) {
    return null;
  }
  const rawMode = obj.mode;
  if (typeof rawMode !== "string" || !VALID_MODES.has(rawMode as AccountRuntimeMode)) {
    return null;
  }
  if (obj.buckets !== undefined && !Array.isArray(obj.buckets)) {
    return null;
  }

  const buckets: LocalQuotaBucketState[] = [];
  for (const item of (obj.buckets as unknown[] | undefined) ?? []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const b = item as Record<string, unknown>;
    if (typeof b.bucketId !== "string" || b.bucketId.length < 2 || isFlowBucket(b.bucketId)) {
      continue;
    }
    const remainingPpm =
      typeof b.remainingPpm === "number" && Number.isFinite(b.remainingPpm)
        ? Math.max(0, Math.min(PPM_SCALE, Math.round(b.remainingPpm)))
        : typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction)
          ? Math.max(0, Math.min(PPM_SCALE, Math.round(b.remainingFraction * PPM_SCALE)))
          : null;
    if (remainingPpm === null) {
      continue;
    }
    const remainingFraction =
      typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction)
        ? Math.max(0, Math.min(1, b.remainingFraction))
        : remainingPpm / PPM_SCALE;
    const resetAtMs =
      typeof b.resetAtMs === "number" && Number.isFinite(b.resetAtMs) && b.resetAtMs >= 0
        ? b.resetAtMs
        : null;

    buckets.push({
      bucketId: b.bucketId,
      displayName: typeof b.displayName === "string" && b.displayName ? b.displayName : b.bucketId,
      groupName: typeof b.groupName === "string" && b.groupName ? b.groupName : "Models",
      window:
        typeof b.window === "string" && b.window
          ? b.window
          : b.bucketId.includes("weekly")
            ? "7d"
            : "5h",
      remainingFraction,
      remainingPpm,
      resetTimeIso: typeof b.resetTimeIso === "string" ? b.resetTimeIso : null,
      resetAtMs,
      untouched: Boolean(b.untouched),
      likelyReset: Boolean(b.likelyReset),
    });
  }

  const myBucketBudgets: MemberBucketBudgetView[] = [];
  for (const item of (Array.isArray(obj.myBucketBudgets) ? obj.myBucketBudgets : []) as unknown[]) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const mb = item as Record<string, unknown>;
    if (typeof mb.bucketId !== "string" || typeof mb.windowResetAtMs !== "number") {
      continue;
    }
      myBucketBudgets.push({
      bucketId: mb.bucketId,
      windowResetAtMs: mb.windowResetAtMs,
      allocatedPpm: typeof mb.allocatedPpm === "number" ? mb.allocatedPpm : 250_000,
      burstMaxPpm: typeof mb.burstMaxPpm === "number" ? mb.burstMaxPpm : 350_000,
      ...(typeof mb.tailBurstMaxPpm === "number" && Number.isFinite(mb.tailBurstMaxPpm)
        ? { tailBurstMaxPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(mb.tailBurstMaxPpm))) }
        : {}),
      ...(typeof mb.tailPoolFloorPpm === "number" && Number.isFinite(mb.tailPoolFloorPpm)
        ? { tailPoolFloorPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(mb.tailPoolFloorPpm))) }
        : {}),
      ...(typeof mb.tailWindowMinutes === "number" && Number.isFinite(mb.tailWindowMinutes)
        ? { tailWindowMinutes: Math.max(0, Math.min(10_080, Math.round(mb.tailWindowMinutes))) }
        : {}),
      ...(typeof mb.tailReleaseActive === "boolean"
        ? { tailReleaseActive: mb.tailReleaseActive }
        : {}),
      ...(typeof mb.effectiveCeilingPpm === "number" && Number.isFinite(mb.effectiveCeilingPpm)
        ? { effectiveCeilingPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(mb.effectiveCeilingPpm))) }
        : {}),
      approvedExtraPpm: typeof mb.approvedExtraPpm === "number" ? mb.approvedExtraPpm : 0,
      myUsedPpm: typeof mb.myUsedPpm === "number" ? mb.myUsedPpm : 0,
      poolOfficialRemainingPpm:
        typeof mb.poolOfficialRemainingPpm === "number" ? mb.poolOfficialRemainingPpm : null,
      ...(typeof mb.elasticFreezeFloorPpm === "number" && Number.isFinite(mb.elasticFreezeFloorPpm)
        ? { elasticFreezeFloorPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(mb.elasticFreezeFloorPpm))) }
        : {}),
      elasticFrozen: Boolean(mb.elasticFrozen),
      hardBlockEnabled: mb.hardBlockEnabled !== false,
      ...(typeof mb.provisionalUsage === "boolean"
        ? { provisionalUsage: mb.provisionalUsage }
        : {}),
      ...(typeof mb.deferredPersonalLock === "boolean"
        ? { deferredPersonalLock: mb.deferredPersonalLock }
        : {}),
      ...(mb.verificationState === "verified" ||
      mb.verificationState === "pending_peer_sync" ||
      mb.verificationState === "stale_official"
        ? { verificationState: mb.verificationState }
        : {}),
      ...(typeof mb.verifiedThroughAtMs === "number" && Number.isFinite(mb.verifiedThroughAtMs)
        ? { verifiedThroughAtMs: Math.max(0, Math.trunc(mb.verifiedThroughAtMs)) }
        : mb.verifiedThroughAtMs === null
          ? { verifiedThroughAtMs: null }
          : {}),
      ...(typeof mb.pendingAllocatedPpm === "number" && Number.isFinite(mb.pendingAllocatedPpm)
        ? { pendingAllocatedPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(mb.pendingAllocatedPpm))) }
        : mb.pendingAllocatedPpm === null
          ? { pendingAllocatedPpm: null }
          : {}),
      ...(typeof mb.pendingEffectiveAfterResetMs === "number" &&
      Number.isFinite(mb.pendingEffectiveAfterResetMs)
        ? { pendingEffectiveAfterResetMs: Math.max(0, Math.trunc(mb.pendingEffectiveAfterResetMs)) }
        : mb.pendingEffectiveAfterResetMs === null
          ? { pendingEffectiveAfterResetMs: null }
          : {}),
      ...(mb.limitStatus === "usable" ||
      mb.limitStatus === "near_limit" ||
      mb.limitStatus === "at_exact_limit" ||
      mb.limitStatus === "exceeded" ||
      mb.limitStatus === "elastic_frozen" ||
      mb.limitStatus === "pool_exhausted" ||
      mb.limitStatus === "restricted"
        ? { limitStatus: mb.limitStatus }
        : {}),
    });
  }

  const peerActiveLeases: ActiveLease[] = [];
  for (const item of (Array.isArray(obj.peerActiveLeases) ? obj.peerActiveLeases : []) as unknown[]) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const l = item as Record<string, unknown>;
    if (
      typeof l.leaseId !== "string" ||
      typeof l.bucketId !== "string" ||
      typeof l.expiresAtMs !== "number"
    ) {
      continue;
    }
    const kind =
      l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal"
        ? l.workloadKind
        : "interactive";
    peerActiveLeases.push({
      leaseId: l.leaseId,
      bucketId: l.bucketId,
      workloadKind: kind,
      estBurnPpmPerMin: typeof l.estBurnPpmPerMin === "number" ? l.estBurnPpmPerMin : 0,
      expiresAtMs: l.expiresAtMs,
      e2eeHintBlob: typeof l.e2eeHintBlob === "string" ? l.e2eeHintBlob : null,
      ...(typeof l.isOwnOtherDevice === "boolean" ? { isOwnOtherDevice: l.isOwnOtherDevice } : {}),
    });
  }

  const rawCredits =
    obj.credits && typeof obj.credits === "object" && !Array.isArray(obj.credits)
      ? (obj.credits as Record<string, unknown>)
      : null;

  const rawQuiet =
    obj.quietHours && typeof obj.quietHours === "object" && !Array.isArray(obj.quietHours)
      ? (obj.quietHours as Record<string, unknown>)
      : null;
  const quietHours: QuietHoursConfig | undefined = rawQuiet
    ? {
        enabled: Boolean(rawQuiet.enabled),
        startHour:
          typeof rawQuiet.startHour === "number" && Number.isFinite(rawQuiet.startHour)
            ? Math.max(0, Math.min(23, Math.floor(rawQuiet.startHour)))
            : 23,
        endHour:
          typeof rawQuiet.endHour === "number" && Number.isFinite(rawQuiet.endHour)
            ? Math.max(0, Math.min(23, Math.floor(rawQuiet.endHour)))
            : 8,
        maxUtilizationPpm:
          typeof rawQuiet.maxUtilizationPpm === "number" && Number.isFinite(rawQuiet.maxUtilizationPpm)
            ? Math.max(0, Math.min(PPM_SCALE, Math.round(rawQuiet.maxUtilizationPpm)))
            : 600_000,
      }
    : undefined;

  const locale: "zh-CN" | "en" = obj.locale === "en" ? "en" : "zh-CN";
  const updatedAtMs =
    typeof obj.updatedAtMs === "number" && Number.isFinite(obj.updatedAtMs) ? obj.updatedAtMs : 0;

  return {
    schemaVersion: 2,
    locale,
    updatedAtMs,
    ...(Array.isArray(obj.confirmedMemberUsage) ? {
      confirmedMemberUsage: obj.confirmedMemberUsage as QuotaStateSnapshot["confirmedMemberUsage"],
    } : {}),
    ...(typeof obj.quotaUpdatedAtMs === "number" && Number.isFinite(obj.quotaUpdatedAtMs)
      ? { quotaUpdatedAtMs: obj.quotaUpdatedAtMs }
      : {}),
    ...(typeof obj.grantsUpdatedAtMs === "number" && Number.isFinite(obj.grantsUpdatedAtMs)
      ? { grantsUpdatedAtMs: obj.grantsUpdatedAtMs }
      : obj.grantsUpdatedAtMs === null
        ? { grantsUpdatedAtMs: null }
        : {}),
    lsVersion: typeof obj.lsVersion === "string" ? obj.lsVersion : null,
    mode: rawMode as AccountRuntimeMode,
    activeAccountBlindId: typeof obj.activeAccountBlindId === "string" ? obj.activeAccountBlindId : null,
    confirmedAccountFingerprint:
      typeof obj.confirmedAccountFingerprint === "string" ? obj.confirmedAccountFingerprint : null,
    pendingSwitch: Boolean(obj.pendingSwitch),
    ...(typeof obj.identityGeneration === "number" && Number.isSafeInteger(obj.identityGeneration) && obj.identityGeneration > 0
      ? { identityGeneration: obj.identityGeneration } : {}),
    ...(typeof obj.storageUnverified === "boolean" ? { storageUnverified: obj.storageUnverified } : {}),
    ...(typeof obj.reportingPaused === "boolean" ? { reportingPaused: obj.reportingPaused } : {}),
    ...(typeof obj.inFlightReservedPpm === "number" && Number.isFinite(obj.inFlightReservedPpm)
      ? { inFlightReservedPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(obj.inFlightReservedPpm))) }
      : {}),
    ...(typeof obj.promptCreditsUnexpectedDrop === "boolean"
      ? { promptCreditsUnexpectedDrop: obj.promptCreditsUnexpectedDrop }
      : obj.aiCredits &&
          typeof obj.aiCredits === "object" &&
          !Array.isArray(obj.aiCredits) &&
          typeof (obj.aiCredits as Record<string, unknown>).unexpectedPromptCreditDrop === "boolean"
        ? {
            promptCreditsUnexpectedDrop: Boolean(
              (obj.aiCredits as Record<string, unknown>).unexpectedPromptCreditDrop,
            ),
          }
        : {}),
    ...(typeof obj.zeroCreditBurnLocked === "boolean"
      ? { zeroCreditBurnLocked: obj.zeroCreditBurnLocked }
      : {}),
    ...(Array.isArray(obj.lockedBuckets)
      ? {
          lockedBuckets: (obj.lockedBuckets as unknown[])
            .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
            .map((b) => b.trim())
            .slice(0, 32),
        }
      : {}),
    ...(typeof obj.previousAvailablePromptCredits === "number" &&
    Number.isFinite(obj.previousAvailablePromptCredits)
      ? { previousAvailablePromptCredits: obj.previousAvailablePromptCredits }
      : obj.previousAvailablePromptCredits === null
        ? { previousAvailablePromptCredits: null }
        : {}),
    zeroCreditBurnEnabled: obj.zeroCreditBurnEnabled !== false,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm:
      typeof obj.economyAutoActivateBelowPpm === "number" ? obj.economyAutoActivateBelowPpm : 150_000,
    economyTargetModel:
      typeof obj.economyTargetModel === "string" && obj.economyTargetModel.trim()
        ? obj.economyTargetModel.trim()
        : "gemini-2.5-pro",
    swarmPreflightMinRemainingPpm:
      typeof obj.swarmPreflightMinRemainingPpm === "number" ? obj.swarmPreflightMinRemainingPpm : 200_000,
    softWarn80Ppm: typeof obj.softWarn80Ppm === "number" ? obj.softWarn80Ppm : 800_000,
    sprintWarn95Ppm: typeof obj.sprintWarn95Ppm === "number" ? obj.sprintWarn95Ppm : 950_000,
    hardBlock100Ppm: typeof obj.hardBlock100Ppm === "number" ? obj.hardBlock100Ppm : 1_000_000,
    runawayLoopHardCapPpm:
      typeof obj.runawayLoopHardCapPpm === "number" ? obj.runawayLoopHardCapPpm : 1_050_000,
    ...(quietHours ? { quietHours } : {}),
    composerHudEnabled: obj.composerHudEnabled !== false,
    composerLocalStatsEnabled: obj.composerLocalStatsEnabled !== false,
    composerCoexistCompact: obj.composerCoexistCompact !== false,
    sidebarAccountSwitcherEnabled: obj.sidebarAccountSwitcherEnabled !== false,
    votePopupEnabled: obj.votePopupEnabled !== false,
    credits: rawCredits
      ? {
          userTierId: typeof rawCredits.userTierId === "string" ? rawCredits.userTierId : null,
          userTierName: typeof rawCredits.userTierName === "string" ? rawCredits.userTierName : null,
          availablePromptCredits:
            typeof rawCredits.availablePromptCredits === "number"
              ? rawCredits.availablePromptCredits
              : null,
          availableFlowCredits: null,
          monthlyPromptCredits:
            typeof rawCredits.monthlyPromptCredits === "number"
              ? rawCredits.monthlyPromptCredits
              : null,
          monthlyFlowCredits: null,
        }
      : null,
    buckets,
    myBucketBudgets,
    peerActiveLeases,
    ...(Array.isArray(obj.reconciliation) ? { reconciliation: obj.reconciliation as QuotaStateSnapshot["reconciliation"] } : {}),
    ...(Array.isArray(obj.pendingGrants) ? { pendingGrants: obj.pendingGrants as QuotaStateSnapshot["pendingGrants"] } : {}),
    ...(Array.isArray(obj.slotQueue) ? { slotQueue: obj.slotQueue as QuotaStateSnapshot["slotQueue"] } : {}),
    ...(typeof obj.unreadChatCount === "number" ? { unreadChatCount: obj.unreadChatCount } : {}),
    ...(typeof obj.activeLocalContextTokens === "number"
      ? { activeLocalContextTokens: obj.activeLocalContextTokens }
      : {}),
    ...(typeof obj.activeLocalCacheHitRatio === "number"
      ? { activeLocalCacheHitRatio: obj.activeLocalCacheHitRatio }
      : {}),
    ...(obj.syncHealth && typeof obj.syncHealth === "object"
      ? { syncHealth: obj.syncHealth as QuotaStateSnapshot["syncHealth"] }
      : {}),
    ...(obj.lsSchemaHealth && typeof obj.lsSchemaHealth === "object"
      ? { lsSchemaHealth: obj.lsSchemaHealth as QuotaStateSnapshot["lsSchemaHealth"] }
      : {}),
    ...(obj.burnRateByBucket && typeof obj.burnRateByBucket === "object"
      ? { burnRateByBucket: obj.burnRateByBucket as QuotaStateSnapshot["burnRateByBucket"] }
      : {}),
    ...(typeof obj.bindingBucketId === "string" || obj.bindingBucketId === null
      ? { bindingBucketId: obj.bindingBucketId as string | null }
      : {}),
    ...(obj.geminiFallbackHint && typeof obj.geminiFallbackHint === "object"
      ? { geminiFallbackHint: obj.geminiFallbackHint as QuotaStateSnapshot["geminiFallbackHint"] }
      : {}),
    ...(obj.spikeAlert && typeof obj.spikeAlert === "object"
      ? { spikeAlert: obj.spikeAlert as QuotaStateSnapshot["spikeAlert"] }
      : {}),
    ...(Array.isArray(obj.swarmTreeRollups)
      ? { swarmTreeRollups: obj.swarmTreeRollups as QuotaStateSnapshot["swarmTreeRollups"] }
      : {}),
    ...(typeof obj.configWarning === "string" || obj.configWarning === null
      ? { configWarning: obj.configWarning as string | null }
      : {}),
    ...(obj.unmonitoredAnalysis && typeof obj.unmonitoredAnalysis === "object"
      ? { unmonitoredAnalysis: obj.unmonitoredAnalysis as QuotaStateSnapshot["unmonitoredAnalysis"] }
      : obj.unmonitoredAnalysis === null
        ? { unmonitoredAnalysis: null }
        : {}),
    ...(Array.isArray(obj.recentViolations)
      ? { recentViolations: obj.recentViolations as QuotaStateSnapshot["recentViolations"] }
      : {}),
    ...(typeof obj.nextAttestNonce === "string" || obj.nextAttestNonce === null
      ? { nextAttestNonce: obj.nextAttestNonce as string | null }
      : {}),
    ...(typeof obj.rosterRevision === "number"
      ? { rosterRevision: obj.rosterRevision }
      : {}),
    ...(typeof obj.stateTamperDetected === "boolean"
      ? { stateTamperDetected: obj.stateTamperDetected }
      : {}),
    ...(typeof obj.localIntegrityStatus === "string"
      ? { localIntegrityStatus: obj.localIntegrityStatus as QuotaStateSnapshot["localIntegrityStatus"] }
      : {}),
    ...(Array.isArray(obj.localIntegrityModifiedFiles)
      ? {
          localIntegrityModifiedFiles: (obj.localIntegrityModifiedFiles as unknown[])
            .filter((f): f is string => typeof f === "string")
            .slice(0, 32),
        }
      : {}),
    ...(Array.isArray(obj.poolVerification)
      ? { poolVerification: obj.poolVerification as QuotaStateSnapshot["poolVerification"] }
      : {}),
    ...(Array.isArray(obj.usageChangeBreakdowns)
      ? { usageChangeBreakdowns: obj.usageChangeBreakdowns as QuotaStateSnapshot["usageChangeBreakdowns"] }
      : {}),
    ...(obj.lastSelfBoostReceipt && typeof obj.lastSelfBoostReceipt === "object"
      ? { lastSelfBoostReceipt: obj.lastSelfBoostReceipt as QuotaStateSnapshot["lastSelfBoostReceipt"] }
      : obj.lastSelfBoostReceipt === null
        ? { lastSelfBoostReceipt: null }
        : {}),
    ...(obj.pendingRefreshJob && typeof obj.pendingRefreshJob === "object"
      ? { pendingRefreshJob: obj.pendingRefreshJob as QuotaStateSnapshot["pendingRefreshJob"] }
      : obj.pendingRefreshJob === null
        ? { pendingRefreshJob: null }
        : {}),
    ...(obj.activeSurface === "desktop" || obj.activeSurface === "ide" || obj.activeSurface === "cli"
      ? { activeSurface: obj.activeSurface }
      : {}),
    ...(typeof obj.usageThroughAtMs === "number" && Number.isFinite(obj.usageThroughAtMs)
      ? { usageThroughAtMs: Math.max(0, Math.trunc(obj.usageThroughAtMs)) }
      : {}),
    ...(typeof obj.confirmedPolicyRevision === "number" && Number.isFinite(obj.confirmedPolicyRevision)
      ? { confirmedPolicyRevision: Math.max(0, Math.trunc(obj.confirmedPolicyRevision)) }
      : {}),
    ...(typeof obj.sealMac === "string" ? { sealMac: obj.sealMac } : {}),
  };
}

async function defaultReadStateFileAsync(
  stateFilePath: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  const simulatedHangMs = Number.parseInt(String(env.AGY_FC_SIMULATE_HANG_MS ?? "0"), 10);
  if (Number.isFinite(simulatedHangMs) && simulatedHangMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, simulatedHangMs));
  }
  return await readBoundedUtf8File(
    stateFilePath,
    MAX_STATE_FILE_BYTES,
    defaultFastStateRetryDelays(),
  );
}

const MAX_NOTIFIED_ENTRIES = 200;
const NOTIFIED_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function resolveNotifiedFilePath(
  artifactDirectoryPath: string | undefined,
  pluginDataDir?: string,
): string | null {
  if (typeof artifactDirectoryPath === "string" && artifactDirectoryPath.trim().length > 0) {
    return path.join(artifactDirectoryPath.trim(), "scratch", ".agy-fc-notified.json");
  }
  if (typeof pluginDataDir === "string" && pluginDataDir.trim().length > 0) {
    return path.join(pluginDataDir.trim(), "notified-conversations.json");
  }
  return null;
}

function pruneNotifiedStore(store: NotifiedStoreMap, nowMs: number): void {
  const keys = Object.keys(store);
  for (const k of keys) {
    const entry = store[k];
    if (!entry || typeof entry.updatedAtMs !== "number" || nowMs - entry.updatedAtMs > NOTIFIED_TTL_MS) {
      delete store[k];
    }
  }
  const remaining = Object.keys(store);
  if (remaining.length > MAX_NOTIFIED_ENTRIES) {
    remaining
      .sort((a, b) => (store[a]?.updatedAtMs ?? 0) - (store[b]?.updatedAtMs ?? 0))
      .slice(0, remaining.length - MAX_NOTIFIED_ENTRIES)
      .forEach((k) => {
        delete store[k];
      });
  }
}

function readNotifiedStore(notifiedPath: string): NotifiedStoreMap {
  try {
    const raw = readBoundedUtf8FileSync(
      notifiedPath,
      64 * 1024,
      defaultFastStateRetryDelays(),
    );
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as NotifiedStoreMap;
  } catch {
    return {};
  }
}

function writeNotifiedStore(notifiedPath: string, store: NotifiedStoreMap, nowMs: number = Date.now()): void {
  try {
    pruneNotifiedStore(store, nowMs);
    const parentDir = path.dirname(notifiedPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    writeHeartbeatFastNoFsync(notifiedPath, JSON.stringify(store));
  } catch {
    // Non-fatal: never block a hook if scratch/state dir is read-only
  }
}

/**
 * Checks and updates isolated per-key debounce state in `<artifactDirectoryPath>/scratch/.agy-fc-notified.json`
 * (falling back to `<pluginDataDir>/notified-conversations.json` when `artifactDirectoryPath` is absent so
 * once-per-conversation deduplication NEVER silently turns off!).
 * Keys are isolated as `${conversationId}:${bucketId}` for 5h/weekly quota banners, `lease:${conversationId}`
 * for peer lease banners, and `heavy_preflight:${conversationId}` for once-per-conversation preflight alerts.
 */
function filterAndRecordDebouncedBands(params: {
  artifactDirectoryPath: string | undefined;
  pluginDataDir?: string;
  debounceKey: string | undefined;
  additionalClearKeys?: readonly string[];
  candidateBands: readonly string[];
  windowResetAtMs: number | null;
  allClearNow: boolean;
  nowMs: number;
}): Set<string> {
  const {
    artifactDirectoryPath,
    pluginDataDir,
    debounceKey,
    additionalClearKeys,
    candidateBands,
    windowResetAtMs,
    allClearNow,
    nowMs,
  } = params;
  const notifiedPath = resolveNotifiedFilePath(artifactDirectoryPath, pluginDataDir);
  if (!notifiedPath || !debounceKey) {
    return new Set(candidateBands);
  }

  const store = readNotifiedStore(notifiedPath);
  const existing = store[debounceKey];

  if (allClearNow) {
    let changed = false;
    for (const k of [debounceKey, ...(additionalClearKeys ?? [])]) {
      if (k && store[k]) {
        delete store[k];
        changed = true;
      }
    }
    if (changed) {
      writeNotifiedStore(notifiedPath, store, nowMs);
    }
    return new Set();
  }

  const windowChanged =
    existing !== undefined &&
    existing.windowResetAtMs !== null &&
    windowResetAtMs !== null &&
    existing.windowResetAtMs !== windowResetAtMs;

  const alreadyNotified = new Set<string>(
    !existing || windowChanged || !Array.isArray(existing.notifiedBands)
      ? []
      : existing.notifiedBands,
  );

  const newlyTriggered = new Set<string>();
  for (const band of candidateBands) {
    if (!alreadyNotified.has(band)) {
      newlyTriggered.add(band);
      alreadyNotified.add(band);
    }
  }

  if (newlyTriggered.size > 0 || windowChanged) {
    store[debounceKey] = {
      notifiedBands: [...alreadyNotified],
      windowResetAtMs,
      updatedAtMs: nowMs,
    };
    writeNotifiedStore(notifiedPath, store, nowMs);
  }

  return newlyTriggered;
}

function formatResetCountdownHint(
  resetAtMs: number | null,
  nowMs: number,
  locale: "zh-CN" | "en",
): string {
  if (resetAtMs === null) {
    return locale === "en" ? "Awaiting reset window" : "即将自动重置";
  }
  return formatDualResetTime(resetAtMs, nowMs, locale).combined;
}

function wrapParenthetical(text: string, locale: "zh-CN" | "en"): string {
  return locale === "en" ? ` (${text})` : `（${text}）`;
}

function buildTerminationMessage(
  baseMessage: string | null,
  targetBucketId: string,
  resetAtMs: number | null,
  nowMs: number,
  locale: "zh-CN" | "en",
): string {
  const isEn = locale === "en";
  const bucketLabel = formatBucketTitle(targetBucketId, locale, "full");
  const resetHint = formatResetCountdownHint(resetAtMs, nowMs, locale);
  const lockedEmoji = QUOTA_ALERT_TIERS.L6_LOCKED.emoji;

  if (baseMessage && !/POOL_BUCKET_LOCKED|已被家庭策略锁定|locked by family policy|个人限额已达|allocation for/i.test(baseMessage)) {
    return `${baseMessage}${resetAtMs !== null ? wrapParenthetical(resetHint, locale) : ""}`;
  }
  const weekly = /-(weekly|7d)$/.test(targetBucketId);
  const options = weekly ? (isEn ? "Weekly increases require a vote." : "周提额须投票通过。") :
    (isEn ? "Check the panel for a 5h boost or request a vote." : "请在配额面板查看本轮破限机会或发起投票。");
  return `${lockedEmoji} [0-Token] ${bucketLabel} ${isEn ? "locked" : "已锁定"}${resetAtMs !== null ? wrapParenthetical(resetHint,locale) : ""} ${options}`;

}

function spawnDetachedSyncWorker(
  req: DetachedSpawnRequest,
  env: NodeJS.ProcessEnv,
  customSpawner?: (req: DetachedSpawnRequest) => void,
): void {
  if (customSpawner) {
    customSpawner(req);
    return;
  }
  if (env.AGY_FC_DISABLE_DETACHED_SPAWN === "1") {
    return;
  }
  try {
    const syncScriptPath = path.resolve(req.pluginRootDir, "dist", "hooks", "sync-detached.mjs");
    if (!fs.existsSync(syncScriptPath)) {
      return;
    }
    const cliArgs: string[] = [syncScriptPath];
    if (req.mode && req.mode !== "sync") {
      cliArgs.push("--mode", req.mode);
    }
    if (req.leaseOp && req.leaseOp !== "none") {
      cliArgs.push("--lease-op", req.leaseOp);
    }
    if (req.workload) {
      cliArgs.push("--workload", req.workload);
    }
    if (req.leaseId) {
      cliArgs.push("--lease-id", req.leaseId);
    }
    if (req.bucketId) {
      cliArgs.push("--bucket-id", req.bucketId);
    }
    if (req.violationKind) {
      cliArgs.push("--violation-kind", req.violationKind);
    }
    if (req.detailCode) {
      cliArgs.push("--detail-code", req.detailCode);
    }
    if (req.transcriptPath) {
      cliArgs.push("--transcript", req.transcriptPath);
    }
    if (req.conversationId) {
      cliArgs.push("--conversation-id", req.conversationId);
    }
    if (
      typeof req.triggeredAtMs === "number" &&
      Number.isFinite(req.triggeredAtMs) &&
      req.triggeredAtMs > 0
    ) {
      cliArgs.push("--triggered-at", String(Math.trunc(req.triggeredAtMs)));
      if (
        typeof req.triggeredAtMac === "string" &&
        /^[0-9a-f]{64}$/i.test(req.triggeredAtMac)
      ) {
        cliArgs.push("--triggered-at-mac", req.triggeredAtMac.toLowerCase());
      }
      if (req.desktopFpVerified) {
        cliArgs.push("--desktop-fp-verified");
      }
    }

    const originalPluginData =
      env.AGY_FC_ORIGINAL_PLUGIN_DATA?.trim() ||
      (env.AGY_FC_PLUGIN_DATA?.trim() &&
      SURFACE_SCOPED_PLUGIN_DATA_RE.test(env.AGY_FC_PLUGIN_DATA.trim())
        ? env.AGY_FC_PLUGIN_DATA.trim()
        : "") ||
      (env.PLUGIN_DATA?.trim() &&
      SURFACE_SCOPED_PLUGIN_DATA_RE.test(env.PLUGIN_DATA.trim())
        ? env.PLUGIN_DATA.trim()
        : "") ||
      env.AGY_FC_PLUGIN_DATA?.trim() ||
      env.PLUGIN_DATA?.trim() ||
      "";
    const nodeExe = resolveSafeNodeExecutable({ envOverride: env });
    const child = spawn(nodeExe, cliArgs, {
      cwd: req.pluginRootDir,
      detached: true,
      stdio: "ignore",
      shell: false,
      windowsHide: true,
      env: {
        ...env,
        ...(originalPluginData ? { AGY_FC_ORIGINAL_PLUGIN_DATA: originalPluginData } : {}),
        AGY_FC_PLUGIN_DATA: req.pluginDataDir,
        AGY_FC_PLUGIN_ROOT: req.pluginRootDir,
        PLUGIN_DATA: req.pluginDataDir,
        PLUGIN_ROOT: req.pluginRootDir,
        AGY_FC_SYNC_REASON: req.reason,
      },
    });
    child.unref();
  } catch {
    // Fail-Open: background sync failure must never disrupt IDE interaction
  }
}

function isBucketStillEnforceable(
  bucket: LocalQuotaBucketState | undefined,
  _snapshotUpdatedAtMs: number,
  nowMs: number,
): boolean {
  if (!bucket) return false;
  if (bucket.resetAtMs === null) return true;
  if (bucket.resetAtMs > nowMs) return true;
  // Fail-closed (`02-P1-7`): never unlock an exhausted bucket (`<= 1%`) on delayed provider resets
  // until a fresh RPC reports `remainingPpm > 10_000` or advances `resetAtMs` into the future.
  if (bucket.remainingPpm <= 10_000) {
    return true;
  }
  return false;
}

interface EvaluatedWindowBudget {
  readonly bucketId: string;
  readonly officialRemainingPpm: number | null;
  readonly effectiveRemainingPpm: number;
  readonly utilizationPpm: number;
  readonly resetAtMs: number | null;
  readonly hardBlockEnabled: boolean;
  readonly hasData: boolean;
}

function evaluateSingleWindowBudget(params: {
  state: QuotaStateSnapshot;
  bucketId: string;
  bucket: LocalQuotaBucketState | undefined;
  memberBudget: MemberBucketBudgetView | undefined;
  snapshotQuotaTs: number;
  nowMs: number;
  clockOffsetMs?: number;
}): EvaluatedWindowBudget {
  const effectiveNowMs = params.nowMs + (params.clockOffsetMs ?? 0);
  const activeBucket = isBucketStillEnforceable(
    params.bucket,
    params.snapshotQuotaTs,
    params.nowMs,
  )
    ? params.bucket
    : undefined;
  const activeMemberBudget = currentMemberBudget(params.memberBudget, params.bucket, effectiveNowMs, params.state, params.nowMs);

  const officialRemainingPpm = activeBucket?.remainingPpm ?? null;
  const officialUtilPpm =
    officialRemainingPpm !== null ? PPM_SCALE - officialRemainingPpm : 0;

  let utilizationPpm = officialUtilPpm;
  let hardBlockEnabled = true;

  if (activeMemberBudget) {
    const eff = computeEffectiveMemberBudget({
      bucketId: activeMemberBudget.bucketId,
      windowResetAtMs: activeMemberBudget.windowResetAtMs,
      nowMs: effectiveNowMs,
      allocatedPpm: activeMemberBudget.allocatedPpm,
      burstMaxPpm: activeMemberBudget.burstMaxPpm,
      tailBurstMaxPpm: activeMemberBudget.tailBurstMaxPpm,
      tailPoolFloorPpm: activeMemberBudget.tailPoolFloorPpm,
      tailWindowMinutes: activeMemberBudget.tailWindowMinutes,
      tailReleaseActive: activeMemberBudget.tailReleaseActive,
      approvedExtraPpm: activeMemberBudget.approvedExtraPpm,
      myUsedPpm: activeMemberBudget.myUsedPpm,
      poolOfficialRemainingPpm:
        activeMemberBudget.poolOfficialRemainingPpm ?? officialRemainingPpm,
      elasticFreezeFloorPpm: activeMemberBudget.elasticFreezeFloorPpm,
      serverElasticFrozen: activeMemberBudget.elasticFrozen,
    });
    utilizationPpm = eff.utilizationPpm;
    hardBlockEnabled = activeMemberBudget.hardBlockEnabled;
  }

  const effectiveRemainingPpm = Math.max(0, PPM_SCALE - utilizationPpm);
  return {
    bucketId: activeBucket?.bucketId ?? params.bucketId,
    officialRemainingPpm,
    effectiveRemainingPpm,
    utilizationPpm,
    resetAtMs: activeBucket?.resetAtMs ?? activeMemberBudget?.windowResetAtMs ?? null,
    hardBlockEnabled,
    hasData: activeBucket !== undefined || activeMemberBudget !== undefined,
  };
}

/**
 * Evaluates BOTH 5-hour AND weekly pools for `PreToolUse` (`B-29` + `N-02`),
 * picking the true binding bottleneck window across 5h and 7d (and across all non-Flow
 * pools when `schedule` runs without a pinned model).
 */
function evaluatePreToolPoolState(
  state: QuotaStateSnapshot,
  modelName: string | null | undefined,
  isUnpinnedSchedule: boolean,
  nowMs: number,
): {
  readonly fiveHourBucketId: string;
  readonly weeklyBucketId: string;
  readonly bindingBucketId: string;
  readonly effectiveRemainingPpm: number;
  readonly officialRemainingPpm: number | null;
  readonly utilizationPpm: number;
  readonly resetAtMs: number | null;
  readonly hardBlockEnabled: boolean;
  readonly freePoolHardLockBucketId: string | null;
  readonly freePoolHardLockResetAtMs: number | null;
  readonly bucketGroup: "gemini" | "3p" | "argon";
} {
  const snapshotQuotaTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
  const bucketGroup = classifyModelBucketGroup(modelName);
  const preferred5h = defaultFiveHourBucketForGroup(bucketGroup);
  const preferredWeekly = defaultWeeklyBucketForGroup(bucketGroup);

  const fiveHourBucket =
    state.buckets.find((b) => b.bucketId === preferred5h) ??
    state.buckets.find((b) => b.bucketId.startsWith(bucketGroup) && b.window === "5h") ??
    (bucketGroup === "argon" ? state.buckets.find((b) => b.bucketId === "3p-5h") : undefined);

  const weeklyBucket =
    state.buckets.find((b) => b.bucketId === preferredWeekly) ??
    state.buckets.find(
      (b) => b.bucketId.startsWith(bucketGroup) && (b.window === "7d" || b.bucketId.includes("weekly")),
    ) ??
    (bucketGroup === "argon" ? state.buckets.find((b) => b.bucketId === "3p-weekly") : undefined);

  const fiveHourBucketId = fiveHourBucket?.bucketId ?? preferred5h;
  const weeklyBucketId = weeklyBucket?.bucketId ?? preferredWeekly;

  const clockOffsetMs = state.syncHealth?.clockOffsetMs ?? 0;
  const eval5h = evaluateSingleWindowBudget({
    state,
    bucketId: fiveHourBucketId,
    bucket: fiveHourBucket,
    memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === fiveHourBucketId),
    snapshotQuotaTs,
    nowMs,
    clockOffsetMs,
  });
  const evalWeekly = evaluateSingleWindowBudget({
    state,
    bucketId: weeklyBucketId,
    bucket: weeklyBucket,
    memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === weeklyBucketId),
    snapshotQuotaTs,
    nowMs,
    clockOffsetMs,
  });

  const candidates: EvaluatedWindowBudget[] = [eval5h, evalWeekly];

  // For unattended `schedule` calls without an explicit model, also guard every active non-Flow pool
  if (isUnpinnedSchedule) {
    const seenIds = new Set<string>([fiveHourBucketId, weeklyBucketId]);
    for (const b of state.buckets) {
      if (isFlowBucket(b.bucketId) || seenIds.has(b.bucketId)) continue;
      seenIds.add(b.bucketId);
      candidates.push(
        evaluateSingleWindowBudget({
          state,
          bucketId: b.bucketId,
          bucket: b,
          memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === b.bucketId),
          snapshotQuotaTs,
          nowMs,
          clockOffsetMs,
        }),
      );
    }
    for (const mb of state.myBucketBudgets) {
      if (isFlowBucket(mb.bucketId) || seenIds.has(mb.bucketId)) continue;
      seenIds.add(mb.bucketId);
      candidates.push(
        evaluateSingleWindowBudget({
          state,
          bucketId: mb.bucketId,
          bucket: state.buckets.find((b) => b.bucketId === mb.bucketId),
          memberBudget: mb,
          snapshotQuotaTs,
          nowMs,
          clockOffsetMs,
        }),
      );
    }
  }

  // Detect <=1% free-pool hard-lock across 5h and weekly (prefer weekly if both exhausted)
  const hardLockedCandidates = candidates.filter(
    (c) => c.officialRemainingPpm !== null && c.officialRemainingPpm <= 10_000,
  );
  hardLockedCandidates.sort((a, b) => {
    const aWk = a.bucketId.includes("weekly") ? 0 : 1;
    const bWk = b.bucketId.includes("weekly") ? 0 : 1;
    if (aWk !== bWk) return aWk - bWk;
    return (a.officialRemainingPpm ?? 0) - (b.officialRemainingPpm ?? 0);
  });
  const hardLockWinner = hardLockedCandidates[0] ?? null;

  // Choose binding bottleneck across evaluated windows (lowest effectiveRemainingPpm; tie-break weekly first)
  const activeCandidates = candidates.filter((c) => c.hasData);
  const poolToSort = activeCandidates.length > 0 ? activeCandidates : [eval5h];
  poolToSort.sort((a, b) => {
    if (a.effectiveRemainingPpm !== b.effectiveRemainingPpm) {
      return a.effectiveRemainingPpm - b.effectiveRemainingPpm;
    }
    const aWk = a.bucketId.includes("weekly") ? 0 : 1;
    const bWk = b.bucketId.includes("weekly") ? 0 : 1;
    return aWk - bWk;
  });
  const binding = poolToSort[0]!;

  return {
    fiveHourBucketId,
    weeklyBucketId,
    bindingBucketId: binding.bucketId,
    effectiveRemainingPpm: binding.effectiveRemainingPpm,
    officialRemainingPpm: binding.officialRemainingPpm,
    utilizationPpm: binding.utilizationPpm,
    resetAtMs: binding.resetAtMs,
    hardBlockEnabled: binding.hardBlockEnabled,
    freePoolHardLockBucketId: hardLockWinner?.bucketId ?? null,
    freePoolHardLockResetAtMs: hardLockWinner?.resetAtMs ?? null,
    bucketGroup,
  };
}

function buildHookTriggerProof(params: {
  readonly state: QuotaStateSnapshot | null;
  readonly nowMs: number;
  readonly sealKey: Buffer | null;
  readonly desktopFpVerified: boolean;
}): {
  readonly triggeredAtMs?: number;
  readonly triggeredAtMac?: string;
  readonly desktopFpVerified?: boolean;
} {
  const { state, nowMs, sealKey, desktopFpVerified } = params;
  if (
    !state ||
    state.mode !== "authorized_family" ||
    state.pendingSwitch ||
    !state.activeAccountBlindId ||
    !Number.isFinite(nowMs) ||
    nowMs <= 0
  ) {
    return {};
  }
  const triggeredAtMs = Math.trunc(nowMs);
  const triggeredAtMac = sealKey
    ? computeStateSealMac(
        sealKey,
        "hook-trigger",
        extractHookTriggerSecurityFields({
          triggeredAtMs,
          accountBlindId: state.activeAccountBlindId,
          localFingerprint: state.confirmedAccountFingerprint ?? null,
          desktopFpVerified,
        }),
      )
    : undefined;
  return {
    triggeredAtMs,
    ...(triggeredAtMac ? { triggeredAtMac } : {}),
    ...(desktopFpVerified ? { desktopFpVerified: true } : {}),
  };
}

function handleSessionStart(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  sealKey: Buffer | null;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, sealKey, onSpawnDetached } = params;

  const cfg = readLocalEnrollmentSummaryFast(pluginDataDir);

  // `B-08`: Allow lightweight zero-telemetry identity-probe on SessionStart while in personal_bypass
  // ONLY when actually enrolled in a family hub! Coalesce multi-session startup storms.
  if (state?.mode === "personal_bypass") {
    if (
      (cfg.enrolled || !cfg.hasConfigFile) &&
      claimDebouncedSyncMarker(pluginDataDir, ".identity-probe", IDENTITY_PROBE_COALESCE_MS, nowMs)
    ) {
      spawnDetachedSyncWorker(
        {
          transcriptPath: input.transcriptPath ?? "",
          conversationId: input.conversationId ?? "",
          pluginDataDir,
          pluginRootDir,
          reason: "session_start_identity_probe",
          mode: "identity-probe",
          leaseOp: "none",
        },
        env,
        onSpawnDetached,
      );
    }
    return {};
  }

  // Strictly enforce family guardrails & peer-lease alerts ONLY on bound family accounts!
  const isFamilyBound = isStrictlyBoundFamilyAccount(state, pluginDataDir, cfg);
  if (!isFamilyBound) {
    // Only suppress recursive detached sync spawn during verified local-only CLI quota probes.
    // Enrolled family guardrails, seal checks, and all non-SessionStart hooks are NEVER bypassed.
    const isVerifiedLocalCliProbe =
      !cfg.enrolled && isValidActiveCliProbeLockSync(pluginDataDir, env, nowMs);
    const quotaTs = state ? (state.quotaUpdatedAtMs ?? state.updatedAtMs) : 0;
    if (
      !isVerifiedLocalCliProbe &&
      (!state || nowMs - quotaTs > SESSION_WARMUP_STALE_MS) &&
      claimQuotaRefresh(pluginDataDir, nowMs)
    ) {
      spawnDetachedSyncWorker(
        {
          transcriptPath: input.transcriptPath ?? "",
          conversationId: input.conversationId ?? "",
          pluginDataDir,
          pluginRootDir,
          reason: "session_start",
          mode: "sync",
          leaseOp: "none",
        },
        env,
        onSpawnDetached,
      );
    }
    return {};
  }

  // Trigger non-blocking background snapshot warmup when missing or older than 60s (coalesced across concurrent sessions)
  const quotaTs = state ? (state.quotaUpdatedAtMs ?? state.updatedAtMs) : 0;
  if (
    (!state || nowMs - quotaTs > SESSION_WARMUP_STALE_MS) &&
    claimQuotaRefresh(pluginDataDir, nowMs)
  ) {
    let triggerProof: ReturnType<typeof buildHookTriggerProof> = {};
    if (state?.mode === "authorized_family" && !state.pendingSwitch) {
      const stateTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
      const checkedActive = readActiveIdentityFastSync(pluginDataDir, sealKey);
      const activeSwitched = Boolean(
        checkedActive.tampered ||
          (checkedActive.identity &&
            checkedActive.identity.detectedAtMs >= stateTs &&
            (checkedActive.identity.mode !== "authorized_family" ||
              (checkedActive.identity.accountBlindId &&
                state.activeAccountBlindId &&
                checkedActive.identity.accountBlindId.toLowerCase() !==
                  state.activeAccountBlindId.toLowerCase()))),
      );
      const appStorageInfo = readAppStorageAccountInfoFastSync({ env });
      const cliDaemonMtimeMs = readCliDaemonMtimeFastSync({ env });
      const explicitCliOrAcp = hasExplicitCliOrAcpEnvHints(env);
      const hasVerifiedLsEnv = Boolean(
        env.ANTIGRAVITY_LS_ADDRESS?.trim() && env.ANTIGRAVITY_CSRF_TOKEN?.trim(),
      );
      const activeCliSession =
        (state.activeSurface === "cli" && cliDaemonMtimeMs !== null) ||
        (explicitCliOrAcp &&
          (hasVerifiedLsEnv || state.activeSurface === "cli") &&
          !hasAliveDesktopHubFileFastSync({ env }));
      const desktopFpMismatch = Boolean(
        !activeCliSession &&
          appStorageInfo.localIdentityFingerprint &&
          state.confirmedAccountFingerprint &&
          appStorageInfo.localIdentityFingerprint !== state.confirmedAccountFingerprint,
      );
      if (!activeSwitched && !desktopFpMismatch) {
        const desktopFpVerified = Boolean(
          !activeCliSession &&
            !explicitCliOrAcp &&
            state.activeSurface !== "cli" &&
            state.activeSurface !== "ide" &&
            appStorageInfo.localIdentityFingerprint &&
            state.confirmedAccountFingerprint &&
            appStorageInfo.localIdentityFingerprint === state.confirmedAccountFingerprint,
        );
        triggerProof = buildHookTriggerProof({
          state,
          nowMs,
          sealKey,
          desktopFpVerified,
        });
      }
    }
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "session_start",
        mode: "sync",
        leaseOp: "none",
        ...triggerProof,
      },
      env,
      onSpawnDetached,
    );
  }

  if (!state) {
    return {};
  }

  // Exclude user's own other device leases (`B-27`)
  const activeHeavyPeerLeases = state.peerActiveLeases.filter(
    (l) =>
      !l.isOwnOtherDevice &&
      l.expiresAtMs > nowMs &&
      (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal"),
  );

  const leaseDebounceKey = input.conversationId ? `lease:${input.conversationId}` : undefined;
  if (activeHeavyPeerLeases.length === 0) {
    filterAndRecordDebouncedBands({
      artifactDirectoryPath: input.artifactDirectoryPath,
      pluginDataDir,
      debounceKey: leaseDebounceKey,
      candidateBands: [],
      windowResetAtMs: null,
      allClearNow: true,
      nowMs,
    });
    return {};
  }

  const fired = filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath,
    pluginDataDir,
    debounceKey: leaseDebounceKey,
    candidateBands: ["peer_lease"],
    windowResetAtMs: activeHeavyPeerLeases[0]!.expiresAtMs,
    allClearNow: false,
    nowMs,
  });
  if (fired.has("peer_lease")) {
    const locale: "zh-CN" | "en" = state.locale === "en" ? "en" : "zh-CN";
    const bucketsText = [
      ...new Set(activeHeavyPeerLeases.map((l) => formatBucketTitle(l.bucketId, locale, "full"))),
    ].join(locale === "en" ? ", " : "、");
    const sidecarLive = isSidecarHeartbeatFresh(pluginDataDir, nowMs);
    const panelSuffix = sidecarLive
      ? locale === "en"
        ? "check the [Family Quota Panel](sidecar://agy-family-control/monitor/)."
        : "查看右侧 [家庭配额面板](sidecar://agy-family-control/monitor/)。"
      : locale === "en"
        ? "call the `fc_panel` tool to inspect live quota and leases."
        : "调用 `fc_panel` 工具查看实时配额与租约状态。";
    // `P1-L1`: NEVER emit `systemMessage.metadata` (prevents Antigravity protobuf map-walker panic / fail-open)
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage:
              locale === "en"
                ? `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} Shared Family Pool Busy: Another family member is running a heavy task (/swarm or /goal) on ${bucketsText}. Consider staggering concurrent runs or ${panelSuffix}`
                : `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} 家庭共享号忙碌提示：当前其他家庭成员正在 ${bucketsText} 运行高负载任务（/swarm 或 /goal）。建议错峰并发或${panelSuffix}`,
          },
        },
      ],
    };
  }

  return {};
}

export type FcSlashSubcommand = "status" | "leases" | "doctor" | "open" | "help";

/**
 * Matches bare `/fc` and `/fc [status|leases|doctor|open|help]` for 0-token instant `PreInvocation` replies (`01-P1-13`).
 */
export function parseFcSlashCommand(
  lastUserInput: string | null | undefined,
): FcSlashSubcommand | null {
  if (typeof lastUserInput !== "string") {
    return null;
  }
  const m = FC_SLASH_CMD_RE.exec(lastUserInput.trim());
  if (!m) {
    return null;
  }
  const raw = (m[1] ?? "status").toLowerCase();
  if (raw === "?" || raw === "help") return "help";
  if (raw === "leases" || raw === "doctor" || raw === "open") return raw;
  return "status";
}

function readLocalEnrollmentSummaryFast(pluginDataDir: string): {
  hasConfigFile: boolean;
  enrolled: boolean;
  dashboardBaseUrl: string | null;
  hubApiBaseUrl: string | null;
} {
  try {
    const cfgPath = path.join(pluginDataDir, "config.json");
    if (!fs.existsSync(cfgPath)) {
      return { hasConfigFile: false, enrolled: false, dashboardBaseUrl: null, hubApiBaseUrl: null };
    }
    const content = readBoundedUtf8FileSync(
      cfgPath,
      64 * 1024,
      defaultFastStateRetryDelays(),
    );
    if (content === null) {
      return {
        hasConfigFile: fs.existsSync(cfgPath),
        enrolled: false,
        dashboardBaseUrl: null,
        hubApiBaseUrl: null,
      };
    }
    const parsed = JSON.parse(content.replace(/^\uFEFF/, "")) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { hasConfigFile: true, enrolled: false, dashboardBaseUrl: null, hubApiBaseUrl: null };
    }
    const familyId = typeof parsed.familyId === "string" && parsed.familyId.trim().length > 0;
    const hubApiBaseUrl =
      typeof parsed.hubApiBaseUrl === "string" && parsed.hubApiBaseUrl.trim().length > 0
        ? parsed.hubApiBaseUrl.trim()
        : null;
    const dashboardBaseUrl =
      typeof parsed.dashboardBaseUrl === "string" && parsed.dashboardBaseUrl.trim().length > 0
        ? parsed.dashboardBaseUrl.trim()
        : null;
    return {
      hasConfigFile: true,
      enrolled: Boolean(familyId && hubApiBaseUrl),
      dashboardBaseUrl,
      hubApiBaseUrl,
    };
  } catch {
    return { hasConfigFile: false, enrolled: false, dashboardBaseUrl: null, hubApiBaseUrl: null };
  }
}

/**
 * Returns `true` ONLY when the active account is strictly bound to a real family group
 * (`authorized_family` or `restricted_family`) AND — if `config.json` exists on disk — the device
 * is actively enrolled (`familyId` + `hubApiBaseUrl`).
 * Unenrolled (`local_only`), `signed_out`, and `personal_bypass` accounts MUST NEVER be throttled
 * or blocked on `/goal`, `/swarm`, or tool invocations.
 */
function isStrictlyBoundFamilyAccount(
  state: QuotaStateSnapshot | null,
  pluginDataDir: string,
  prefetchedCfg?: ReturnType<typeof readLocalEnrollmentSummaryFast>,
): boolean {
  if (!state) {
    return false;
  }
  if (state.mode !== "authorized_family" && state.mode !== "restricted_family") {
    return false;
  }
  const cfg = prefetchedCfg ?? readLocalEnrollmentSummaryFast(pluginDataDir);
  if (cfg.hasConfigFile && !cfg.enrolled) {
    return false;
  }
  return true;
}

function formatModeLabel(mode: AccountRuntimeMode | null, enrolled: boolean, isEn: boolean): string {
  if (mode === "personal_bypass") {
    return isEn ? "Personal Bypass (Zero-Network)" : "个人账号物理直通（零网络）";
  }
  if (mode === "restricted_family") {
    return isEn ? "Restricted Family Account (0-Quota Lock)" : "家庭受限账号（0配额硬锁）";
  }
  if (mode === "signed_out") {
    return isEn ? "Signed Out" : "未登录";
  }
  if (mode === "authorized_family" && enrolled) {
    return isEn ? "Enrolled · Authorized Family" : "已绑定家庭组 · 正常同步";
  }
  return isEn ? "Local-Only Offline Mode" : "纯本地离线模式";
}

function handleFcSlashCommand(params: {
  subcommand: FcSlashSubcommand;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  nowMs: number;
}): HookProtoJsonOutput {
  const { subcommand, state, pluginDataDir, nowMs } = params;
  const locale: "zh-CN" | "en" = state?.locale === "en" ? "en" : "zh-CN";
  const isEn = locale === "en";
  const cfg = readLocalEnrollmentSummaryFast(pluginDataDir);
  const sidecarLive = isSidecarHeartbeatFresh(pluginDataDir, nowMs);
  const lines: string[] = [];

  if (subcommand === "help") {
    if (isEn) {
      lines.push(
        `🛡️ Antigravity Family Control v${HOOK_CLIENT_VERSION} · 0-Token Commands`,
        "- `/fc` or `/fc status` — Live 6-tier quota summary, bottleneck bucket & mode",
        "- `/fc leases` — Active family peer heavy leases & local lease status",
        "- `/fc doctor` — Local runtime, LS protobuf health, integrity & sync status",
        "- `/fc open` — Dashboard link, sidecar panel & quick enrollment instructions",
        "- `/fc help` — Show this 0-token command reference",
        "",
        "(Instant local reply · 0 LLM tokens consumed)",
      );
    } else {
      lines.push(
        `🛡️ 家庭配额与护栏控制 v${HOOK_CLIENT_VERSION} · 0-Token 快捷指令`,
        "- `/fc` 或 `/fc status` — 查看实时 6 级配额水位、瓶颈池与当前模式",
        "- `/fc leases` — 查看家庭成员活跃重型租约与本机租约",
        "- `/fc doctor` — 查看本机健康状态（LS 协议健康、完整性与同步状态）",
        "- `/fc open` — 获取网页控制台入口、侧栏面板与快速绑定指引",
        "- `/fc help` — 查看本帮助菜单",
        "",
        "（本机毫秒级直出 · 消耗 0 LLM Token）",
      );
    }
    return {
      injectSteps: [{ errorMessage: { userMessage: lines.join("\n") } }],
      terminationBehavior: "terminate",
    };
  }

  if (subcommand === "open") {
    lines.push(
      isEn
        ? `🧭 Antigravity Family Control v${HOOK_CLIENT_VERSION} · Dashboard & Enrollment`
        : `🧭 家庭配额与护栏控制 v${HOOK_CLIENT_VERSION} · 面板与快速绑定`,
    );
    if (sidecarLive) {
      lines.push(
        isEn
          ? "- Sidecar Monitor: [Open Family Quota Panel](sidecar://agy-family-control/monitor/)"
          : "- 侧边栏监控面板：[打开家庭配额面板](sidecar://agy-family-control/monitor/)",
      );
    } else {
      lines.push(
        isEn
          ? "- MCP App Panel: call `fc_panel` (or open the Family Control side pane)"
          : "- MCP App 面板：可调用 `fc_panel` 工具打开五标签完整面板",
      );
    }
    if (cfg.enrolled && cfg.dashboardBaseUrl) {
      lines.push(
        isEn
          ? `- Family Web Dashboard: ${cfg.dashboardBaseUrl}`
          : `- 家庭组网页控制台：${cfg.dashboardBaseUrl}`,
      );
    } else if (cfg.enrolled) {
      lines.push(
        isEn
          ? `- Enrolled to Family Hub (${cfg.hubApiBaseUrl ?? "configured"})`
          : `- 已绑定至家庭中枢（${cfg.hubApiBaseUrl ?? "已配置"}）`,
      );
    } else {
      lines.push(
        isEn
          ? "- Status: Local-Only Mode (not enrolled yet)."
          : "- 当前状态：纯本地离线模式（尚未绑定家庭组）。",
        isEn
          ? "- How to enroll: Open MCP App -> tab \"Sync & Safety\" -> paste your `agy-join://v1/...` string + Family Passkey, or run `agy-fc join \"agy-join://...\"`."
          : "- 快速绑定方式：打开 MCP App ->「绑定与安全」页（顶部）-> 粘贴 `agy-join://v1/...` 一键加入串与家庭口令，或执行 `agy-fc join \"agy-join://...\"`。",
      );
    }
    lines.push(isEn ? "\n(0 LLM tokens consumed)" : "\n（消耗 0 LLM Token）");
    return {
      injectSteps: [{ errorMessage: { userMessage: lines.join("\n") } }],
      terminationBehavior: "terminate",
    };
  }

  if (subcommand === "leases") {
    const activePeerLeases = (state?.peerActiveLeases ?? []).filter(
      (l) => !l.isOwnOtherDevice && l.expiresAtMs > nowMs,
    );
    const localLease = readLocalActiveLease(pluginDataDir, nowMs);
    lines.push(
      isEn
        ? `⚡ Family Heavy Leases · v${HOOK_CLIENT_VERSION} [${formatModeLabel(state?.mode ?? null, cfg.enrolled, true)}]`
        : `⚡ 家庭重型任务租约 · v${HOOK_CLIENT_VERSION} [${formatModeLabel(state?.mode ?? null, cfg.enrolled, false)}]`,
    );
    if (!cfg.enrolled || state?.mode === "local_only") {
      lines.push(
        isEn
          ? "⚠️ Offline Local-Only Mode: Peer heavy-lease collision visibility is BLIND until enrolled in a Family Hub (run `/fc open` for enrollment steps)."
          : "⚠️ 当前处于纯本地离线模式：无法感知其他家庭成员的重型 `/swarm` / `/goal` 租约（防撞车盲区），输入 `/fc open` 查看绑定指引。",
      );
    } else if (activePeerLeases.length === 0) {
      lines.push(
        isEn
          ? "✅ Peer Leases: 0 active heavy peer leases — shared pools are clear."
          : "✅ 家庭成员活跃重型租约：0 个，当前无并发撞车风险。",
      );
    } else {
      lines.push(
        isEn
          ? `⚠️ Peer Leases (${activePeerLeases.length} active):`
          : `⚠️ 检测到 ${activePeerLeases.length} 个家庭成员活跃重型租约：`,
      );
      for (const l of activePeerLeases.slice(0, 8)) {
        const remSec = Math.max(0, Math.round((l.expiresAtMs - nowMs) / 1000));
        const label = formatBucketTitle(l.bucketId, locale, "full");
        lines.push(`  - ${label} · ${l.workloadKind} · ${remSec}s`);
      }
    }
    if (localLease) {
      const remSec = Math.max(
        0,
        Math.round((localLease.lastRenewedAtMs + LEASE_MAX_TTL_MS - nowMs) / 1000),
      );
      const label = formatBucketTitle(localLease.bucketId, locale, "full");
      lines.push(
        isEn
          ? `• Local Device Lease: ${label} (${localLease.workloadKind}, ~${remSec}s left)`
          : `• 本机活跃租约：${label}（${localLease.workloadKind}，剩余约 ${remSec}s）`,
      );
    }
    lines.push(isEn ? "\n(0 LLM tokens consumed)" : "\n（消耗 0 LLM Token）");
    return {
      injectSteps: [{ errorMessage: { userMessage: lines.join("\n") } }],
      terminationBehavior: "terminate",
    };
  }

  if (subcommand === "doctor") {
    const tamper = readLocalTamperCountFastSync(pluginDataDir);
    const syncHealth = state?.syncHealth;
    const lsSchemaStatus = state?.lsSchemaHealth?.status ?? "unknown";
    const integrityStatus = state?.localIntegrityStatus ?? "unknown";
    lines.push(
      isEn
        ? `🩺 Family Control Quick Doctor · v${HOOK_CLIENT_VERSION}`
        : `🩺 家庭配额快速体检 · v${HOOK_CLIENT_VERSION}`,
      isEn
        ? `- Mode: ${formatModeLabel(state?.mode ?? null, cfg.enrolled, true)}`
        : `- 运行模式：${formatModeLabel(state?.mode ?? null, cfg.enrolled, false)}`,
      isEn
        ? `- Language Server: ${state?.lsVersion ?? "unknown"} (protobuf schema: ${lsSchemaStatus})`
        : `- Language Server：${state?.lsVersion ?? "未知"}（Protobuf 协议健康：${lsSchemaStatus}）`,
      isEn
        ? `- Sidecar Monitor: ${sidecarLive ? "live (heartbeat fresh)" : "offline / stale"}`
        : `- 侧边栏 Sidecar：${sidecarLive ? "运行正常（心跳新鲜）" : "离线或心跳超时"}`,
      isEn
        ? `- Integrity & Seal: ${integrityStatus} · tamperCount=${tamper.stateTamperCount}${state?.stateTamperDetected ? " (tamper flag active)" : ""}`
        : `- 本地完整性与封签：${integrityStatus} · tamperCount=${tamper.stateTamperCount}${state?.stateTamperDetected ? "（异常标记中）" : ""}`,
      isEn
        ? `- Cloud Sync: ${!cfg.enrolled ? "unenrolled (local-only)" : syncHealth?.upgradeRequired ? `UPGRADE REQUIRED (>= v${syncHealth.minClientVersion ?? "?"})` : syncHealth?.authRevoked ? "AUTH REVOKED" : syncHealth?.lastSuccessAtMs ? `OK (last sync ${Math.max(0, Math.round((nowMs - syncHealth.lastSuccessAtMs) / 1000))}s ago)` : "pending first sync"}`
        : `- 云端同步：${!cfg.enrolled ? "未绑定家庭组（纯本地模式）" : syncHealth?.upgradeRequired ? `需要升级客户端（最低要求 v${syncHealth.minClientVersion ?? "?"}）` : syncHealth?.authRevoked ? "设备凭据已吊销" : syncHealth?.lastSuccessAtMs ? `正常（${Math.max(0, Math.round((nowMs - syncHealth.lastSuccessAtMs) / 1000))}s 前成功）` : "等待首次同步"}`,
      isEn
        ? `- Tip: Run \`fc_privacy_audit\` or \`agy-fc doctor\` for the full 12-check diagnostic.`
        : `- 提示：可调用 \`fc_privacy_audit\` 或执行 \`agy-fc doctor\` 获取完整 12 项体检。`,
      isEn ? "\n(0 LLM tokens consumed)" : "\n（消耗 0 LLM Token）",
    );
    return {
      injectSteps: [{ errorMessage: { userMessage: lines.join("\n") } }],
      terminationBehavior: "terminate",
    };
  }

  // Default: `/fc` or `/fc status`
  lines.push(
    isEn
      ? `🛡️ Antigravity Family Control v${HOOK_CLIENT_VERSION} [${formatModeLabel(state?.mode ?? null, cfg.enrolled, true)}]`
      : `🛡️ 家庭配额与护栏控制 v${HOOK_CLIENT_VERSION} [${formatModeLabel(state?.mode ?? null, cfg.enrolled, false)}]`,
  );

  if (!state) {
    lines.push(
      isEn
        ? "No local quota snapshot cached yet. Open the side panel or send a normal message to warm up local telemetry."
        : "本地尚无配额快照缓存。打开侧边栏面板或发起任意对话后将自动完成首次本地采集。",
    );
  } else {
    const creditGuard = state.zeroCreditBurnEnabled
      ? state.promptCreditsUnexpectedDrop
        ? isEn
          ? "⚠️ HARD LOCK ACTIVE (Prompt Credits Drop)"
          : "⚠️ 付费扣减硬锁生效中"
        : isEn
          ? "ON"
          : "已开启"
      : isEn
        ? "OFF"
        : "已关闭";
    const activePeerCount = state.peerActiveLeases.filter(
      (l) => !l.isOwnOtherDevice && l.expiresAtMs > nowMs,
    ).length;
    lines.push(
      isEn
        ? `Zero-Credit-Burn Guard: ${creditGuard} · Peer Leases: ${cfg.enrolled ? activePeerCount : "blind (offline)"}`
        : `防超额扣费硬锁：${creditGuard} · 成员重型租约：${cfg.enrolled ? `${activePeerCount} 个` : "离线盲区"}`,
    );

    if (state.syncHealth?.upgradeRequired) {
      lines.push(
        isEn
          ? `⚠️ Client upgrade required: Hub requires >= v${state.syncHealth.minClientVersion ?? "latest"}.`
          : `⚠️ 需要升级客户端：家庭中枢最低版本要求 v${state.syncHealth.minClientVersion ?? "latest"}。`,
      );
    }

    if (state.lockedBuckets && state.lockedBuckets.length > 0) {
      lines.push(
        isEn
          ? `🔒 Locked Pools: ${state.lockedBuckets.join(", ")}`
          : `🔒 已锁定模型池：${state.lockedBuckets.join("、")}`,
      );
    }

    const nonFlowBuckets = state.buckets.filter((b) => !isFlowBucket(b.bucketId));
    if (nonFlowBuckets.length === 0) {
      lines.push(isEn ? "• No quota buckets reported yet." : "• 暂无可用配额池数据。");
    } else {
      let bottleneck: { id: string; usedPpm: number } | null = null;
      for (const b of nonFlowBuckets) {
        const usedPpm = Math.max(0, PPM_SCALE - b.remainingPpm);
        const tier = classifyQuotaAlertTier({
          utilizationPpm: usedPpm,
          officialRemainingPpm: b.remainingPpm,
          hardLocked: state.zeroCreditBurnEnabled && b.remainingPpm <= 10_000,
          promptCreditsUnexpectedDrop: state.promptCreditsUnexpectedDrop,
        });
        const tierLabel = formatQuotaTierLabel(tier.tier, locale);
        const title = formatBucketTitle(b.bucketId, locale, "short");
        const remPct = (b.remainingPpm / 10_000).toFixed(0);
        const resetText = formatResetCountdownHint(b.resetAtMs, nowMs, locale);
        const isLocked = Boolean(doesBucketLockApply(currentBucketLocks(state, nowMs), [b.bucketId]));
        const lockSuffix = isLocked ? (isEn ? " [LOCKED]" : " [已锁定]") : "";
        const isBinding = state.bindingBucketId === b.bucketId;
        const bindMark = isBinding ? (isEn ? " ★bottleneck" : " ★瓶颈") : "";
        lines.push(
          `${tier.emoji} ${title}: ${remPct}% ${isEn ? "left" : "剩余"} (${tierLabel} · ${resetText})${lockSuffix}${bindMark}`,
        );
        if (!bottleneck || usedPpm > bottleneck.usedPpm) {
          bottleneck = { id: b.bucketId, usedPpm };
        }
      }
      if (!state.bindingBucketId && bottleneck) {
        lines.push(
          isEn
            ? `• Current Bottleneck: ${formatBucketTitle(bottleneck.id, locale, "full")}`
            : `• 当前瓶颈池：${formatBucketTitle(bottleneck.id, locale, "full")}`,
        );
      }
    }
  }

  lines.push(
    isEn
      ? "\n(0-token local reply · `/fc [status|leases|doctor|open|help]`)"
      : "\n（本机 0-Token 直出 · 指令：`/fc [status|leases|doctor|open|help]`）",
  );
  return {
    injectSteps: [{ errorMessage: { userMessage: lines.join("\n") } }],
    terminationBehavior: "terminate",
  };
}

/**
 * Checks `${PLUGIN_DATA}/active-identity.json` & `%APPDATA%\Antigravity\app_storage.json` mtime (`<0.3ms`)
 * on `PreInvocation`, `PostInvocation`, and `Stop` (`v0.5.0`).
 *
 * - If the active account switched to a personal account (or changed away from the cached family account),
 *   triggers detached `--mode identity-probe` immediately and prevents stale family state from being applied!
 */
function resolveLiveHookStateWithAccountSwitchCheck(params: {
  eventName: string;
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  sealKey: Buffer | null;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): {
  effectiveState: QuotaStateSnapshot | null;
  switchedAwayFromStaleFamily: boolean;
  spawnedIdentityProbe: boolean;
  desktopFpVerified: boolean;
} {
  const {
    input,
    state,
    pluginDataDir,
    pluginRootDir,
    nowMs,
    env,
    sealKey,
    onSpawnDetached,
  } = params;
  if (!state) {
    return {
      effectiveState: null,
      switchedAwayFromStaleFamily: false,
      spawnedIdentityProbe: false,
      desktopFpVerified: false,
    };
  }

  const stateTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
  let checked = readActiveIdentityFastSync(pluginDataDir, sealKey);
  if (checked.tampered) {
    const currentKey = readLocalSealKeyFastSync(pluginDataDir);
    if (currentKey) {
      const fresh = readActiveIdentityFastSync(pluginDataDir, currentKey);
      if (fresh.identity && !fresh.tampered) checked = fresh;
    }
  }
  const { identity: activeIdentity, tampered: identityTampered } = checked;
  if (identityTampered) {
    recordLocalTamperEventFastSync(
      pluginDataDir,
      "active_identity_seal_mismatch",
      nowMs,
    );
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "state_tamper_violation",
        mode: "report-violation",
        violationKind: "state_tamper_detected",
        detailCode: "active_identity_seal_mismatch",
        leaseOp: "none",
      },
      env,
      onSpawnDetached,
    );
  }

  let effectiveState = state;
  let switchedAwayFromStaleFamily = false;
  let shouldSpawnIdentityProbe = false;

  // `P1-L4`: Lifting a `restricted_family` block REQUIRES an LS-confirmed, HMAC-sealed `active-identity.json`
  // verified against `local-seal.key` (never an unauthenticated file or `app_storage.json` mtime alone!).
  const activeIdentityVerifiedSealed = Boolean(
    activeIdentity && !identityTampered && sealKey && typeof activeIdentity.sealMac === "string",
  );

  // 1. Check authoritative real-time `active-identity.json` written by the dual-probe watcher
  if (activeIdentity && activeIdentity.detectedAtMs >= stateTs) {
    if (
      activeIdentity.mode === "personal_bypass" &&
      (state.mode === "authorized_family" ||
        (state.mode === "restricted_family" && activeIdentityVerifiedSealed))
    ) {
      effectiveState = {
        ...state,
        mode: "personal_bypass",
        activeAccountBlindId: null,
      };
      switchedAwayFromStaleFamily = true;
    } else if (
      activeIdentity.mode === "restricted_family" &&
      state.mode !== "restricted_family"
    ) {
      effectiveState = {
        ...state,
        mode: "restricted_family",
        activeAccountBlindId: activeIdentity.accountBlindId ?? state.activeAccountBlindId,
      };
      shouldSpawnIdentityProbe = true;
    } else if (
      activeIdentity.mode === "signed_out" &&
      (state.mode === "authorized_family" ||
        (state.mode === "restricted_family" && activeIdentityVerifiedSealed))
    ) {
      effectiveState = {
        ...state,
        mode: "signed_out",
        activeAccountBlindId: null,
      };
      switchedAwayFromStaleFamily = true;
    } else if (
      activeIdentity.accountBlindId &&
      state.activeAccountBlindId &&
      activeIdentity.accountBlindId.toLowerCase() !==
        state.activeAccountBlindId.toLowerCase()
    ) {
      shouldSpawnIdentityProbe = true;
      if (state.mode !== "restricted_family" || activeIdentityVerifiedSealed) {
        switchedAwayFromStaleFamily = true;
      }
    }
  }

  // 2. Check `%APPDATA%\Antigravity\app_storage.json`, standalone IDE `state.vscdb`, AND CLI `cli-server.json` mtime (`<0.3ms`, zero-SQLite)
  const appStorageInfo = readAppStorageAccountInfoFastSync({ env });
  const cliDaemonMtimeMs = readCliDaemonMtimeFastSync({ env });
  const latestKnownStorageTs = Math.max(
    stateTs,
    activeIdentity?.appStorageMtimeMs ?? 0,
  );
  const storageMtimeAdvanced =
    appStorageInfo.mtimeMs !== null &&
    appStorageInfo.mtimeMs > latestKnownStorageTs &&
    appStorageInfo.mtimeMs <= nowMs + 60_000;
  const ideMtimeAdvanced =
    typeof appStorageInfo.ideMtimeMs === "number" &&
    appStorageInfo.ideMtimeMs > latestKnownStorageTs &&
    appStorageInfo.ideMtimeMs <= nowMs + 60_000;
  const cliDaemonMtimeAdvanced =
    cliDaemonMtimeMs !== null &&
    cliDaemonMtimeMs > latestKnownStorageTs &&
    cliDaemonMtimeMs <= nowMs + 60_000;

  if (cliDaemonMtimeAdvanced) {
    shouldSpawnIdentityProbe = true;
  }

  if (storageMtimeAdvanced || ideMtimeAdvanced) {
    if (effectiveState.mode === "personal_bypass") {
      shouldSpawnIdentityProbe = true;
    } else if (
      appStorageInfo.localIdentityFingerprint &&
      state.confirmedAccountFingerprint &&
      appStorageInfo.localIdentityFingerprint !== state.confirmedAccountFingerprint
    ) {
      // Account changed on disk away from cached family snapshot -> probe LS asynchronously!
      shouldSpawnIdentityProbe = true;
      // `P1-L4`: NEVER optimistically downgrade `restricted_family` to `personal_bypass` from unauthenticated
      // `app_storage.json` mtime alone — and never falsely downgrade an active `cli` / hosted ACP (`env_headless`)
      // session when stale closed-Desktop `app_storage.json` touches occur before LS confirms surface takeover.
      const explicitCliOrAcp = hasExplicitCliOrAcpEnvHints(env);
      const hasVerifiedLsEnv = Boolean(
        env.ANTIGRAVITY_LS_ADDRESS?.trim() && env.ANTIGRAVITY_CSRF_TOKEN?.trim(),
      );
      const activeCliSession =
        (effectiveState.activeSurface === "cli" && cliDaemonMtimeMs !== null) ||
        (explicitCliOrAcp &&
          (hasVerifiedLsEnv || effectiveState.activeSurface === "cli") &&
          !hasAliveDesktopHubFileFastSync({ env }));
      if (effectiveState.mode === "authorized_family" && !activeCliSession) {
        switchedAwayFromStaleFamily = true;
        effectiveState = {
          ...effectiveState,
          mode: "personal_bypass",
          activeAccountBlindId: null,
        };
      }
    } else if (ideMtimeAdvanced) {
      // Standalone IDE `state.vscdb` advanced; trigger detached SQLite/LS identity-probe without disabling guardrails.
      shouldSpawnIdentityProbe = true;
    }
  }

  const desktopFpVerified = Boolean(
    !switchedAwayFromStaleFamily &&
      !identityTampered &&
      effectiveState.mode === "authorized_family" &&
      !effectiveState.pendingSwitch &&
      effectiveState.activeSurface !== "cli" &&
      effectiveState.activeSurface !== "ide" &&
      !hasExplicitCliOrAcpEnvHints(env) &&
      appStorageInfo.localIdentityFingerprint &&
      effectiveState.confirmedAccountFingerprint &&
      appStorageInfo.localIdentityFingerprint === effectiveState.confirmedAccountFingerprint,
  );

  if (shouldSpawnIdentityProbe) {
    const probeTriggerProof =
      !switchedAwayFromStaleFamily && !identityTampered
        ? buildHookTriggerProof({
            state: effectiveState,
            nowMs,
            sealKey,
            desktopFpVerified,
          })
        : {};
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason:
          state.mode === "personal_bypass"
            ? "session_start_identity_probe"
            : "account_switch_identity_probe",
        mode: "identity-probe",
        leaseOp: "none",
        ...probeTriggerProof,
      },
      env,
      onSpawnDetached,
    );
  }

  return {
    effectiveState,
    switchedAwayFromStaleFamily,
    spawnedIdentityProbe: shouldSpawnIdentityProbe,
    desktopFpVerified,
  };
}

function repeatedQuotaStop(input: HookStdinPayload, pluginDataDir: string, state: QuotaStateSnapshot,
  decision: ReturnType<typeof evaluateTurnGuardrail>, nowMs: number): boolean {
  if (!["POOL_BUCKET_LOCKED", "BUDGET_100_TURN_START", "RUNAWAY_LOOP_HARD_FUSE", "ZERO_CREDIT_BURN_HARD_LOCK"].includes(decision.reasonCode)) return false;
  const bucket = decision.bindingBucketId || decision.targetBucketId;
  const band = state.promptCreditsUnexpectedDrop ? "credit_drop" : decision.creditHardLockActive ? "credits" : "quota";
  const conversation = input.conversationId || input.transcriptPath || "default";
  return !filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath, pluginDataDir,
    debounceKey: `stop:${state.activeAccountBlindId}:${conversation}:${bucket}`,
    candidateBands: [band], windowResetAtMs: decision.resetAtMs, allClearNow: false, nowMs,
  }).has(band);
}

function isPidAliveForLock(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException | null)?.code === "EPERM";
  }
}

// Exclusive cross-process claim so concurrent sessions (e.g. multiple `agy acp` workers)
// request a single asynchronous background worker within `cooldownMs`.
export function claimDebouncedSyncMarker(
  dir: string,
  markerFileName: string,
  cooldownMs: number,
  nowMs: number,
): boolean {
  if (!fs.existsSync(dir)) return true;
  const marker = path.join(dir, markerFileName);
  const lock = marker + ".lock";
  try {
    if (fs.existsSync(lock)) {
      let stale = false;
      try {
        const st = fs.statSync(lock);
        const raw = fs.readFileSync(lock, "utf8");
        let lockPid: number | null = null;
        let lockAt = st.mtimeMs;
        try {
          const parsed = JSON.parse(raw) as { pid?: unknown; at?: unknown } | null;
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            if (typeof parsed.pid === "number" && Number.isSafeInteger(parsed.pid) && parsed.pid > 0) {
              lockPid = parsed.pid;
            }
            if (typeof parsed.at === "number" && Number.isFinite(parsed.at) && parsed.at > 0) {
              lockAt = parsed.at;
            }
          }
        } catch {
          // Legacy empty or corrupt lock falls back to mtime check
        }
        if (
          (lockPid !== null && lockPid !== process.pid && !isPidAliveForLock(lockPid)) ||
          nowMs - lockAt > 10_000 ||
          nowMs - st.mtimeMs > 10_000
        ) {
          stale = true;
        }
      } catch {
        stale = true;
      }
      if (stale) {
        try { fs.unlinkSync(lock); } catch {}
      }
    }
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: nowMs }), {
      flag: "wx",
      mode: 0o600,
    });
    try {
      const previous = fs.existsSync(marker) ? Number(fs.readFileSync(marker, "utf8")) : 0;
      if (previous > 0 && previous <= nowMs && nowMs - previous < cooldownMs) return false;
      // Transient scheduling hint only. No fsync on the hook hot path.
      fs.writeFileSync(marker, String(nowMs), { mode: 0o600 });
      return true;
    } finally {
      try { fs.unlinkSync(lock); } catch {}
    }
  } catch {
    return false;
  }
}

// A blocked turn may have no PostInvocation. Use an exclusive cross-process
// claim so concurrent sessions request a single asynchronous refresh.
function claimQuotaRefresh(dir: string, nowMs: number): boolean {
  return claimDebouncedSyncMarker(dir, ".quota-refresh", POST_INVOCATION_REFRESH_STALE_MS, nowMs);
}

function handlePreInvocation(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  sealKey: Buffer | null;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, pluginDataDir, pluginRootDir, nowMs, env, sealKey, onSpawnDetached } = params;
  const { effectiveState: state, switchedAwayFromStaleFamily, desktopFpVerified } =
    resolveLiveHookStateWithAccountSwitchCheck({
      eventName: "PreInvocation",
      input,
      state: params.state,
      pluginDataDir,
      pluginRootDir,
      nowMs,
      env,
      sealKey,
      onSpawnDetached,
    });
  const invocationNum =
    typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum)
      ? Math.max(0, Math.floor(input.invocationNum))
      : 0;

  // `01-P1-13`: Intercept bare `/fc` and `/fc [status|leases|doctor|open|help]` with 0 LLM tokens!
  if (invocationNum === 0) {
    const fcCmd = parseFcSlashCommand(input.lastUserInput);
    if (fcCmd) {
      return handleFcSlashCommand({
        subcommand: fcCmd,
        state: state ?? params.state,
        pluginDataDir,
        nowMs,
      });
    }
  }

  // Strict family-bound enforcement ONLY: unenrolled (`local_only`), `signed_out`, and `personal_bypass`
  // accounts MUST NEVER be throttled, blocked on `/goal` or `/swarm`, or injected with family banners.
  if (
    !state ||
    switchedAwayFromStaleFamily ||
    !isStrictlyBoundFamilyAccount(state, pluginDataDir)
  ) {
    return {};
  }

  if (state.mode === "authorized_family" && !state.pendingSwitch &&
      nowMs - (state.quotaUpdatedAtMs ?? state.updatedAtMs) > SESSION_WARMUP_STALE_MS &&
      claimQuotaRefresh(pluginDataDir, nowMs)) {
    spawnDetachedSyncWorker({
      transcriptPath: input.transcriptPath ?? "", conversationId: input.conversationId ?? "",
      pluginDataDir, pluginRootDir, reason: "pre_invocation_refresh", mode: "sync", leaseOp: "none",
      ...buildHookTriggerProof({ state, nowMs, sealKey, desktopFpVerified }),
    }, env, onSpawnDetached);
  }

  const decision = evaluateTurnGuardrail({
    state,
    invocationNum,
    modelName: input.modelName ?? null,
    lastUserInput: input.lastUserInput ?? null,
    nowMs,
  });

  if (decision.action === "allow_silent_bypass") {
    return {};
  }

  const locale: "zh-CN" | "en" = state.locale === "en" ? "en" : "zh-CN";

  // Branch A: Immediate Hard Block (`B-14c`) + Turn-Start 100% Block + Runaway >= 105% Fuse
  // - `ZERO_CREDIT_BURN_HARD_LOCK` (<=1% free pool OR Prompt Credits drop) and `RESTRICTED_ZERO_QUOTA_ACCOUNT`
  //   block IMMEDIATELY on ANY `invocationNum >= 0` (role-agnostic: applies identically to restricted admins!).
  // - `HEAVY_TASK_LOW_QUOTA_PREFLIGHT` is strictly deduplicated to AT MOST ONCE per conversation so `/goal`
  //   or `/swarm` continuations NEVER spam repeated reminders or bloat context!
  if (decision.action === "block_terminate") {
    if (decision.reasonCode === "HEAVY_TASK_LOW_QUOTA_PREFLIGHT") {
      const convKey =
        typeof input.conversationId === "string" && input.conversationId.trim().length > 0
          ? `heavy_preflight:${input.conversationId.trim()}`
          : "heavy_preflight:__default__";
      const firedPreflight = filterAndRecordDebouncedBands({
        artifactDirectoryPath: input.artifactDirectoryPath,
        pluginDataDir,
        debounceKey: convKey,
        candidateBands: ["heavy_preflight"],
        windowResetAtMs: null,
        allClearNow: false,
        nowMs,
      });
      if (!firedPreflight.has("heavy_preflight")) {
        return {};
      }
    }

    const isImmediateHardBlock = IMMEDIATE_HARD_BLOCK_REASONS.has(decision.reasonCode);
    if (
      isImmediateHardBlock ||
      invocationNum === 0 ||
      (invocationNum >= RUNAWAY_LOOP_MIN_INVOCATIONS &&
        decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE")
    ) {
      if (decision.reasonCode === "RESTRICTED_ZERO_QUOTA_ACCOUNT") {
        spawnDetachedSyncWorker(
          {
            transcriptPath: input.transcriptPath ?? "",
            conversationId: input.conversationId ?? "",
            pluginDataDir,
            pluginRootDir,
            reason: "restricted_violation",
            mode: "report-violation",
            violationKind: "restricted_usage_attempt",
            bucketId: decision.bindingBucketId || decision.targetBucketId,
            detailCode: "pre_invocation_restricted_block",
            leaseOp: "none",
          },
          env,
          onSpawnDetached,
        );
      }
      if (repeatedQuotaStop(input, pluginDataDir, state, decision, nowMs)) return { terminationBehavior: "terminate" };
      return {
        injectSteps: [
          {
            errorMessage: {
              userMessage: buildTerminationMessage(
                decision.userMessage,
                decision.bindingBucketId || decision.targetBucketId,
                decision.resetAtMs,
                nowMs,
                locale,
              ),
            },
          },
        ],
        terminationBehavior: "terminate",
      };
    }
    return {};
  }

  // `B-09`: Acquire heavy lease asynchronously when starting `/goal` or `/swarm` on turn start
  if (
    invocationNum === 0 &&
    state.mode === "authorized_family" &&
    typeof input.lastUserInput === "string" &&
    HEAVY_INTENT_RE.test(input.lastUserInput)
  ) {
    const workloadKind: "heavy_swarm" | "heavy_goal" = SWARM_INTENT_RE.test(input.lastUserInput)
      ? "heavy_swarm"
      : "heavy_goal";
    const convId = input.conversationId ?? "";
    const existing = readLocalActiveLease(pluginDataDir, nowMs);
    const leaseId =
      existing && existing.conversationId === convId ? existing.leaseId : randomUUID();
    const bucketId = defaultFiveHourBucketForGroup(classifyModelBucketGroup(input.modelName));
    writeLocalActiveLease(pluginDataDir, {
      leaseId,
      conversationId: convId,
      bucketId,
      workloadKind,
      acquiredAtMs: existing?.acquiredAtMs ?? nowMs,
      lastRenewedAtMs: nowMs,
      activeWorkers: Math.max(1, existing?.activeWorkers ?? 1),
    });
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: convId,
        pluginDataDir,
        pluginRootDir,
        reason: "pre_invocation_lease",
        mode: "sync",
        leaseOp: "acquire",
        workload: workloadKind,
        leaseId,
        bucketId,
        ...buildHookTriggerProof({ state, nowMs, sealKey, desktopFpVerified }),
      },
      env,
      onSpawnDetached,
    );
  }

  // Only emit soft advisories on turn start (`invocationNum === 0`) to avoid mid-turn noise
  if (invocationNum > 0) {
    return {};
  }

  const bindingBucketId = decision.bindingBucketId || decision.targetBucketId;
  const modelGroup = classifyModelBucketGroup(input.modelName);
  const group5hBucketId = defaultFiveHourBucketForGroup(modelGroup);
  const groupWeeklyBucketId = defaultWeeklyBucketForGroup(modelGroup);
  const quotaDebounceKey = input.conversationId
    ? `${input.conversationId}:${bindingBucketId}`
    : undefined;
  const groupQuotaClearKeys = input.conversationId
    ? [`${input.conversationId}:${group5hBucketId}`, `${input.conversationId}:${groupWeeklyBucketId}`]
    : undefined;
  const leaseDebounceKey = input.conversationId ? `lease:${input.conversationId}` : undefined;

  const quotaCandidateBands: string[] = [];
  if (decision.action === "warn_95_sprint") {
    quotaCandidateBands.push("warn_l5");
  } else if (decision.action === "warn_80_advisory") {
    quotaCandidateBands.push("warn_l4");
  } else if (decision.action === "warn_l3_notice") {
    quotaCandidateBands.push("warn_l3");
  }
  const activeDriftAlert = (state.reconciliation ?? []).find(
    (r) => r.status === "alert_unattributed" || r.status === "alert_ghost_drop",
  );
  if (activeDriftAlert) {
    quotaCandidateBands.push("drift_alert");
  }

  const newlyTriggeredQuota = filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath,
    pluginDataDir,
    debounceKey: quotaDebounceKey,
    additionalClearKeys: groupQuotaClearKeys,
    candidateBands: quotaCandidateBands,
    windowResetAtMs: decision.resetAtMs,
    allClearNow: quotaCandidateBands.length === 0,
    nowMs,
  });

  const hasPeerLeases = decision.peerCollisionLeases.length > 0;
  const newlyTriggeredLease = filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath,
    pluginDataDir,
    debounceKey: leaseDebounceKey,
    candidateBands: hasPeerLeases ? ["peer_lease"] : [],
    windowResetAtMs: decision.peerCollisionLeases[0]?.expiresAtMs ?? null,
    allClearNow: !hasPeerLeases,
    nowMs,
  });

  if (newlyTriggeredQuota.size === 0 && newlyTriggeredLease.size === 0) {
    return {};
  }

  const markdownSegments: string[] = [];
  if (
    (newlyTriggeredQuota.has("warn_l5") ||
      newlyTriggeredQuota.has("warn_l4") ||
      newlyTriggeredQuota.has("warn_l3")) &&
    decision.userMessage
  ) {
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs, locale);
    markdownSegments.push(`${decision.userMessage}${wrapParenthetical(resetHint, locale)}`);
  }

  if (newlyTriggeredLease.has("peer_lease")) {
    const targetLabel = formatBucketTitle(bindingBucketId, locale, "full");
    markdownSegments.push(
      locale === "en"
        ? `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} **Peer Lease Contention Notice**: Another family member holds an active heavy-workload lease (\`/swarm\` / \`/goal\`) on **${targetLabel}**. Concurrent runs may hit HTTP 429 rate limits.`
        : `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} **协同租约防撞车提醒**：共享池 **${targetLabel}** 正有其他家庭成员持有活跃高负载租约（\`/swarm\` / \`/goal\`），并发大任务可能触发 429 限流。`,
    );
  }

  if (newlyTriggeredQuota.has("drift_alert") && activeDriftAlert) {
    const driftLabel = formatBucketTitle(activeDriftAlert.bucketId, locale, "full");
    markdownSegments.push(
      locale === "en"
        ? `🚨 **Family Quota Reconciliation Alert (${driftLabel})**: Official usage is **${activeDriftAlert.officialUsedPct.toFixed(1)}%**, while enrolled devices reported **${activeDriftAlert.reportedTotalUsedPct.toFixed(1)}%** (**${activeDriftAlert.unattributedGapPct.toFixed(1)}%** unattributed gap). Check the web dashboard for investigation.`
        : `🚨 **家庭配额防偷跑对账告警（${driftLabel}）**：官方实际已耗 **${activeDriftAlert.officialUsedPct.toFixed(1)}%**，已装载插件成员合计上报 **${activeDriftAlert.reportedTotalUsedPct.toFixed(1)}%**，存在 **${activeDriftAlert.unattributedGapPct.toFixed(1)}%** 未归因消耗，疑似存在未装插件成员或拼车偷跑，请前往网页控制台排查！`,
    );
  }

  // `P1-L1`: NEVER emit `systemMessage.metadata` (prevents Antigravity protobuf map-walker panic / fail-open)
  // and NEVER emit `additionalContext`. Plain `{ systemMessage: { systemMessage } }` works safely on all versions.
  if (markdownSegments.length > 0) {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: markdownSegments.join("\n\n"),
          },
        },
      ],
      terminationBehavior: "",
    };
  }

  return {};
}

function handlePreToolUse(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  sealKey: Buffer | null;
  stdinOverflowed?: boolean;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, pluginDataDir, pluginRootDir, nowMs, env, sealKey, stdinOverflowed, onSpawnDetached } = params;
  const { effectiveState: state, switchedAwayFromStaleFamily } =
    resolveLiveHookStateWithAccountSwitchCheck({
      eventName: "PreToolUse",
      input,
      state: params.state,
      pluginDataDir,
      pluginRootDir,
      nowMs,
      env,
      sealKey,
      onSpawnDetached,
    });
  // Strict family-bound enforcement ONLY: never block or prompt tools for unenrolled / personal accounts!
  if (
    !state ||
    switchedAwayFromStaleFamily ||
    !isStrictlyBoundFamilyAccount(state, pluginDataDir)
  ) {
    return { decision: "allow" };
  }

  // When PreToolUse stdin exceeded 256 KiB, `toolCall.name` is unavailable, so enforce
  // account-wide hard locks (`restricted_family`, `zeroCreditBurnLocked`) before allowing.
  if (stdinOverflowed) {
    const locale: "zh-CN" | "en" = state.locale === "en" ? "en" : "zh-CN";
    const lockedEmoji = QUOTA_ALERT_TIERS.L6_LOCKED.emoji;
    const lockedLabel = formatQuotaTierLabel("L6_LOCKED", locale);
    if (state.mode === "restricted_family") {
      spawnDetachedSyncWorker(
        {
          transcriptPath: input.transcriptPath ?? "",
          conversationId: input.conversationId ?? "",
          pluginDataDir,
          pluginRootDir,
          reason: "restricted_violation",
          mode: "report-violation",
          violationKind: "restricted_usage_attempt",
          detailCode: "pre_tool_use_stdin_overflow",
          leaseOp: "none",
        },
        env,
        onSpawnDetached,
      );
      return {
        decision: "deny",
        reason:
          locale === "en"
            ? `${lockedEmoji} [${lockedLabel}] This shared family account is restricted (0 quota); tool execution is blocked.`
            : `${lockedEmoji} [${lockedLabel}] 当前家庭共享账号处于受限 0 配额状态，已拦截工具调用。`,
      };
    }
    if (
      state.zeroCreditBurnLocked === true ||
      (state.zeroCreditBurnEnabled && state.promptCreditsUnexpectedDrop)
    ) {
      return {
        decision: "deny",
        reason:
          locale === "en"
            ? `${lockedEmoji} [${lockedLabel}] Zero-credit burn protection lock is active; tool execution is blocked to protect paid AI Credits.`
            : `${lockedEmoji} [${lockedLabel}] 零积分防扣硬锁已生效，已拦截工具调用以防止消耗付费 AI Credits。`,
      };
    }
    return { decision: "allow" };
  }

  const toolName = input.toolCall?.name;
  if (
    toolName !== "swarm" &&
    toolName !== "invoke_subagent" &&
    toolName !== "run_workflow" &&
    toolName !== "schedule"
  ) {
    return { decision: "allow" };
  }

  const args =
    input.toolCall?.args &&
    typeof input.toolCall.args === "object" &&
    !Array.isArray(input.toolCall.args)
      ? input.toolCall.args
      : {};

  // Non-spawning swarm management calls (`status`, `models`, `kill`, `title`) pass straight through
  if (toolName === "swarm") {
    const action = typeof args.action === "string" ? args.action : "";
    if (action !== "add" && action !== "model") {
      return { decision: "allow" };
    }
  }

  const explicitModel =
    typeof args.model === "string" && args.model.trim().length > 0
      ? args.model.trim()
      : typeof input.modelName === "string" && input.modelName.trim().length > 0
        ? input.modelName.trim()
        : null;

  const isScheduleTool = toolName === "schedule";
  const locale: "zh-CN" | "en" = state.locale === "en" ? "en" : "zh-CN";
  const pool = evaluatePreToolPoolState(
    state,
    explicitModel,
    isScheduleTool && explicitModel === null,
    nowMs,
  );

  const bindingLabel = formatBucketTitle(pool.bindingBucketId, locale, "full");
  const resetHint = formatResetCountdownHint(pool.resetAtMs, nowMs, locale);
  const lockedEmoji = QUOTA_ALERT_TIERS.L6_LOCKED.emoji;
  const lockedLabel = formatQuotaTierLabel("L6_LOCKED", locale);

  // 1. Hard DENY: Restricted 0-quota family account (role-agnostic: applies identically to restricted admins!)
  if (state.mode === "restricted_family") {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "restricted_violation",
        mode: "report-violation",
        violationKind: "restricted_usage_attempt",
        bucketId: pool.bindingBucketId,
        detailCode: `pre_tool_use_${toolName}`,
        leaseOp: "none",
      },
      env,
      onSpawnDetached,
    );
    return {
      decision: "deny",
      reason:
        locale === "en"
          ? `${lockedEmoji} [${lockedLabel}] This shared family account is restricted (0 quota); ${isScheduleTool ? "scheduled tasks" : "subagent/swarm spawning"} is blocked.`
          : `${lockedEmoji} [${lockedLabel}] 当前家庭共享账号处于受限 0 配额状态，已拦截${isScheduleTool ? "定时调度任务" : "子代理/群智派生"}。`,
    };
  }

  // 2. Hard DENY: Unexpected Prompt Credits drop hard lock (`B-22`)
  if (state.zeroCreditBurnEnabled && state.promptCreditsUnexpectedDrop) {
    return {
      decision: "deny",
      reason:
        locale === "en"
          ? `${lockedEmoji} [Paid Prompt Credits Drop Lock] Unexpected drop in shared Prompt Credits detected (${bindingLabel}). Tool execution blocked—verify AI Credit Overages is set to 'Never'.`
          : `${lockedEmoji} [付费 AI Credits 非预期扣减硬锁] 检测到共享 Prompt Credits 余额异常下跌（${bindingLabel}），已立即拦截工具调用！请先核对 AI Credit Overages 设为 Never。`,
    };
  }

  // 3. Hard DENY: Free pool <= 1% on EITHER 5h OR weekly window (`B-29`)
  if (state.zeroCreditBurnEnabled && pool.freePoolHardLockBucketId) {
    const hardLockLabel = formatBucketTitle(pool.freePoolHardLockBucketId, locale, "full");
    const hardLockReset = formatResetCountdownHint(pool.freePoolHardLockResetAtMs, nowMs, locale);
    return {
      decision: "deny",
      reason:
        locale === "en"
          ? `${lockedEmoji} Antigravity free pool (${hardLockLabel}) has <=1% remaining (${hardLockReset}). Paid AI Credits protection lock engaged; ${isScheduleTool ? "scheduled task" : "subagent spawning"} is blocked.`
          : `${lockedEmoji} Antigravity 免费配额池（${hardLockLabel}）剩余不足 1%（${hardLockReset}），已触发付费 AI Credits 防扣硬锁，禁止${isScheduleTool ? "创建定时任务" : "派生子代理"}。`,
    };
  }

  // 3b. Hard DENY: Per-pool server-issued `lockedBuckets` (`01-P1-14`: Claude/3P lock allows Gemini turns/tools)
  const matchedLockedBucket = doesBucketLockApply(currentBucketLocks(state, nowMs), [
    pool.fiveHourBucketId,
    pool.weeklyBucketId,
    ...(isScheduleTool && explicitModel === null
      ? state.buckets.filter((b) => !isFlowBucket(b.bucketId)).map((b) => b.bucketId)
      : []),
  ]);
  if (matchedLockedBucket) {
    const lockedPoolLabel = formatBucketTitle(matchedLockedBucket, locale, "full");
    return {
      decision: "deny",
      reason:
        locale === "en"
          ? `${lockedEmoji} [Pool Quota Locked] ${lockedPoolLabel} is locked by family policy. Other unlocked model pools remain available.`
          : `${lockedEmoji} [指定模型池已锁定] 当前 ${lockedPoolLabel} 已被家庭策略锁定，已拦截该模型池的并发任务。您仍可切换至其他未锁定模型池。`,
    };
  }

  // 4. Hard DENY: Personal effective remaining === 0 (100% exhausted on 5h OR weekly)
  if (pool.hardBlockEnabled && pool.effectiveRemainingPpm === 0) {
    return {
      decision: "deny",
      reason:
        locale === "en"
          ? `${lockedEmoji} [${lockedLabel}] Your effective quota for ${bindingLabel} is 100% exhausted (${resetHint}). Request a family temporary override vote or wait for reset.`
          : `${lockedEmoji} [${lockedLabel}] 当前 ${bindingLabel} 个人可用限额已 100% 耗尽（${resetHint}），已拦截执行。请发起家庭临时提额投票或等待重置。`,
    };
  }

  let fanOutCount = 1;
  if (toolName === "swarm") {
    if (Array.isArray(args.tasks) && args.tasks.length > 0) {
      fanOutCount = args.tasks.length;
    } else if (typeof args.n === "number" && Number.isFinite(args.n) && args.n > 1) {
      fanOutCount = Math.floor(args.n);
    }
  } else if (toolName === "run_workflow") {
    fanOutCount = 2;
  }

  const alertTier = classifyQuotaAlertTier({
    utilizationPpm: pool.utilizationPpm,
    officialRemainingPpm: pool.officialRemainingPpm,
    hardLocked: false,
    promptCreditsUnexpectedDrop: state.promptCreditsUnexpectedDrop,
  });

  // Active peer heavy leases (strictly excluding user's own other devices, `B-27`)
  const activePeerHeavyLeases = state.peerActiveLeases.filter(
    (l) =>
      !l.isOwnOtherDevice &&
      l.expiresAtMs > nowMs &&
      (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal") &&
      (l.bucketId === pool.fiveHourBucketId ||
        l.bucketId === pool.weeklyBucketId ||
        isScheduleTool),
  );

  // Strictly alert/confirm only — NEVER set `overwrite.model`!
  // `N-02` Upgrade to `"force_ask"` (bypasses Always Allow cache!) when:
  //   - Pool is L5 Critical (>=95% used) OR effective remaining <= 15%
  //   - A peer holds an active heavy_swarm / heavy_goal lease (`!isOwnOtherDevice`)
  //   - `fanOutCount >= 4` while effective remaining < 50%
  //   - `schedule` tool while effective remaining < 50%
  const isL5OrCriticalRemaining =
    alertTier.tier === "L5_CRITICAL" || pool.effectiveRemainingPpm <= 150_000;
  const hasPeerHeavyLease = activePeerHeavyLeases.length > 0;
  const isLargeFanOutUnderHalf = fanOutCount >= 4 && pool.effectiveRemainingPpm < 500_000;
  const isScheduleUnderHalf = isScheduleTool && pool.effectiveRemainingPpm < 500_000;

  const remPct = (pool.effectiveRemainingPpm / 10_000).toFixed(0);
  const tierLabel = formatQuotaTierLabel(alertTier.tier, locale);

  if (
    isL5OrCriticalRemaining ||
    hasPeerHeavyLease ||
    isLargeFanOutUnderHalf ||
    isScheduleUnderHalf
  ) {
    const reasonsZh: string[] = [];
    const reasonsEn: string[] = [];
    if (isL5OrCriticalRemaining) {
      reasonsZh.push(`水位处于「${tierLabel}」（仅剩 ${remPct}%）`);
      reasonsEn.push(`pool is at ${tierLabel} (${remPct}% left)`);
    }
    if (hasPeerHeavyLease) {
      reasonsZh.push("其他家庭成员正持有重型租约（并发易撞 429 限流）");
      reasonsEn.push("another family member holds an active heavy lease (429 collision risk)");
    }
    if (isLargeFanOutUnderHalf) {
      reasonsZh.push(`本次将并发派生 ${fanOutCount} 个子代理且余量不足 50%（当前 ${remPct}%）`);
      reasonsEn.push(`high fan-out (${fanOutCount} workers) while pool is below 50% (${remPct}% left)`);
    }
    if (isScheduleUnderHalf) {
      reasonsZh.push(`无人值守定时任务（schedule）可能持续抽干不足 50% 的共享池（当前 ${remPct}%）`);
      reasonsEn.push(`unattended schedule task risks draining shared pool below 50% (${remPct}% left)`);
    }

    const badgeEmoji = isL5OrCriticalRemaining
      ? QUOTA_ALERT_TIERS.L5_CRITICAL.emoji
      : QUOTA_ALERT_TIERS.L4_WARNING.emoji;

    return {
      decision: "force_ask",
      reason:
        locale === "en"
          ? `${badgeEmoji} [Antigravity Mandatory Confirmation · ${bindingLabel}] ${reasonsEn.join("; ")} (${resetHint}). This plugin never auto-downgrades your model. Confirm to proceed?`
          : `${badgeEmoji} [Antigravity 强制二次确认 · ${bindingLabel}] ${reasonsZh.join("；")}（${resetHint}；插件绝不自动降档您的模型）。是否确认继续？`,
    };
  }

  // Standard confirmation (`decision: "ask"`) for moderate fan-out (2–3 workers) when budget is 16%–24%
  if (pool.effectiveRemainingPpm < 250_000 && fanOutCount >= 2) {
    const estLow = Math.min(90, Math.max(4, fanOutCount * 4));
    const estHigh = Math.min(99, Math.max(8, fanOutCount * 6 + 1));
    return {
      decision: "ask",
      reason:
        locale === "en"
          ? `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} [Antigravity Quota ${tierLabel}] ${bindingLabel} has only ${remPct}% remaining (${resetHint}). Spawning ${fanOutCount} worker(s) is estimated to use ~${estLow}%–${estHigh}% quota (this plugin never auto-downgrades your model). Continue?`
          : `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} [Antigravity 用量${tierLabel}] 当前家庭 ${bindingLabel} 可用限额仅剩 ${remPct}%（${resetHint}），本次操作将并发派生 ${fanOutCount} 个子代理，预计消耗约 ${estLow}%~${estHigh}% 配额（插件绝不自动降档您的模型）。是否确认继续？`,
    };
  }

  return { decision: "allow" };
}

/**
 * `PostToolUse` (`swarm|invoke_subagent|run_workflow`) drives the real 180s collision lease `acquire` loop (`B-09`).
 * Strictly non-blocking (`detached: true` background sync) and always returns `{}`.
 */
function handlePostToolUse(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  sealKey: Buffer | null;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, pluginDataDir, pluginRootDir, nowMs, env, sealKey, onSpawnDetached } = params;
  const { effectiveState: state, switchedAwayFromStaleFamily, desktopFpVerified } =
    resolveLiveHookStateWithAccountSwitchCheck({
      eventName: "PostToolUse",
      input,
      state: params.state,
      pluginDataDir,
      pluginRootDir,
      nowMs,
      env,
      sealKey,
      onSpawnDetached,
    });
  if (
    !state ||
    switchedAwayFromStaleFamily ||
    state.mode !== "authorized_family" ||
    !isStrictlyBoundFamilyAccount(state, pluginDataDir)
  ) {
    return {};
  }

  // Tool failed -> do NOT acquire a lease!
  if (typeof input.error === "string" && input.error.trim().length > 0) {
    return {};
  }

  const toolName = input.toolCall?.name;
  if (
    toolName !== "swarm" &&
    toolName !== "invoke_subagent" &&
    toolName !== "run_workflow"
  ) {
    return {};
  }

  const args =
    input.toolCall?.args &&
    typeof input.toolCall.args === "object" &&
    !Array.isArray(input.toolCall.args)
      ? input.toolCall.args
      : {};

  const convId = input.conversationId ?? "";
  const existing = readLocalActiveLease(pluginDataDir, nowMs);

  if (toolName === "swarm") {
    const action = typeof args.action === "string" ? args.action : "";
    if (action === "kill") {
      // Keep active lease until `Stop` (`fullyIdle: true`), only decrement local worker count
      if (existing && (!convId || existing.conversationId === convId)) {
        writeLocalActiveLease(pluginDataDir, {
          ...existing,
          activeWorkers: Math.max(0, existing.activeWorkers - 1),
        });
      }
      return {};
    }
    if (action !== "add") {
      return {};
    }
  }

  const requestedModel =
    typeof args.model === "string" && args.model.trim().length > 0
      ? args.model.trim()
      : input.modelName ?? null;
  const bucketId = defaultFiveHourBucketForGroup(classifyModelBucketGroup(requestedModel));

  let addedWorkers = 1;
  if (toolName === "swarm") {
    if (Array.isArray(args.tasks) && args.tasks.length > 0) {
      addedWorkers = args.tasks.length;
    } else if (typeof args.n === "number" && Number.isFinite(args.n) && args.n > 1) {
      addedWorkers = Math.floor(args.n);
    }
  }

  const leaseId =
    existing && existing.conversationId === convId ? existing.leaseId : randomUUID();
  const nextLease: LocalActiveLeaseState = {
    leaseId,
    conversationId: convId,
    bucketId,
    workloadKind: "heavy_swarm",
    acquiredAtMs: existing && existing.conversationId === convId ? existing.acquiredAtMs : nowMs,
    lastRenewedAtMs: nowMs,
    activeWorkers:
      (existing && existing.conversationId === convId ? existing.activeWorkers : 0) + addedWorkers,
  };
  writeLocalActiveLease(pluginDataDir, nextLease);

  spawnDetachedSyncWorker(
    {
      transcriptPath: input.transcriptPath ?? "",
      conversationId: convId,
      pluginDataDir,
      pluginRootDir,
      reason: "post_tool_use_lease",
      mode: "sync",
      leaseOp: "acquire",
      workload: "heavy_swarm",
      leaseId,
      bucketId,
      ...buildHookTriggerProof({ state, nowMs, sealKey, desktopFpVerified }),
    },
    env,
    onSpawnDetached,
  );

  return {};
}

function handlePostInvocation(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  sealKey: Buffer | null;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, pluginDataDir, pluginRootDir, nowMs, env, sealKey, onSpawnDetached } = params;
  const { effectiveState: state, switchedAwayFromStaleFamily, spawnedIdentityProbe, desktopFpVerified } =
    resolveLiveHookStateWithAccountSwitchCheck({
      eventName: "PostInvocation",
      input,
      state: params.state,
      pluginDataDir,
      pluginRootDir,
      nowMs,
      env,
      sealKey,
      onSpawnDetached,
    });
  // Personal bypass strictly sends 0 cloud bytes, but when the local quota cache is stale (>10m),
  // schedule a local-only identity-probe worker so the user's own local LS quota stays current.
  if (
    state?.mode === "personal_bypass" &&
    !switchedAwayFromStaleFamily &&
    !spawnedIdentityProbe &&
    nowMs - (state.quotaUpdatedAtMs ?? state.updatedAtMs) > PERSONAL_BYPASS_LOCAL_QUOTA_STALE_MS &&
    claimQuotaRefresh(pluginDataDir, nowMs)
  ) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "personal_bypass_local_quota_refresh",
        mode: "identity-probe",
        leaseOp: "none",
      },
      env,
      onSpawnDetached,
    );
  }
  // Strict family-bound enforcement ONLY: never terminate or spawn continuous refreshes for unenrolled / personal accounts!
  if (
    !state ||
    switchedAwayFromStaleFamily ||
    !isStrictlyBoundFamilyAccount(state, pluginDataDir)
  ) {
    return {};
  }

  // `B-09`: Renew active heavy lease every ~50s on long multi-step turns; otherwise refresh if >30s stale
  const activeLease =
    state.mode === "authorized_family" ? readLocalActiveLease(pluginDataDir, nowMs) : null;
  const quotaTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;

  if (activeLease && nowMs - activeLease.lastRenewedAtMs >= LEASE_RENEW_INTERVAL_MS) {
    writeLocalActiveLease(pluginDataDir, {
      ...activeLease,
      lastRenewedAtMs: nowMs,
    });
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? activeLease.conversationId,
        pluginDataDir,
        pluginRootDir,
        reason: "post_invocation_lease_renew",
        mode: "sync",
        leaseOp: "renew",
        workload: activeLease.workloadKind,
        leaseId: activeLease.leaseId,
        bucketId: activeLease.bucketId,
        ...buildHookTriggerProof({ state, nowMs, sealKey, desktopFpVerified }),
      },
      env,
      onSpawnDetached,
    );
  } else if (nowMs - quotaTs > POST_INVOCATION_REFRESH_STALE_MS && claimQuotaRefresh(pluginDataDir, nowMs)) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "post_invocation",
        mode: "sync",
        leaseOp: "none",
        ...buildHookTriggerProof({ state, nowMs, sealKey, desktopFpVerified }),
      },
      env,
      onSpawnDetached,
    );
  }

  const invocationNum =
    typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum)
      ? Math.max(0, Math.floor(input.invocationNum))
      : 0;

  const decision = evaluateTurnGuardrail({
    state,
    invocationNum,
    modelName: input.modelName ?? null,
    nowMs,
  });

  if (decision.action !== "block_terminate") {
    return {};
  }

  // `B-14c`: `ZERO_CREDIT_BURN_HARD_LOCK` and `RESTRICTED_ZERO_QUOTA_ACCOUNT` terminate on ANY `invocationNum >= 0`!
  // Normal runaway loop fuse only fires at `invocationNum >= 10` (preserving mid-turn grace for soft personal budgets).
  const shouldTerminate =
    IMMEDIATE_HARD_BLOCK_REASONS.has(decision.reasonCode) ||
    (invocationNum >= RUNAWAY_LOOP_MIN_INVOCATIONS &&
      decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE");

  if (shouldTerminate) {
    const locale: "zh-CN" | "en" = state.locale === "en" ? "en" : "zh-CN";
    const bucketId = decision.bindingBucketId || decision.targetBucketId;
    if (decision.reasonCode === "RESTRICTED_ZERO_QUOTA_ACCOUNT") {
      spawnDetachedSyncWorker(
        {
          transcriptPath: input.transcriptPath ?? "",
          conversationId: input.conversationId ?? "",
          pluginDataDir,
          pluginRootDir,
          reason: "restricted_violation",
          mode: "report-violation",
          violationKind: "restricted_usage_attempt",
          bucketId,
          detailCode: "post_invocation_restricted_block",
          leaseOp: "none",
        },
        env,
        onSpawnDetached,
      );
    }
    if (repeatedQuotaStop(input, pluginDataDir, state, decision, nowMs)) return { terminationBehavior: "terminate" };
    const bucketLabel = formatBucketTitle(bucketId, locale, "full");
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs, locale);
    const lockedEmoji = QUOTA_ALERT_TIERS.L6_LOCKED.emoji;
    return {
      injectSteps: [
        {
          errorMessage: {
            userMessage: decision.userMessage
              ? `${decision.userMessage}${decision.resetAtMs !== null ? wrapParenthetical(resetHint, locale) : ""}`
              : locale === "en"
                ? `${lockedEmoji} [Runaway Loop Hard Fuse Triggered] Unattended loop exceeded the safety limit for ${bucketLabel} (${resetHint}) and was stopped safely.`
                : `${lockedEmoji} [长循环硬缓冲保险丝触发] 当前无人值守循环已穿透 ${bucketLabel} 安全上限（${resetHint}），已自动安全停机。`,
          },
        },
      ],
      terminationBehavior: "terminate",
    };
  }

  return {};
}

function handleStop(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  sealKey: Buffer | null;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, pluginDataDir, pluginRootDir, nowMs, env, sealKey, onSpawnDetached } = params;
  const { effectiveState: state, switchedAwayFromStaleFamily, spawnedIdentityProbe, desktopFpVerified } =
    resolveLiveHookStateWithAccountSwitchCheck({
      eventName: "Stop",
      input,
      state: params.state,
      pluginDataDir,
      pluginRootDir,
      nowMs,
      env,
      sealKey,
      onSpawnDetached,
    });

  if (
    input.fullyIdle === true &&
    !switchedAwayFromStaleFamily &&
    state?.mode !== "personal_bypass"
  ) {
    const stopTriggerProof = buildHookTriggerProof({
      state,
      nowMs,
      sealKey,
      desktopFpVerified,
    });
    const activeLease = readLocalActiveLease(pluginDataDir, nowMs, true);
    if (activeLease) {
      clearLocalActiveLease(pluginDataDir);
      spawnDetachedSyncWorker(
        {
          transcriptPath: input.transcriptPath ?? "",
          conversationId: input.conversationId ?? "",
          pluginDataDir,
          pluginRootDir,
          reason: "stop_idle",
          mode: "sync",
          leaseOp: "release",
          leaseId: activeLease.leaseId,
          bucketId: activeLease.bucketId,
          ...stopTriggerProof,
        },
        env,
        onSpawnDetached,
      );
    } else if (claimDebouncedSyncMarker(pluginDataDir, ".stop-sync", STOP_IDLE_COALESCE_MS, nowMs)) {
      spawnDetachedSyncWorker(
        {
          transcriptPath: input.transcriptPath ?? "",
          conversationId: input.conversationId ?? "",
          pluginDataDir,
          pluginRootDir,
          reason: "stop_idle",
          mode: "sync",
          leaseOp: "none",
          ...stopTriggerProof,
        },
        env,
        onSpawnDetached,
      );
    }
  } else if (
    input.fullyIdle === true &&
    !switchedAwayFromStaleFamily &&
    !spawnedIdentityProbe &&
    state?.mode === "personal_bypass" &&
    nowMs - (state.quotaUpdatedAtMs ?? state.updatedAtMs) > PERSONAL_BYPASS_LOCAL_QUOTA_STALE_MS &&
    claimQuotaRefresh(pluginDataDir, nowMs)
  ) {
    // Strictly local-only 127.0.0.1 LS quota refresh (0 cloud bytes) when personal_bypass cache is >10m stale.
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "personal_bypass_local_quota_refresh",
        mode: "identity-probe",
        leaseOp: "none",
      },
      env,
      onSpawnDetached,
    );
  }

  // Stop hook NEVER blocks IDE idle transition (`hooks.md` §6: any non-"continue" decision allows stop)
  return { decision: "allow" };
}

/**
 * Pure programmatic entry point for executing any of the 6 lifecycle hook events
 * with an internal `280ms` fail-open deadline. Never throws.
 */
export async function executeHookEvent(
  options: ExecuteHookOptions,
): Promise<HookProtoJsonOutput> {
  const env = options.env ?? process.env;
  const timeoutMs = options.timeoutMs ?? HOOK_INTERNAL_TIMEOUT_MS;
  const nowMs = options.nowMs ?? Date.now();
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const pluginRootDir = options.pluginRootDir ?? resolveHookPluginRootDir(env);
  const stateFilePath = path.join(pluginDataDir, "quota-state.json");
  const reader =
    options.readStateFileAsync ?? ((p: string) => defaultReadStateFileAsync(p, env));
  const initialEventName = (options.eventName || options.input?.hookEventName || "").trim();
  const failOpenPayload = defaultPassThroughOutput(initialEventName);

  let timerHandle: ReturnType<typeof setTimeout> | undefined;
  const timeoutFallback = new Promise<HookProtoJsonOutput>((resolve) => {
    timerHandle = setTimeout(() => resolve(failOpenPayload), timeoutMs);
    timerHandle.unref?.();
  });

  const evaluationTask = (async (): Promise<HookProtoJsonOutput> => {
    const rawStateText = await reader(stateFilePath);
    let state = rawStateText ? parseQuotaStateSnapshotFast(rawStateText) : null;
    const eventName = (options.eventName || options.input.hookEventName || "").trim();
    let sealKey = readLocalSealKeyFastSync(pluginDataDir);

    // v0.7.0 L2: `<0.3ms` synchronous DPAPI-HMAC seal verification on `quota-state.json` (with v0.4->v0.5/v0.7 migration grace)
    if (state) {
      let sealCheck = verifyQuotaStateSealFast(state, pluginDataDir);
      if (!sealCheck.valid) {
        // A first enrollment publishes several individually atomic files. Retry
        // the pair once and use the new snapshot only if its MAC is valid.
        await new Promise(resolve => setTimeout(resolve, process.platform === "win32" ? 15 : 5));
        const freshText = await reader(stateFilePath);
        const fresh = freshText ? parseQuotaStateSnapshotFast(freshText) : null;
        const freshKey = readLocalSealKeyFastSync(pluginDataDir);
        if (fresh?.sealMac && freshKey &&
            verifyStateSealMac(freshKey, "quota-state", extractQuotaStateSecurityFields(fresh), fresh.sealMac)) {
          state = fresh;
          sealKey = freshKey;
          sealCheck = {valid:true, detailCode:null};
        }
      }
      if (!sealCheck.valid) {
        const detailCode = sealCheck.detailCode ?? "quota_state_seal_mismatch";
        recordLocalTamperEventFastSync(pluginDataDir, detailCode, nowMs);
        spawnDetachedSyncWorker(
          {
            transcriptPath: options.input.transcriptPath ?? "",
            conversationId: options.input.conversationId ?? "",
            pluginDataDir,
            pluginRootDir,
            reason: "state_tamper_refresh",
            mode: "sync",
            leaseOp: "none",
          },
          env,
          options.onSpawnDetached,
        );
        spawnDetachedSyncWorker(
          {
            transcriptPath: options.input.transcriptPath ?? "",
            conversationId: options.input.conversationId ?? "",
            pluginDataDir,
            pluginRootDir,
            reason: "state_tamper_violation",
            mode: "report-violation",
            violationKind: "state_tamper_detected",
            detailCode,
            leaseOp: "none",
          },
          env,
          options.onSpawnDetached,
        );
      }
    }

    // `P1-L2`: Evaluate guardrails BEFORE recording hook heartbeat so disk/AV contention can NEVER
    // trip the 280ms timeout prior to enforcing a hard lock!
    let result: HookProtoJsonOutput;
    switch (eventName) {
      case "SessionStart":
        result = handleSessionStart({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          onSpawnDetached: options.onSpawnDetached,
        });
        break;
      case "PreInvocation":
        result = handlePreInvocation({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          onSpawnDetached: options.onSpawnDetached,
        });
        break;
      case "PreToolUse":
        result = handlePreToolUse({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          stdinOverflowed: options.stdinOverflowed,
          onSpawnDetached: options.onSpawnDetached,
        });
        break;
      case "PostToolUse":
        result = handlePostToolUse({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          onSpawnDetached: options.onSpawnDetached,
        });
        break;
      case "PostInvocation":
        result = handlePostInvocation({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          onSpawnDetached: options.onSpawnDetached,
        });
        break;
      case "Stop":
        result = handleStop({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          onSpawnDetached: options.onSpawnDetached,
        });
        break;
      default:
        result = defaultPassThroughOutput(eventName);
        break;
    }

    const isBlockingDecision =
      result.terminationBehavior === "terminate" ||
      result.decision === "deny" ||
      result.decision === "force_ask";
    const invocationNum =
      typeof options.input.invocationNum === "number" &&
      Number.isFinite(options.input.invocationNum)
        ? Math.max(0, Math.floor(options.input.invocationNum))
        : 0;
    recordHookHeartbeatBestEffort(pluginDataDir, eventName, nowMs, sealKey, {
      isBlockingDecision,
      invocationNum,
    });

    return result;
  })().catch((): HookProtoJsonOutput => failOpenPayload);

  try {
    return await Promise.race([evaluationTask, timeoutFallback]);
  } catch {
    return failOpenPayload;
  } finally {
    if (timerHandle !== undefined) {
      clearTimeout(timerHandle);
    }
  }
}

function readStdinWithLimitResult(maxBytes: number): Promise<{ text: string; overflowed: boolean }> {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve({ text: "", overflowed: false });
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const done = (text: string, overflowed: boolean) => {
      if (settled) return;
      settled = true;
      resolve({ text, overflowed });
    };

    process.stdin.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
      total += buf.length;
      if (total > maxBytes) {
        done("", true);
        return;
      }
      chunks.push(buf);
    });
    process.stdin.on("end", () => {
      done(Buffer.concat(chunks).toString("utf8"), false);
    });
    process.stdin.on("error", () => {
      done("", false);
    });
  });
}

async function runCliMain(): Promise<void> {
  const cliEventArg = (process.argv[2] ?? "").trim();
  let currentEventName = cliEventArg;
  let finalized = false;

  const finishAndExitZero = (payload?: HookProtoJsonOutput): never => {
    if (!finalized) {
      finalized = true;
      const effectivePayload = payload ?? defaultPassThroughOutput(currentEventName);
      let serialized = JSON.stringify(defaultPassThroughOutput(currentEventName));
      try {
        serialized = JSON.stringify(effectivePayload);
      } catch {
        // Keep safe event-aware pass-through fallback
      }
      const out = `${serialized}\n`;
      try {
        fs.writeSync(1, out);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException | null)?.code;
        if (code === "EAGAIN" || code === "EPIPE") {
          try {
            process.stdout.write(out);
          } catch {
            // Ignore broken pipe
          }
        }
      }
    }
    process.exit(0);
  };

  process.on("uncaughtException", () => finishAndExitZero());
  process.on("unhandledRejection", () => finishAndExitZero());

  // Hard 280ms process-level safety timer (well under hooks.json 5s timeout, resistant to Windows Defender scans)
  const hardDeadline = setTimeout(() => {
    finishAndExitZero();
  }, HOOK_INTERNAL_TIMEOUT_MS);
  hardDeadline.unref?.();

  try {
    const { text: rawStdin, overflowed: stdinOverflowed } = await readStdinWithLimitResult(MAX_STDIN_BYTES);
    let parsedInput: HookStdinPayload = {};
    if (!stdinOverflowed && rawStdin.trim().length > 0) {
      try {
        const candidate = JSON.parse(rawStdin) as unknown;
        if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
          parsedInput = candidate as HookStdinPayload;
          if (!currentEventName && typeof parsedInput.hookEventName === "string") {
            currentEventName = parsedInput.hookEventName.trim();
          }
        }
      } catch {
        // Corrupt stdin -> Fail-Open event-aware pass-through object
        clearTimeout(hardDeadline);
        finishAndExitZero();
      }
    }

    const result = await executeHookEvent({
      eventName: currentEventName,
      input: parsedInput,
      ...(stdinOverflowed ? { stdinOverflowed: true } : {}),
    });
    clearTimeout(hardDeadline);
    finishAndExitZero(result);
  } catch {
    clearTimeout(hardDeadline);
    finishAndExitZero();
  }
}

const isDirectCliExecution = (() => {
  const entryArg = process.argv[1];
  if (!entryArg || /sync-detached\.[cm]?[jt]s$/i.test(entryArg)) {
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
  void runCliMain();
}
