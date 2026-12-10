/**
 * Antigravity Lifecycle Hook Runner v0.4.0
 * (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, `Stop`).
 *
 * Enforces the 3 Unbreakable Hook Engineering Rules (`docs/03` §2.1):
 *   1. Fail-Open `exit 0`: Any error, corrupt state, unknown event, or timeout outputs the strict
 *      event-aware pass-through payload (`{"decision":"allow"}` for `PreToolUse`/`Stop`, `{}` otherwise) and exits `0`.
 *   2. `<20ms` Hot Path & `280ms` Hard Internal Timeout (well under `hooks.json` 5s timeout, resisting Windows Defender spikes):
 *      Zero external HTTP calls, zero SQLite opens on synchronous hooks; reads only `${PLUGIN_DATA}/quota-state.json`.
 *   3. `lsVersion >= 2.38` Gating, `sidecar://` Heartbeat Liveness Gate, & Isolated Per-Conversation+Bucket Debounce:
 *      Never emits `metadata.user_markdown` on `lsVersion < 2.38`, NEVER emits `additionalContext` on any version,
 *      NEVER auto-downgrades models (`overwrite.model` permanently removed), and isolates debounce keys in
 *      `<artifactDirectoryPath>/scratch/.agy-fc-notified.json` (`${conversationId}:${bucketId}` & `lease:${conversationId}`).
 */

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  formatBucketTitle,
  formatDualResetTime,
  isFlowBucket,
} from "@agy-family-control/core/src/bucket-labels.ts";
import {
  computeStateSealMac,
  extractActiveIdentitySecurityFields,
  extractHookHeartbeatSecurityFields,
  extractQuotaStateSecurityFields,
  verifyStateSealMac,
} from "@agy-family-control/core/src/crypto-e2ee.ts";
import {
  ACTIVE_IDENTITY_FILENAME,
  CORE_CLIENT_VERSION,
  HOOK_HEARTBEAT_FILENAME,
  readLocalSealKeySync,
  recordLocalTamperEventSync,
} from "@agy-family-control/core/src/integrity.ts";
import { readAppStorageAccountInfoSync } from "@agy-family-control/core/src/ls-client.ts";
import {
  classifyModelBucketGroup,
  defaultFiveHourBucketForGroup,
  defaultWeeklyBucketForGroup,
} from "@agy-family-control/core/src/pricing-catalog.ts";
import {
  classifyQuotaAlertTier,
  computeEffectiveMemberBudget,
  evaluateTurnGuardrail,
  formatQuotaTierLabel,
  HARD_LOCK_CLOCK_GRACE_MS,
  PPM_SCALE,
  QUOTA_ALERT_TIERS,
} from "@agy-family-control/core/src/quota-engine.ts";
import type {
  AccountRuntimeMode,
  ActiveIdentitySnapshot,
  ActiveLease,
  LocalQuotaBucketState,
  MemberBucketBudgetView,
  PolicyViolationKind,
  QuietHoursConfig,
  QuotaStateSnapshot,
} from "@agy-family-control/core/src/schemas.ts";
import {
  atomicWriteFileSync,
  resolveSafeNodeExecutable,
} from "@agy-family-control/core/src/win32-fs-safe.ts";

export const HOOK_INTERNAL_TIMEOUT_MS = 280;
export const SIDECAR_HEARTBEAT_STALE_MS = 90_000;
export const LEASE_RENEW_INTERVAL_MS = 50_000;
const LEASE_MAX_TTL_MS = 180_000;
const MAX_STATE_FILE_BYTES = 128 * 1024;
const MAX_HEARTBEAT_FILE_BYTES = 8 * 1024;
const MAX_STDIN_BYTES = 256 * 1024;
const SESSION_WARMUP_STALE_MS = 60_000;
const POST_INVOCATION_REFRESH_STALE_MS = 30_000;
const RUNAWAY_LOOP_MIN_INVOCATIONS = 10;

const HEAVY_INTENT_RE = /(?:^|\s)\/(?:swarm|goal)\b/i;
const SWARM_INTENT_RE = /(?:^|\s)\/swarm\b/i;

/**
 * Hard-lock and restricted reason codes that MUST block immediately on ANY `invocationNum >= 0`
 * in BOTH `PreInvocation` and `PostInvocation` (`B-14c`).
 */
const IMMEDIATE_HARD_BLOCK_REASONS = new Set<string>([
  "ZERO_CREDIT_BURN_HARD_LOCK",
  "PROMPT_CREDITS_DROP_LOCK",
  "RESTRICTED_ZERO_QUOTA_ACCOUNT",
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
    readonly metadata?: {
      readonly user_markdown: string;
    };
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
  readonly version: "0.5.0";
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
 * Resolves `${PLUGIN_DATA}` directory consistently across Hook, MCP Server, and Sidecar environments.
 */
export function resolveHookPluginDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const candidates = [env.PLUGIN_DATA, env.AGY_FC_PLUGIN_DATA];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  const home =
    (typeof env.USERPROFILE === "string" && env.USERPROFILE.trim().length > 0
      ? env.USERPROFILE.trim()
      : "") || os.homedir();
  return path.join(home, ".gemini", "antigravity", "plugin_data", "agy-family-control");
}

export function resolveHookPluginRootDir(env: NodeJS.ProcessEnv = process.env): string {
  const candidates = [env.PLUGIN_ROOT, env.AGY_FC_PLUGIN_ROOT];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  return process.cwd();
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
    if (!fs.existsSync(hbPath)) {
      return false;
    }
    const st = fs.statSync(hbPath);
    if (!st.isFile() || st.size > MAX_HEARTBEAT_FILE_BYTES) {
      return false;
    }
    const parsed = JSON.parse(fs.readFileSync(hbPath, "utf8")) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return false;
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

function readActiveIdentityFast(
  pluginDataDir: string,
  sealKey: Buffer | null,
): { identity: ActiveIdentitySnapshot | null; tampered: boolean } {
  try {
    const filePath = path.join(pluginDataDir, ACTIVE_IDENTITY_FILENAME);
    if (!fs.existsSync(filePath)) {
      return { identity: null, tampered: false };
    }
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > MAX_HEARTBEAT_FILE_BYTES) {
      return { identity: null, tampered: false };
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<
      string,
      unknown
    > | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { identity: null, tampered: false };
    }
    if (
      typeof parsed.mode !== "string" ||
      !VALID_MODES.has(parsed.mode as AccountRuntimeMode) ||
      typeof parsed.detectedAtMs !== "number" ||
      !Number.isFinite(parsed.detectedAtMs)
    ) {
      return { identity: null, tampered: false };
    }
    const identity: ActiveIdentitySnapshot = {
      localFingerprint:
        typeof parsed.localFingerprint === "string" ? parsed.localFingerprint : null,
      accountBlindId:
        typeof parsed.accountBlindId === "string" ? parsed.accountBlindId : null,
      mode: parsed.mode as AccountRuntimeMode,
      detectedAtMs: Math.trunc(parsed.detectedAtMs),
      appStorageMtimeMs:
        typeof parsed.appStorageMtimeMs === "number" &&
        Number.isFinite(parsed.appStorageMtimeMs)
          ? Math.trunc(parsed.appStorageMtimeMs)
          : null,
      ...(typeof parsed.sealMac === "string" ? { sealMac: parsed.sealMac } : {}),
    };
    if (sealKey) {
      const ok = verifyStateSealMac(
        sealKey,
        "active-identity",
        extractActiveIdentitySecurityFields(identity),
        identity.sealMac,
      );
      if (!ok) {
        return { identity: null, tampered: true };
      }
    }
    return { identity, tampered: false };
  } catch {
    return { identity: null, tampered: false };
  }
}

/**
 * Verifies the local DPAPI-HMAC seal on `quota-state.json` in `<0.3ms` (`v0.5.0` L2 anti-tamper).
 * Preserves backward compatibility with unsigned legacy v0.4.0 fixtures (only flags tamper when
 * a seal key exists or a `sealMac` is present!).
 */
export function verifyQuotaStateSealFast(
  state: QuotaStateSnapshot,
  pluginDataDir: string,
): { valid: boolean; detailCode: string | null } {
  const sealKey = readLocalSealKeySync(pluginDataDir);
  if (sealKey) {
    if (!state.sealMac) {
      return { valid: false, detailCode: "quota_state_seal_stripped" };
    }
    const ok = verifyStateSealMac(
      sealKey,
      "quota-state",
      extractQuotaStateSecurityFields(state),
      state.sealMac,
    );
    return ok
      ? { valid: true, detailCode: null }
      : { valid: false, detailCode: "quota_state_seal_mismatch" };
  }
  if (state.sealMac) {
    return { valid: false, detailCode: "local_seal_key_missing" };
  }
  return { valid: true, detailCode: null };
}

/**
 * Records signed monotonic `hookSeq` and last hook trigger timestamp in `${PLUGIN_DATA}/hook-heartbeat.json`
 * (`v0.5.0` L4 Hook liveness attestation + Health Doctor `U23`). Runs in `<0.5ms`.
 */
function recordHookHeartbeatBestEffort(
  pluginDataDir: string,
  eventName: string,
  nowMs: number,
  sealKey: Buffer | null,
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
    if (fs.existsSync(hbPath)) {
      try {
        const st = fs.statSync(hbPath);
        if (st.isFile() && st.size <= MAX_HEARTBEAT_FILE_BYTES) {
          const prev = JSON.parse(fs.readFileSync(hbPath, "utf8")) as Record<
            string,
            unknown
          > | null;
          if (prev && typeof prev === "object" && !Array.isArray(prev)) {
            const rawSeq =
              typeof prev.hookSeq === "number" &&
              Number.isInteger(prev.hookSeq) &&
              prev.hookSeq >= 0
                ? prev.hookSeq
                : 0;
            if (sealKey && typeof prev.sealMac === "string") {
              const validPrev = verifyStateSealMac(
                sealKey,
                "hook-heartbeat",
                extractHookHeartbeatSecurityFields({
                  version:
                    typeof prev.version === "string"
                      ? prev.version
                      : CORE_CLIENT_VERSION,
                  hookSeq: rawSeq,
                  lastTriggeredAtMs:
                    typeof prev.lastTriggeredAtMs === "number"
                      ? prev.lastTriggeredAtMs
                      : 0,
                  lastEvent:
                    typeof prev.lastEvent === "string" ? prev.lastEvent : "",
                }),
                prev.sealMac,
              );
              if (!validPrev) {
                recordLocalTamperEventSync(
                  pluginDataDir,
                  "hook_heartbeat_seal_mismatch",
                  nowMs,
                );
              }
            }
            prevSeq = rawSeq;
          }
        }
      } catch {
        // Ignore corrupt previous heartbeat
      }
    }

    const nextSeq = prevSeq + 1;
    const baseRecord: Omit<HookHeartbeatRecord, "sealMac"> = {
      version: "0.5.0",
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
    atomicWriteFileSync(hbPath, JSON.stringify(record));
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
    if (!fs.existsSync(filePath)) {
      return null;
    }
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > MAX_HEARTBEAT_FILE_BYTES) {
      return null;
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown> | null;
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
    atomicWriteFileSync(resolveActiveLeaseFilePath(pluginDataDir), JSON.stringify(lease));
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
      burstMaxPpm: typeof mb.burstMaxPpm === "number" ? mb.burstMaxPpm : 500_000,
      approvedExtraPpm: typeof mb.approvedExtraPpm === "number" ? mb.approvedExtraPpm : 0,
      myUsedPpm: typeof mb.myUsedPpm === "number" ? mb.myUsedPpm : 0,
      poolOfficialRemainingPpm:
        typeof mb.poolOfficialRemainingPpm === "number" ? mb.poolOfficialRemainingPpm : null,
      ...(typeof mb.elasticFreezeFloorPpm === "number" && Number.isFinite(mb.elasticFreezeFloorPpm)
        ? { elasticFreezeFloorPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(mb.elasticFreezeFloorPpm))) }
        : {}),
      elasticFrozen: Boolean(mb.elasticFrozen),
      hardBlockEnabled: mb.hardBlockEnabled !== false,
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
    ...(typeof obj.storageUnverified === "boolean" ? { storageUnverified: obj.storageUnverified } : {}),
    ...(typeof obj.reportingPaused === "boolean" ? { reportingPaused: obj.reportingPaused } : {}),
    ...(typeof obj.inFlightReservedPpm === "number" && Number.isFinite(obj.inFlightReservedPpm)
      ? { inFlightReservedPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(obj.inFlightReservedPpm))) }
      : {}),
    ...(typeof obj.promptCreditsUnexpectedDrop === "boolean"
      ? { promptCreditsUnexpectedDrop: obj.promptCreditsUnexpectedDrop }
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
  try {
    const stat = await fsp.stat(stateFilePath);
    if (!stat.isFile() || stat.size > MAX_STATE_FILE_BYTES) {
      return null;
    }
    return await fsp.readFile(stateFilePath, "utf8");
  } catch {
    return null;
  }
}

function resolveNotifiedFilePath(artifactDirectoryPath: string | undefined): string | null {
  if (typeof artifactDirectoryPath !== "string" || artifactDirectoryPath.trim().length === 0) {
    return null;
  }
  return path.join(artifactDirectoryPath.trim(), "scratch", ".agy-fc-notified.json");
}

function readNotifiedStore(notifiedPath: string): NotifiedStoreMap {
  try {
    if (!fs.existsSync(notifiedPath)) {
      return {};
    }
    const raw = fs.readFileSync(notifiedPath, "utf8");
    if (!raw || raw.length > 64 * 1024) {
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

function writeNotifiedStore(notifiedPath: string, store: NotifiedStoreMap): void {
  try {
    atomicWriteFileSync(notifiedPath, JSON.stringify(store));
  } catch {
    // Non-fatal: never block a hook if scratch dir is read-only
  }
}

/**
 * Checks and updates isolated per-key debounce state in `<artifactDirectoryPath>/scratch/.agy-fc-notified.json`.
 * Keys are isolated as `${conversationId}:${bucketId}` for 5h/weekly quota banners and `lease:${conversationId}`
 * for peer lease banners (`B-29` / `B-32`), so `SessionStart` and `PreInvocation` never clobber each other!
 */
function filterAndRecordDebouncedBands(params: {
  artifactDirectoryPath: string | undefined;
  debounceKey: string | undefined;
  additionalClearKeys?: readonly string[];
  candidateBands: readonly string[];
  windowResetAtMs: number | null;
  allClearNow: boolean;
  nowMs: number;
}): Set<string> {
  const {
    artifactDirectoryPath,
    debounceKey,
    additionalClearKeys,
    candidateBands,
    windowResetAtMs,
    allClearNow,
    nowMs,
  } = params;
  const notifiedPath = resolveNotifiedFilePath(artifactDirectoryPath);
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
      writeNotifiedStore(notifiedPath, store);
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
    writeNotifiedStore(notifiedPath, store);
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
  const lockedLabel = formatQuotaTierLabel("L6_LOCKED", locale);

  if (baseMessage && (baseMessage.includes("出路") || baseMessage.includes("Options to continue:"))) {
    return `${baseMessage}${wrapParenthetical(resetHint, locale)}`;
  }
  const header =
    baseMessage
      ? `${baseMessage}${resetAtMs !== null ? wrapParenthetical(resetHint, locale) : ""}`
      : isEn
        ? `${lockedEmoji} [Family Quota ${lockedLabel} · 0-Token Block] Your allocation for ${bucketLabel} has reached its limit (${resetHint}).`
        : `${lockedEmoji} [家庭配额${lockedLabel} · 0-Token 安全拦截] 当前 ${bucketLabel} 的个人限额已达上限（${resetHint}）。`;
  if (isEn) {
    return (
      `${header}\n\n` +
      "Choose any option in the Family Quota side panel to continue:\n" +
      "1. Request a single-window temporary override vote (>50% approval from eligible family members unlocks immediately);\n" +
      "2. Switch cleanly to a personal non-family account (instant zero-network bypass);\n" +
      "3. Wait for this window to reset automatically."
    );
  }
  return (
    `${header}\n\n` +
    "您可通过右侧「家庭配额控制」面板任选以下出路立即恢复工作：\n" +
    "1. 一键发起「单窗口临时提额申请」（说明用途，超过半数有权限的家庭成员同意后秒级开放限额）；\n" +
    "2. 合规切换至个人非家庭账号（0 秒进入物理断连直通模式）；\n" +
    "3. 等待本窗口自动重置。"
  );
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

    const nodeExe = resolveSafeNodeExecutable({ envOverride: env });
    const child = spawn(nodeExe, cliArgs, {
      cwd: req.pluginRootDir,
      detached: true,
      stdio: "ignore",
      shell: false,
      windowsHide: true,
      env: {
        ...env,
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
  snapshotUpdatedAtMs: number,
  nowMs: number,
): boolean {
  if (!bucket) return false;
  if (bucket.resetAtMs === null) return true;
  if (bucket.resetAtMs > nowMs) return true;
  if (bucket.remainingPpm <= 10_000) {
    const rpcConfirmedAfterReset = snapshotUpdatedAtMs > bucket.resetAtMs + 10_000;
    const pastGrace = nowMs - bucket.resetAtMs > HARD_LOCK_CLOCK_GRACE_MS;
    return !(rpcConfirmedAfterReset && pastGrace);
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
  bucketId: string;
  bucket: LocalQuotaBucketState | undefined;
  memberBudget: MemberBucketBudgetView | undefined;
  snapshotQuotaTs: number;
  nowMs: number;
}): EvaluatedWindowBudget {
  const activeBucket = isBucketStillEnforceable(
    params.bucket,
    params.snapshotQuotaTs,
    params.nowMs,
  )
    ? params.bucket
    : undefined;
  const activeMemberBudget =
    params.memberBudget && params.memberBudget.windowResetAtMs > params.nowMs
      ? params.memberBudget
      : undefined;

  const officialRemainingPpm = activeBucket?.remainingPpm ?? null;
  const officialUtilPpm =
    officialRemainingPpm !== null ? PPM_SCALE - officialRemainingPpm : 0;

  let utilizationPpm = officialUtilPpm;
  let hardBlockEnabled = true;

  if (activeMemberBudget) {
    const eff = computeEffectiveMemberBudget({
      allocatedPpm: activeMemberBudget.allocatedPpm,
      burstMaxPpm: activeMemberBudget.burstMaxPpm,
      approvedExtraPpm: activeMemberBudget.approvedExtraPpm,
      myUsedPpm: activeMemberBudget.myUsedPpm,
      poolOfficialRemainingPpm:
        activeMemberBudget.poolOfficialRemainingPpm ?? officialRemainingPpm,
      elasticFreezeFloorPpm: activeMemberBudget.elasticFreezeFloorPpm,
      serverElasticFrozen: activeMemberBudget.elasticFrozen,
    });
    utilizationPpm = Math.max(utilizationPpm, eff.utilizationPpm);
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

  const eval5h = evaluateSingleWindowBudget({
    bucketId: fiveHourBucketId,
    bucket: fiveHourBucket,
    memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === fiveHourBucketId),
    snapshotQuotaTs,
    nowMs,
  });
  const evalWeekly = evaluateSingleWindowBudget({
    bucketId: weeklyBucketId,
    bucket: weeklyBucket,
    memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === weeklyBucketId),
    snapshotQuotaTs,
    nowMs,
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
          bucketId: b.bucketId,
          bucket: b,
          memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === b.bucketId),
          snapshotQuotaTs,
          nowMs,
        }),
      );
    }
    for (const mb of state.myBucketBudgets) {
      if (isFlowBucket(mb.bucketId) || seenIds.has(mb.bucketId)) continue;
      seenIds.add(mb.bucketId);
      candidates.push(
        evaluateSingleWindowBudget({
          bucketId: mb.bucketId,
          bucket: state.buckets.find((b) => b.bucketId === mb.bucketId),
          memberBudget: mb,
          snapshotQuotaTs,
          nowMs,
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

function handleSessionStart(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;

  // `B-08`: Allow lightweight zero-telemetry identity-probe on SessionStart while in personal_bypass
  // so switching back to a family account recovers automatically without leaking personal quota!
  if (state?.mode === "personal_bypass") {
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
    return {};
  }

  // Trigger non-blocking background snapshot warmup when missing or older than 60s
  const quotaTs = state ? (state.quotaUpdatedAtMs ?? state.updatedAtMs) : 0;
  if (!state || nowMs - quotaTs > SESSION_WARMUP_STALE_MS) {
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
      debounceKey: leaseDebounceKey,
      candidateBands: [],
      windowResetAtMs: null,
      allClearNow: true,
      nowMs,
    });
    return {};
  }

  if (supportsUserMarkdownMetadata(state.lsVersion)) {
    const fired = filterAndRecordDebouncedBands({
      artifactDirectoryPath: input.artifactDirectoryPath,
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
      return {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: "",
              metadata: {
                user_markdown:
                  locale === "en"
                    ? `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} **Shared Family Pool Busy**: Another family member is running a heavy task (\`/swarm\` or \`/goal\`) on **${bucketsText}**. Consider staggering concurrent runs or ${panelSuffix}`
                    : `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} **家庭共享号忙碌提示**：当前其他家庭成员正在 **${bucketsText}** 运行高负载任务（\`/swarm\` 或 \`/goal\`）。建议错峰并发或${panelSuffix}`,
              },
            },
          },
        ],
      };
    }
  }

  return {};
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
    return { effectiveState: null, switchedAwayFromStaleFamily: false };
  }

  const stateTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
  const { identity: activeIdentity, tampered: identityTampered } =
    readActiveIdentityFast(pluginDataDir, sealKey);
  if (identityTampered) {
    recordLocalTamperEventSync(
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

  // 1. Check authoritative real-time `active-identity.json` written by the dual-probe watcher
  if (activeIdentity && activeIdentity.detectedAtMs >= stateTs) {
    if (
      activeIdentity.mode === "personal_bypass" &&
      (state.mode === "authorized_family" || state.mode === "restricted_family")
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
      (state.mode === "authorized_family" || state.mode === "restricted_family")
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
      switchedAwayFromStaleFamily = true;
    }
  }

  // 2. Check `%APPDATA%\Antigravity\app_storage.json` mtime & local fingerprint directly (`<0.2ms`)
  const appStorageInfo = readAppStorageAccountInfoSync({ env });
  const latestKnownStorageTs = Math.max(
    stateTs,
    activeIdentity?.appStorageMtimeMs ?? 0,
  );
  const storageMtimeAdvanced =
    appStorageInfo.mtimeMs !== null &&
    appStorageInfo.mtimeMs > latestKnownStorageTs &&
    appStorageInfo.mtimeMs <= nowMs + 60_000;

  if (storageMtimeAdvanced) {
    if (effectiveState.mode === "personal_bypass") {
      shouldSpawnIdentityProbe = true;
    } else if (
      appStorageInfo.localIdentityFingerprint &&
      state.confirmedAccountFingerprint &&
      appStorageInfo.localIdentityFingerprint !== state.confirmedAccountFingerprint
    ) {
      // Account changed on disk away from cached family snapshot!
      shouldSpawnIdentityProbe = true;
      if (
        effectiveState.mode === "authorized_family" ||
        effectiveState.mode === "restricted_family"
      ) {
        switchedAwayFromStaleFamily = true;
        effectiveState = {
          ...effectiveState,
          mode: "personal_bypass",
          activeAccountBlindId: null,
        };
      }
    }
  }

  if (shouldSpawnIdentityProbe) {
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
      },
      env,
      onSpawnDetached,
    );
  }

  return { effectiveState, switchedAwayFromStaleFamily };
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
  const { effectiveState: state, switchedAwayFromStaleFamily } =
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
  if (!state || switchedAwayFromStaleFamily || state.mode === "personal_bypass") {
    return {};
  }

  const invocationNum =
    typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum)
      ? Math.max(0, Math.floor(input.invocationNum))
      : 0;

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
  if (decision.action === "block_terminate") {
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

  const canRenderUserMarkdown = supportsUserMarkdownMetadata(state.lsVersion);
  // Strict lsVersion < 2.38 downgrade: NEVER emit `metadata.user_markdown` or `additionalContext`!
  if (!canRenderUserMarkdown) {
    return {};
  }

  if (markdownSegments.length > 0) {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: "",
            metadata: {
              user_markdown: markdownSegments.join("\n\n"),
            },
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
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, pluginDataDir, pluginRootDir, nowMs, env, sealKey, onSpawnDetached } = params;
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
  if (!state || switchedAwayFromStaleFamily || state.mode === "personal_bypass") {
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
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (!state || state.mode !== "authorized_family") {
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
  const { effectiveState: state, switchedAwayFromStaleFamily } =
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
  if (!state || switchedAwayFromStaleFamily || state.mode === "personal_bypass") {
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
      },
      env,
      onSpawnDetached,
    );
  } else if (nowMs - quotaTs > POST_INVOCATION_REFRESH_STALE_MS) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "post_invocation",
        mode: "sync",
        leaseOp: "none",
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
  const { effectiveState: state, switchedAwayFromStaleFamily } =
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
    const activeLease = readLocalActiveLease(pluginDataDir, nowMs, true);
    if (activeLease) {
      clearLocalActiveLease(pluginDataDir);
    }
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "stop_idle",
        mode: "sync",
        leaseOp: "release",
        ...(activeLease?.leaseId ? { leaseId: activeLease.leaseId } : {}),
        ...(activeLease?.bucketId ? { bucketId: activeLease.bucketId } : {}),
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
    const state = rawStateText ? parseQuotaStateSnapshotFast(rawStateText) : null;
    const eventName = (options.eventName || options.input.hookEventName || "").trim();
    const sealKey = readLocalSealKeySync(pluginDataDir);

    // v0.5.0 L2: `<0.3ms` synchronous DPAPI-HMAC seal verification on `quota-state.json`
    if (state) {
      const sealCheck = verifyQuotaStateSealFast(state, pluginDataDir);
      if (!sealCheck.valid) {
        const detailCode = sealCheck.detailCode ?? "quota_state_seal_mismatch";
        recordLocalTamperEventSync(pluginDataDir, detailCode, nowMs);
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

    recordHookHeartbeatBestEffort(pluginDataDir, eventName, nowMs, sealKey);

    switch (eventName) {
      case "SessionStart":
        return handleSessionStart({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached,
        });
      case "PreInvocation":
        return handlePreInvocation({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          onSpawnDetached: options.onSpawnDetached,
        });
      case "PreToolUse":
        return handlePreToolUse({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          onSpawnDetached: options.onSpawnDetached,
        });
      case "PostToolUse":
        return handlePostToolUse({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached,
        });
      case "PostInvocation":
        return handlePostInvocation({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          onSpawnDetached: options.onSpawnDetached,
        });
      case "Stop":
        return handleStop({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          sealKey,
          onSpawnDetached: options.onSpawnDetached,
        });
      default:
        return defaultPassThroughOutput(eventName);
    }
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

function readStdinWithLimit(maxBytes: number): Promise<string> {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const done = (text: string) => {
      if (settled) return;
      settled = true;
      resolve(text);
    };

    process.stdin.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
      total += buf.length;
      if (total > maxBytes) {
        done("");
        return;
      }
      chunks.push(buf);
    });
    process.stdin.on("end", () => {
      done(Buffer.concat(chunks).toString("utf8"));
    });
    process.stdin.on("error", () => {
      done("");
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
      try {
        process.stdout.write(`${serialized}\n`);
      } catch {
        // Ignore broken pipe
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
    const rawStdin = await readStdinWithLimit(MAX_STDIN_BYTES);
    let parsedInput: HookStdinPayload = {};
    if (rawStdin.trim().length > 0) {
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
