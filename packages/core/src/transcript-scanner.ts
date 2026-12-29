import { createHash, type webcrypto } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import {
  isRealDirNoSymlinkSync,
  resolveT3CodeHomeFast,
} from "./app-storage-fast.ts";
import {
  computeIdempotentEventId,
  computePayloadHash,
  computePseudonymousSessionKey,
  encryptE2eeBlob,
} from "./crypto-e2ee.ts";
import {
  DEFAULT_PRICE_CATALOG,
  priceTokenUsage,
  resolveCanonicalPricingPattern,
  resolvePriceCatalogEntry,
  type PriceCatalogEntry,
} from "./pricing-catalog.ts";
import { loadSqliteSync } from "./quiet-sqlite-warning.ts";
import {
  assertZeroForbiddenOutboundData,
  OutboundUsageEventSchema,
  type OutboundUsageEvent,
  type PrivacyMode,
  type ScannedSurface,
} from "./schemas.ts";
import {
  calibrateSessionFromSqlite,
  computeMetadataBlobDigest,
  extractStepsFromConversationSqlite,
  formatStepFingerprint,
  type ExtractedConversationDbResult,
  type ExtractedConversationDbStep,
  type SqliteScanBatchBudget,
} from "./sqlite-calibrator.ts";
import { ensureDirSync } from "./win32-fs-safe.ts";

export const LOCAL_ROLLUP_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 days (`docs/03` §3.2)
export const SYNCED_QUEUE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days for already-synced outbound queue rows
export const DEAD_LETTER_OR_STALE_QUEUE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days for dead-letter or stale unsynced rows
export const STEP_FINGERPRINT_OWNER_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
export const LOCAL_QUOTA_CHECKPOINT_RETENTION_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const SCANNER_CHECKPOINT_ORPHAN_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 days when transcript path no longer exists
export const QUOTA_SAMPLES_PRUNE_INTERVAL_MS = 30 * 60_000; // 30m throttle for `local_quota_samples` pruning
export const DAILY_MAINTENANCE_INTERVAL_MS = 24 * 3_600_000; // 24h persistent gate across short-lived workers
export const VACUUM_MIN_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days between full `VACUUM`
export const VACUUM_FREELIST_THRESHOLD_BYTES = 16 * 1024 * 1024; // 16 MiB freelist threshold for full `VACUUM`
export const FIVE_HOUR_WINDOW_MS = 5 * 3_600_000;
export const WEEKLY_WINDOW_MS = 7 * 86_400_000;
export const PRE_TIMELINE_GRACE_MS = 0;
export const SAME_SEAT_RESUME_RACE_GRACE_MS = 3_000;
export const MAX_JSONL_LINE_BYTES = 1 * 1024 * 1024; // 1 MiB per JSONL line (P17 OOM/stall guard)
export const MAX_JSONL_TAIL_BYTES = 32 * 1024 * 1024; // 32 MiB bounded streaming read per scan pass
const JSONL_READ_CHUNK_BYTES = 64 * 1024;
const HEAD_HASH_BYTES = 4096;
const CANONICAL_SURFACE_ORDER: readonly ScannedSurface[] = [
  "desktop",
  "ide",
  "cli",
];

export type StepFingerprintKind = "blob" | "strong" | "coarse";

/**
 * 3-Way Attribution Targets (v0.7.0 P0-11 / BS-4):
 * - `"personal_bypass"` (and legacy `"local_bypass"`): skip BOTH `local_hourly_rollups` & `outbound_events_queue`.
 * - `"local_only"`: write `local_hourly_rollups` ONLY, NEVER enqueue `outbound_events_queue`.
 * - `<64-hex accountBlindId>`: write BOTH `local_hourly_rollups` & `outbound_events_queue`.
 */
export type AccountAttributionTarget = "personal_bypass" | "local_only" | string;
export const PERSONAL_BYPASS_ACCOUNT = "personal_bypass";
export const LOCAL_ONLY_ACCOUNT = "local_only";
export const LEGACY_LOCAL_BYPASS_ACCOUNT = "local_bypass";
const HEX64_ACCOUNT_RE = /^[0-9a-f]{64}$/;

export function normalizeAttributionAccount(
  raw: string,
): AccountAttributionTarget {
  const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (
    !clean ||
    clean === PERSONAL_BYPASS_ACCOUNT ||
    clean === LEGACY_LOCAL_BYPASS_ACCOUNT
  ) {
    return PERSONAL_BYPASS_ACCOUNT;
  }
  if (clean === LOCAL_ONLY_ACCOUNT) {
    return LOCAL_ONLY_ACCOUNT;
  }
  return clean;
}

export function isPersonalBypassAttribution(raw: string): boolean {
  return normalizeAttributionAccount(raw) === PERSONAL_BYPASS_ACCOUNT;
}

export function isLocalOnlyAttribution(raw: string): boolean {
  return normalizeAttributionAccount(raw) === LOCAL_ONLY_ACCOUNT;
}

export function isFamilyAccountAttribution(raw: string): boolean {
  return HEX64_ACCOUNT_RE.test(normalizeAttributionAccount(raw));
}

/**
 * The aligned windows are half-open. Use the actual instant for membership,
 * never the privacy-rounded minute sent to the hub.
 */
export function resolveStepWindowResetAtMs(
  occurredMinuteMs: number,
  stepCreatedAtMs: number,
  activeResetAtMs: number | undefined,
  windowDurationMs: number,
): number {
  if (
    typeof activeResetAtMs !== "number" ||
    !Number.isFinite(activeResetAtMs) ||
    activeResetAtMs <= 0
  ) {
    return occurredMinuteMs + windowDurationMs;
  }
  const instant = Number.isFinite(stepCreatedAtMs) && stepCreatedAtMs > 0
    ? stepCreatedAtMs : occurredMinuteMs;
  const offset = Math.floor((instant - activeResetAtMs) / windowDurationMs) + 1;
  return activeResetAtMs + offset * windowDurationMs;
}

export interface StepDigestSnapshot {
  readonly hash: string;
  readonly model: string;
  readonly bucketId: string;
  readonly weeklyBucketId?: string | null;
  readonly accountBlindId: string;
  readonly inTokens: number;
  readonly outTokens: number;
  readonly crTokens: number;
  readonly cwTokens: number;
  readonly thinkingTokens: number;
  readonly totalTokens: number;
  readonly costMicroUsd: number;
  readonly isProvisional: number; // 0 | 1
  readonly isCompaction?: 1;
  readonly isCanceled?: 1;
  readonly createdAtMs?: number;
  readonly hasExplicitTimestamp?: boolean;
  readonly requestId?: string;
  readonly checkpointEpoch?: number;
  readonly occurredMinuteMs: number;
  readonly hourKeyMs: number;
  readonly windowResetAtMs: number;
  readonly weeklyWindowResetAtMs?: number | null;
  readonly eventId: string;
  readonly weeklyEventId?: string | null;
  readonly stepBlobDigest?: string;
  readonly stepFingerprint?: string;
  readonly stepFingerprintKind?: StepFingerprintKind;
  readonly stepFingerprintStorageKey?: string;
}

export interface StepFingerprintOwnerRecord {
  readonly fingerprint: string;
  readonly ownerPathHash: string;
  readonly ownerSessionId: string;
  readonly ownerStepIndex: number;
  readonly ownerSurface: ScannedSurface;
  readonly fingerprintKind: StepFingerprintKind;
  readonly accountBlindId: string;
  readonly createdAtMs: number;
}

export interface LocalQuotaCheckpointRecord {
  readonly bucketId: string;
  readonly remainingPpm: number;
  readonly resetAtMs: number | null;
  readonly sampledAtMs: number;
  readonly cumulativeSteps: number;
  readonly cumulativeCostMicroUsd: number;
}

export interface LocalQuotaSamplePoint {
  readonly bucketId: string;
  readonly sampledAtMs: number;
  readonly remainingPpm: number;
  readonly resetAtMs: number | null;
}

export interface QueuedOutboundEventRow {
  readonly eventId: string;
  readonly accountBlindId: string;
  readonly bucketId: string;
  readonly occurredMinuteMs: number;
  readonly event: OutboundUsageEvent;
  readonly payloadHash: string;
  readonly retryCount: number;
}

export interface SwarmTreeBillingSummary {
  readonly rootSessionKey: string;
  readonly stepsCount: number;
  readonly totalTokens: number;
  readonly costMicroUsd: number;
  readonly thinkingTokens: number;
  readonly compactionTokens: number;
}

export interface FastCheckpointEntry {
  readonly fileLen: number;
  readonly logicalEof?: number;
  readonly mtimeMs: number;
  readonly safeNewlineOffset: number;
  readonly inheritedModel?: string;
  readonly walMtimeMs?: number;
  readonly walSize?: number;
  readonly lastContextTokens?: number | null;
  readonly lastCacheHitRatio?: number;
}

export interface SingleFileScanSummary {
  readonly skippedO1: boolean;
  readonly fullRescanned: boolean;
  readonly safeNewlineOffset: number;
  readonly inheritedModel: string;
  readonly bypassDroppedSteps: number;
  readonly upsertedQueueEvents: number;
  /** `null` when no context window has been observed yet or fast-skipped without cached value (never clobbers live UI with misleading 0!). */
  readonly activeContextTokens: number | null;
  readonly activeCacheHitRatio: number;
  /** Additive v0.8.2 scan coverage & dedup telemetry (`SyncCoverageReport` & `"核对这次变化"`). */
  readonly scanCompleted: boolean;
  readonly usageThroughAtMs: number;
  readonly scannedSurfaces: readonly ScannedSurface[];
  readonly newScannedStepsCount: number;
  readonly newScannedCostMicroUsd: number;
  readonly deduplicatedStepsCount: number;
  readonly oversizedLinesSkipped?: number;
  readonly budgetExceeded?: boolean;
  readonly newScannedStepsByBucket?: Readonly<
    Record<string, { readonly stepsCount: number; readonly costMicroUsd: number }>
  >;
}

export type AntigravityUsageSource =
  | "desktop"
  | "ide"
  | "cli"
  | "orca"
  | "t3code"
  | "acp";

export interface AntigravityUsageRoot {
  readonly source: AntigravityUsageSource;
  readonly surface?: ScannedSurface;
  readonly rootId: string;
  readonly baseDir: string;
  readonly brainDir: string;
  readonly conversationsDir: string;
}

/**
 * Maps a usage source and/or filesystem path onto one of the 3 canonical native surfaces
 * (`"desktop" | "ide" | "cli"`), including Antigravity 2.x standalone IDE directories.
 */
export function inferScannedSurfaceFromSourceAndPath(
  source?: AntigravityUsageSource | null,
  targetPath?: string | null,
): ScannedSurface {
  if (source === "desktop") return "desktop";
  if (source === "ide") return "ide";
  if (source === "cli") return "cli";
  if (source === "orca" || source === "t3code" || source === "acp") {
    return "cli";
  }
  const norm = String(targetPath ?? "").replace(/\\/g, "/").toLowerCase();
  if (
    /(?:^|\/)antigravity-(?:ide|remote)(?:\/|$)/.test(norm) ||
    /(?:^|\/)antigravity\s+ide(?:\/|$)/.test(norm)
  ) {
    return "ide";
  }
  if (/(?:^|\/)antigravity-(?:cli|acp)(?:\/|$)/.test(norm)) {
    return "cli";
  }
  return "desktop";
}

export interface CandidateSessionSortKey {
  readonly alreadyKnownOwner: boolean;
  readonly birthtimeMs: number;
  readonly earliestStepTsMs: number;
  readonly stepCount: number;
  readonly mtimeMs: number;
  readonly canonicalKey: string;
}

/**
 * Deterministic, OS-independent parent-first ordering across surfaces (`desktop | ide | cli`),
 * safely handling Linux filesystems where `birthtimeMs === 0`:
 * `(alreadyKnownOwnerFirst, birthtimeMs > 0 ? birthtimeMs : Infinity, earliestStepTsMs, stepCountAsc, mtimeMs, canonicalKey)`.
 */
export function compareCandidateSessionSources(
  a: CandidateSessionSortKey,
  b: CandidateSessionSortKey,
): number {
  const aKnown = a.alreadyKnownOwner ? 0 : 1;
  const bKnown = b.alreadyKnownOwner ? 0 : 1;
  if (aKnown !== bKnown) return aKnown - bKnown;

  const aBirth =
    Number.isFinite(a.birthtimeMs) && a.birthtimeMs > 0
      ? a.birthtimeMs
      : Number.POSITIVE_INFINITY;
  const bBirth =
    Number.isFinite(b.birthtimeMs) && b.birthtimeMs > 0
      ? b.birthtimeMs
      : Number.POSITIVE_INFINITY;
  if (aBirth !== bBirth) return aBirth - bBirth;

  const aFirst =
    Number.isFinite(a.earliestStepTsMs) && a.earliestStepTsMs > 0
      ? a.earliestStepTsMs
      : Number.POSITIVE_INFINITY;
  const bFirst =
    Number.isFinite(b.earliestStepTsMs) && b.earliestStepTsMs > 0
      ? b.earliestStepTsMs
      : Number.POSITIVE_INFINITY;
  if (aFirst !== bFirst) return aFirst - bFirst;

  if (a.stepCount !== b.stepCount) return a.stepCount - b.stepCount;

  const aMtime = Number.isFinite(a.mtimeMs) ? a.mtimeMs : 0;
  const bMtime = Number.isFinite(b.mtimeMs) ? b.mtimeMs : 0;
  if (aMtime !== bMtime) return aMtime - bMtime;

  if (a.canonicalKey < b.canonicalKey) return -1;
  if (a.canonicalKey > b.canonicalKey) return 1;
  return 0;
}

function getFileInodeKey(filePath: string): string | null {
  try {
    const stat = fs.statSync(filePath, { bigint: true });
    if (typeof stat.ino === "bigint" && stat.ino > 0n) {
      return `${stat.dev.toString()}:${stat.ino.toString()}`;
    }
    return fs.realpathSync(filePath).toLowerCase();
  } catch {
    return null;
  }
}

function getWalMeta(dbPath: string): { walMtimeMs: number; walSize: number } {
  try {
    const walStat = fs.statSync(`${dbPath}-wal`);
    return {
      walMtimeMs: Number.isFinite(walStat.mtimeMs)
        ? Math.trunc(walStat.mtimeMs)
        : 0,
      walSize: walStat.size,
    };
  } catch {
    return { walMtimeMs: 0, walSize: 0 };
  }
}

/**
 * Discovers all local & hosted Antigravity roots (`antigravity`, `antigravity-ide`, `antigravity-cli`,
 * `orca`, `t3code`, `antigravity-acp`), pairing EACH root with its OWN `brain/` and `conversations/`
 * directories and deduplicating aliased paths by filesystem inode (`dev:ino`).
 */
export function discoverAntigravityUsageRoots(opts?: {
  userHomeDir?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
}): AntigravityUsageRoot[] {
  const home = opts?.userHomeDir ?? os.homedir();
  const platform = opts?.platform ?? process.platform;
  const env =
    opts?.env ?? (opts?.userHomeDir && opts.userHomeDir !== os.homedir() ? {} : process.env);

  const candidates: Array<{
    source: AntigravityUsageSource;
    rootId: string;
    baseDir: string;
  }> = [
    {
      source: "desktop",
      rootId: "default",
      baseDir: path.join(home, ".gemini", "antigravity"),
    },
    {
      source: "ide",
      rootId: "ide",
      baseDir: path.join(home, ".gemini", "antigravity-ide"),
    },
    {
      source: "cli",
      rootId: "cli",
      baseDir: path.join(home, ".gemini", "antigravity-cli"),
    },
  ];

  const addSlots = (
    source: AntigravityUsageSource,
    parent: string,
    suffix: readonly string[],
    slotPattern: RegExp,
    prefix = "",
  ) => {
    try {
      if (!isRealDirNoSymlinkSync(parent)) return;
      for (const slot of fs.readdirSync(parent, { withFileTypes: true })) {
        if (slot.isDirectory() && !slot.isSymbolicLink() && slotPattern.test(slot.name)) {
          const slotDir = path.join(parent, slot.name);
          if (!isRealDirNoSymlinkSync(slotDir)) continue;
          const baseDir = path.join(slotDir, ...suffix);
          if (suffix.length > 0 && fs.existsSync(baseDir) && !isRealDirNoSymlinkSync(baseDir)) {
            continue;
          }
          candidates.push({
            source,
            rootId: `${prefix}${slot.name}`,
            baseDir,
          });
        }
      }
    } catch {
      // Ignore unreadable optional host directories
    }
  };

  let orcaDir = env.ORCA_USER_DATA_PATH?.trim() || "";
  if (!orcaDir) {
    if (platform === "darwin") {
      orcaDir = path.join(home, "Library", "Application Support", "orca");
    } else if (platform === "win32") {
      const appData = env.APPDATA || path.join(home, "AppData", "Roaming");
      orcaDir = path.join(appData, "orca");
    } else {
      orcaDir = path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "orca");
    }
  }
  if (orcaDir) {
    addSlots("orca", path.join(orcaDir, "agy-sessions"), [], /^[a-f0-9]{32}$/i);
    if (platform === "win32") {
      const userHome =
        env.USERPROFILE ||
        (env.HOMEDRIVE && env.HOMEPATH ? `${env.HOMEDRIVE}${env.HOMEPATH}` : home);
      addSlots(
        "orca",
        path.join(userHome, ".gemini", "sessions"),
        [],
        /^[a-f0-9]{32}$/i,
        "sessions/",
      );
    }
    for (const folder of ["antigravity-chat", "antigravity-agy-chat"]) {
      candidates.push({
        source: "orca",
        rootId: folder,
        baseDir: path.join(orcaDir, folder, "antigravity-acp"),
      });
    }
  }

  const t3Resolved = resolveT3CodeHomeFast(env, home);
  if (t3Resolved) {
    for (const state of t3Resolved.states) {
      addSlots(
        "t3code",
        path.join(t3Resolved.t3Home, state, "providers", "antigravity"),
        ["antigravity-acp"],
        /^[a-f0-9]{64}$/i,
        `${state}/`,
      );
    }
  }

  const defaultGemini = path.resolve(path.join(home, ".gemini"));
  const configuredGeminiRaw = env.GEMINI_HOME?.trim()
    ? env.GEMINI_HOME.trim().replace(/^~(?=$|[\\/])/, () => home)
    : null;
  const configuredGemini =
    configuredGeminiRaw && path.isAbsolute(configuredGeminiRaw)
      ? path.resolve(configuredGeminiRaw)
      : null;
  const geminiBases = new Set<string>([defaultGemini]);
  if (configuredGemini) {
    geminiBases.add(configuredGemini);
  }
  for (const base of geminiBases) {
    const isDefaultBase =
      platform === "win32"
        ? base.toLowerCase() === defaultGemini.toLowerCase()
        : base === defaultGemini;
    const baseLower = path.basename(base).toLowerCase();
    if (!isDefaultBase && baseLower === "antigravity-acp") {
      candidates.push({
        source: "acp",
        rootId: "configured",
        baseDir: base,
      });
      continue;
    }
    if (!isDefaultBase && baseLower === "antigravity-cli") {
      candidates.push({
        source: "cli",
        rootId: "configured",
        baseDir: base,
      });
      continue;
    }
    if (
      !isDefaultBase &&
      /(?:^|[\\/])(?:agy-sessions|\.gemini[\\/]sessions)[\\/][a-f0-9]{32}$/i.test(base)
    ) {
      candidates.push({
        source: "orca",
        rootId: "configured",
        baseDir: base,
      });
      continue;
    }
    if (!isDefaultBase && /(?:^|[\\/])antigravity-(?:agy-)?chat$/i.test(base)) {
      candidates.push(
        {
          source: "orca",
          rootId: "configured",
          baseDir: base,
        },
        {
          source: "acp",
          rootId: "configured",
          baseDir: path.join(base, "antigravity-acp"),
        },
      );
      continue;
    }
    if (!isDefaultBase && path.isAbsolute(base)) {
      candidates.push(
        { source: "desktop", rootId: "configured", baseDir: path.join(base, "antigravity") },
        { source: "ide", rootId: "configured", baseDir: path.join(base, "antigravity-ide") },
        { source: "cli", rootId: "configured", baseDir: path.join(base, "antigravity-cli") },
      );
    }
    if (platform === "linux" && path.isAbsolute(base)) {
      candidates.push({
        source: "ide",
        rootId: isDefaultBase ? "remote" : "configured-remote",
        baseDir: path.join(base, "antigravity-remote"),
      });
    }
    candidates.push({
      source: "acp",
      rootId: isDefaultBase ? "default" : "configured",
      baseDir: path.join(base, "antigravity-acp"),
    });
  }

  const deduped: AntigravityUsageRoot[] = [];
  const seenKeys = new Set<string>();
  for (const cand of candidates) {
    const resolvedBase = path.resolve(cand.baseDir);
    const brainDir = path.join(resolvedBase, "brain");
    const conversationsDir = path.join(resolvedBase, "conversations");
    const baseExists = fs.existsSync(resolvedBase);
    const dedupKey = baseExists
      ? (getFileInodeKey(resolvedBase) ?? resolvedBase.toLowerCase())
      : resolvedBase.toLowerCase();
    if (seenKeys.has(dedupKey)) {
      continue;
    }
    seenKeys.add(dedupKey);
    deduped.push({
      source: cand.source,
      surface: inferScannedSurfaceFromSourceAndPath(cand.source, resolvedBase),
      rootId: cand.rootId,
      baseDir: resolvedBase,
      brainDir,
      conversationsDir,
    });
  }
  return deduped;
}

function fastSha256Hex(input: string | Uint8Array): string {
  return createHash("sha256").update(input).digest("hex");
}

function canonicalPathHash(filePath: string): string {
  const norm = path.resolve(filePath).replace(/\\/g, "/").toLowerCase();
  return fastSha256Hex(norm);
}

function inferSessionIdFromTranscriptPath(transcriptPath: string): string {
  // Matches `.../brain/<conv-uuid>/.system_generated/logs/transcript*.jsonl`
  const normalized = transcriptPath.replace(/\\/g, "/");
  const brainMatch = normalized.match(/\/brain\/([^/]+)\//i);
  if (brainMatch?.[1]) {
    return brainMatch[1];
  }
  return path.basename(path.dirname(transcriptPath));
}

interface ExtractedUserInputModelSelection {
  readonly model: string;
  readonly trusted: boolean;
}

const MAX_EXTRACTED_MODEL_LEN = 80;
const MODEL_TOKEN_CAPTURE_RE =
  /["'`]?([A-Za-z0-9][A-Za-z0-9._:/-]*(?:[ \t]+[A-Za-z0-9._:/-]+){0,5}(?:[ \t]*\([A-Za-z0-9._:/ -]{1,32}\))?)["'`]?/;
const MODEL_SELECTION_DIRECTIVE_RE = new RegExp(
  `(?:^|[\\r\\n])[ \\t]*(?:(?:The[ \\t]+user[ \\t]+(?:has[ \\t]+)?)?changed[ \\t]+setting[ \\t]+["'\`]?Model Selection["'\`]?[ \\t]+to|Model Selection[ \\t]*(?:changed[ \\t]+to|:))[ \\t]*${MODEL_TOKEN_CAPTURE_RE.source}[.,;]?[ \\t]*(?:$|[\\r\\n])`,
  "i",
);
const ANCHORED_SETTINGS_CHANGE_BLOCK_RE =
  /^\s*<USER_SETTINGS_CHANGE>([\s\S]{1,512}?)<\/USER_SETTINGS_CHANGE>/i;
const STANDALONE_LEGACY_MODEL_SELECTION_RE = new RegExp(
  `^\\s*Model Selection[ \\t]+changed[ \\t]+to[ \\t]+${MODEL_TOKEN_CAPTURE_RE.source}[.,;]?\\s*$`,
  "i",
);

function hasBalancedParens(text: string): boolean {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 0x28) {
      depth++;
    } else if (ch === 0x29) {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function sanitizeExtractedModelCandidate(
  raw: string,
  requireKnownCatalog: boolean,
  nowMs: number,
): string | null {
  const cleaned = raw.trim().replace(/[.,;]+$/, "").trim();
  if (
    cleaned.length < 2 ||
    cleaned.length > MAX_EXTRACTED_MODEL_LEN ||
    !hasBalancedParens(cleaned) ||
    !/^[A-Za-z0-9][A-Za-z0-9._:/ ()-]{1,79}$/.test(cleaned)
  ) {
    return null;
  }
  const lower = cleaned.toLowerCase();
  if (lower === "auto" || lower === "unknown") {
    return null;
  }
  if (requireKnownCatalog) {
    const resolved = resolvePriceCatalogEntry(
      cleaned,
      nowMs,
      DEFAULT_PRICE_CATALOG,
    );
    if (resolved.pricingStatus !== "priced") {
      return null;
    }
  }
  return cleaned;
}

function isUntrustedModelDowngrade(
  currentModel: string,
  candidateModel: string,
  nowMs: number,
): boolean {
  if (!currentModel || currentModel === "unknown") {
    return false;
  }
  const cur = resolvePriceCatalogEntry(
    currentModel,
    nowMs,
    DEFAULT_PRICE_CATALOG,
  );
  const next = resolvePriceCatalogEntry(
    candidateModel,
    nowMs,
    DEFAULT_PRICE_CATALOG,
  );
  if (next.pricingStatus !== "priced") {
    return true;
  }
  return (
    next.entry.outMicroPer1M < cur.entry.outMicroPer1M ||
    next.entry.inMicroPer1M < cur.entry.inMicroPer1M
  );
}

function extractModelSelectionFromUserInput(
  row: Record<string, unknown>,
  nowMs: number,
): ExtractedUserInputModelSelection | null {
  // 1. Trusted structured `row.model` field (cannot be injected via user prompt text)
  if (typeof row.model === "string" && row.model.trim().length > 0) {
    const cleaned = sanitizeExtractedModelCandidate(row.model, false, nowMs);
    if (cleaned) {
      return { model: cleaned, trusted: true };
    }
  }

  // 2. Trusted `row.system_note` field (host-emitted system note, separate from user prompt)
  if (
    typeof row.system_note === "string" &&
    row.system_note.includes("Model Selection")
  ) {
    const noteText = row.system_note;
    const blockMatch = /<USER_SETTINGS_CHANGE>([\s\S]{1,512}?)<\/USER_SETTINGS_CHANGE>/i.exec(
      noteText,
    );
    const targetText = blockMatch?.[1] ?? noteText;
    const m = MODEL_SELECTION_DIRECTIVE_RE.exec(targetText);
    if (m?.[1]) {
      const cleaned = sanitizeExtractedModelCandidate(m[1], true, nowMs);
      if (cleaned) {
        return { model: cleaned, trusted: true };
      }
    }
  }

  // 3. Untrusted user-facing `row.content` / `row.text`:
  //    ONLY accept an exact anchored top-level `<USER_SETTINGS_CHANGE>...</USER_SETTINGS_CHANGE>` block
  //    or a whole-message standalone legacy `Model Selection changed to <model>` notice validated against
  //    the known catalog (NEVER bare `Model Selection:` prose or embedded mid-prompt tags!).
  for (const cand of [row.content, row.text]) {
    if (typeof cand !== "string" || !cand.includes("Model Selection")) {
      continue;
    }
    const anchoredBlock = ANCHORED_SETTINGS_CHANGE_BLOCK_RE.exec(cand);
    if (anchoredBlock?.[1]) {
      const m = MODEL_SELECTION_DIRECTIVE_RE.exec(anchoredBlock[1]);
      if (m?.[1]) {
        const cleaned = sanitizeExtractedModelCandidate(m[1], true, nowMs);
        if (cleaned) {
          return { model: cleaned, trusted: false };
        }
      }
      continue;
    }
    const legacyMatch = STANDALONE_LEGACY_MODEL_SELECTION_RE.exec(cand);
    if (legacyMatch?.[1]) {
      const cleaned = sanitizeExtractedModelCandidate(legacyMatch[1], true, nowMs);
      if (cleaned) {
        return { model: cleaned, trusted: false };
      }
    }
  }
  return null;
}

interface RawParsedStep {
  readonly stepIndex: number;
  readonly isCompaction?: boolean;
  readonly isCanceled?: boolean;
  readonly explicitModel: string | null;
  readonly inheritedModelAtStep: string;
  readonly createdAtMs: number;
  readonly completedAtMs?: number;
  readonly hasExplicitTimestamp: boolean;
  readonly secondPrecisionTimestamp?: boolean;
  readonly explicitRequestId?: string;
  readonly checkpointEpoch: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly baseDigest: string;
  readonly fingerprintKind: StepFingerprintKind;
}

const PROVIDER_REQUEST_ID_KEYS = [
  "request_id",
  "requestId",
  "response_id",
  "responseId",
  "message_id",
  "messageId",
  "generation_id",
  "generationId",
] as const;

const EXPLICIT_STEP_REQUEST_ID_KEYS = [
  "request_id",
  "requestId",
  "message_id",
  "messageId",
  "step_id",
  "stepId",
  "turn_id",
  "turnId",
  "invocation_id",
  "invocationId",
  "response_id",
  "responseId",
  "generation_id",
  "generationId",
  "uuid",
  "id",
] as const;

function extractProviderRequestId(
  row: Record<string, unknown>,
): string | undefined {
  const containers: Array<{ prefix: string; obj: Record<string, unknown> }> = [
    { prefix: "", obj: row },
  ];
  if (row.usage && typeof row.usage === "object" && !Array.isArray(row.usage)) {
    containers.push({
      prefix: "usage.",
      obj: row.usage as Record<string, unknown>,
    });
  }
  if (
    row.metadata &&
    typeof row.metadata === "object" &&
    !Array.isArray(row.metadata)
  ) {
    containers.push({
      prefix: "metadata.",
      obj: row.metadata as Record<string, unknown>,
    });
  }
  for (const { prefix, obj } of containers) {
    for (const key of PROVIDER_REQUEST_ID_KEYS) {
      const v = obj[key];
      if (typeof v === "string" && v.trim().length > 0) {
        return `${prefix}${key}:${v.trim()}`.slice(0, 128);
      }
      if (typeof v === "number" && Number.isFinite(v)) {
        return `${prefix}${key}:${v}`.slice(0, 128);
      }
    }
  }
  return undefined;
}

function extractExplicitStepRequestId(
  row: Record<string, unknown>,
): string | undefined {
  for (const key of EXPLICIT_STEP_REQUEST_ID_KEYS) {
    const v = row[key];
    if (typeof v === "string" && v.trim().length > 0) {
      return `${key}:${v.trim()}`.slice(0, 128);
    }
    if (typeof v === "number" && Number.isFinite(v)) {
      return `${key}:${v}`.slice(0, 128);
    }
  }
  return extractProviderRequestId(row);
}

function isBillableJsonlStepStatus(params: {
  readonly statusRaw: unknown;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly providerRequestId: string | undefined;
}): { readonly billable: boolean; readonly isCanceled: boolean } {
  const statusUpper =
    typeof params.statusRaw === "string" && params.statusRaw.trim().length > 0
      ? params.statusRaw.trim().toUpperCase()
      : "DONE";
  if (statusUpper === "DONE") {
    return { billable: true, isCanceled: false };
  }
  if (statusUpper === "CANCELED" || statusUpper === "CANCELLED") {
    const totalTokens =
      params.inputTokens +
      params.outputTokens +
      params.cacheReadTokens +
      params.cacheWriteTokens;
    // Require concrete upstream execution proof so aborted 0-usage or pre-flight client cancels
    // are never billed: either a provider request ID with non-zero tokens, or actual generated
    // output tokens alongside prompt/cache tokens (e.g. compact transcripts omitting request_id).
    const hasUpstreamProof =
      (Boolean(params.providerRequestId) && totalTokens > 0) ||
      (params.outputTokens > 0 &&
        params.inputTokens + params.cacheReadTokens + params.cacheWriteTokens > 0);
    return { billable: hasUpstreamProof, isCanceled: true };
  }
  return { billable: false, isCanceled: false };
}

const STRONG_JSONL_IDENTITY_KEYS = [
  "step_fingerprint",
  "stepFingerprint",
  "metadata_hash",
  "metadataHash",
  "blob_digest",
  "blobDigest",
  "request_id",
  "requestId",
  "message_id",
  "messageId",
  "step_id",
  "stepId",
  "turn_id",
  "turnId",
  "trace_id",
  "traceId",
  "invocation_id",
  "invocationId",
  "response_id",
  "responseId",
  "generation_id",
  "generationId",
  "uuid",
  "id",
] as const;

const STRONG_JSONL_CONTENT_KEYS = [
  "metadata",
  "content",
  "text",
  "response",
  "output_text",
  "outputText",
  "thinking",
  "tool_calls",
  "toolCalls",
] as const;

function stableSerializeValue(val: unknown, depth = 0): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return val;
  }
  if (depth >= 4) return String(val).slice(0, 256);
  if (Array.isArray(val)) {
    return val.slice(0, 64).map((item) => stableSerializeValue(item, depth + 1));
  }
  if (typeof val === "object") {
    const entries = Object.entries(val as Record<string, unknown>)
      .sort(([ka], [kb]) => (ka < kb ? -1 : ka > kb ? 1 : 0))
      .slice(0, 64);
    const out: Record<string, unknown> = {};
    for (const [k, v] of entries) {
      out[k] = stableSerializeValue(v, depth + 1);
    }
    return out;
  }
  return String(val);
}

function hasNonEmptyIdentityVal(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === "string") return val.trim().length > 0;
  if (typeof val === "number") return Number.isFinite(val);
  if (typeof val === "boolean") return true;
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === "object") return Object.keys(val as Record<string, unknown>).length > 0;
  return false;
}

/**
 * Computes a deterministic base digest and strength class (`"strong" | "coarse"`) for a JSONL
 * `PLANNER_RESPONSE` row. Rows carrying explicit request/step/message IDs, metadata, or content
 * produce `"strong"` fingerprints (supporting cross-session fork deduplication); rows with ONLY
 * coarse `(stepIndex, model, createdAt, tokens)` produce `"coarse"` fingerprints that NEVER
 * falsely merge unrelated sessions with distinct `sessionId`s (Case 4 protection!).
 */
export function computeJsonlStepBaseFingerprint(input: {
  readonly row: Record<string, unknown>;
  readonly stepIndex: number;
  readonly modelHint: string;
  readonly createdAtMs: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
}): { readonly baseDigest: string; readonly kind: StepFingerprintKind } {
  const strongPairs: Array<[string, unknown]> = [];
  for (const key of STRONG_JSONL_IDENTITY_KEYS) {
    const v = input.row[key];
    if (hasNonEmptyIdentityVal(v)) {
      strongPairs.push([key, stableSerializeValue(v)]);
    }
  }
  for (const key of STRONG_JSONL_CONTENT_KEYS) {
    const v = input.row[key];
    if (hasNonEmptyIdentityVal(v)) {
      strongPairs.push([key, stableSerializeValue(v)]);
    }
  }
  if (strongPairs.length === 0) {
    const nestedSources: Array<{ prefix: string; raw: unknown }> = [
      { prefix: "usage.", raw: input.row.usage },
      { prefix: "metadata.", raw: input.row.metadata },
    ];
    for (const { prefix, raw } of nestedSources) {
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const obj = raw as Record<string, unknown>;
        for (const key of PROVIDER_REQUEST_ID_KEYS) {
          const v = obj[key];
          if (hasNonEmptyIdentityVal(v)) {
            strongPairs.push([`${prefix}${key}`, stableSerializeValue(v)]);
          }
        }
      }
    }
  }

  if (strongPairs.length > 0) {
    const payload = JSON.stringify([
      "jsonl:v1",
      input.modelHint,
      input.createdAtMs,
      input.inputTokens,
      input.outputTokens,
      input.cacheReadTokens,
      input.cacheWriteTokens,
      strongPairs,
    ]);
    return {
      baseDigest: computeMetadataBlobDigest(Buffer.from(payload, "utf8")),
      kind: "strong",
    };
  }

  const coarsePayload = JSON.stringify([
    "coarse:v1",
    input.stepIndex,
    input.modelHint,
    input.createdAtMs,
    input.inputTokens,
    input.outputTokens,
    input.cacheReadTokens,
    input.cacheWriteTokens,
  ]);
  return {
    baseDigest: computeMetadataBlobDigest(Buffer.from(coarsePayload, "utf8")),
    kind: "coarse",
  };
}

function buildStepFingerprintStorageKey(
  kind: StepFingerprintKind,
  sessionId: string,
  stepFingerprint: string,
): string {
  if (kind === "blob") return `blob:${stepFingerprint}`;
  if (kind === "strong") return `jsonl:${stepFingerprint}`;
  return `coarse:${sessionId}:${stepFingerprint}`;
}

function toNonNegInt(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
    return Math.trunc(v);
  }
  return 0;
}

const ISO_SECOND_PRECISION_RE =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:?\d{2})?$/i;

function parseTimestampWithPrecision(
  raw: unknown,
  fallbackMs: number,
): {
  readonly ms: number;
  readonly hasExplicit: boolean;
  readonly secondPrecision: boolean;
} {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    if (raw < 10_000_000_000) {
      return {
        ms: Math.trunc(raw * 1000),
        hasExplicit: true,
        secondPrecision: Number.isInteger(raw),
      };
    }
    return { ms: Math.trunc(raw), hasExplicit: true, secondPrecision: false };
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    const trimmed = raw.trim();
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) {
      return {
        ms: Math.trunc(parsed),
        hasExplicit: true,
        secondPrecision: ISO_SECOND_PRECISION_RE.test(trimmed),
      };
    }
  }
  return { ms: fallbackMs, hasExplicit: false, secondPrecision: false };
}

function parseTimestampMs(raw: unknown, fallbackMs: number): number {
  return parseTimestampWithPrecision(raw, fallbackMs).ms;
}

export interface ResolveAccountTimestampOptions {
  /**
   * True ONLY when `occurredAtMs` came from a whole-second precision timestamp (e.g. JSONL ISO string
   * without sub-second digits or integer Unix seconds) and no millisecond-precision `.db` `created_at`
   * was available.
   */
  readonly secondPrecisionTimestamp?: boolean;
  /**
   * Strictly verified finalized step completion timestamp (`steps.metadata` `tag 8` ONLY — NEVER
   * `tag 7` `updated_at` — or explicit JSONL `completed_at`). Used solely for tightly bounded
   * (`<= SAME_SEAT_RESUME_RACE_GRACE_MS`) same-seat resume boundary resolution.
   */
  readonly strictCompletedAtMs?: number | null;
}

/**
 * Local SQLite State & Incremental Dual-Track Transcript Scanner (`docs/03` §3.2).
 */
export class LocalStateDatabase {
  public readonly dbPath: string;
  public readonly db: DatabaseSync;
  private lastQuotaSamplesPruneAtMs = 0;

  constructor(pluginDataDir: string) {
    ensureDirSync(pluginDataDir);
    this.dbPath = path.join(pluginDataDir, "local-state.db");
    const { DatabaseSync: SqliteDatabaseSync } = loadSqliteSync();
    this.db = new SqliteDatabaseSync(this.dbPath, { open: true });
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`PRAGMA busy_timeout = 5000;`);
    // Enable `auto_vacuum = INCREMENTAL` ONLY on fresh DBs before any pages/tables exist.
    try {
      const pageCountRow = this.db.prepare("PRAGMA page_count").get() as
        | { page_count?: number }
        | undefined;
      const tableCountRow = this.db
        .prepare("SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type = 'table'")
        .get() as { cnt?: number } | undefined;
      if (Number(pageCountRow?.page_count ?? 0) === 0 && Number(tableCountRow?.cnt ?? 0) === 0) {
        this.db.exec("PRAGMA auto_vacuum = INCREMENTAL;");
      }
    } catch {
      // Non-fatal auto_vacuum setup check
    }

    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS identity_generation (
        singleton INTEGER PRIMARY KEY CHECK(singleton=1), generation INTEGER NOT NULL, scope TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS scanner_checkpoints (
        path_hash                TEXT PRIMARY KEY,
        transcript_path          TEXT NOT NULL,
        session_id               TEXT NOT NULL,
        root_session_id          TEXT,
        file_len                 INTEGER NOT NULL DEFAULT 0,
        logical_eof              INTEGER,
        mtime_ms                 INTEGER NOT NULL DEFAULT 0,
        head_sha256              TEXT NOT NULL DEFAULT '',
        safe_newline_offset      INTEGER NOT NULL DEFAULT 0,
        current_inherited_model  TEXT NOT NULL DEFAULT 'unknown',
        step_digests_json        TEXT NOT NULL DEFAULT '{}'
      );

      CREATE TABLE IF NOT EXISTS account_timeline (
        id                       INTEGER PRIMARY KEY AUTOINCREMENT,
        account_blind_id         TEXT NOT NULL,
        since_ms                 INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_account_timeline_since
        ON account_timeline (since_ms DESC, id DESC);

      CREATE TABLE IF NOT EXISTS identity_observations (
        transition_id INTEGER PRIMARY KEY,
        confirmed_ms INTEGER NOT NULL,
        storage_ms INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS identity_gaps (
        start_ms INTEGER NOT NULL,
        end_ms INTEGER PRIMARY KEY,
        same_seat_account TEXT
      );

      CREATE TABLE IF NOT EXISTS outbound_events_queue (
        event_id                 TEXT PRIMARY KEY,
        account_blind_id         TEXT NOT NULL,
        bucket_id                TEXT NOT NULL,
        occurred_minute_ms       INTEGER NOT NULL,
        payload_json             TEXT NOT NULL,
        payload_hash             TEXT NOT NULL,
        synced_hash              TEXT,
        retry_count              INTEGER NOT NULL DEFAULT 0,
        next_retry_at_ms         INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_outbound_pending
        ON outbound_events_queue (next_retry_at_ms ASC);

      CREATE TABLE IF NOT EXISTS local_hourly_rollups (
        hour_key_ms              INTEGER NOT NULL,
        account_blind_id         TEXT NOT NULL,
        root_session_key         TEXT NOT NULL,
        bucket_id                TEXT NOT NULL,
        model_normalized         TEXT NOT NULL,
        steps_count              INTEGER NOT NULL DEFAULT 0,
        input_tokens             INTEGER NOT NULL DEFAULT 0,
        output_tokens            INTEGER NOT NULL DEFAULT 0,
        cache_read_tokens        INTEGER NOT NULL DEFAULT 0,
        cache_write_tokens       INTEGER NOT NULL DEFAULT 0,
        thinking_tokens          INTEGER NOT NULL DEFAULT 0,
        compaction_tokens        INTEGER NOT NULL DEFAULT 0,
        total_tokens             INTEGER NOT NULL DEFAULT 0,
        cost_micro_usd           INTEGER NOT NULL DEFAULT 0,
        provisional_count        INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized)
      );

      CREATE TABLE IF NOT EXISTS local_quota_checkpoints (
        bucket_id                TEXT PRIMARY KEY,
        remaining_ppm            INTEGER NOT NULL,
        reset_at_ms              INTEGER,
        sampled_at_ms            INTEGER NOT NULL,
        cumulative_steps         INTEGER NOT NULL DEFAULT 0,
        cumulative_cost_micro_usd INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS local_quota_samples (
        id                       INTEGER PRIMARY KEY AUTOINCREMENT,
        bucket_id                TEXT NOT NULL,
        sampled_at_ms            INTEGER NOT NULL,
        remaining_ppm            INTEGER NOT NULL,
        reset_at_ms              INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_local_quota_samples_bucket_time
        ON local_quota_samples (bucket_id, sampled_at_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_local_quota_samples_time
        ON local_quota_samples (sampled_at_ms);

      CREATE TABLE IF NOT EXISTS local_maintenance_meta (
        key                      TEXT PRIMARY KEY,
        value_ms                 INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS step_fingerprint_owners (
        fingerprint              TEXT PRIMARY KEY,
        owner_path_hash          TEXT NOT NULL,
        owner_session_id         TEXT NOT NULL,
        owner_step_index         INTEGER NOT NULL,
        owner_surface            TEXT NOT NULL DEFAULT 'desktop',
        fingerprint_kind         TEXT NOT NULL DEFAULT 'blob',
        account_blind_id         TEXT NOT NULL,
        created_at_ms            INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_step_fp_owner_path
        ON step_fingerprint_owners (owner_path_hash);
      CREATE INDEX IF NOT EXISTS idx_step_fp_owner_session
        ON step_fingerprint_owners (owner_session_id);
    `);

    // Additive columns for compaction delta, WAL cache keys, preserved context window, surface/dedup metadata, and dead-letter queue
    try {
      const cols = new Set(
        (
          this.db
            .prepare("PRAGMA table_info(scanner_checkpoints)")
            .all() as Array<{ name?: string }>
        ).map((c) => String(c.name ?? "")),
      );
      if (!cols.has("compaction_tokens_recorded")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN compaction_tokens_recorded INTEGER NOT NULL DEFAULT 0;",
        );
      }
      if (!cols.has("wal_mtime_ms")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN wal_mtime_ms INTEGER NOT NULL DEFAULT 0;",
        );
      }
      if (!cols.has("wal_size")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN wal_size INTEGER NOT NULL DEFAULT 0;",
        );
      }
      if (!cols.has("last_context_tokens")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN last_context_tokens INTEGER;",
        );
      }
      if (!cols.has("last_cache_hit_ratio")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN last_cache_hit_ratio REAL NOT NULL DEFAULT 1;",
        );
      }
      if (!cols.has("surface")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN surface TEXT NOT NULL DEFAULT 'desktop';",
        );
      }
      if (!cols.has("root_id")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN root_id TEXT NOT NULL DEFAULT '';",
        );
      }
      if (!cols.has("event_id_seed")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN event_id_seed TEXT NOT NULL DEFAULT '';",
        );
      }
      if (!cols.has("step_repeat_counts_json")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN step_repeat_counts_json TEXT NOT NULL DEFAULT '{}';",
        );
      }
      if (!cols.has("logical_eof")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN logical_eof INTEGER;",
        );
      }
      if (!cols.has("rewind_barrier_epoch")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN rewind_barrier_epoch INTEGER NOT NULL DEFAULT 0;",
        );
      }
      if (!cols.has("last_step_index")) {
        this.db.exec(
          "ALTER TABLE scanner_checkpoints ADD COLUMN last_step_index INTEGER;",
        );
      }
    } catch {
      // Non-fatal schema upgrade check
    }

    try {
      const queueCols = new Set(
        (
          this.db
            .prepare("PRAGMA table_info(outbound_events_queue)")
            .all() as Array<{ name?: string }>
        ).map((c) => String(c.name ?? "")),
      );
      if (!queueCols.has("dead_letter")) {
        this.db.exec(
          "ALTER TABLE outbound_events_queue ADD COLUMN dead_letter INTEGER NOT NULL DEFAULT 0;",
        );
      }
      if (!queueCols.has("dead_letter_reason")) {
        this.db.exec(
          "ALTER TABLE outbound_events_queue ADD COLUMN dead_letter_reason TEXT;",
        );
      }
    } catch {
      // Non-fatal schema upgrade check
    }

    try {
      const gapCols = new Set(
        (
          this.db
            .prepare("PRAGMA table_info(identity_gaps)")
            .all() as Array<{ name?: string }>
        ).map((c) => String(c.name ?? "")),
      );
      if (!gapCols.has("same_seat_account")) {
        this.db.exec(
          "ALTER TABLE identity_gaps ADD COLUMN same_seat_account TEXT;",
        );
      }
    } catch {
      // Non-fatal schema upgrade check
    }

    // Seed baseline `("local_bypass", 0)` row on fresh DB init so pre-enrollment history NEVER leaks onto a family account!
    try {
      const cntRow = this.db
        .prepare("SELECT COUNT(*) AS cnt FROM account_timeline")
        .get() as { cnt?: number } | undefined;
      if (Number(cntRow?.cnt ?? 0) === 0) {
        this.db
          .prepare(
            "INSERT INTO account_timeline (account_blind_id, since_ms) VALUES (?, 0)",
          )
          .run(LEGACY_LOCAL_BYPASS_ACCOUNT);
      }
    } catch {
      // Non-fatal baseline seed
    }
  }

  public checkpointWal(mode: "PASSIVE" | "TRUNCATE" = "PASSIVE"): {
    busy: number;
    log: number;
    checkpointed: number;
  } {
    try {
      const row = this.db
        .prepare(`PRAGMA wal_checkpoint(${mode})`)
        .get() as
        | { busy?: number; log?: number; checkpointed?: number }
        | undefined;
      return {
        busy: Number(row?.busy ?? 0),
        log: Number(row?.log ?? 0),
        checkpointed: Number(row?.checkpointed ?? 0),
      };
    } catch {
      return { busy: 0, log: 0, checkpointed: 0 };
    }
  }

  /** A change of binding/login invalidates earlier work across processes. */
  public claimIdentity(scope: string): number {
    const row = this.db.prepare(`INSERT INTO identity_generation VALUES(1,1,?)
      ON CONFLICT(singleton) DO UPDATE SET
        generation = generation + (scope <> excluded.scope), scope = excluded.scope
      RETURNING generation`).get(scope) as {generation: number};
    return row.generation;
  }

  public invalidateIdentity(expected: number): number {
    const row = this.db.prepare(`UPDATE identity_generation SET generation=generation+1
      WHERE singleton=1 AND generation=? RETURNING generation`).get(expected) as {generation:number}|undefined;
    return row?.generation ?? expected;
  }

  /** Serialize short, synchronous file commits with identity changes in other processes. */
  public withCurrentIdentity<T>(generation: number, commit: () => T): T | undefined {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = this.identityIsCurrent(generation) ? commit() : undefined;
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  public identityIsCurrent(generation: number): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM identity_generation WHERE singleton=1 AND generation=?").get(generation));
  }

  public close(): void {
    this.checkpointWal("TRUNCATE");
    this.db.close();
  }

  /**
   * Appends a new `(account_blind_id | 'personal_bypass' | 'local_only' | 'local_bypass', since_ms)` transition
   * to `account_timeline` when the active account changes (or when recording the first real `since_ms > 0` boundary).
   */
  public recordAccountTimelineTransition(
    accountBlindIdOrBypass: string,
    sinceMs: number = Date.now(),
    storageMtimeMs?: number | null,
    confirmedAtMs?: number | null,
  ): void {
    const next = normalizeAttributionAccount(accountBlindIdOrBypass);
    const rawAt = Math.trunc(sinceMs);
    const confirmedAt = Math.max(
      rawAt,
      typeof confirmedAtMs === "number" && Number.isFinite(confirmedAtMs)
        ? Math.trunc(confirmedAtMs)
        : rawAt,
    );
    const storage = Math.max(0, Math.trunc(storageMtimeMs || 0));
    const latest = this.db.prepare(`SELECT t.id, t.account_blind_id, t.since_ms,
      o.confirmed_ms, o.storage_ms FROM account_timeline t
      LEFT JOIN identity_observations o ON t.id=o.transition_id
      ORDER BY t.since_ms DESC, t.id DESC LIMIT 1`).get() as
      {id:number; account_blind_id:string; since_ms:number; confirmed_ms:number|null; storage_ms:number|null} | undefined;
    const prior = latest && normalizeAttributionAccount(latest.account_blind_id);
    const same = latest && latest.since_ms > 0 && prior === next;
    const confirmed = latest?.confirmed_ms ?? latest?.since_ms ?? 0;
    // When the host identity source changed while observation was interrupted,
    // there is no proof that intervening steps belong to either family seat.
    // Keep only the interval locally, never send its contents or move prior charges.
    const uncertain = Boolean(
      latest &&
        prior &&
        isFamilyAccountAttribution(prior) &&
        confirmed > 0 &&
        confirmedAt - confirmed > 10 * 60_000 &&
        (!same ||
          (storageMtimeMs !== undefined &&
            (storage === 0 || (storage !== latest.storage_ms && storage > confirmed)))),
    );
    let at =
      latest && latest.since_ms > 0 && rawAt < latest.since_ms
        ? Math.max(confirmedAt, latest.since_ms)
        : rawAt;
    if (uncertain && at <= confirmed) {
      at = confirmedAt;
    }
    if (uncertain) {
      this.db
        .prepare(
          "INSERT OR IGNORE INTO identity_gaps(start_ms,end_ms,same_seat_account) VALUES (?,?,?)",
        )
        .run(confirmed + 1, at, same ? next : null);
      this.db
        .prepare("INSERT INTO account_timeline(account_blind_id,since_ms) VALUES (?,?)")
        .run(PERSONAL_BYPASS_ACCOUNT, confirmed + 1);
    }
    if (same && confirmedAt <= confirmed) return;
    const id = same && !uncertain ? latest.id : this.db.prepare(
      "INSERT INTO account_timeline (account_blind_id, since_ms) VALUES (?, ?)",
    ).run(next, at).lastInsertRowid;
    this.db.prepare(`INSERT OR REPLACE INTO identity_observations
      (transition_id,confirmed_ms,storage_ms) VALUES (?,?,?)`).run(id, confirmedAt, storage);
  }

  /**
   * Resolves 3-way attribution (`"personal_bypass"` | `"local_only"` | `<64-hex accountBlindId>`) for a timestamp:
   * - If a real timeline entry (`since_ms > 0`) covers `occurredAtMs`, returns it.
   * - If `occurredAtMs` predates the earliest real timeline entry by any duration, returns `"personal_bypass"`
   *   (NEVER falls back to `activeAccountBlindId`, blocking all pre-enrollment historical leaks!).
   * - If `occurredAtMs` falls inside an `identity_gaps` interval `[start_ms, end_ms)`, returns `"personal_bypass"`
   *   EXCEPT on a tightly bounded same-seat resume boundary (`same_seat_account` matches on all overlapping gaps)
   *   where EITHER whole-second truncation (`<1s` before `end_ms`) OR strict `tag 8` completion after `end_ms`
   *   (`<= SAME_SEAT_RESUME_RACE_GRACE_MS` before `end_ms`) proves the step belongs to the confirmed resumed turn.
   * - If no real timeline entry exists yet, allows `"local_only"` when explicitly requested; otherwise returns `"personal_bypass"`.
   */
  public resolveAccountAtTimestamp(
    occurredAtMs: number,
    fallbackAccountOrBypass: string,
    opts?: ResolveAccountTimestampOptions,
  ): AccountAttributionTarget {
    const ts = Math.trunc(occurredAtMs);
    // Strict cross-account isolation: any step inside an uncertain `identity_gaps` interval
    // `[start_ms, end_ms)` MUST NEVER attribute to a family account even if forked or copied!
    const gaps = this.db
      .prepare(
        "SELECT start_ms, end_ms, same_seat_account FROM identity_gaps WHERE start_ms <= ? AND end_ms > ? ORDER BY end_ms DESC",
      )
      .all(ts, ts) as Array<{
      start_ms: number;
      end_ms: number;
      same_seat_account?: string | null;
    }>;
    if (gaps.length > 0) {
      let rescuedSeat: string | null = null;
      let maxGapEndMs = 0;
      let allRescuable = true;
      for (const gap of gaps) {
        const seat =
          typeof gap.same_seat_account === "string" &&
          isFamilyAccountAttribution(gap.same_seat_account)
            ? normalizeAttributionAccount(gap.same_seat_account)
            : null;
        if (!seat || (rescuedSeat !== null && rescuedSeat !== seat)) {
          allRescuable = false;
          break;
        }
        rescuedSeat = seat;
        if (gap.end_ms > maxGapEndMs) {
          maxGapEndMs = gap.end_ms;
        }
      }
      if (allRescuable && rescuedSeat && opts) {
        const sameSecondBoundaryOverlap =
          Boolean(opts.secondPrecisionTimestamp) &&
          ts % 1_000 === 0 &&
          maxGapEndMs - ts > 0 &&
          maxGapEndMs - ts < 1_000;
        const rawComp =
          typeof opts.strictCompletedAtMs === "number" &&
          Number.isFinite(opts.strictCompletedAtMs)
            ? Math.trunc(opts.strictCompletedAtMs)
            : null;
        const completedAfterGapInSameSeat =
          rawComp !== null &&
          maxGapEndMs - ts > 0 &&
          maxGapEndMs - ts <= SAME_SEAT_RESUME_RACE_GRACE_MS &&
          rawComp >= maxGapEndMs &&
          rawComp - ts <= 30 * 60_000;

        if (sameSecondBoundaryOverlap || completedAfterGapInSameSeat) {
          // Verify BOTH `maxGapEndMs` and (when used) `rawComp` cleanly resolve to `rescuedSeat`
          // with zero rescue options so subsequent/overlapping switches or gaps always fail closed.
          const resolvedAtGapEnd = this.resolveAccountAtTimestamp(
            maxGapEndMs,
            fallbackAccountOrBypass,
          );
          const resolvedAtComp = completedAfterGapInSameSeat
            ? this.resolveAccountAtTimestamp(rawComp!, fallbackAccountOrBypass)
            : resolvedAtGapEnd;
          if (resolvedAtGapEnd === rescuedSeat && resolvedAtComp === rescuedSeat) {
            return rescuedSeat;
          }
        }
      }
      return PERSONAL_BYPASS_ACCOUNT;
    }

    const row = this.db
      .prepare(
        "SELECT account_blind_id, since_ms FROM account_timeline WHERE since_ms <= ? ORDER BY since_ms DESC, id DESC LIMIT 1",
      )
      .get(ts) as { account_blind_id?: string; since_ms?: number } | undefined;

    if (
      row?.account_blind_id &&
      typeof row.since_ms === "number" &&
      row.since_ms > 0
    ) {
      return normalizeAttributionAccount(row.account_blind_id);
    }

    const earliestReal = this.db
      .prepare(
        "SELECT account_blind_id, since_ms FROM account_timeline WHERE since_ms > 0 ORDER BY since_ms ASC, id ASC LIMIT 1",
      )
      .get() as { account_blind_id?: string; since_ms?: number } | undefined;

    if (
      earliestReal?.account_blind_id &&
      typeof earliestReal.since_ms === "number"
    ) {
      if (earliestReal.since_ms - ts > PRE_TIMELINE_GRACE_MS) {
        return PERSONAL_BYPASS_ACCOUNT;
      }
      return normalizeAttributionAccount(earliestReal.account_blind_id);
    }

    if (isLocalOnlyAttribution(fallbackAccountOrBypass)) {
      return LOCAL_ONLY_ACCOUNT;
    }
    return PERSONAL_BYPASS_ACCOUNT;
  }

  public queryStepFingerprintOwners(
    fingerprints?: readonly string[],
  ): Map<string, StepFingerprintOwnerRecord> {
    const map = new Map<string, StepFingerprintOwnerRecord>();
    let rows: Array<{
      fingerprint: string;
      owner_path_hash: string;
      owner_session_id: string;
      owner_step_index: number;
      owner_surface: string;
      fingerprint_kind: string;
      account_blind_id: string;
      created_at_ms: number;
    }>;

    if (fingerprints && fingerprints.length > 0) {
      const stmt = this.db.prepare(
        `SELECT fingerprint, owner_path_hash, owner_session_id, owner_step_index,
                owner_surface, fingerprint_kind, account_blind_id, created_at_ms
         FROM step_fingerprint_owners WHERE fingerprint = ?`,
      );
      rows = [];
      for (const fp of fingerprints) {
        const r = stmt.get(fp) as (typeof rows)[number] | undefined;
        if (r) rows.push(r);
      }
    } else {
      rows = this.db
        .prepare(
          `SELECT fingerprint, owner_path_hash, owner_session_id, owner_step_index,
                  owner_surface, fingerprint_kind, account_blind_id, created_at_ms
           FROM step_fingerprint_owners`,
        )
        .all() as typeof rows;
    }

    for (const r of rows) {
      const surface: ScannedSurface =
        r.owner_surface === "ide" || r.owner_surface === "cli"
          ? r.owner_surface
          : "desktop";
      const kind: StepFingerprintKind =
        r.fingerprint_kind === "strong" || r.fingerprint_kind === "coarse"
          ? r.fingerprint_kind
          : "blob";
      map.set(r.fingerprint, {
        fingerprint: r.fingerprint,
        ownerPathHash: r.owner_path_hash,
        ownerSessionId: r.owner_session_id,
        ownerStepIndex: Number(r.owner_step_index),
        ownerSurface: surface,
        fingerprintKind: kind,
        accountBlindId: r.account_blind_id,
        createdAtMs: Number(r.created_at_ms ?? 0),
      });
    }
    return map;
  }

  public countStepFingerprintOwners(): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM step_fingerprint_owners")
      .get() as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  public preloadCheckpointFastIndex(): Map<string, FastCheckpointEntry> {
    const rows = this.db
      .prepare(
        `SELECT path_hash, file_len, logical_eof, mtime_ms, safe_newline_offset,
                current_inherited_model, wal_mtime_ms, wal_size,
                last_context_tokens, last_cache_hit_ratio
         FROM scanner_checkpoints`,
      )
      .all() as Array<{
      path_hash: string;
      file_len: number;
      logical_eof?: number | null;
      mtime_ms: number;
      safe_newline_offset: number;
      current_inherited_model?: string;
      wal_mtime_ms?: number;
      wal_size?: number;
      last_context_tokens?: number | null;
      last_cache_hit_ratio?: number;
    }>;

    const map = new Map<string, FastCheckpointEntry>();
    for (const r of rows) {
      map.set(r.path_hash, {
        fileLen: r.file_len,
        logicalEof:
          typeof r.logical_eof === "number" && Number.isFinite(r.logical_eof)
            ? r.logical_eof
            : r.file_len,
        mtimeMs: r.mtime_ms,
        safeNewlineOffset: r.safe_newline_offset,
        inheritedModel: r.current_inherited_model ?? "unknown",
        walMtimeMs: Number(r.wal_mtime_ms ?? 0),
        walSize: Number(r.wal_size ?? 0),
        lastContextTokens:
          typeof r.last_context_tokens === "number" && r.last_context_tokens > 0
            ? r.last_context_tokens
            : null,
        lastCacheHitRatio:
          typeof r.last_cache_hit_ratio === "number"
            ? r.last_cache_hit_ratio
            : 1,
      });
    }
    return map;
  }

  public dequeuePendingOutboundEvents(params?: {
    accountBlindId?: string;
    nowMs?: number;
    limit?: number;
  }): QueuedOutboundEventRow[] {
    const nowMs = Math.trunc(params?.nowMs ?? Date.now());
    const limit = Math.max(1, Math.min(100, params?.limit ?? 100));

    const rows = params?.accountBlindId
      ? (this.db
          .prepare(
            `SELECT event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json, payload_hash, retry_count
             FROM outbound_events_queue
             WHERE account_blind_id = ?
               AND COALESCE(dead_letter, 0) = 0
               AND (synced_hash IS NULL OR synced_hash != payload_hash)
               AND next_retry_at_ms <= ?
             ORDER BY occurred_minute_ms ASC
             LIMIT ?`,
          )
          .all(params.accountBlindId, nowMs, limit) as Array<{
          event_id: string;
          account_blind_id: string;
          bucket_id: string;
          occurred_minute_ms: number;
          payload_json: string;
          payload_hash: string;
          retry_count: number;
        }>)
      : (this.db
          .prepare(
            `SELECT event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json, payload_hash, retry_count
             FROM outbound_events_queue
             WHERE COALESCE(dead_letter, 0) = 0
               AND (synced_hash IS NULL OR synced_hash != payload_hash)
               AND next_retry_at_ms <= ?
             ORDER BY occurred_minute_ms ASC
             LIMIT ?`,
          )
          .all(nowMs, limit) as Array<{
          event_id: string;
          account_blind_id: string;
          bucket_id: string;
          occurred_minute_ms: number;
          payload_json: string;
          payload_hash: string;
          retry_count: number;
        }>);

    const out: QueuedOutboundEventRow[] = [];
    const corruptIds: string[] = [];
    for (const r of rows) {
      try {
        const parsed = OutboundUsageEventSchema.parse(JSON.parse(r.payload_json));
        out.push({
          eventId: r.event_id,
          accountBlindId: r.account_blind_id,
          bucketId: r.bucket_id,
          occurredMinuteMs: r.occurred_minute_ms,
          event: parsed,
          payloadHash: r.payload_hash,
          retryCount: r.retry_count,
        });
      } catch {
        // Quarantine corrupt JSON / invalid schema rows so healthy events keep draining!
        corruptIds.push(r.event_id);
      }
    }
    if (corruptIds.length > 0) {
      this.markEventIdsDeadLetter(corruptIds, "corrupt_payload");
    }
    return out;
  }

  public markEventIdsDeadLetter(
    eventIds: readonly string[],
    reason: string,
  ): void {
    if (eventIds.length === 0) return;
    const cleanReason = reason.trim().slice(0, 64) || "dead_letter";
    const stmt = this.db.prepare(
      `UPDATE outbound_events_queue
       SET dead_letter = 1, dead_letter_reason = ?, next_retry_at_ms = 0
       WHERE event_id = ?`,
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const eid of eventIds) {
        stmt.run(cleanReason, eid);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  public countDeadLetterOutboundEvents(accountBlindId?: string): number {
    const row = accountBlindId
      ? (this.db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM outbound_events_queue
             WHERE account_blind_id = ? AND COALESCE(dead_letter, 0) = 1`,
          )
          .get(accountBlindId) as { cnt?: number } | undefined)
      : (this.db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM outbound_events_queue
             WHERE COALESCE(dead_letter, 0) = 1`,
          )
          .get() as { cnt?: number } | undefined);
    return Number(row?.cnt ?? 0);
  }

  /**
   * Computes per-session total tokens for an account from checkpoint step digests
   * so sync pulses can emit `K_blind`-salted `sessionWatermarks` for `session.wipe` anomaly detection.
   */
  public queryAccountSessionTokenTotals(
    accountBlindId: string,
    limit = 64,
  ): Array<{ sessionId: string; totalTokens: number; latestMinuteMs: number }> {
    const normalized = accountBlindId.trim().toLowerCase();
    if (!isFamilyAccountAttribution(normalized)) {
      return [];
    }
    const rows = this.db
      .prepare(
        `SELECT session_id, step_digests_json
         FROM scanner_checkpoints
         WHERE step_digests_json LIKE ?`,
      )
      .all(`%"${normalized}"%`) as Array<{
      session_id: string;
      step_digests_json: string;
    }>;

    const totalsBySession = new Map<
      string,
      { totalTokens: number; latestMinuteMs: number }
    >();

    for (const r of rows) {
      let digests: Record<string, StepDigestSnapshot>;
      try {
        digests = JSON.parse(r.step_digests_json) as Record<
          string,
          StepDigestSnapshot
        >;
      } catch {
        continue;
      }
      for (const dig of Object.values(digests)) {
        if (dig.accountBlindId.toLowerCase() !== normalized) {
          continue;
        }
        const prev = totalsBySession.get(r.session_id) ?? {
          totalTokens: 0,
          latestMinuteMs: 0,
        };
        prev.totalTokens += Math.max(0, Math.trunc(dig.totalTokens));
        if (dig.occurredMinuteMs > prev.latestMinuteMs) {
          prev.latestMinuteMs = dig.occurredMinuteMs;
        }
        totalsBySession.set(r.session_id, prev);
      }
    }

    return [...totalsBySession.entries()]
      .filter(([, v]) => v.totalTokens > 0)
      .map(([sessionId, v]) => ({
        sessionId,
        totalTokens: v.totalTokens,
        latestMinuteMs: v.latestMinuteMs,
      }))
      .sort((a, b) => b.latestMinuteMs - a.latestMinuteMs)
      .slice(0, Math.max(1, Math.min(64, limit)));
  }

  public markBatchSynced(
    sentBatch: readonly QueuedOutboundEventRow[],
  ): void {
    const stmt = this.db.prepare(
      `UPDATE outbound_events_queue
       SET synced_hash = ?, retry_count = 0, next_retry_at_ms = 0
       WHERE event_id = ? AND payload_hash = ?`,
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const item of sentBatch) {
        stmt.run(item.payloadHash, item.eventId, item.payloadHash);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /**
   * Exponential backoff (`30s -> 60s -> 120s -> ... -> 1800s max`, `audit/01` §1.2) on transient sync errors.
   */
  public markBatchRetryBackoff(
    sentBatch: readonly QueuedOutboundEventRow[],
    nowMs: number = Date.now(),
  ): void {
    const stmt = this.db.prepare(
      `UPDATE outbound_events_queue
       SET retry_count = ?, next_retry_at_ms = ?
       WHERE event_id = ?`,
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const item of sentBatch) {
        const nextCount = item.retryCount + 1;
        const delaySec = Math.min(1800, 30 * Math.pow(2, item.retryCount)) * (0.85 + 0.15 * Math.random());
        stmt.run(nextCount, Math.trunc(nowMs + delaySec * 1000), item.eventId);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /**
   * Marks specific `eventId` rows as permanently acknowledged/dropped (e.g. `droppedRestricted` from Hub, `B-14a`).
   */
  public markEventIdsDropped(eventIds: readonly string[]): void {
    if (eventIds.length === 0) return;
    const stmt = this.db.prepare(
      `UPDATE outbound_events_queue
       SET synced_hash = payload_hash, retry_count = 0, next_retry_at_ms = 0
       WHERE event_id = ?`,
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const eid of eventIds) {
        stmt.run(eid);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  public countPendingOutboundEvents(accountBlindId?: string): number {
    const row = accountBlindId
      ? (this.db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM outbound_events_queue
             WHERE account_blind_id = ?
               AND COALESCE(dead_letter, 0) = 0
               AND (synced_hash IS NULL OR synced_hash != payload_hash)`,
          )
          .get(accountBlindId) as { cnt?: number } | undefined)
      : (this.db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM outbound_events_queue
             WHERE COALESCE(dead_letter, 0) = 0
               AND (synced_hash IS NULL OR synced_hash != payload_hash)`,
          )
          .get() as { cnt?: number } | undefined);
    return Number(row?.cnt ?? 0);
  }

  public getMaintenanceMeta(key: string): number {
    try {
      const row = this.db
        .prepare("SELECT value_ms FROM local_maintenance_meta WHERE key = ?")
        .get(key) as { value_ms?: number } | undefined;
      const val = Number(row?.value_ms ?? 0);
      return Number.isFinite(val) && val > 0 ? Math.trunc(val) : 0;
    } catch {
      return 0;
    }
  }

  public setMaintenanceMeta(key: string, valueMs: number): void {
    this.db
      .prepare(
        `INSERT INTO local_maintenance_meta (key, value_ms)
         VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value_ms = excluded.value_ms`,
      )
      .run(key, Math.trunc(valueMs));
  }

  public pruneSyncedOutboundQueue(
    nowMs: number = Date.now(),
    retentionMs: number = SYNCED_QUEUE_RETENTION_MS,
  ): void {
    const cutoff = Math.trunc(nowMs - retentionMs);
    this.db
      .prepare(
        `DELETE FROM outbound_events_queue
         WHERE synced_hash IS NOT NULL
           AND synced_hash = payload_hash
           AND occurred_minute_ms < ?`,
      )
      .run(cutoff);
  }

  public runDailyMaintenance(
    nowMs: number = Date.now(),
    opts?: { force?: boolean },
  ): { ran: boolean; vacuumed: boolean; incrementalVacuumed: boolean } {
    const safeNowMs = Math.trunc(nowMs);
    const lastDaily = this.getMaintenanceMeta("last_daily_prune_ms");
    if (
      !opts?.force &&
      lastDaily > 0 &&
      safeNowMs >= lastDaily &&
      safeNowMs - lastDaily < DAILY_MAINTENANCE_INTERVAL_MS
    ) {
      return { ran: false, vacuumed: false, incrementalVacuumed: false };
    }

    this.setMaintenanceMeta("last_daily_prune_ms", safeNowMs);
    this.pruneOldLocalRollups(safeNowMs);
    this.pruneSyncedOutboundQueue(safeNowMs, SYNCED_QUEUE_RETENTION_MS);

    const staleQueueCutoff = Math.trunc(
      safeNowMs - DEAD_LETTER_OR_STALE_QUEUE_RETENTION_MS,
    );
    this.db
      .prepare(
        `DELETE FROM outbound_events_queue
         WHERE (dead_letter = 1 OR synced_hash IS NULL OR synced_hash != payload_hash)
           AND occurred_minute_ms < ?`,
      )
      .run(staleQueueCutoff);

    const ownerCutoff = Math.trunc(
      safeNowMs - STEP_FINGERPRINT_OWNER_RETENTION_MS,
    );
    this.db
      .prepare("DELETE FROM step_fingerprint_owners WHERE created_at_ms < ?")
      .run(ownerCutoff);

    const quotaCpCutoff = Math.trunc(
      safeNowMs - LOCAL_QUOTA_CHECKPOINT_RETENTION_MS,
    );
    this.db
      .prepare("DELETE FROM local_quota_checkpoints WHERE sampled_at_ms < ?")
      .run(quotaCpCutoff);

    const orphanCpCutoff = Math.trunc(
      safeNowMs - SCANNER_CHECKPOINT_ORPHAN_RETENTION_MS,
    );
    const staleCps = this.db
      .prepare(
        `SELECT path_hash, transcript_path
         FROM scanner_checkpoints
         WHERE mtime_ms < ?`,
      )
      .all(orphanCpCutoff) as Array<{
      path_hash: string;
      transcript_path: string;
    }>;
    const deleteCpStmt = this.db.prepare(
      "DELETE FROM scanner_checkpoints WHERE path_hash = ?",
    );
    for (const row of staleCps) {
      if (!row.transcript_path || !fs.existsSync(row.transcript_path)) {
        deleteCpStmt.run(row.path_hash);
      }
    }

    let vacuumed = false;
    let incrementalVacuumed = false;
    try {
      const autoVacuumRow = this.db.prepare("PRAGMA auto_vacuum").get() as
        | { auto_vacuum?: number }
        | undefined;
      const autoVacuum = Number(autoVacuumRow?.auto_vacuum ?? 0);
      if (autoVacuum === 2) {
        this.db.exec("PRAGMA incremental_vacuum(256);");
        incrementalVacuumed = true;
      } else if (autoVacuum === 0) {
        const freelistRow = this.db.prepare("PRAGMA freelist_count").get() as
          | { freelist_count?: number }
          | undefined;
        const pageSizeRow = this.db.prepare("PRAGMA page_size").get() as
          | { page_size?: number }
          | undefined;
        const freelistBytes =
          Number(freelistRow?.freelist_count ?? 0) *
          Number(pageSizeRow?.page_size ?? 0);
        if (freelistBytes > VACUUM_FREELIST_THRESHOLD_BYTES) {
          const lastVacuum = this.getMaintenanceMeta("last_vacuum_ms");
          if (
            lastVacuum === 0 ||
            safeNowMs < lastVacuum ||
            safeNowMs - lastVacuum > VACUUM_MIN_INTERVAL_MS
          ) {
            this.db.exec("VACUUM;");
            this.setMaintenanceMeta("last_vacuum_ms", safeNowMs);
            vacuumed = true;
          }
        }
      }
    } catch {
      // Non-fatal space reclamation
    }

    this.checkpointWal("TRUNCATE");
    return { ran: true, vacuumed, incrementalVacuumed };
  }

  public getQuotaCheckpoint(bucketId: string): LocalQuotaCheckpointRecord | null {
    const row = this.db
      .prepare(
        `SELECT bucket_id, remaining_ppm, reset_at_ms, sampled_at_ms, cumulative_steps, cumulative_cost_micro_usd
         FROM local_quota_checkpoints WHERE bucket_id = ?`,
      )
      .get(bucketId) as
      | {
          bucket_id: string;
          remaining_ppm: number;
          reset_at_ms: number | null;
          sampled_at_ms: number;
          cumulative_steps: number;
          cumulative_cost_micro_usd: number;
        }
      | undefined;
    if (!row) return null;
    return {
      bucketId: row.bucket_id,
      remainingPpm: Number(row.remaining_ppm),
      resetAtMs: row.reset_at_ms === null ? null : Number(row.reset_at_ms),
      sampledAtMs: Number(row.sampled_at_ms),
      cumulativeSteps: Number(row.cumulative_steps),
      cumulativeCostMicroUsd: Number(row.cumulative_cost_micro_usd),
    };
  }

  public upsertQuotaCheckpoint(rec: LocalQuotaCheckpointRecord): void {
    this.db
      .prepare(
        `INSERT INTO local_quota_checkpoints (
           bucket_id, remaining_ppm, reset_at_ms, sampled_at_ms, cumulative_steps, cumulative_cost_micro_usd
         ) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(bucket_id) DO UPDATE SET
           remaining_ppm = excluded.remaining_ppm,
           reset_at_ms = excluded.reset_at_ms,
           sampled_at_ms = excluded.sampled_at_ms,
           cumulative_steps = excluded.cumulative_steps,
           cumulative_cost_micro_usd = excluded.cumulative_cost_micro_usd`,
      )
      .run(
        rec.bucketId,
        Math.trunc(rec.remainingPpm),
        rec.resetAtMs === null ? null : Math.trunc(rec.resetAtMs),
        Math.trunc(rec.sampledAtMs),
        Math.trunc(rec.cumulativeSteps),
        Math.trunc(rec.cumulativeCostMicroUsd),
      );
  }

  public recordQuotaSamplePoint(point: LocalQuotaSamplePoint): void {
    this.db
      .prepare(
        `INSERT INTO local_quota_samples (bucket_id, sampled_at_ms, remaining_ppm, reset_at_ms)
         VALUES (?, ?, ?, ?)`,
      )
      .run(
        point.bucketId,
        Math.trunc(point.sampledAtMs),
        Math.trunc(point.remainingPpm),
        point.resetAtMs === null ? null : Math.trunc(point.resetAtMs),
      );
    // Keep at most 48h of sample points, throttling pruning to at most once per 30m
    // (tracked both in-memory and in `local_maintenance_meta` across short-lived workers).
    const lastPruned =
      this.lastQuotaSamplesPruneAtMs > 0
        ? this.lastQuotaSamplesPruneAtMs
        : this.getMaintenanceMeta("last_quota_samples_prune_ms");
    if (
      lastPruned === 0 ||
      point.sampledAtMs - lastPruned >= QUOTA_SAMPLES_PRUNE_INTERVAL_MS
    ) {
      const pruneCutoff = Math.trunc(point.sampledAtMs - 48 * 3_600_000);
      this.db
        .prepare("DELETE FROM local_quota_samples WHERE sampled_at_ms < ?")
        .run(pruneCutoff);
      this.lastQuotaSamplesPruneAtMs = Math.trunc(point.sampledAtMs);
      this.setMaintenanceMeta(
        "last_quota_samples_prune_ms",
        this.lastQuotaSamplesPruneAtMs,
      );
    }
  }

  public queryRecentQuotaSamples(
    bucketId: string,
    sinceMs: number,
    limit = 120,
  ): LocalQuotaSamplePoint[] {
    const rows = this.db
      .prepare(
        `SELECT bucket_id, sampled_at_ms, remaining_ppm, reset_at_ms
         FROM local_quota_samples
         WHERE bucket_id = ? AND sampled_at_ms >= ?
         ORDER BY sampled_at_ms DESC, id DESC
         LIMIT ?`,
      )
      .all(bucketId, Math.trunc(sinceMs), Math.max(1, Math.min(500, limit))) as Array<{
      bucket_id: string;
      sampled_at_ms: number;
      remaining_ppm: number;
      reset_at_ms: number | null;
    }>;
    return rows.reverse().map((r) => ({
      bucketId: r.bucket_id,
      sampledAtMs: Number(r.sampled_at_ms),
      remainingPpm: Number(r.remaining_ppm),
      resetAtMs: r.reset_at_ms === null ? null : Number(r.reset_at_ms),
    }));
  }

  public queryBucketLocalCumulativeTotals(
    bucketId: string,
    accountBlindId?: string,
  ): { stepsCount: number; costMicroUsd: number } {
    const baseGroup = bucketId.startsWith("gemini")
      ? "gemini-5h"
      : bucketId.startsWith("argon")
        ? "argon-5h"
        : bucketId.startsWith("3p")
          ? "3p-5h"
          : bucketId;
    const row = accountBlindId
      ? (this.db
          .prepare(
            `SELECT COALESCE(SUM(steps_count), 0) AS steps, COALESCE(SUM(cost_micro_usd), 0) AS cost
             FROM local_hourly_rollups
             WHERE account_blind_id = ? AND (bucket_id = ? OR bucket_id = ?)`,
          )
          .get(accountBlindId, bucketId, baseGroup) as { steps?: number; cost?: number } | undefined)
      : (this.db
          .prepare(
            `SELECT COALESCE(SUM(steps_count), 0) AS steps, COALESCE(SUM(cost_micro_usd), 0) AS cost
             FROM local_hourly_rollups
             WHERE bucket_id = ? OR bucket_id = ?`,
          )
          .get(bucketId, baseGroup) as { steps?: number; cost?: number } | undefined);
    return {
      stepsCount: Number(row?.steps ?? 0),
      costMicroUsd: Number(row?.cost ?? 0),
    };
  }

  /**
   * Locally reprices previously `provisional_priced` checkpoint steps when official prices arrive (`D-05` / `B-44`),
   * updating `local_hourly_rollups` deltas and re-enqueuing amended `outbound_events_queue` events cleanly.
   */
  public async repriceProvisionalRecords(params: {
    priceCatalog: readonly PriceCatalogEntry[];
    familyId?: string | null;
    privacyMode?: PrivacyMode;
    devicePseudonymKey: webcrypto.CryptoKey;
    kE2ee?: webcrypto.CryptoKey | null;
    windowResetByBucketId?: ReadonlyMap<string, number>;
  }): Promise<{ repricedStepsCount: number; updatedQueueEvents: number }> {
    const cpRows = this.db
      .prepare(
        `SELECT path_hash, session_id, root_session_id, step_digests_json
         FROM scanner_checkpoints
         WHERE step_digests_json LIKE '%"isProvisional":1%'`,
      )
      .all() as Array<{
      path_hash: string;
      session_id: string;
      root_session_id: string | null;
      step_digests_json: string;
    }>;

    let repricedStepsCount = 0;
    let updatedQueueEvents = 0;

    const updateCpStmt = this.db.prepare(
      "UPDATE scanner_checkpoints SET step_digests_json = ? WHERE path_hash = ?",
    );
    const updateRollupStmt = this.db.prepare(`
      UPDATE local_hourly_rollups
      SET cost_micro_usd = MAX(0, cost_micro_usd + ?),
          provisional_count = MAX(0, provisional_count + ?)
      WHERE hour_key_ms = ? AND account_blind_id = ? AND root_session_key = ? AND bucket_id = ? AND model_normalized = ?
    `);
    const upsertRollupStmt = this.db.prepare(`
      INSERT INTO local_hourly_rollups (
        hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized,
        steps_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
        thinking_tokens, compaction_tokens, total_tokens, cost_micro_usd, provisional_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized) DO UPDATE SET
        steps_count = MAX(0, local_hourly_rollups.steps_count + excluded.steps_count),
        input_tokens = MAX(0, local_hourly_rollups.input_tokens + excluded.input_tokens),
        output_tokens = MAX(0, local_hourly_rollups.output_tokens + excluded.output_tokens),
        cache_read_tokens = MAX(0, local_hourly_rollups.cache_read_tokens + excluded.cache_read_tokens),
        cache_write_tokens = MAX(0, local_hourly_rollups.cache_write_tokens + excluded.cache_write_tokens),
        thinking_tokens = MAX(0, local_hourly_rollups.thinking_tokens + excluded.thinking_tokens),
        compaction_tokens = MAX(0, local_hourly_rollups.compaction_tokens + excluded.compaction_tokens),
        total_tokens = MAX(0, local_hourly_rollups.total_tokens + excluded.total_tokens),
        cost_micro_usd = MAX(0, local_hourly_rollups.cost_micro_usd + excluded.cost_micro_usd),
        provisional_count = MAX(0, local_hourly_rollups.provisional_count + excluded.provisional_count)
    `);
    const upsertQueueStmt = this.db.prepare(`
      INSERT INTO outbound_events_queue (
        event_id, account_blind_id, bucket_id, occurred_minute_ms,
        payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 0)
      ON CONFLICT(event_id) DO UPDATE SET
        bucket_id = excluded.bucket_id,
        payload_json = excluded.payload_json,
        payload_hash = excluded.payload_hash,
        retry_count = 0,
        next_retry_at_ms = 0
    `);

    for (const cp of cpRows) {
      let digests: Record<string, StepDigestSnapshot>;
      try {
        digests = JSON.parse(cp.step_digests_json) as Record<
          string,
          StepDigestSnapshot
        >;
      } catch {
        continue;
      }

      const rootSessionKey = await computePseudonymousSessionKey(
        params.devicePseudonymKey,
        cp.root_session_id ?? cp.session_id,
      );
      let changed = false;
      const rollupAdjustments: Array<{
        dCost: number;
        dProv: number;
        hourKeyMs: number;
        accountBlindId: string;
        bucketId: string;
        model: string;
      }> = [];
      const rollupMigrations: Array<{
        hourKeyMs: number;
        accountBlindId: string;
        bucketId: string;
        model: string;
        dSteps: number;
        dIn: number;
        dOut: number;
        dCr: number;
        dCw: number;
        dThinking: number;
        dCompaction: number;
        dTotal: number;
        dCost: number;
        dProv: number;
      }> = [];
      const queueUpdates: Array<{ event: OutboundUsageEvent; payloadJson: string }> =
        [];

      for (const [idxKey, dig] of Object.entries(digests)) {
        if (dig.isProvisional !== 1) continue;
        const repriced = priceTokenUsage({
          model: dig.model,
          occurredAtMs: dig.occurredMinuteMs,
          catalog: params.priceCatalog,
          usage: {
            inputTokens: dig.inTokens,
            outputTokens: dig.outTokens,
            cacheReadTokens: dig.crTokens,
            cacheWriteTokens: dig.cwTokens,
            thinkingTokens: dig.thinkingTokens,
            thinkingAlreadyInOutput: dig.thinkingTokens === 0,
          },
        });
        const nextBucketId = repriced.defaultFiveHourBucketId;
        const nextWeeklyBucketId = dig.weeklyBucketId
          ? repriced.defaultWeeklyBucketId
          : null;
        const bucketChanged =
          nextBucketId !== dig.bucketId ||
          nextWeeklyBucketId !== (dig.weeklyBucketId ?? null);
        const modelChanged = repriced.normalizedModel !== dig.model;
        if (
          repriced.pricingStatus === "provisional_priced" &&
          repriced.costMicroUsd === dig.costMicroUsd &&
          !bucketChanged &&
          !modelChanged
        ) {
          continue;
        }
        const nextIsProv = repriced.pricingStatus === "provisional_priced" ? 1 : 0;
        // Recompute target-bucket reset window when migrating across buckets (e.g. 3p-* -> gemini-*)
        // so migrated events land in the target bucket's active reset window instead of an orphan 3p-* reset.
        // Use `Math.max(dig.occurredMinuteMs, dig.createdAtMs ?? 0)` so Item-2 boundary-crossing steps
        // (created 09:59:30 -> completed 10:00:05 -> occurredMinuteMs 10:00:00) stay in the new window!
        const stepInstantMs = Math.max(dig.occurredMinuteMs, dig.createdAtMs ?? 0);
        const nextWindowResetAtMs =
          nextBucketId !== dig.bucketId &&
          params.windowResetByBucketId?.has(nextBucketId)
            ? resolveStepWindowResetAtMs(
                dig.occurredMinuteMs,
                stepInstantMs,
                params.windowResetByBucketId.get(nextBucketId),
                FIVE_HOUR_WINDOW_MS,
              )
            : dig.windowResetAtMs;
        const nextWeeklyWindowResetAtMs = nextWeeklyBucketId
          ? nextWeeklyBucketId !== dig.weeklyBucketId &&
            params.windowResetByBucketId?.has(nextWeeklyBucketId)
            ? resolveStepWindowResetAtMs(
                dig.occurredMinuteMs,
                stepInstantMs,
                params.windowResetByBucketId.get(nextWeeklyBucketId),
                WEEKLY_WINDOW_MS,
              )
            : (dig.weeklyWindowResetAtMs ??
              dig.occurredMinuteMs + WEEKLY_WINDOW_MS)
          : null;

        const nextHash = await computePayloadHash({
          accountBlindId: dig.accountBlindId,
          bucketId: nextBucketId,
          weeklyBucketId: nextWeeklyBucketId,
          model: repriced.normalizedModel,
          in: dig.inTokens,
          out: dig.outTokens,
          cr: dig.crTokens,
          cw: dig.cwTokens,
          th: dig.thinkingTokens,
          cost: repriced.costMicroUsd,
          status: repriced.pricingStatus,
          occurredMinuteMs: dig.occurredMinuteMs,
          windowResetAtMs: nextWindowResetAtMs,
          weeklyWindowResetAtMs: nextWeeklyWindowResetAtMs,
        });

        digests[idxKey] = {
          ...dig,
          hash: nextHash,
          model: repriced.normalizedModel,
          bucketId: nextBucketId,
          weeklyBucketId: nextWeeklyBucketId,
          windowResetAtMs: nextWindowResetAtMs,
          weeklyWindowResetAtMs: nextWeeklyWindowResetAtMs,
          costMicroUsd: repriced.costMicroUsd,
          totalTokens: repriced.totalTokens,
          isProvisional: nextIsProv,
        };
        changed = true;
        repricedStepsCount += 1;

        if (bucketChanged || modelChanged) {
          const oldComp = dig.isCompaction ? dig.totalTokens : 0;
          const nextComp = dig.isCompaction ? repriced.totalTokens : 0;
          rollupMigrations.push(
            {
              hourKeyMs: dig.hourKeyMs,
              accountBlindId: dig.accountBlindId,
              bucketId: dig.bucketId,
              model: dig.model,
              dSteps: -1,
              dIn: -dig.inTokens,
              dOut: -dig.outTokens,
              dCr: -dig.crTokens,
              dCw: -dig.cwTokens,
              dThinking: -dig.thinkingTokens,
              dCompaction: -oldComp,
              dTotal: -dig.totalTokens,
              dCost: -dig.costMicroUsd,
              dProv: -dig.isProvisional,
            },
            {
              hourKeyMs: dig.hourKeyMs,
              accountBlindId: dig.accountBlindId,
              bucketId: nextBucketId,
              model: repriced.normalizedModel,
              dSteps: 1,
              dIn: dig.inTokens,
              dOut: dig.outTokens,
              dCr: dig.crTokens,
              dCw: dig.cwTokens,
              dThinking: dig.thinkingTokens,
              dCompaction: nextComp,
              dTotal: repriced.totalTokens,
              dCost: repriced.costMicroUsd,
              dProv: nextIsProv,
            },
          );
        } else {
          rollupAdjustments.push({
            dCost: repriced.costMicroUsd - dig.costMicroUsd,
            dProv: nextIsProv - dig.isProvisional,
            hourKeyMs: dig.hourKeyMs,
            accountBlindId: dig.accountBlindId,
            bucketId: dig.bucketId,
            model: dig.model,
          });
        }

        if (params.familyId && /^[0-9a-f]{64}$/.test(dig.accountBlindId)) {
          const targets: Array<{
            eventId: string;
            bucketId: string;
            windowResetAtMs: number;
          }> = [
            {
              eventId: dig.eventId,
              bucketId: nextBucketId,
              windowResetAtMs: nextWindowResetAtMs,
            },
          ];
          if (dig.weeklyEventId && nextWeeklyBucketId && nextWeeklyWindowResetAtMs !== null) {
            targets.push({
              eventId: dig.weeklyEventId,
              bucketId: nextWeeklyBucketId,
              windowResetAtMs: nextWeeklyWindowResetAtMs,
            });
          }

          for (const tgt of targets) {
            const shouldEncrypt =
              (params.privacyMode ?? "e2ee_strict") === "e2ee_strict" &&
              Boolean(params.kE2ee);
            const e2eeDetailBlob =
              shouldEncrypt && params.kE2ee
                ? await encryptE2eeBlob(
                    params.kE2ee,
                    {
                      model: repriced.normalizedModel,
                      in: dig.inTokens,
                      out: dig.outTokens,
                      cr: dig.crTokens,
                      cw: dig.cwTokens,
                      th: dig.thinkingTokens,
                      rootKey: rootSessionKey.slice(0, 16),
                    },
                    {
                      familyId: params.familyId,
                      recordType: "event_detail",
                      accountBlindId: dig.accountBlindId,
                      eventId: tgt.eventId,
                      occurredMinuteMs: dig.occurredMinuteMs,
                    },
                  )
                : null;
            const unsignedCore = {
              eventId: tgt.eventId,
              accountBlindId: dig.accountBlindId,
              bucketId: tgt.bucketId,
              occurredMinuteMs: dig.occurredMinuteMs,
              windowResetAtMs: tgt.windowResetAtMs,
              totalTokens: repriced.totalTokens,
              costMicroUsd: repriced.costMicroUsd,
              pricingStatus: repriced.pricingStatus,
              e2eeDetailBlob,
            };
            const payloadHash = await computePayloadHash(unsignedCore);
            const outboundEvent = OutboundUsageEventSchema.parse({
              ...unsignedCore,
              payloadHash,
            });
            assertZeroForbiddenOutboundData(
              outboundEvent,
              "$.repricedOutboundEvent",
            );
            queueUpdates.push({
              event: outboundEvent,
              payloadJson: JSON.stringify(outboundEvent),
            });
          }
        }
      }

      if (changed) {
        this.db.exec("BEGIN IMMEDIATE");
        try {
          updateCpStmt.run(JSON.stringify(digests), cp.path_hash);
          for (const adj of rollupAdjustments) {
            updateRollupStmt.run(
              adj.dCost,
              adj.dProv,
              adj.hourKeyMs,
              adj.accountBlindId,
              rootSessionKey,
              adj.bucketId,
              adj.model,
            );
          }
          for (const mig of rollupMigrations) {
            upsertRollupStmt.run(
              mig.hourKeyMs,
              mig.accountBlindId,
              rootSessionKey,
              mig.bucketId,
              mig.model,
              mig.dSteps,
              mig.dIn,
              mig.dOut,
              mig.dCr,
              mig.dCw,
              mig.dThinking,
              mig.dCompaction,
              mig.dTotal,
              mig.dCost,
              mig.dProv,
            );
          }
          for (const q of queueUpdates) {
            upsertQueueStmt.run(
              q.event.eventId,
              q.event.accountBlindId,
              q.event.bucketId,
              q.event.occurredMinuteMs,
              q.payloadJson,
              q.event.payloadHash,
            );
            updatedQueueEvents += 1;
          }
          this.db.exec("COMMIT");
        } catch (err) {
          this.db.exec("ROLLBACK");
          throw err;
        }
      }
    }

    return { repricedStepsCount, updatedQueueEvents };
  }

  public purgeAccountOutboundQueue(accountBlindId: string): void {
    this.db
      .prepare("DELETE FROM outbound_events_queue WHERE account_blind_id = ?")
      .run(accountBlindId);
  }

  public pruneOldLocalRollups(nowMs: number = Date.now()): void {
    const cutoff = Math.trunc(nowMs - LOCAL_ROLLUP_RETENTION_MS);
    this.db
      .prepare("DELETE FROM local_hourly_rollups WHERE hour_key_ms < ?")
      .run(cutoff);
  }

  public queryLocalTotalSummary(accountBlindId?: string): {
    stepsCount: number;
    totalTokens: number;
    costMicroUsd: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    thinkingTokens: number;
  } {
    const row = accountBlindId
      ? (this.db
          .prepare(
            `SELECT
               COALESCE(SUM(steps_count), 0) AS stepsCount,
               COALESCE(SUM(total_tokens), 0) AS totalTokens,
               COALESCE(SUM(cost_micro_usd), 0) AS costMicroUsd,
               COALESCE(SUM(input_tokens), 0) AS inputTokens,
               COALESCE(SUM(output_tokens), 0) AS outputTokens,
               COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
               COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
               COALESCE(SUM(thinking_tokens), 0) AS thinkingTokens
             FROM local_hourly_rollups
             WHERE account_blind_id = ?`,
          )
          .get(accountBlindId) as Record<string, number>)
      : (this.db
          .prepare(
            `SELECT
               COALESCE(SUM(steps_count), 0) AS stepsCount,
               COALESCE(SUM(total_tokens), 0) AS totalTokens,
               COALESCE(SUM(cost_micro_usd), 0) AS costMicroUsd,
               COALESCE(SUM(input_tokens), 0) AS inputTokens,
               COALESCE(SUM(output_tokens), 0) AS outputTokens,
               COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
               COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
               COALESCE(SUM(thinking_tokens), 0) AS thinkingTokens
             FROM local_hourly_rollups`,
          )
          .get() as Record<string, number>);

    return {
      stepsCount: Number(row.stepsCount ?? 0),
      totalTokens: Number(row.totalTokens ?? 0),
      costMicroUsd: Number(row.costMicroUsd ?? 0),
      inputTokens: Number(row.inputTokens ?? 0),
      outputTokens: Number(row.outputTokens ?? 0),
      cacheReadTokens: Number(row.cacheReadTokens ?? 0),
      cacheWriteTokens: Number(row.cacheWriteTokens ?? 0),
      thinkingTokens: Number(row.thinkingTokens ?? 0),
    };
  }

  public querySwarmTreeRollups(limit = 20): SwarmTreeBillingSummary[] {
    const rows = this.db
      .prepare(
        `SELECT
           root_session_key AS rootSessionKey,
           SUM(steps_count) AS stepsCount,
           SUM(total_tokens) AS totalTokens,
           SUM(cost_micro_usd) AS costMicroUsd,
           SUM(thinking_tokens) AS thinkingTokens,
           SUM(compaction_tokens) AS compactionTokens
         FROM local_hourly_rollups
         GROUP BY root_session_key
         ORDER BY MAX(hour_key_ms) DESC
         LIMIT ?`,
      )
      .all(limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      rootSessionKey: String(r.rootSessionKey ?? ""),
      stepsCount: Number(r.stepsCount ?? 0),
      totalTokens: Number(r.totalTokens ?? 0),
      costMicroUsd: Number(r.costMicroUsd ?? 0),
      thinkingTokens: Number(r.thinkingTokens ?? 0),
      compactionTokens: Number(r.compactionTokens ?? 0),
    }));
  }
}

interface ParsedStepSlotKey {
  readonly stepIndex: number;
  readonly revision: number;
  readonly isCompaction: boolean;
  readonly isCanceled: boolean;
}

const STEP_SLOT_KEY_RE = /^(\d+)(?:#r([1-9]\d*)|#cp(\d+)|#cx(\d+)|#cpcx(\d+))?$/;
const STREAMING_AMENDMENT_SKEW_MS = 10_000;

function parseStepSlotKey(slotKey: string): ParsedStepSlotKey | null {
  const match = STEP_SLOT_KEY_RE.exec(slotKey);
  if (!match) return null;
  const stepIndex = Number(match[1]);
  const isCpCx = match[5] !== undefined;
  const isCompaction = isCpCx || match[3] !== undefined;
  const isCanceled = isCpCx || match[4] !== undefined;
  const revision = isCpCx
    ? Number(match[5])
    : match[4] !== undefined
      ? Number(match[4])
      : match[3] !== undefined
        ? Number(match[3])
        : match[2]
          ? Number(match[2])
          : 0;
  if (!Number.isSafeInteger(stepIndex) || !Number.isSafeInteger(revision)) {
    return null;
  }
  return { stepIndex, revision, isCompaction, isCanceled };
}

function formatStepSlotFamilyKey(
  stepIndex: number,
  isCompaction: boolean,
  isCanceled = false,
): string {
  if (isCompaction) {
    return `${stepIndex}:${isCanceled ? "cpcx" : "cp"}`;
  }
  return `${stepIndex}:${isCanceled ? "cx" : "st"}`;
}

function formatStepSlotKey(
  stepIndex: number,
  revision: number,
  isCompaction = false,
  isCanceled = false,
): string {
  const rev = Math.max(0, revision);
  if (isCompaction && isCanceled) {
    return `${stepIndex}#cpcx${rev}`;
  }
  if (isCompaction) {
    return `${stepIndex}#cp${rev}`;
  }
  if (isCanceled) {
    return `${stepIndex}#cx${rev}`;
  }
  return rev <= 0 ? String(stepIndex) : `${stepIndex}#r${rev}`;
}

function formatStepRevisionSeed(
  baseSeed: string,
  revision: number,
  isCompaction = false,
  isCanceled = false,
): string {
  const rev = Math.max(0, revision);
  if (isCompaction && isCanceled) {
    return `${baseSeed}#cpcx${rev}`;
  }
  if (isCompaction) {
    return `${baseSeed}#cp${rev}`;
  }
  if (isCanceled) {
    return `${baseSeed}#cx${rev}`;
  }
  return rev <= 0 ? baseSeed : `${baseSeed}#r${rev}`;
}

function compareStepSlotKeysDesc(aKey: string, bKey: string): number {
  const aParsed = parseStepSlotKey(aKey);
  const bParsed = parseStepSlotKey(bKey);
  if (aParsed && bParsed) {
    if (bParsed.stepIndex !== aParsed.stepIndex) {
      return bParsed.stepIndex - aParsed.stepIndex;
    }
    if (aParsed.isCompaction !== bParsed.isCompaction) {
      return aParsed.isCompaction ? 1 : -1;
    }
    if (aParsed.isCanceled !== bParsed.isCanceled) {
      return aParsed.isCanceled ? 1 : -1;
    }
    return bParsed.revision - aParsed.revision;
  }
  if (bParsed) return 1;
  if (aParsed) return -1;
  return bKey.localeCompare(aKey);
}

interface StepSlotSnapshotComparable {
  readonly model?: string;
  readonly isCompaction?: boolean;
  readonly isCanceled?: boolean;
  readonly inTokens: number;
  readonly outTokens: number;
  readonly crTokens: number;
  readonly cwTokens: number;
  readonly createdAtMs?: number;
  readonly hasExplicitTimestamp?: boolean;
  readonly requestId?: string;
  readonly checkpointEpoch?: number;
  readonly occurredMinuteMs: number;
}

function isSameStepStreamingAmendment(
  prior: StepSlotSnapshotComparable,
  step: RawParsedStep,
  intervenedByOtherStep: boolean,
): boolean {
  // 0. Never merge a `CHECKPOINT` compaction call with a `PLANNER_RESPONSE` turn,
  //    never merge a terminal `CANCELED` turn with a distinct `DONE` retry (or another
  //    `CANCELED` attempt) unless they prove identical upstream `requestId` (or identical
  //    `CANCELED` status + exact same explicit timestamp for same-request finalization flush),
  //    and never merge across distinct explicit models on the same `step_index`.
  if (Boolean(prior.isCompaction) !== Boolean(step.isCompaction)) {
    return false;
  }
  if (Boolean(prior.isCanceled) !== Boolean(step.isCanceled)) {
    if (
      !(
        prior.requestId &&
        step.explicitRequestId &&
        prior.requestId === step.explicitRequestId
      )
    ) {
      return false;
    }
  } else if (prior.isCanceled && step.isCanceled) {
    if (prior.requestId && step.explicitRequestId) {
      if (prior.requestId !== step.explicitRequestId) {
        return false;
      }
    } else if (
      intervenedByOtherStep ||
      !step.hasExplicitTimestamp ||
      prior.createdAtMs === undefined ||
      step.createdAtMs !== prior.createdAtMs
    ) {
      return false;
    }
  }
  if (
    prior.model &&
    prior.model !== "unknown" &&
    step.explicitModel &&
    resolveCanonicalPricingPattern(prior.model) !==
      resolveCanonicalPricingPattern(step.explicitModel)
  ) {
    return false;
  }
  // 1. All 4 JSONL token counters must be non-decreasing (never depend on Tier-B thinking tokens!)
  if (
    step.inputTokens < prior.inTokens ||
    step.outputTokens < prior.outTokens ||
    step.cacheReadTokens < prior.crTokens ||
    step.cacheWriteTokens < prior.cwTokens
  ) {
    return false;
  }
  // 2. Any `/compact` (`CHECKPOINT`) barrier strictly separates pre-compact from post-compact turns
  if (step.checkpointEpoch > (prior.checkpointEpoch ?? 0)) {
    return false;
  }
  // 3. Explicit request/turn identity wins cleanly when present on both rows
  if (prior.requestId && step.explicitRequestId) {
    return prior.requestId === step.explicitRequestId;
  }
  // 4. Rows lacking explicit timestamps fall back to `mtimeMs`, which differs between incremental
  //    batches and cold scans. Rely strictly on tip-step continuity instead of `mtimeMs`.
  if (prior.createdAtMs !== undefined && prior.hasExplicitTimestamp === false) {
    return !step.hasExplicitTimestamp && !intervenedByOtherStep;
  }
  if (!step.hasExplicitTimestamp) {
    return prior.createdAtMs === undefined && !intervenedByOtherStep;
  }
  // 5. Explicit timestamps on both rows: exact match, or small streaming flush skew (<=10s) on tip step
  if (prior.createdAtMs !== undefined) {
    if (step.createdAtMs === prior.createdAtMs) {
      return true;
    }
    return (
      !intervenedByOtherStep &&
      step.createdAtMs > prior.createdAtMs &&
      step.createdAtMs - prior.createdAtMs <= STREAMING_AMENDMENT_SKEW_MS
    );
  }
  // 6. Legacy v0.8.7 checkpoint without `createdAtMs`: use minute-level `occurredMinuteMs`
  //    (±1m tolerance on tip step for cross-minute/cross-hour streaming amendments; exact when intervened)
  const stepMinuteMs = Math.floor(step.createdAtMs / 60_000) * 60_000;
  if (!intervenedByOtherStep) {
    return Math.abs(stepMinuteMs - prior.occurredMinuteMs) <= 60_000;
  }
  return stepMinuteMs === prior.occurredMinuteMs;
}

function resolveMatchingSlotForStep<T extends StepSlotSnapshotComparable>(
  latestSlotByStepFamily: ReadonlyMap<string, T>,
  step: RawParsedStep,
  intervenedByOtherStep: boolean,
): {
  readonly familyKey: string;
  readonly latest: T | undefined;
  readonly isAmendment: boolean;
  readonly slotIsCanceled: boolean;
} {
  const stepIsCompaction = Boolean(step.isCompaction);
  const stepIsCanceled = Boolean(step.isCanceled);
  const primaryFamilyKey = formatStepSlotFamilyKey(
    step.stepIndex,
    stepIsCompaction,
    stepIsCanceled,
  );
  const primaryLatest = latestSlotByStepFamily.get(primaryFamilyKey);
  if (
    primaryLatest &&
    isSameStepStreamingAmendment(primaryLatest, step, intervenedByOtherStep)
  ) {
    return {
      familyKey: primaryFamilyKey,
      latest: primaryLatest,
      isAmendment: true,
      slotIsCanceled: stepIsCanceled,
    };
  }
  // If a `DONE` row and a prior `CANCELED` slot (or vice versa) prove the EXACT same explicit
  // requestId on the same `step_index`, amend the existing slot in place instead of double-billing.
  if (step.explicitRequestId) {
    const crossFamilyKey = formatStepSlotFamilyKey(
      step.stepIndex,
      stepIsCompaction,
      !stepIsCanceled,
    );
    const crossLatest = latestSlotByStepFamily.get(crossFamilyKey);
    if (
      crossLatest?.requestId &&
      crossLatest.requestId === step.explicitRequestId &&
      isSameStepStreamingAmendment(crossLatest, step, intervenedByOtherStep)
    ) {
      return {
        familyKey: crossFamilyKey,
        latest: crossLatest,
        isAmendment: true,
        slotIsCanceled: !stepIsCanceled,
      };
    }
  }
  return {
    familyKey: primaryFamilyKey,
    latest: primaryLatest,
    isAmendment: false,
    slotIsCanceled: stepIsCanceled,
  };
}

interface PreParsedJsonlBatch {
  readonly fileLen: number;
  readonly mtimeMs: number;
  readonly fullRescanned: boolean;
  readonly checkpointHeadSha256: string;
  readonly newSafeNewlineOffset: number;
  readonly logicalEof: number;
  readonly inheritedModel: string;
  readonly checkpointEpoch: number;
  readonly parsedStepsInBatch: readonly RawParsedStep[];
  readonly oversizedLinesSkipped: number;
  readonly tailCapped: boolean;
}

function readJsonlBatchBounded(params: {
  readonly resolvedPath: string;
  readonly fileLen: number;
  readonly mtimeMs: number;
  readonly nowMs: number;
  readonly existingCp?: {
    readonly file_len: number;
    readonly logical_eof?: number | null;
    readonly mtime_ms: number;
    readonly head_sha256: string;
    readonly safe_newline_offset: number;
    readonly current_inherited_model: string;
    readonly rewind_barrier_epoch?: number | null;
  };
  readonly maxLineBytes: number;
  readonly maxTailBytes: number;
}): PreParsedJsonlBatch {
  const {
    resolvedPath,
    fileLen,
    mtimeMs,
    nowMs,
    existingCp,
    maxLineBytes,
    maxTailBytes,
  } = params;
  const fd = fs.openSync(
    resolvedPath,
    fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0),
  );
  let headSha256 = "";
  let headBuf = Buffer.alloc(0);
  let fullRescanned = false;
  let readStartOffset = 0;
  let inheritedModel = "unknown";
  let checkpointEpoch = 0;
  let safeOffsetInRead = 0;
  let logicalEof = 0;
  let oversizedLinesSkipped = 0;
  let tailCapped = false;
  const parsedStepsInBatch: RawParsedStep[] = [];

  try {
    const fdStat = fs.fstatSync(fd);
    headBuf = Buffer.allocUnsafe(HEAD_HASH_BYTES);
    let headRead = 0;
    while (headRead < HEAD_HASH_BYTES) {
      const n = fs.readSync(fd, headBuf, headRead, HEAD_HASH_BYTES - headRead, headRead);
      if (n <= 0) break;
      headRead += n;
    }
    headBuf = headBuf.subarray(0, headRead);
    if (headBuf.length > 0) {
      headSha256 = fastSha256Hex(headBuf);
    }

    const prevSafeOffset = existingCp?.safe_newline_offset ?? 0;
    const prevHeadLen = Math.min(HEAD_HASH_BYTES, prevSafeOffset);
    // Probe actual decoded EOF at `prevSafeOffset - 1` so truncation is detected reliably even when
    // Windows DLP filter headers (`+4096`) keep `statSync().size` (and/or `fstatSync().size`) >= `prevSafeOffset`!
    let decodedShorterThanPrevOffset = false;
    if (existingCp !== undefined && prevSafeOffset > 0) {
      if (prevSafeOffset <= HEAD_HASH_BYTES) {
        decodedShorterThanPrevOffset = headBuf.length < prevSafeOffset;
      } else if (fdStat.size >= 0 && fdStat.size < prevSafeOffset && fileLen === fdStat.size) {
        decodedShorterThanPrevOffset = true;
      } else {
        const probeBuf = Buffer.allocUnsafe(1);
        const probeRead = fs.readSync(fd, probeBuf, 0, 1, prevSafeOffset - 1);
        decodedShorterThanPrevOffset = probeRead === 0;
      }
    }

    // Fix `B-39`: compare hash of first `min(4096, prevSafeOffset)` bytes against stored `existingCp.head_sha256`,
    // catching BOTH same-size AND grown `<4KB` in-place rewrites without any tautology!
    const sub4kHeadChanged =
      existingCp !== undefined &&
      prevSafeOffset > 0 &&
      prevSafeOffset < HEAD_HASH_BYTES &&
      headBuf.length >= prevSafeOffset &&
      existingCp.head_sha256 !== "" &&
      fastSha256Hex(headBuf.subarray(0, prevSafeOffset)) !==
        existingCp.head_sha256;

    const truncatedOrRewritten =
      existingCp !== undefined &&
      (fileLen < prevSafeOffset ||
        decodedShorterThanPrevOffset ||
        (prevHeadLen >= HEAD_HASH_BYTES &&
          headSha256 !== existingCp.head_sha256) ||
        sub4kHeadChanged);

    if (truncatedOrRewritten) {
      fullRescanned = true;
      readStartOffset = 0;
      inheritedModel = "unknown";
      checkpointEpoch = 0;
    } else if (existingCp) {
      readStartOffset = prevSafeOffset;
      inheritedModel = existingCp.current_inherited_model || "unknown";
      checkpointEpoch = Math.max(
        0,
        Math.trunc(Number(existingCp.rewind_barrier_epoch ?? 0)) || 0,
      );
    }

    const prevLogicalEof =
      typeof existingCp?.logical_eof === "number" && Number.isFinite(existingCp.logical_eof)
        ? existingCp.logical_eof
        : existingCp?.file_len ?? 0;

    // An unchanged short partial JSON line cannot yield a new event. Never checkpoint past it.
    // (Do not short-circuit if the previous tail exceeded `maxLineBytes` / `maxTailBytes`, so `tailCapped` remains accurate.)
    const unchangedTail =
      !fullRescanned &&
      existingCp !== undefined &&
      existingCp.file_len === fileLen &&
      existingCp.mtime_ms === mtimeMs &&
      readStartOffset <= prevLogicalEof &&
      prevLogicalEof - readStartOffset <= maxLineBytes &&
      prevLogicalEof - readStartOffset <= maxTailBytes;

    const bytesToRead = unchangedTail ? 0 : maxTailBytes;
    if (unchangedTail) {
      logicalEof = prevLogicalEof;
    }

    if (bytesToRead > 0) {
      const chunkBuf = Buffer.allocUnsafe(
        Math.min(JSONL_READ_CHUNK_BYTES, bytesToRead),
      );
      let currentLineChunks: Buffer[] = [];
      let currentLineBytes = 0;
      let currentLineOversized = false;
      let totalRead = 0;

      const processLineBuffer = (lineBuf: Buffer) => {
        const lineText = lineBuf.toString("utf8").trim();
        if (lineText.length === 0) return;

        let parsedRow: Record<string, unknown>;
        try {
          const val = JSON.parse(lineText);
          if (!val || typeof val !== "object" || Array.isArray(val)) {
            return;
          }
          parsedRow = val as Record<string, unknown>;
        } catch {
          // Malformed JSON on a newline-terminated line: advance cursor past bad line so scanner never deadlocks
          return;
        }

        const rowType =
          typeof parsedRow.type === "string" ? parsedRow.type : "";

        if (rowType === "CHECKPOINT") {
          // Pre-barrier separates pre-compact turns from this compaction LLM call
          checkpointEpoch += 1;

          const rawStepIdx = parsedRow.step_index ?? parsedRow.stepIndex;
          const usageNode =
            parsedRow.usage && typeof parsedRow.usage === "object"
              ? (parsedRow.usage as Record<string, unknown>)
              : null;
          const inputTokens = toNonNegInt(
            parsedRow.input_tokens ??
              parsedRow.inputTokens ??
              usageNode?.input_tokens ??
              usageNode?.inputTokens,
          );
          const outputTokens = toNonNegInt(
            parsedRow.output_tokens ??
              parsedRow.outputTokens ??
              usageNode?.output_tokens ??
              usageNode?.outputTokens,
          );
          const cacheReadTokens = toNonNegInt(
            parsedRow.cache_read_tokens ??
              parsedRow.cacheReadTokens ??
              usageNode?.cache_read_tokens ??
              usageNode?.cacheReadTokens,
          );
          const cacheWriteTokens = toNonNegInt(
            parsedRow.cache_write_tokens ??
              parsedRow.cacheWriteTokens ??
              usageNode?.cache_write_tokens ??
              usageNode?.cacheWriteTokens,
          );
          const providerRequestId = extractProviderRequestId(parsedRow);
          const statusEval = isBillableJsonlStepStatus({
            statusRaw: parsedRow.status,
            inputTokens,
            outputTokens,
            cacheReadTokens,
            cacheWriteTokens,
            providerRequestId,
          });
          if (
            statusEval.billable &&
            typeof rawStepIdx === "number" &&
            Number.isInteger(rawStepIdx) &&
            rawStepIdx >= 0 &&
            inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens > 0
          ) {
            const explicitModel =
              typeof parsedRow.model === "string" &&
              parsedRow.model.trim().length > 0 &&
              parsedRow.model.trim().toLowerCase() !== "auto" &&
              parsedRow.model.trim().toLowerCase() !== "unknown"
                ? parsedRow.model.trim()
                : null;
            const rawTs =
              parsedRow.created_at ?? parsedRow.createdAt ?? parsedRow.timestamp;
            const parsedTs = parseTimestampWithPrecision(rawTs, mtimeMs || nowMs);
            const hasExplicitTimestamp = parsedTs.hasExplicit;
            const createdAtMs = parsedTs.ms;
            const rawCompletedTs =
              parsedRow.completed_at ??
              parsedRow.completedAt ??
              parsedRow.finished_at ??
              parsedRow.finishedAt;
            const completedTsMs = parseTimestampMs(rawCompletedTs, -1);
            const explicitRequestId = extractExplicitStepRequestId(parsedRow);
            const fpInfo = computeJsonlStepBaseFingerprint({
              row: parsedRow,
              stepIndex: rawStepIdx,
              modelHint: explicitModel ?? inheritedModel,
              createdAtMs,
              inputTokens,
              outputTokens,
              cacheReadTokens,
              cacheWriteTokens,
            });
            parsedStepsInBatch.push({
              stepIndex: rawStepIdx,
              isCompaction: true,
              ...(statusEval.isCanceled ? { isCanceled: true } : {}),
              explicitModel,
              inheritedModelAtStep: inheritedModel,
              createdAtMs,
              ...(completedTsMs > 0 ? { completedAtMs: completedTsMs } : {}),
              hasExplicitTimestamp,
              ...(parsedTs.secondPrecision
                ? { secondPrecisionTimestamp: true }
                : {}),
              explicitRequestId,
              checkpointEpoch,
              inputTokens,
              outputTokens,
              cacheReadTokens,
              cacheWriteTokens,
              baseDigest: fpInfo.baseDigest,
              fingerprintKind: fpInfo.kind,
            });
          }

          // Post-barrier separates this compaction LLM call from subsequent post-compact turns
          checkpointEpoch += 1;
          return;
        }

        if (rowType === "USER_INPUT") {
          const switched = extractModelSelectionFromUserInput(parsedRow, nowMs);
          if (
            switched &&
            (switched.trusted ||
              !isUntrustedModelDowngrade(inheritedModel, switched.model, nowMs))
          ) {
            inheritedModel = switched.model;
          }
          return;
        }

        if (rowType === "PLANNER_RESPONSE") {
          const rawStepIdx = parsedRow.step_index ?? parsedRow.stepIndex;
          if (
            typeof rawStepIdx !== "number" ||
            !Number.isInteger(rawStepIdx) ||
            rawStepIdx < 0
          ) {
            return;
          }

          const usageNode =
            parsedRow.usage && typeof parsedRow.usage === "object"
              ? (parsedRow.usage as Record<string, unknown>)
              : null;

          const inputTokens = toNonNegInt(
            parsedRow.input_tokens ??
              parsedRow.inputTokens ??
              usageNode?.input_tokens ??
              usageNode?.inputTokens,
          );
          const outputTokens = toNonNegInt(
            parsedRow.output_tokens ??
              parsedRow.outputTokens ??
              usageNode?.output_tokens ??
              usageNode?.outputTokens,
          );
          const cacheReadTokens = toNonNegInt(
            parsedRow.cache_read_tokens ??
              parsedRow.cacheReadTokens ??
              usageNode?.cache_read_tokens ??
              usageNode?.cacheReadTokens,
          );
          const cacheWriteTokens = toNonNegInt(
            parsedRow.cache_write_tokens ??
              parsedRow.cacheWriteTokens ??
              usageNode?.cache_write_tokens ??
              usageNode?.cacheWriteTokens,
          );
          const providerRequestId = extractProviderRequestId(parsedRow);
          // Bill finalized `DONE` steps (`audit/01` M-01) and terminal `CANCELED` steps that
          // carry concrete upstream billing proof (`providerRequestId` + tokens or generated output).
          const statusEval = isBillableJsonlStepStatus({
            statusRaw: parsedRow.status,
            inputTokens,
            outputTokens,
            cacheReadTokens,
            cacheWriteTokens,
            providerRequestId,
          });
          if (!statusEval.billable) {
            return;
          }

          const explicitModel =
            typeof parsedRow.model === "string" &&
            parsedRow.model.trim().length > 0 &&
            parsedRow.model.trim().toLowerCase() !== "auto" &&
            parsedRow.model.trim().toLowerCase() !== "unknown"
              ? parsedRow.model.trim()
              : null;
          if (explicitModel) {
            inheritedModel = explicitModel;
          }

          const rawTs =
            parsedRow.created_at ?? parsedRow.createdAt ?? parsedRow.timestamp;
          const parsedTs = parseTimestampWithPrecision(rawTs, mtimeMs || nowMs);
          const hasExplicitTimestamp = parsedTs.hasExplicit;
          const createdAtMs = parsedTs.ms;
          const rawCompletedTs =
            parsedRow.completed_at ??
            parsedRow.completedAt ??
            parsedRow.finished_at ??
            parsedRow.finishedAt;
          const completedTsMs = parseTimestampMs(rawCompletedTs, -1);
          const explicitRequestId = extractExplicitStepRequestId(parsedRow);

          const fpInfo = computeJsonlStepBaseFingerprint({
            row: parsedRow,
            stepIndex: rawStepIdx,
            modelHint: explicitModel ?? inheritedModel,
            createdAtMs,
            inputTokens,
            outputTokens,
            cacheReadTokens,
            cacheWriteTokens,
          });

          // Preserve every finalized `PLANNER_RESPONSE` in file order so same-step streaming
          // amendments can be distinguished from rewind / retry / `/compact` `step_index` reuse.
          parsedStepsInBatch.push({
            stepIndex: rawStepIdx,
            ...(statusEval.isCanceled ? { isCanceled: true } : {}),
            explicitModel,
            inheritedModelAtStep: inheritedModel,
            createdAtMs,
            ...(completedTsMs > 0 ? { completedAtMs: completedTsMs } : {}),
            hasExplicitTimestamp,
            ...(parsedTs.secondPrecision
              ? { secondPrecisionTimestamp: true }
              : {}),
            explicitRequestId,
            checkpointEpoch,
            inputTokens,
            outputTokens,
            cacheReadTokens,
            cacheWriteTokens,
            baseDigest: fpInfo.baseDigest,
            fingerprintKind: fpInfo.kind,
          });
        }
      };

      let hitDecodedEof = false;
      while (totalRead < bytesToRead) {
        const want = Math.min(chunkBuf.length, bytesToRead - totalRead);
        const n = fs.readSync(
          fd,
          chunkBuf,
          0,
          want,
          readStartOffset + totalRead,
        );
        if (n <= 0) {
          hitDecodedEof = true;
          break;
        }
        let segStart = 0;
        for (let i = 0; i < n; i++) {
          if (chunkBuf[i] !== 0x0a) {
            continue;
          }
          const segLen = i - segStart;
          if (!currentLineOversized) {
            if (currentLineBytes + segLen > maxLineBytes) {
              currentLineOversized = true;
              currentLineChunks = [];
            } else if (segLen > 0) {
              if (currentLineChunks.length === 0) {
                processLineBuffer(chunkBuf.subarray(segStart, i));
              } else {
                currentLineChunks.push(Buffer.from(chunkBuf.subarray(segStart, i)));
                processLineBuffer(Buffer.concat(currentLineChunks));
              }
            } else if (currentLineChunks.length > 0) {
              processLineBuffer(Buffer.concat(currentLineChunks));
            }
          }
          if (currentLineOversized) {
            oversizedLinesSkipped++;
          }
          safeOffsetInRead = totalRead + i + 1;
          currentLineChunks = [];
          currentLineBytes = 0;
          currentLineOversized = false;
          segStart = i + 1;
        }

        if (segStart < n) {
          const remLen = n - segStart;
          if (!currentLineOversized) {
            if (currentLineBytes + remLen > maxLineBytes) {
              currentLineOversized = true;
              currentLineChunks = [];
            } else {
              currentLineChunks.push(Buffer.from(chunkBuf.subarray(segStart, n)));
            }
          }
          currentLineBytes += remLen;
        }
        totalRead += n;
      }

      if (!hitDecodedEof) {
        const eofProbe = Buffer.allocUnsafe(1);
        const more = fs.readSync(fd, eofProbe, 0, 1, readStartOffset + totalRead);
        if (more > 0) {
          tailCapped = true;
          logicalEof = Math.max(fdStat.size, readStartOffset + totalRead + more);
        } else {
          hitDecodedEof = true;
        }
      }
      if (hitDecodedEof) {
        logicalEof = readStartOffset + totalRead;
      }

      if (currentLineOversized && currentLineBytes > 0) {
        // Unterminated line already exceeded `maxLineBytes`: never buffer unbounded tail bytes.
        tailCapped = true;
      }
    }
  } finally {
    fs.closeSync(fd);
  }

  const newSafeNewlineOffset = readStartOffset + safeOffsetInRead;
  // Recompute headSha256 restricted to `min(4096, newSafeNewlineOffset)` so partial unparsed bytes < 4KB never trigger false rewrite rescans!
  const checkpointHeadSha256 =
    newSafeNewlineOffset < HEAD_HASH_BYTES
      ? newSafeNewlineOffset > 0
        ? fastSha256Hex(headBuf.subarray(0, Math.min(headBuf.length, newSafeNewlineOffset)))
        : ""
      : headSha256;

  return {
    fileLen,
    mtimeMs,
    fullRescanned,
    checkpointHeadSha256,
    newSafeNewlineOffset,
    logicalEof,
    inheritedModel,
    checkpointEpoch,
    parsedStepsInBatch,
    oversizedLinesSkipped,
    tailCapped,
  };
}

function resolveImmutableEventIdSeed(params: {
  readonly stateDb: LocalStateDatabase;
  readonly existingSeed?: string;
  readonly sessionId: string;
  readonly pathHash: string;
  readonly surface: ScannedSurface;
  readonly rootId: string;
}): string {
  if (params.existingSeed && params.existingSeed.length > 0) {
    return params.existingSeed;
  }
  const otherCopy = params.stateDb.db
    .prepare(
      "SELECT path_hash FROM scanner_checkpoints WHERE session_id = ? AND path_hash != ? LIMIT 1",
    )
    .get(params.sessionId, params.pathHash) as { path_hash?: string } | undefined;
  if (otherCopy?.path_hash) {
    const scopeTag = params.rootId || params.pathHash.slice(0, 8);
    return `${params.sessionId}#copy:${params.surface}:${scopeTag}`;
  }
  return params.sessionId;
}

export interface ScanTranscriptParams {
  readonly stateDb: LocalStateDatabase;
  readonly transcriptPath: string;
  readonly sessionId?: string;
  readonly rootSessionId?: string;
  readonly rootByConversationId?: ReadonlyMap<string, string>;
  /** Optional sibling `conversations/<session>.db` path for Tier-B lock-free calibration. */
  readonly sessionSqliteDbPath?: string | null;
  readonly sqliteBatchBudget?: SqliteScanBatchBudget;
  /** Current fallback account blind ID (`64-hex`) or `'local_bypass'` if personal account / local-only mode. */
  readonly fallbackAccountOrBypass: string;
  /** Required when queuing encrypted family sync events (`familyId` + `devicePseudonymKey`). */
  readonly familyId?: string | null;
  readonly privacyMode?: PrivacyMode;
  readonly devicePseudonymKey: webcrypto.CryptoKey;
  readonly kE2ee?: webcrypto.CryptoKey | null;
  /** Map of `bucketId -> official windowResetAtMs` so events attach to the active official quota window. */
  readonly windowResetByBucketId?: ReadonlyMap<string, number>;
  /** Optional set of active official bucketIds discovered from LS (enables dual 5h + weekly emission even when weekly is untouched). */
  readonly activeBucketIds?: ReadonlySet<string>;
  /** Force dual 5h + weekly outbound event emission even without `windowResetByBucketId` weekly keys. */
  readonly emitWeeklyBucket?: boolean;
  readonly priceCatalog?: readonly PriceCatalogEntry[];
  readonly fastCheckpointIndex?: ReadonlyMap<string, FastCheckpointEntry>;
  readonly nowMs?: number;
  /** Optional clock skew offset (`serverTimeMs - localTimeMs`) for quota window reset alignment. */
  readonly clockOffsetMs?: number;
  readonly surface?: ScannedSurface;
  readonly rootId?: string;
  readonly maxLineBytes?: number;
  readonly maxTailBytes?: number;
  /** Internal pre-parsed batch passed from `scanBrainDirectoryIncremental` to avoid reading a file twice. */
  readonly preParsedBatch?: PreParsedJsonlBatch;
}

/**
 * Incremental JSONL + Optional Tier-B SQLite Dual-Track Scanner (`docs/03` §3.2):
 * - `O(1)` skip when `file_len` & `mtime_ms` match and no trailing partial line is pending;
 * - Safe `0x0A` (`\n`) boundary holding half-flushed streaming JSON without advancing `safe_newline_offset`;
 * - Bounded streaming line/tail cap (P17) preventing OOM or stalls on giant base64 JSONL lines;
 * - Persistent `current_inherited_model` across incremental offsets;
 * - `step_index` last-row-wins deduplication & net `(new - old)` amendment deltas;
 * - Canonical `stepFingerprint` + cross-surface fork & same-origin cross-endpoint copy deduplication;
 * - Automatic full single-file rescan + delta reconciliation on file truncation/rewrite (`file_len < safe_newline_offset` or 4KB `head_sha256` change);
 * - Zero outbound queuing for `'local_bypass'` / `'personal_bypass'` / `identity_gaps` intervals!
 */
export async function scanTranscriptIncremental(
  params: ScanTranscriptParams,
): Promise<SingleFileScanSummary> {
  return scanTranscriptIncrementalAttempt(params, 3);
}

async function scanTranscriptIncrementalAttempt(
  params: ScanTranscriptParams,
  retries: number,
): Promise<SingleFileScanSummary> {
  const resolvedPath = path.resolve(params.transcriptPath);
  const surface =
    params.surface ?? inferScannedSurfaceFromSourceAndPath(null, resolvedPath);
  const rootId = params.rootId ?? "";
  const nowMs = Math.trunc(params.nowMs ?? Date.now());

  if (!fs.existsSync(resolvedPath)) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: 0,
      inheritedModel: "unknown",
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens: null,
      activeCacheHitRatio: 1,
      scanCompleted: true,
      usageThroughAtMs: nowMs,
      scannedSurfaces: [surface],
      newScannedStepsCount: 0,
      newScannedCostMicroUsd: 0,
      deduplicatedStepsCount: 0,
      oversizedLinesSkipped: 0,
      newScannedStepsByBucket: {},
    };
  }

  const stat = fs.statSync(resolvedPath);
  const fileLen = stat.size;
  const mtimeMs = Math.trunc(stat.mtimeMs);
  const pHash = canonicalPathHash(resolvedPath);

  // Fast O(1) pre-indexed skip (preserves cached context tokens / model instead of clobbering with misleading 0!)
  const fastCp = params.fastCheckpointIndex?.get(pHash);
  if (
    fastCp &&
    fastCp.fileLen === fileLen &&
    fastCp.safeNewlineOffset === (fastCp.logicalEof ?? fastCp.fileLen) &&
    fastCp.mtimeMs === mtimeMs
  ) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: fastCp.safeNewlineOffset,
      inheritedModel: fastCp.inheritedModel ?? "unknown",
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens:
        typeof fastCp.lastContextTokens === "number" &&
        fastCp.lastContextTokens > 0
          ? fastCp.lastContextTokens
          : null,
      activeCacheHitRatio: fastCp.lastCacheHitRatio ?? 1,
      scanCompleted: true,
      usageThroughAtMs: nowMs,
      scannedSurfaces: [surface],
      newScannedStepsCount: 0,
      newScannedCostMicroUsd: 0,
      deduplicatedStepsCount: 0,
      oversizedLinesSkipped: 0,
      newScannedStepsByBucket: {},
    };
  }

  const readCheckpoint = () => params.stateDb.db
    .prepare(
      `SELECT file_len, logical_eof, mtime_ms, head_sha256, safe_newline_offset, current_inherited_model,
              step_digests_json, compaction_tokens_recorded, last_context_tokens, last_cache_hit_ratio,
              event_id_seed, step_repeat_counts_json, rewind_barrier_epoch, last_step_index
       FROM scanner_checkpoints WHERE path_hash = ?`,
    )
    .get(pHash) as
    | {
        file_len: number;
        logical_eof?: number | null;
        mtime_ms: number;
        head_sha256: string;
        safe_newline_offset: number;
        current_inherited_model: string;
        step_digests_json: string;
        compaction_tokens_recorded?: number;
        last_context_tokens?: number | null;
        last_cache_hit_ratio?: number;
        event_id_seed?: string;
        step_repeat_counts_json?: string;
        rewind_barrier_epoch?: number | null;
        last_step_index?: number | null;
      }
    | undefined;

  const existingCp = readCheckpoint();

  if (
    existingCp &&
    existingCp.file_len === fileLen &&
    existingCp.safe_newline_offset ===
      (typeof existingCp.logical_eof === "number" && Number.isFinite(existingCp.logical_eof)
        ? existingCp.logical_eof
        : existingCp.file_len) &&
    existingCp.mtime_ms === mtimeMs
  ) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: existingCp.safe_newline_offset,
      inheritedModel: existingCp.current_inherited_model,
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens:
        typeof existingCp.last_context_tokens === "number" &&
        existingCp.last_context_tokens > 0
          ? existingCp.last_context_tokens
          : null,
      activeCacheHitRatio:
        typeof existingCp.last_cache_hit_ratio === "number"
          ? existingCp.last_cache_hit_ratio
          : 1,
      scanCompleted: true,
      usageThroughAtMs: nowMs,
      scannedSurfaces: [surface],
      newScannedStepsCount: 0,
      newScannedCostMicroUsd: 0,
      deduplicatedStepsCount: 0,
      oversizedLinesSkipped: 0,
      newScannedStepsByBucket: {},
    };
  }

  const sessionId =
    params.sessionId ?? inferSessionIdFromTranscriptPath(resolvedPath);
  const rootSessionId =
    params.rootSessionId ??
    params.rootByConversationId?.get(sessionId) ??
    sessionId;

  const oldStepDigests: Record<string, StepDigestSnapshot> = existingCp
    ? (JSON.parse(existingCp.step_digests_json) as Record<
        string,
        StepDigestSnapshot
      >)
    : {};

  const maxLineBytes = Math.max(
    1024,
    Math.trunc(params.maxLineBytes ?? MAX_JSONL_LINE_BYTES),
  );
  const maxTailBytes = Math.max(
    maxLineBytes,
    Math.trunc(params.maxTailBytes ?? MAX_JSONL_TAIL_BYTES),
  );

  const batch =
    params.preParsedBatch &&
    params.preParsedBatch.fileLen === fileLen &&
    params.preParsedBatch.mtimeMs === mtimeMs
      ? params.preParsedBatch
      : readJsonlBatchBounded({
          resolvedPath,
          fileLen,
          mtimeMs,
          nowMs,
          existingCp,
          maxLineBytes,
          maxTailBytes,
        });

  const {
    fullRescanned,
    checkpointHeadSha256,
    newSafeNewlineOffset,
    logicalEof,
    inheritedModel,
    checkpointEpoch: nextCheckpointEpoch,
    parsedStepsInBatch,
    oversizedLinesSkipped,
    tailCapped,
  } = batch;

  // Optional Tier-B lock-free SQLite calibration (runs only when steps changed or fullRescanned)
  const sqliteCal =
    (parsedStepsInBatch.length > 0 || fullRescanned) && params.sessionSqliteDbPath
      ? calibrateSessionFromSqlite(
          params.sessionSqliteDbPath,
          params.sqliteBatchBudget,
        )
      : null;

  const rootSessionKey = await computePseudonymousSessionKey(
    params.devicePseudonymKey,
    rootSessionId,
  );
  const eventIdSessionSeed = resolveImmutableEventIdSeed({
    stateDb: params.stateDb,
    existingSeed: existingCp?.event_id_seed,
    sessionId,
    pathHash: pHash,
    surface,
    rootId,
  });

  const nextStepDigests: Record<string, StepDigestSnapshot> = fullRescanned
    ? {}
    : { ...oldStepDigests };

  // Seed per-session digest repeat counters from prior checkpoint so incremental tail scans
  // produce the exact same `:0, :1, ...` ordinals as a cold full scan!
  const repeatCounts = new Map<string, number>();
  if (!fullRescanned) {
    let parsedRepeatCounts: Record<string, number> | null = null;
    if (existingCp?.step_repeat_counts_json) {
      try {
        const raw = JSON.parse(existingCp.step_repeat_counts_json) as Record<
          string,
          unknown
        >;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) {
          parsedRepeatCounts = {};
          for (const [k, v] of Object.entries(raw)) {
            if (typeof v === "number" && Number.isInteger(v) && v > 0) {
              parsedRepeatCounts[k] = v;
            }
          }
        }
      } catch {
        parsedRepeatCounts = null;
      }
    }
    if (parsedRepeatCounts && Object.keys(parsedRepeatCounts).length > 0) {
      for (const [k, v] of Object.entries(parsedRepeatCounts)) {
        repeatCounts.set(k, v);
      }
    } else {
      for (const dig of Object.values(oldStepDigests)) {
        const base =
          dig.stepBlobDigest ??
          (dig.stepFingerprint ? dig.stepFingerprint.split(":")[0] : undefined);
        if (base) {
          repeatCounts.set(base, (repeatCounts.get(base) ?? 0) + 1);
        }
      }
    }
  }

  let bypassDroppedSteps = 0;
  let deduplicatedStepsCount = 0;
  let upsertedQueueEvents = 0;
  let newScannedStepsCount = 0;
  let newScannedCostMicroUsd = 0;
  const newScannedStepsByBucket: Record<
    string,
    { stepsCount: number; costMicroUsd: number }
  > = {};
  let activeContextTokens: number | null =
    !fullRescanned &&
    typeof existingCp?.last_context_tokens === "number" &&
    existingCp.last_context_tokens > 0
      ? existingCp.last_context_tokens
      : null;
  let activeCacheHitRatio =
    !fullRescanned && typeof existingCp?.last_cache_hit_ratio === "number"
      ? existingCp.last_cache_hit_ratio
      : 1;

  const pendingQueueUpserts: Array<{
    event: OutboundUsageEvent;
    payloadJson: string;
  }> = [];
  const rollupDeltas: Array<{
    hourKeyMs: number;
    accountBlindId: string;
    rootSessionKey: string;
    bucketId: string;
    modelNormalized: string;
    dSteps: number;
    dIn: number;
    dOut: number;
    dCr: number;
    dCw: number;
    dThinking: number;
    dCompaction: number;
    dTotal: number;
    dCost: number;
    dProv: number;
  }> = [];
  const deletedQueueEventIds: string[] = [];
  const releasedOwnedFingerprints: string[] = [];
  const releasedOwnedStepIndices: number[] = [];
  const claimedFingerprints: Array<{
    storageKey: string;
    stepIdx: number;
    kind: StepFingerprintKind;
    accountBlindId: string;
    createdAtMs: number;
  }> = [];

  const checkSyncedStmt = params.stateDb.db.prepare(
    "SELECT synced_hash FROM outbound_events_queue WHERE event_id = ?",
  );
  const selectOwnerStmt = params.stateDb.db.prepare(
    "SELECT owner_path_hash, owner_session_id, owner_step_index FROM step_fingerprint_owners WHERE fingerprint = ?",
  );

  // Track compaction token delta (`B-39`) to attach to the session's rollup row
  const prevCompactionRecorded = Number(
    existingCp?.compaction_tokens_recorded ?? 0,
  );
  const currCompactionTotal = sqliteCal?.compactionTokensTotal ?? prevCompactionRecorded;
  let remainingCompactionDelta = Math.max(
    0,
    currCompactionTotal - prevCompactionRecorded,
  );

  // Resolve slots in exact JSONL appearance order:
  // - Monotonic same-step streaming amendments update the latest slot in place.
  // - Rewind / retry / `/compact` `step_index` reuse keeps prior slots untouched and allocates `${stepIdx}#r${rev}`.
  interface ActiveSlotTracker extends StepSlotSnapshotComparable {
    readonly source: "persisted" | "batch";
    readonly batchTurnIndex: number;
    readonly slotKey: string;
    readonly revision: number;
    readonly persistedOldDig?: StepDigestSnapshot;
    readonly persistedBlobDigest?: string;
  }

  interface ResolvedBatchTurn {
    readonly slotKey: string;
    readonly revision: number;
    readonly slotIsCanceled: boolean;
    step: RawParsedStep;
    resolvedAccount: AccountAttributionTarget;
    readonly persistedOldDig?: StepDigestSnapshot;
    readonly isPersistedAmendment: boolean;
  }

  const latestSlotByStepFamily = new Map<string, ActiveSlotTracker>();
  const latestOverallSlotKeyByStep = new Map<number, string>();
  const knownSlotKeysByStep = new Map<number, Set<string>>();
  const priorBlobDigestsByStep = new Map<number, Set<string>>();
  const priorMaxCreatedAtByStep = new Map<number, number>();
  let lastStepIndex: number | null = null;
  const registerKnownSlotKey = (stepIndex: number, slotKey: string) => {
    let set = knownSlotKeysByStep.get(stepIndex);
    if (!set) {
      set = new Set<string>();
      knownSlotKeysByStep.set(stepIndex, set);
    }
    set.add(slotKey);
  };
  if (!fullRescanned) {
    let inferredMaxStepIdx = -1;
    for (const [slotKey, dig] of Object.entries(oldStepDigests)) {
      const parsed = parseStepSlotKey(slotKey);
      if (!parsed) continue;
      registerKnownSlotKey(parsed.stepIndex, slotKey);
      if (parsed.stepIndex > inferredMaxStepIdx) {
        inferredMaxStepIdx = parsed.stepIndex;
      }
      const digTs =
        typeof dig.createdAtMs === "number" && Number.isFinite(dig.createdAtMs) && dig.createdAtMs > 0
          ? dig.createdAtMs
          : dig.occurredMinuteMs;
      if (digTs > (priorMaxCreatedAtByStep.get(parsed.stepIndex) ?? 0)) {
        priorMaxCreatedAtByStep.set(parsed.stepIndex, digTs);
      }
      if (dig.stepFingerprintKind === "blob" && dig.stepBlobDigest) {
        let blobSet = priorBlobDigestsByStep.get(parsed.stepIndex);
        if (!blobSet) {
          blobSet = new Set<string>();
          priorBlobDigestsByStep.set(parsed.stepIndex, blobSet);
        }
        blobSet.add(dig.stepBlobDigest);
      }
      const prevOverall = latestOverallSlotKeyByStep.get(parsed.stepIndex);
      if (!prevOverall || compareStepSlotKeysDesc(slotKey, prevOverall) < 0) {
        latestOverallSlotKeyByStep.set(parsed.stepIndex, slotKey);
      }
      const familyKey = formatStepSlotFamilyKey(
        parsed.stepIndex,
        parsed.isCompaction,
        parsed.isCanceled,
      );
      const prevLatest = latestSlotByStepFamily.get(familyKey);
      if (!prevLatest || parsed.revision > prevLatest.revision) {
        latestSlotByStepFamily.set(familyKey, {
          source: "persisted",
          batchTurnIndex: -1,
          slotKey,
          revision: parsed.revision,
          model: dig.model,
          isCompaction: parsed.isCompaction || dig.isCompaction === 1,
          isCanceled: dig.isCanceled === 1,
          inTokens: dig.inTokens,
          outTokens: dig.outTokens,
          crTokens: dig.crTokens,
          cwTokens: dig.cwTokens,
          createdAtMs: dig.createdAtMs,
          hasExplicitTimestamp: dig.hasExplicitTimestamp,
          requestId: dig.requestId,
          checkpointEpoch: dig.checkpointEpoch,
          occurredMinuteMs: dig.occurredMinuteMs,
          persistedOldDig: dig,
          persistedBlobDigest:
            dig.stepFingerprintKind === "blob" ? dig.stepBlobDigest : undefined,
        });
      }
    }
    if (
      typeof existingCp?.last_step_index === "number" &&
      Number.isInteger(existingCp.last_step_index)
    ) {
      lastStepIndex = existingCp.last_step_index;
    } else if (inferredMaxStepIdx >= 0) {
      lastStepIndex = inferredMaxStepIdx;
    }
  }

  const lastBatchIdxByStep = new Map<number, number>();
  for (let i = 0; i < parsedStepsInBatch.length; i++) {
    lastBatchIdxByStep.set(parsedStepsInBatch[i]!.stepIndex, i);
  }

  const resolvedBatchTurns: ResolvedBatchTurn[] = [];
  const latestBypassedByStep = new Map<string, RawParsedStep>();

  for (let batchPos = 0; batchPos < parsedStepsInBatch.length; batchPos++) {
    const rawStep = parsedStepsInBatch[batchPos]!;
    const promptWindow = rawStep.inputTokens + rawStep.cacheReadTokens;
    if (promptWindow > 0) {
      activeContextTokens = promptWindow;
      activeCacheHitRatio = rawStep.cacheReadTokens / promptWindow;
    }

    const intervenedByOtherStep =
      lastStepIndex !== null && lastStepIndex !== rawStep.stepIndex;
    lastStepIndex = rawStep.stepIndex;

    const stepIsCompaction = Boolean(rawStep.isCompaction);
    const stepIsCanceled = Boolean(rawStep.isCanceled);
    const bypassFamilyKey = formatStepSlotFamilyKey(
      rawStep.stepIndex,
      stepIsCompaction,
      stepIsCanceled,
    );

    const sqliteStepTypeForAttr = sqliteCal?.stepTypes?.get(rawStep.stepIndex);
    const sqliteTypeMatchesForAttr =
      Boolean(sqliteCal) &&
      (stepIsCompaction
        ? sqliteStepTypeForAttr === 23
        : sqliteStepTypeForAttr !== 23);

    let attributionCreatedAtMs = rawStep.createdAtMs;
    let attributionSecondPrecision = Boolean(rawStep.secondPrecisionTimestamp);
    let attributionStrictCompletedAtMs: number | null =
      rawStep.completedAtMs ?? null;

    if (sqliteTypeMatchesForAttr) {
      const dbCreatedMs = sqliteCal?.stepCreatedAtMs?.get(rawStep.stepIndex);
      if (
        typeof dbCreatedMs === "number" &&
        Number.isFinite(dbCreatedMs) &&
        rawStep.secondPrecisionTimestamp &&
        dbCreatedMs >= rawStep.createdAtMs &&
        dbCreatedMs < rawStep.createdAtMs + 1_000
      ) {
        attributionCreatedAtMs = dbCreatedMs;
        attributionSecondPrecision = false;
      }

      const dbStrictCompletedMs = sqliteCal?.stepStrictCompletedAtMs?.get(
        rawStep.stepIndex,
      );
      if (
        typeof dbStrictCompletedMs === "number" &&
        Number.isFinite(dbStrictCompletedMs) &&
        dbStrictCompletedMs >= attributionCreatedAtMs &&
        dbStrictCompletedMs - attributionCreatedAtMs <= 30 * 60_000
      ) {
        const dbCreatedMatchesStep =
          typeof dbCreatedMs === "number" && Number.isFinite(dbCreatedMs)
            ? rawStep.secondPrecisionTimestamp
              ? dbCreatedMs >= rawStep.createdAtMs &&
                dbCreatedMs < rawStep.createdAtMs + 1_000
              : Math.abs(dbCreatedMs - rawStep.createdAtMs) <= 2_000
            : !priorMaxCreatedAtByStep.has(rawStep.stepIndex) &&
              lastBatchIdxByStep.get(rawStep.stepIndex) === batchPos;
        if (dbCreatedMatchesStep) {
          attributionStrictCompletedAtMs = dbStrictCompletedMs;
        }
      }
    }

    const resolvedAccount = params.stateDb.resolveAccountAtTimestamp(
      attributionCreatedAtMs,
      params.fallbackAccountOrBypass,
      {
        secondPrecisionTimestamp: attributionSecondPrecision,
        strictCompletedAtMs: attributionStrictCompletedAtMs,
      },
    );
    if (isPersonalBypassAttribution(resolvedAccount)) {
      const prevBypassed = latestBypassedByStep.get(bypassFamilyKey);
      const isSameBypassedStream =
        prevBypassed !== undefined &&
        Boolean(rawStep.isCanceled) === Boolean(prevBypassed.isCanceled) &&
        rawStep.checkpointEpoch === prevBypassed.checkpointEpoch &&
        rawStep.inputTokens >= prevBypassed.inputTokens &&
        rawStep.outputTokens >= prevBypassed.outputTokens &&
        rawStep.cacheReadTokens >= prevBypassed.cacheReadTokens &&
        rawStep.cacheWriteTokens >= prevBypassed.cacheWriteTokens &&
        (prevBypassed.explicitRequestId && rawStep.explicitRequestId
          ? prevBypassed.explicitRequestId === rawStep.explicitRequestId
          : !rawStep.hasExplicitTimestamp && !prevBypassed.hasExplicitTimestamp
            ? !intervenedByOtherStep
            : rawStep.createdAtMs === prevBypassed.createdAtMs ||
              (!rawStep.isCanceled &&
                !intervenedByOtherStep &&
                rawStep.createdAtMs > prevBypassed.createdAtMs &&
                rawStep.createdAtMs - prevBypassed.createdAtMs <=
                  STREAMING_AMENDMENT_SKEW_MS));
      latestBypassedByStep.set(bypassFamilyKey, rawStep);
      if (!isSameBypassedStream) {
        bypassDroppedSteps++;
      }
      continue;
    }

    const stepIdx = rawStep.stepIndex;
    const stepOccurredMinuteMs = Math.floor(rawStep.createdAtMs / 60_000) * 60_000;
    const matchedSlot = resolveMatchingSlotForStep(
      latestSlotByStepFamily,
      rawStep,
      intervenedByOtherStep,
    );
    const { familyKey, latest, isAmendment, slotIsCanceled } = matchedSlot;

    if (isAmendment && latest) {
      latestOverallSlotKeyByStep.set(stepIdx, latest.slotKey);
      registerKnownSlotKey(stepIdx, latest.slotKey);
      if (latest.source === "batch") {
        const targetTurn = resolvedBatchTurns[latest.batchTurnIndex]!;
        targetTurn.step = rawStep;
        targetTurn.resolvedAccount = resolvedAccount;
        latestSlotByStepFamily.set(familyKey, {
          ...latest,
          model: rawStep.explicitModel ?? latest.model,
          isCompaction: stepIsCompaction,
          isCanceled: stepIsCanceled,
          inTokens: rawStep.inputTokens,
          outTokens: rawStep.outputTokens,
          crTokens: rawStep.cacheReadTokens,
          cwTokens: rawStep.cacheWriteTokens,
          createdAtMs: rawStep.createdAtMs,
          hasExplicitTimestamp: rawStep.hasExplicitTimestamp,
          requestId: rawStep.explicitRequestId ?? latest.requestId,
          checkpointEpoch: rawStep.checkpointEpoch,
          occurredMinuteMs: stepOccurredMinuteMs,
        });
      } else {
        const turnIdx = resolvedBatchTurns.length;
        resolvedBatchTurns.push({
          slotKey: latest.slotKey,
          revision: latest.revision,
          slotIsCanceled,
          step: rawStep,
          resolvedAccount,
          persistedOldDig: latest.persistedOldDig,
          isPersistedAmendment: true,
        });
        latestSlotByStepFamily.set(familyKey, {
          source: "batch",
          batchTurnIndex: turnIdx,
          slotKey: latest.slotKey,
          revision: latest.revision,
          model: rawStep.explicitModel ?? latest.model,
          isCompaction: stepIsCompaction,
          isCanceled: stepIsCanceled,
          inTokens: rawStep.inputTokens,
          outTokens: rawStep.outputTokens,
          crTokens: rawStep.cacheReadTokens,
          cwTokens: rawStep.cacheWriteTokens,
          createdAtMs: rawStep.createdAtMs,
          hasExplicitTimestamp: rawStep.hasExplicitTimestamp,
          requestId: rawStep.explicitRequestId ?? latest.requestId,
          checkpointEpoch: rawStep.checkpointEpoch,
          occurredMinuteMs: stepOccurredMinuteMs,
          persistedOldDig: latest.persistedOldDig,
          persistedBlobDigest: latest.persistedBlobDigest,
        });
      }
    } else {
      const nextRevision = latest ? latest.revision + 1 : 0;
      const slotKey = formatStepSlotKey(
        stepIdx,
        nextRevision,
        stepIsCompaction,
        slotIsCanceled,
      );
      const persistedOldDig = fullRescanned ? oldStepDigests[slotKey] : undefined;
      const turnIdx = resolvedBatchTurns.length;
      resolvedBatchTurns.push({
        slotKey,
        revision: nextRevision,
        slotIsCanceled,
        step: rawStep,
        resolvedAccount,
        persistedOldDig,
        isPersistedAmendment: false,
      });
      latestOverallSlotKeyByStep.set(stepIdx, slotKey);
      registerKnownSlotKey(stepIdx, slotKey);
      latestSlotByStepFamily.set(familyKey, {
        source: "batch",
        batchTurnIndex: turnIdx,
        slotKey,
        revision: nextRevision,
        model:
          rawStep.explicitModel ??
          (rawStep.inheritedModelAtStep !== "unknown"
            ? rawStep.inheritedModelAtStep
            : undefined),
        isCompaction: stepIsCompaction,
        isCanceled: stepIsCanceled,
        inTokens: rawStep.inputTokens,
        outTokens: rawStep.outputTokens,
        crTokens: rawStep.cacheReadTokens,
        cwTokens: rawStep.cacheWriteTokens,
        createdAtMs: rawStep.createdAtMs,
        hasExplicitTimestamp: rawStep.hasExplicitTimestamp,
        requestId: rawStep.explicitRequestId,
        checkpointEpoch: rawStep.checkpointEpoch,
        occurredMinuteMs: stepOccurredMinuteMs,
        persistedOldDig,
      });
    }
  }

  // Lazily extract full SQLite step details ONLY when a rewound/multi-slot `#rN`/`#cpN`/`#cxN` step is eligible for
  // Tier-B calibration so we can reject stale `.db` rows even when revision 0 used `"strong"`/`"coarse"`.
  let sqliteExtractedByStepIdx: Map<number, ExtractedConversationDbStep> | null =
    null;
  const hasRewoundSqliteCandidate = Boolean(
    sqliteCal &&
      params.sessionSqliteDbPath &&
      resolvedBatchTurns.some(
        (t) =>
          (t.revision > 0 || (knownSlotKeysByStep.get(t.step.stepIndex)?.size ?? 0) > 1) &&
          latestOverallSlotKeyByStep.get(t.step.stepIndex) === t.slotKey,
      ),
  );
  if (hasRewoundSqliteCandidate && params.sessionSqliteDbPath) {
    const ext = extractStepsFromConversationSqlite(
      params.sessionSqliteDbPath,
      params.sqliteBatchBudget,
    );
    if (ext.ok) {
      sqliteExtractedByStepIdx = new Map();
      for (const s of ext.steps) {
        sqliteExtractedByStepIdx.set(s.stepIndex, s);
      }
    }
  }

  const usedOrdinalsByBase = new Map<string, Set<number>>();
  const registerUsedFingerprint = (fp: string | undefined) => {
    if (!fp) return;
    const sep = fp.lastIndexOf(":");
    if (sep <= 0) return;
    const base = fp.slice(0, sep);
    const ord = Number(fp.slice(sep + 1));
    if (!Number.isInteger(ord) || ord < 0) return;
    let set = usedOrdinalsByBase.get(base);
    if (!set) {
      set = new Set<number>();
      usedOrdinalsByBase.set(base, set);
    }
    set.add(ord);
  };
  if (!fullRescanned) {
    for (const dig of Object.values(oldStepDigests)) {
      registerUsedFingerprint(dig.stepFingerprint);
    }
  }

  for (const turn of resolvedBatchTurns) {
    const { slotKey, revision, slotIsCanceled, step, resolvedAccount } = turn;
    const stepIdx = step.stepIndex;
    const oldDig = turn.persistedOldDig;

    // `conversations/<sid>.db` reflects only the active branch for `stepIdx`.
    // Never attach active-branch Tier-B SQLite metadata to superseded pre-rewind slots,
    // never cross-contaminate `step_type = 23` (CHECKPOINT) vs `step_type = 15` (PLANNER_RESPONSE),
    // and never reuse a stale pre-rewind SQLite row on a newly rewound/retried `#rN`/`#cpN`/`#cxN` slot.
    const stepIsCompaction = Boolean(step.isCompaction);
    const isMultiSlotForStep =
      revision > 0 || (knownSlotKeysByStep.get(stepIdx)?.size ?? 0) > 1;
    const maxRevForStepFamily =
      latestSlotByStepFamily.get(
        formatStepSlotFamilyKey(stepIdx, stepIsCompaction, slotIsCanceled),
      )?.revision ?? 0;
    const isLatestOverallSlotForStep =
      latestOverallSlotKeyByStep.get(stepIdx) === slotKey;
    const sqliteStepType = sqliteCal?.stepTypes?.get(stepIdx);
    const sqliteTypeMismatch =
      (stepIsCompaction && sqliteStepType === 15) ||
      (!stepIsCompaction && sqliteStepType === 23);
    const rawSqliteFp = sqliteCal?.stepFingerprints?.get(stepIdx);
    const rawSqliteBlobDigest =
      sqliteCal?.stepBlobDigests?.get(stepIdx) ??
      (rawSqliteFp ? rawSqliteFp.split(":")[0] : undefined);
    const ownPersistedBlob =
      turn.isPersistedAmendment && oldDig?.stepFingerprintKind === "blob"
        ? oldDig.stepBlobDigest
        : undefined;
    const sqliteBlobStolenFromPriorSlot = Boolean(
      isMultiSlotForStep &&
        rawSqliteBlobDigest &&
        priorBlobDigestsByStep.get(stepIdx)?.has(rawSqliteBlobDigest) &&
        rawSqliteBlobDigest !== ownPersistedBlob,
    );
    let sqliteStaleForRewoundSlot = false;
    if (
      isMultiSlotForStep &&
      isLatestOverallSlotForStep &&
      !sqliteTypeMismatch &&
      !sqliteBlobStolenFromPriorSlot &&
      sqliteExtractedByStepIdx
    ) {
      const dbStep = sqliteExtractedByStepIdx.get(stepIdx);
      const priorMaxTs = priorMaxCreatedAtByStep.get(stepIdx) ?? 0;
      if (dbStep) {
        const inputMismatch =
          dbStep.inputTokens > 0 &&
          step.inputTokens > 0 &&
          dbStep.inputTokens !== step.inputTokens;
        const cacheMismatch =
          dbStep.cacheReadTokens > 0 &&
          step.cacheReadTokens > 0 &&
          dbStep.cacheReadTokens !== step.cacheReadTokens;
        const tsFarMismatch =
          step.hasExplicitTimestamp &&
          dbStep.createdAtMs > 0 &&
          Math.abs(dbStep.createdAtMs - step.createdAtMs) > 120_000;
        const tsStuckAtPrior =
          step.hasExplicitTimestamp &&
          priorMaxTs > 0 &&
          dbStep.createdAtMs > 0 &&
          dbStep.createdAtMs <= priorMaxTs &&
          step.createdAtMs > priorMaxTs;
        if (inputMismatch || cacheMismatch || tsFarMismatch || tsStuckAtPrior) {
          sqliteStaleForRewoundSlot = true;
        }
      }
    }
    const canUseSqliteCalForSlot =
      Boolean(sqliteCal) &&
      isLatestOverallSlotForStep &&
      !sqliteTypeMismatch &&
      !sqliteBlobStolenFromPriorSlot &&
      !sqliteStaleForRewoundSlot;

    // Resolve canonical stepFingerprint (preferring calibrated SQLite raw metadata blob digest when eligible)
    const sqliteFp = canUseSqliteCalForSlot ? rawSqliteFp : undefined;
    const candidateKind: StepFingerprintKind = sqliteFp
      ? "blob"
      : step.fingerprintKind;
    const candidateBlobDigest = sqliteFp
      ? (rawSqliteBlobDigest ?? step.baseDigest)
      : step.baseDigest;
    const preserveOwnPersistedFingerprint = Boolean(
      !fullRescanned &&
        turn.isPersistedAmendment &&
        oldDig?.stepFingerprint &&
        oldDig.stepFingerprintKind === candidateKind &&
        oldDig.stepBlobDigest === candidateBlobDigest,
    );

    let stepBlobDigest: string;
    let stepFingerprint: string;
    let stepFingerprintKind: StepFingerprintKind;
    if (preserveOwnPersistedFingerprint && oldDig?.stepFingerprint) {
      // Fix A-3: Keep exact persisted ordinal intact on in-place amendment so amending an earlier
      // duplicate-blob step (`D:0`) never jumps to `D:1` and collides with another step!
      stepBlobDigest = oldDig.stepBlobDigest ?? candidateBlobDigest;
      stepFingerprint = oldDig.stepFingerprint;
      stepFingerprintKind = candidateKind;
    } else {
      if (!fullRescanned && turn.isPersistedAmendment && oldDig?.stepFingerprint) {
        const oldSep = oldDig.stepFingerprint.lastIndexOf(":");
        const oldBase =
          oldDig.stepBlobDigest ??
          (oldSep > 0 ? oldDig.stepFingerprint.slice(0, oldSep) : undefined);
        const oldOrd =
          oldSep > 0 ? Number(oldDig.stepFingerprint.slice(oldSep + 1)) : -1;
        if (oldBase && Number.isInteger(oldOrd) && oldOrd >= 0) {
          usedOrdinalsByBase.get(oldBase)?.delete(oldOrd);
          const cur = repeatCounts.get(oldBase) ?? 0;
          if (cur > 0 && oldOrd === cur - 1) {
            if (cur <= 1) repeatCounts.delete(oldBase);
            else repeatCounts.set(oldBase, cur - 1);
          }
        }
      }
      stepBlobDigest = candidateBlobDigest;
      stepFingerprintKind = candidateKind;
      const countSoFar = repeatCounts.get(stepBlobDigest) ?? 0;
      const sqliteOrd = sqliteFp ? Number(sqliteFp.split(":")[1] ?? 0) : -1;
      let ordinal =
        sqliteFp && Number.isInteger(sqliteOrd) && sqliteOrd >= countSoFar
          ? sqliteOrd
          : countSoFar;
      const usedSet = usedOrdinalsByBase.get(stepBlobDigest);
      while (usedSet?.has(ordinal)) {
        ordinal += 1;
      }
      repeatCounts.set(stepBlobDigest, Math.max(countSoFar, ordinal + 1));
      stepFingerprint = formatStepFingerprint(stepBlobDigest, ordinal);
      registerUsedFingerprint(stepFingerprint);
    }
    if (stepFingerprintKind === "blob") {
      let blobSet = priorBlobDigestsByStep.get(stepIdx);
      if (!blobSet) {
        blobSet = new Set<string>();
        priorBlobDigestsByStep.set(stepIdx, blobSet);
      }
      blobSet.add(stepBlobDigest);
    }
    if (step.createdAtMs > (priorMaxCreatedAtByStep.get(stepIdx) ?? 0)) {
      priorMaxCreatedAtByStep.set(stepIdx, step.createdAtMs);
    }
    const storageKey = buildStepFingerprintStorageKey(
      stepFingerprintKind,
      sessionId,
      stepFingerprint,
    );

    // Cross-surface fork + verified same-origin cross-endpoint copy dedup check
    const existingOwner = selectOwnerStmt.get(storageKey) as
      | {
          owner_path_hash: string;
          owner_session_id: string;
          owner_step_index: number;
        }
      | undefined;
    if (existingOwner && existingOwner.owner_path_hash !== pHash) {
      deduplicatedStepsCount++;
      delete nextStepDigests[slotKey];
      continue;
    }

    // 3-Tier Historical Model Resolution + Anti-Regression (`audit/01` §4.1)
    // Prefer exact per-step binary `.db` `tierBModel` ahead of coarse session-level `inheritedModelAtStep`
    // so `CHECKPOINT` steps without JSONL `model` resolve to their true engine `modelEnum` even across switches.
    const tierBModel = canUseSqliteCalForSlot
      ? (sqliteCal?.stepModels.get(stepIdx) ?? null)
      : null;
    const rawResolvedModel =
      step.explicitModel ??
      tierBModel ??
      (step.inheritedModelAtStep !== "unknown"
        ? step.inheritedModelAtStep
        : null) ??
      (oldDig && oldDig.model !== "unknown" ? oldDig.model : null) ??
      "unknown";

    // `B-11`: strictly use tag 9 thinking tokens, and NEVER double-bill if already included in outputTokens!
    // Fix A-4: On fullRescan of a superseded pre-rewind slot (`revision < maxRevForStepFamily`), preserve
    // already-captured `oldDig.thinkingTokens` if JSONL token counts match so rescan never shrinks billed tokens!
    const rawThinking = canUseSqliteCalForSlot
      ? (sqliteCal?.stepThinkingTokens.get(stepIdx) ?? 0)
      : 0;
    const thinkingAlreadyInOutput = canUseSqliteCalForSlot
      ? (sqliteCal?.stepThinkingAlreadyInOutput.get(stepIdx) ?? rawThinking === 0)
      : true;
    const preserveSupersededThinking = Boolean(
      !canUseSqliteCalForSlot &&
        fullRescanned &&
        revision < maxRevForStepFamily &&
        oldDig &&
        oldDig.thinkingTokens > 0 &&
        oldDig.inTokens === step.inputTokens &&
        oldDig.outTokens === step.outputTokens &&
        oldDig.crTokens === step.cacheReadTokens &&
        oldDig.cwTokens === step.cacheWriteTokens,
    );
    const standaloneThinking = preserveSupersededThinking
      ? oldDig!.thinkingTokens
      : thinkingAlreadyInOutput
        ? 0
        : rawThinking;

    const priced = priceTokenUsage({
      model: rawResolvedModel,
      occurredAtMs: step.createdAtMs,
      catalog: params.priceCatalog,
      usage: {
        inputTokens: step.inputTokens,
        outputTokens: step.outputTokens,
        cacheReadTokens: step.cacheReadTokens,
        cacheWriteTokens: step.cacheWriteTokens,
        thinkingTokens: standaloneThinking,
        thinkingAlreadyInOutput: standaloneThinking === 0,
      },
    });

    const bucketId = priced.defaultFiveHourBucketId;
    const weeklyCandidateId = priced.defaultWeeklyBucketId;
    const shouldEmitWeekly =
      Boolean(params.emitWeeklyBucket) ||
      Boolean(params.windowResetByBucketId?.has(weeklyCandidateId)) ||
      Boolean(params.activeBucketIds?.has(weeklyCandidateId));
    const weeklyBucketId = shouldEmitWeekly ? weeklyCandidateId : null;

    // Use finalized completion instant (`steps.metadata` `tag 8` / `tag 7` or JSONL `completed_at`)
    // consistently for quota window membership, `occurredMinuteMs`, and `hourKeyMs` on new steps
    // and window-crossing amendments (matching DB-only `ts8 ?? ts7 ?? ts1`), while preserving
    // `oldDig.occurredMinuteMs` on same-window `fullRescanned` upgrades to avoid hash churn.
    const rawCompletedAtMs =
      (canUseSqliteCalForSlot
        ? (sqliteCal?.stepCompletedAtMs.get(stepIdx) ?? null)
        : null) ??
      step.completedAtMs ??
      null;
    const billingInstantMs =
      typeof rawCompletedAtMs === "number" &&
      Number.isFinite(rawCompletedAtMs) &&
      rawCompletedAtMs >= step.createdAtMs &&
      rawCompletedAtMs - step.createdAtMs <= 30 * 60_000
        ? rawCompletedAtMs
        : step.createdAtMs;
    const clockOffsetMs =
      typeof params.clockOffsetMs === "number" && Number.isFinite(params.clockOffsetMs)
        ? Math.trunc(params.clockOffsetMs)
        : 0;
    const adjustedBillingInstantMs = billingInstantMs + clockOffsetMs;
    const billingMinuteMs = Math.floor(billingInstantMs / 60_000) * 60_000;
    const windowResetAtMs = resolveStepWindowResetAtMs(
      billingMinuteMs,
      adjustedBillingInstantMs,
      params.windowResetByBucketId?.get(bucketId),
      FIVE_HOUR_WINDOW_MS,
    );
    const weeklyWindowResetAtMs = weeklyBucketId
      ? resolveStepWindowResetAtMs(
          billingMinuteMs,
          adjustedBillingInstantMs,
          params.windowResetByBucketId?.get(weeklyBucketId),
          WEEKLY_WINDOW_MS,
        )
      : null;
    const preserveOldOccurredTs =
      Boolean(oldDig) && oldDig!.windowResetAtMs === windowResetAtMs;
    const occurredMinuteMs = preserveOldOccurredTs
      ? oldDig!.occurredMinuteMs
      : billingMinuteMs;
    const hourKeyMs = preserveOldOccurredTs
      ? oldDig!.hourKeyMs
      : Math.floor(billingInstantMs / 3_600_000) * 3_600_000;

    const slotEventSeed = formatStepRevisionSeed(
      eventIdSessionSeed,
      revision,
      stepIsCompaction,
      slotIsCanceled,
    );
    const eventId =
      oldDig?.eventId ??
      (await computeIdempotentEventId(
        params.devicePseudonymKey,
        slotEventSeed,
        stepIdx,
      ));
    const weeklyEventId = weeklyBucketId
      ? (oldDig?.weeklyEventId ??
        (await computeIdempotentEventId(
          params.devicePseudonymKey,
          `${slotEventSeed}#bucket:${weeklyBucketId}`,
          stepIdx,
        )))
      : null;

    const stepHash = await computePayloadHash({
      accountBlindId: resolvedAccount,
      bucketId,
      weeklyBucketId,
      model: priced.normalizedModel,
      in: step.inputTokens,
      out: step.outputTokens,
      cr: step.cacheReadTokens,
      cw: step.cacheWriteTokens,
      th: standaloneThinking,
      cost: priced.costMicroUsd,
      status: priced.pricingStatus,
      occurredMinuteMs,
      windowResetAtMs,
      weeklyWindowResetAtMs,
    });

    const newDig: StepDigestSnapshot = {
      hash: stepHash,
      model: priced.normalizedModel,
      bucketId,
      weeklyBucketId,
      accountBlindId: resolvedAccount,
      inTokens: step.inputTokens,
      outTokens: step.outputTokens,
      crTokens: step.cacheReadTokens,
      cwTokens: step.cacheWriteTokens,
      thinkingTokens: standaloneThinking,
      totalTokens: priced.totalTokens,
      costMicroUsd: priced.costMicroUsd,
      isProvisional: priced.pricingStatus === "provisional_priced" ? 1 : 0,
      ...(stepIsCompaction ? { isCompaction: 1 as const } : {}),
      ...(step.isCanceled ? { isCanceled: 1 as const } : {}),
      createdAtMs: step.createdAtMs,
      hasExplicitTimestamp: step.hasExplicitTimestamp,
      ...(step.explicitRequestId ? { requestId: step.explicitRequestId } : {}),
      checkpointEpoch: step.checkpointEpoch,
      occurredMinuteMs,
      hourKeyMs,
      windowResetAtMs,
      weeklyWindowResetAtMs,
      eventId,
      weeklyEventId,
      stepBlobDigest,
      stepFingerprint,
      stepFingerprintKind,
      stepFingerprintStorageKey: storageKey,
    };
    nextStepDigests[slotKey] = newDig;

    if (
      oldDig?.stepFingerprintStorageKey &&
      oldDig.stepFingerprintStorageKey !== storageKey
    ) {
      releasedOwnedFingerprints.push(oldDig.stepFingerprintStorageKey);
    }
    claimedFingerprints.push({
      storageKey,
      stepIdx,
      kind: stepFingerprintKind,
      accountBlindId: resolvedAccount,
      createdAtMs: step.createdAtMs,
    });

    if (oldDig && oldDig.hash === newDig.hash) {
      continue;
    }

    if (!oldDig) {
      newScannedStepsCount += 1;
      newScannedCostMicroUsd += newDig.costMicroUsd;
      const bkt = newScannedStepsByBucket[newDig.bucketId] ?? {
        stepsCount: 0,
        costMicroUsd: 0,
      };
      bkt.stepsCount += 1;
      bkt.costMicroUsd += newDig.costMicroUsd;
      newScannedStepsByBucket[newDig.bucketId] = bkt;
    } else {
      const dCost = newDig.costMicroUsd - oldDig.costMicroUsd;
      if (dCost > 0) {
        newScannedCostMicroUsd += dCost;
        const bkt = newScannedStepsByBucket[newDig.bucketId] ?? {
          stepsCount: 0,
          costMicroUsd: 0,
        };
        bkt.costMicroUsd += dCost;
        newScannedStepsByBucket[newDig.bucketId] = bkt;
      }
    }

    // Apply net delta to local 90-day hourly rollups (single 5h row per step so local totals never double-count)
    if (oldDig) {
      rollupDeltas.push({
        hourKeyMs: oldDig.hourKeyMs,
        accountBlindId: oldDig.accountBlindId,
        rootSessionKey,
        bucketId: oldDig.bucketId,
        modelNormalized: oldDig.model,
        dSteps: -1,
        dIn: -oldDig.inTokens,
        dOut: -oldDig.outTokens,
        dCr: -oldDig.crTokens,
        dCw: -oldDig.cwTokens,
        dThinking: -oldDig.thinkingTokens,
        dCompaction: oldDig.isCompaction ? -oldDig.totalTokens : 0,
        dTotal: -oldDig.totalTokens,
        dCost: -oldDig.costMicroUsd,
        dProv: -oldDig.isProvisional,
      });
    }
    rollupDeltas.push({
      hourKeyMs: newDig.hourKeyMs,
      accountBlindId: newDig.accountBlindId,
      rootSessionKey,
      bucketId: newDig.bucketId,
      modelNormalized: newDig.model,
      dSteps: 1,
      dIn: newDig.inTokens,
      dOut: newDig.outTokens,
      dCr: newDig.crTokens,
      dCw: newDig.cwTokens,
      dThinking: newDig.thinkingTokens,
      dCompaction: newDig.isCompaction ? newDig.totalTokens : 0,
      dTotal: newDig.totalTokens,
      dCost: newDig.costMicroUsd,
      dProv: newDig.isProvisional,
    });

    // Only enqueue into `outbound_events_queue` when a real 64-hex `accountBlindId` & `familyId` are configured
    // (`"local_only"` writes `local_hourly_rollups` above but NEVER queues outbound!)
    if (params.familyId && isFamilyAccountAttribution(resolvedAccount)) {
      const emitTargets: Array<{
        eventId: string;
        bucketId: string;
        windowResetAtMs: number;
      }> = [
        {
          eventId,
          bucketId,
          windowResetAtMs,
        },
      ];
      if (weeklyBucketId && weeklyEventId && weeklyWindowResetAtMs !== null) {
        emitTargets.push({
          eventId: weeklyEventId,
          bucketId: weeklyBucketId,
          windowResetAtMs: weeklyWindowResetAtMs,
        });
      }

      for (const tgt of emitTargets) {
        const shouldEncrypt =
          (params.privacyMode ?? "e2ee_strict") === "e2ee_strict" &&
          Boolean(params.kE2ee);

        const e2eeDetailBlob =
          shouldEncrypt && params.kE2ee
            ? await encryptE2eeBlob(
                params.kE2ee,
                {
                  model: priced.normalizedModel,
                  in: step.inputTokens,
                  out: step.outputTokens,
                  cr: step.cacheReadTokens,
                  cw: step.cacheWriteTokens,
                  th: standaloneThinking,
                  rootKey: rootSessionKey.slice(0, 16),
                },
                {
                  familyId: params.familyId,
                  recordType: "event_detail",
                  accountBlindId: resolvedAccount,
                  eventId: tgt.eventId,
                  occurredMinuteMs,
                },
              )
            : null;

        const unsignedCore = {
          eventId: tgt.eventId,
          accountBlindId: resolvedAccount,
          bucketId: tgt.bucketId,
          occurredMinuteMs,
          windowResetAtMs: tgt.windowResetAtMs,
          totalTokens: priced.totalTokens,
          costMicroUsd: priced.costMicroUsd,
          pricingStatus: priced.pricingStatus,
          e2eeDetailBlob,
        };
        const payloadHash = await computePayloadHash(unsignedCore);
        const outboundEvent = OutboundUsageEventSchema.parse({
          ...unsignedCore,
          payloadHash,
        });
        assertZeroForbiddenOutboundData(outboundEvent, "$.queuedOutboundEvent");

        pendingQueueUpserts.push({
          event: outboundEvent,
          payloadJson: JSON.stringify(outboundEvent),
        });
      }
    }
  }

  // If fullRescanned, reconcile any previously recorded slot that disappeared due to truncation/rewrite!
  if (fullRescanned) {
    const survivingStepIndices = new Set<number>();
    for (const nextKey of Object.keys(nextStepDigests)) {
      const parsedNext = parseStepSlotKey(nextKey);
      if (parsedNext) survivingStepIndices.add(parsedNext.stepIndex);
    }
    for (const [oldSlotKey, oldDig] of Object.entries(oldStepDigests)) {
      if (!Object.prototype.hasOwnProperty.call(nextStepDigests, oldSlotKey)) {
        if (oldDig.stepFingerprintStorageKey) {
          releasedOwnedFingerprints.push(oldDig.stepFingerprintStorageKey);
        } else {
          const parsedOld = parseStepSlotKey(oldSlotKey);
          if (parsedOld && !survivingStepIndices.has(parsedOld.stepIndex)) {
            releasedOwnedStepIndices.push(parsedOld.stepIndex);
          }
        }
        rollupDeltas.push({
          hourKeyMs: oldDig.hourKeyMs,
          accountBlindId: oldDig.accountBlindId,
          rootSessionKey,
          bucketId: oldDig.bucketId,
          modelNormalized: oldDig.model,
          dSteps: -1,
          dIn: -oldDig.inTokens,
          dOut: -oldDig.outTokens,
          dCr: -oldDig.crTokens,
          dCw: -oldDig.cwTokens,
          dThinking: -oldDig.thinkingTokens,
          dCompaction: oldDig.isCompaction ? -oldDig.totalTokens : 0,
          dTotal: -oldDig.totalTokens,
          dCost: -oldDig.costMicroUsd,
          dProv: -oldDig.isProvisional,
        });

        const oldTargets: Array<{
          eventId: string;
          bucketId: string;
          windowResetAtMs: number;
        }> = [
          {
            eventId: oldDig.eventId,
            bucketId: oldDig.bucketId,
            windowResetAtMs: oldDig.windowResetAtMs,
          },
        ];
        if (oldDig.weeklyEventId && oldDig.weeklyBucketId) {
          oldTargets.push({
            eventId: oldDig.weeklyEventId,
            bucketId: oldDig.weeklyBucketId,
            windowResetAtMs:
              oldDig.weeklyWindowResetAtMs ??
              oldDig.occurredMinuteMs + 7 * 86_400_000,
          });
        }

        for (const oldTgt of oldTargets) {
          const existingQ = checkSyncedStmt.get(oldTgt.eventId) as
            | { synced_hash?: string | null }
            | undefined;
          if (
            existingQ?.synced_hash &&
            params.familyId &&
            /^[0-9a-f]{64}$/.test(oldDig.accountBlindId)
          ) {
            // Fix `B-39`: emit a zero-revision outbound event when an already-synced step vanished on truncation!
            const zeroCore = {
              eventId: oldTgt.eventId,
              accountBlindId: oldDig.accountBlindId,
              bucketId: oldTgt.bucketId,
              occurredMinuteMs: oldDig.occurredMinuteMs,
              windowResetAtMs: oldTgt.windowResetAtMs,
              totalTokens: 0,
              costMicroUsd: 0,
              pricingStatus: "priced" as const,
              e2eeDetailBlob: null,
            };
            const zeroHash = await computePayloadHash(zeroCore);
            const zeroEvent = OutboundUsageEventSchema.parse({
              ...zeroCore,
              payloadHash: zeroHash,
            });
            assertZeroForbiddenOutboundData(zeroEvent, "$.zeroRevisionEvent");
            pendingQueueUpserts.push({
              event: zeroEvent,
              payloadJson: JSON.stringify(zeroEvent),
            });
          } else {
            deletedQueueEventIds.push(oldTgt.eventId);
          }
        }
      }
    }
  }

  // v0.5.0: Attribute compaction token deltas strictly via `account_timeline` at `nowMs`
  // (NEVER `Object.values(nextStepDigests)[0]`!). If active account is `local_bypass`, drop
  // compaction tokens cleanly so zero non-family tokens ever spill onto a prior family account.
  // Also skip if every single step in this file was deduplicated from another copy!
  if (
    remainingCompactionDelta > 0 &&
    (deduplicatedStepsCount === 0 || Object.keys(nextStepDigests).length > 0)
  ) {
    const compactionAccount = params.stateDb.resolveAccountAtTimestamp(
      nowMs,
      params.fallbackAccountOrBypass,
    );
    if (!isPersonalBypassAttribution(compactionAccount)) {
      const orderedDigests = Object.entries(nextStepDigests)
        .sort((a, b) => compareStepSlotKeysDesc(a[0], b[0]))
        .map(([, d]) => d);
      const targetDig =
        orderedDigests.find((d) => d.accountBlindId === compactionAccount) ??
        orderedDigests[0];
      const compactionHourKeyMs = Math.floor(nowMs / 3_600_000) * 3_600_000;
      rollupDeltas.push({
        hourKeyMs: targetDig?.hourKeyMs ?? compactionHourKeyMs,
        accountBlindId: compactionAccount,
        rootSessionKey,
        bucketId: targetDig?.bucketId ?? "3p-5h",
        modelNormalized: targetDig?.model ?? "unknown",
        dSteps: 0,
        dIn: 0,
        dOut: 0,
        dCr: 0,
        dCw: 0,
        dThinking: 0,
        dCompaction: remainingCompactionDelta,
        dTotal: 0,
        dCost: 0,
        dProv: 0,
      });
    }
    remainingCompactionDelta = 0;
  }

  const nextRepeatCountsObj: Record<string, number> = {};
  for (const [k, v] of repeatCounts.entries()) {
    if (v > 0) nextRepeatCountsObj[k] = v;
  }

  // Commit checkpoint, fingerprint owners, rollup deltas, and outbound queue atomically in a single SQLite transaction
  const upsertCpStmt = params.stateDb.db.prepare(`
    INSERT INTO scanner_checkpoints (
      path_hash, transcript_path, session_id, root_session_id,
      file_len, logical_eof, mtime_ms, head_sha256, safe_newline_offset,
      current_inherited_model, step_digests_json, compaction_tokens_recorded,
      last_context_tokens, last_cache_hit_ratio,
      surface, root_id, event_id_seed, step_repeat_counts_json,
      rewind_barrier_epoch, last_step_index
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(path_hash) DO UPDATE SET
      transcript_path = excluded.transcript_path,
      session_id = excluded.session_id,
      root_session_id = excluded.root_session_id,
      file_len = excluded.file_len,
      logical_eof = excluded.logical_eof,
      mtime_ms = excluded.mtime_ms,
      head_sha256 = excluded.head_sha256,
      safe_newline_offset = excluded.safe_newline_offset,
      current_inherited_model = excluded.current_inherited_model,
      step_digests_json = excluded.step_digests_json,
      compaction_tokens_recorded = excluded.compaction_tokens_recorded,
      last_context_tokens = excluded.last_context_tokens,
      last_cache_hit_ratio = excluded.last_cache_hit_ratio,
      surface = excluded.surface,
      root_id = excluded.root_id,
      event_id_seed = excluded.event_id_seed,
      step_repeat_counts_json = excluded.step_repeat_counts_json,
      rewind_barrier_epoch = excluded.rewind_barrier_epoch,
      last_step_index = excluded.last_step_index
  `);

  const upsertRollupStmt = params.stateDb.db.prepare(`
    INSERT INTO local_hourly_rollups (
      hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized,
      steps_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
      thinking_tokens, compaction_tokens, total_tokens, cost_micro_usd, provisional_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized) DO UPDATE SET
      steps_count = MAX(0, local_hourly_rollups.steps_count + excluded.steps_count),
      input_tokens = MAX(0, local_hourly_rollups.input_tokens + excluded.input_tokens),
      output_tokens = MAX(0, local_hourly_rollups.output_tokens + excluded.output_tokens),
      cache_read_tokens = MAX(0, local_hourly_rollups.cache_read_tokens + excluded.cache_read_tokens),
      cache_write_tokens = MAX(0, local_hourly_rollups.cache_write_tokens + excluded.cache_write_tokens),
      thinking_tokens = MAX(0, local_hourly_rollups.thinking_tokens + excluded.thinking_tokens),
      compaction_tokens = MAX(0, local_hourly_rollups.compaction_tokens + excluded.compaction_tokens),
      total_tokens = MAX(0, local_hourly_rollups.total_tokens + excluded.total_tokens),
      cost_micro_usd = MAX(0, local_hourly_rollups.cost_micro_usd + excluded.cost_micro_usd),
      provisional_count = MAX(0, local_hourly_rollups.provisional_count + excluded.provisional_count)
  `);

  const upsertQueueStmt = params.stateDb.db.prepare(`
    INSERT INTO outbound_events_queue (
      event_id, account_blind_id, bucket_id, occurred_minute_ms,
      payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 0)
    ON CONFLICT(event_id) DO UPDATE SET
      account_blind_id = excluded.account_blind_id,
      bucket_id = excluded.bucket_id,
      occurred_minute_ms = excluded.occurred_minute_ms,
      payload_json = excluded.payload_json,
      payload_hash = excluded.payload_hash,
      retry_count = CASE
        WHEN outbound_events_queue.payload_hash != excluded.payload_hash THEN 0
        ELSE outbound_events_queue.retry_count
      END,
      next_retry_at_ms = CASE
        WHEN outbound_events_queue.payload_hash != excluded.payload_hash THEN 0
        ELSE outbound_events_queue.next_retry_at_ms
      END
  `);

  const deleteQueueStmt = params.stateDb.db.prepare(
    "DELETE FROM outbound_events_queue WHERE event_id = ? AND synced_hash IS NULL",
  );
  const deleteOwnerByFingerprintStmt = params.stateDb.db.prepare(
    "DELETE FROM step_fingerprint_owners WHERE owner_path_hash = ? AND fingerprint = ?",
  );
  const deleteOwnerByStepStmt = params.stateDb.db.prepare(
    "DELETE FROM step_fingerprint_owners WHERE owner_path_hash = ? AND owner_step_index = ?",
  );
  const upsertOwnerStmt = params.stateDb.db.prepare(`
    INSERT INTO step_fingerprint_owners (
      fingerprint, owner_path_hash, owner_session_id, owner_step_index,
      owner_surface, fingerprint_kind, account_blind_id, created_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(fingerprint) DO UPDATE SET
      owner_session_id = excluded.owner_session_id,
      owner_step_index = excluded.owner_step_index,
      owner_surface = excluded.owner_surface,
      fingerprint_kind = excluded.fingerprint_kind,
      account_blind_id = excluded.account_blind_id,
      created_at_ms = excluded.created_at_ms
    WHERE step_fingerprint_owners.owner_path_hash = excluded.owner_path_hash
  `);

  params.stateDb.db.exec("BEGIN IMMEDIATE");
  try {
    // Parsing and encryption await outside the write transaction. Another
    // hook may have committed these exact deltas or claimed a shared fingerprint!
    if (!isDeepStrictEqual(existingCp, readCheckpoint())) {
      params.stateDb.db.exec("ROLLBACK");
      if (retries === 0) return Promise.reject(new Error("scanner_checkpoint_busy"));
      return scanTranscriptIncrementalAttempt(
        { ...params, fastCheckpointIndex: undefined, preParsedBatch: undefined },
        retries - 1,
      );
    }
    for (const c of claimedFingerprints) {
      const liveOwner = selectOwnerStmt.get(c.storageKey) as
        | { owner_path_hash: string }
        | undefined;
      if (liveOwner && liveOwner.owner_path_hash !== pHash) {
        params.stateDb.db.exec("ROLLBACK");
        if (retries === 0) return Promise.reject(new Error("scanner_fingerprint_owner_race"));
        return scanTranscriptIncrementalAttempt(
          { ...params, fastCheckpointIndex: undefined, preParsedBatch: undefined },
          retries - 1,
        );
      }
    }

    for (const relFp of releasedOwnedFingerprints) {
      deleteOwnerByFingerprintStmt.run(pHash, relFp);
    }
    for (const relIdx of releasedOwnedStepIndices) {
      deleteOwnerByStepStmt.run(pHash, relIdx);
    }
    for (const c of claimedFingerprints) {
      upsertOwnerStmt.run(
        c.storageKey,
        pHash,
        sessionId,
        c.stepIdx,
        surface,
        c.kind,
        c.accountBlindId,
        c.createdAtMs,
      );
    }

    upsertCpStmt.run(
      pHash,
      resolvedPath,
      sessionId,
      rootSessionId,
      fileLen,
      logicalEof,
      mtimeMs,
      checkpointHeadSha256,
      newSafeNewlineOffset,
      inheritedModel,
      JSON.stringify(nextStepDigests),
      Math.max(prevCompactionRecorded, currCompactionTotal),
      activeContextTokens,
      activeCacheHitRatio,
      surface,
      rootId,
      eventIdSessionSeed,
      JSON.stringify(nextRepeatCountsObj),
      nextCheckpointEpoch,
      lastStepIndex,
    );

    for (const d of rollupDeltas) {
      upsertRollupStmt.run(
        d.hourKeyMs,
        d.accountBlindId,
        d.rootSessionKey,
        d.bucketId,
        d.modelNormalized,
        d.dSteps,
        d.dIn,
        d.dOut,
        d.dCr,
        d.dCw,
        d.dThinking,
        d.dCompaction,
        d.dTotal,
        d.dCost,
        d.dProv,
      );
    }

    for (const delId of deletedQueueEventIds) {
      deleteQueueStmt.run(delId);
    }

    for (const q of pendingQueueUpserts) {
      upsertQueueStmt.run(
        q.event.eventId,
        q.event.accountBlindId,
        q.event.bucketId,
        q.event.occurredMinuteMs,
        q.payloadJson,
        q.event.payloadHash,
      );
      upsertedQueueEvents++;
    }

    params.stateDb.db.exec("COMMIT");
  } catch (err) {
    params.stateDb.db.exec("ROLLBACK");
    throw err;
  }

  const sqliteBudgetExceeded = Boolean(sqliteCal?.budgetExceeded);
  const scanCompleted = !tailCapped && !sqliteBudgetExceeded;
  return {
    skippedO1: false,
    fullRescanned,
    safeNewlineOffset: newSafeNewlineOffset,
    inheritedModel,
    bypassDroppedSteps,
    upsertedQueueEvents,
    activeContextTokens,
    activeCacheHitRatio,
    scanCompleted,
    usageThroughAtMs: scanCompleted ? nowMs : 0,
    scannedSurfaces: [surface],
    newScannedStepsCount,
    newScannedCostMicroUsd,
    deduplicatedStepsCount,
    oversizedLinesSkipped,
    ...(sqliteBudgetExceeded ? { budgetExceeded: true } : {}),
    newScannedStepsByBucket,
  };
}

export interface ScanConversationDbParams {
  readonly stateDb: LocalStateDatabase;
  readonly sessionDbPath: string;
  readonly sessionId?: string;
  readonly rootSessionId?: string;
  readonly rootByConversationId?: ReadonlyMap<string, string>;
  readonly sqliteBatchBudget?: SqliteScanBatchBudget;
  readonly fallbackAccountOrBypass: string;
  readonly familyId?: string | null;
  readonly privacyMode?: PrivacyMode;
  readonly devicePseudonymKey: webcrypto.CryptoKey;
  readonly kE2ee?: webcrypto.CryptoKey | null;
  readonly windowResetByBucketId?: ReadonlyMap<string, number>;
  readonly activeBucketIds?: ReadonlySet<string>;
  readonly emitWeeklyBucket?: boolean;
  readonly priceCatalog?: readonly PriceCatalogEntry[];
  readonly fastCheckpointIndex?: ReadonlyMap<string, FastCheckpointEntry>;
  readonly nowMs?: number;
  /** Optional clock skew offset (`serverTimeMs - localTimeMs`) for quota window reset alignment. */
  readonly clockOffsetMs?: number;
  readonly surface?: ScannedSurface;
  readonly rootId?: string;
  /** Internal pre-extracted SQLite result passed from `scanBrainDirectoryIncremental` to avoid reading a DB twice. */
  readonly preExtractedDb?: ExtractedConversationDbResult;
}

/**
 * Direct `conversations/*.db` fallback incremental scanner (v0.7.0 P0-12 / 01-P0-3, upgraded v0.8.2):
 * Scans Antigravity conversation SQLite files directly when a session has no `transcript*.jsonl`,
 * preserving lock-free Windows `%TEMP%` snapshot copy, retaining `status = 5` compacted billed steps
 * and `step_type = 23` billed compaction turns, deduplicating forks & cross-endpoint copies via
 * raw metadata blob SHA-256 `stepFingerprint`s, and incorporating `-wal` mtime + size into O(1) cache keys.
 */
export async function scanConversationDbIncremental(
  params: ScanConversationDbParams,
): Promise<SingleFileScanSummary> {
  return scanConversationDbIncrementalAttempt(params, 3);
}

async function scanConversationDbIncrementalAttempt(
  params: ScanConversationDbParams,
  retries: number,
): Promise<SingleFileScanSummary> {
  const resolvedPath = path.resolve(params.sessionDbPath);
  const surface =
    params.surface ?? inferScannedSurfaceFromSourceAndPath(null, resolvedPath);
  const rootId = params.rootId ?? "";
  const nowMs = Math.trunc(params.nowMs ?? Date.now());

  if (!fs.existsSync(resolvedPath)) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: 0,
      inheritedModel: "unknown",
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens: null,
      activeCacheHitRatio: 1,
      scanCompleted: true,
      usageThroughAtMs: nowMs,
      scannedSurfaces: [surface],
      newScannedStepsCount: 0,
      newScannedCostMicroUsd: 0,
      deduplicatedStepsCount: 0,
      newScannedStepsByBucket: {},
    };
  }

  const stat = fs.statSync(resolvedPath);
  const fileLen = stat.size;
  const mtimeMs = Math.trunc(stat.mtimeMs);
  const { walMtimeMs, walSize } = getWalMeta(resolvedPath);
  const pHash = canonicalPathHash(resolvedPath);

  const fastCp = params.fastCheckpointIndex?.get(pHash);
  if (
    fastCp &&
    fastCp.fileLen === fileLen &&
    fastCp.mtimeMs === mtimeMs &&
    (fastCp.walMtimeMs ?? 0) === walMtimeMs &&
    (fastCp.walSize ?? 0) === walSize
  ) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: fileLen,
      inheritedModel: fastCp.inheritedModel ?? "unknown",
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens:
        typeof fastCp.lastContextTokens === "number" &&
        fastCp.lastContextTokens > 0
          ? fastCp.lastContextTokens
          : null,
      activeCacheHitRatio: fastCp.lastCacheHitRatio ?? 1,
      scanCompleted: true,
      usageThroughAtMs: nowMs,
      scannedSurfaces: [surface],
      newScannedStepsCount: 0,
      newScannedCostMicroUsd: 0,
      deduplicatedStepsCount: 0,
      newScannedStepsByBucket: {},
    };
  }

  const readCheckpoint = () => params.stateDb.db
    .prepare(
      `SELECT file_len, mtime_ms, wal_mtime_ms, wal_size, current_inherited_model,
              step_digests_json, compaction_tokens_recorded, last_context_tokens, last_cache_hit_ratio,
              event_id_seed
       FROM scanner_checkpoints WHERE path_hash = ?`,
    )
    .get(pHash) as
    | {
        file_len: number;
        mtime_ms: number;
        wal_mtime_ms?: number;
        wal_size?: number;
        current_inherited_model: string;
        step_digests_json: string;
        compaction_tokens_recorded?: number;
        last_context_tokens?: number | null;
        last_cache_hit_ratio?: number;
        event_id_seed?: string;
      }
    | undefined;

  const existingCp = readCheckpoint();

  if (
    existingCp &&
    existingCp.file_len === fileLen &&
    existingCp.mtime_ms === mtimeMs &&
    Number(existingCp.wal_mtime_ms ?? 0) === walMtimeMs &&
    Number(existingCp.wal_size ?? 0) === walSize
  ) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: fileLen,
      inheritedModel: existingCp.current_inherited_model,
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens:
        typeof existingCp.last_context_tokens === "number" &&
        existingCp.last_context_tokens > 0
          ? existingCp.last_context_tokens
          : null,
      activeCacheHitRatio:
        typeof existingCp.last_cache_hit_ratio === "number"
          ? existingCp.last_cache_hit_ratio
          : 1,
      scanCompleted: true,
      usageThroughAtMs: nowMs,
      scannedSurfaces: [surface],
      newScannedStepsCount: 0,
      newScannedCostMicroUsd: 0,
      deduplicatedStepsCount: 0,
      newScannedStepsByBucket: {},
    };
  }

  const sessionId =
    params.sessionId ?? path.basename(resolvedPath, path.extname(resolvedPath));
  const rootSessionId =
    params.rootSessionId ??
    params.rootByConversationId?.get(sessionId) ??
    sessionId;

  const extracted =
    params.preExtractedDb ??
    extractStepsFromConversationSqlite(resolvedPath, params.sqliteBatchBudget);
  if (!extracted.ok) {
    return {
      skippedO1: false,
      fullRescanned: false,
      safeNewlineOffset: fileLen,
      inheritedModel: existingCp?.current_inherited_model ?? "unknown",
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens:
        typeof existingCp?.last_context_tokens === "number" &&
        existingCp.last_context_tokens > 0
          ? existingCp.last_context_tokens
          : null,
      activeCacheHitRatio:
        typeof existingCp?.last_cache_hit_ratio === "number"
          ? existingCp.last_cache_hit_ratio
          : 1,
      scanCompleted: false,
      usageThroughAtMs: 0,
      scannedSurfaces: [surface],
      newScannedStepsCount: 0,
      newScannedCostMicroUsd: 0,
      deduplicatedStepsCount: 0,
      ...(extracted.budgetExceeded ? { budgetExceeded: true } : {}),
      newScannedStepsByBucket: {},
    };
  }

  const oldStepDigests: Record<string, StepDigestSnapshot> = existingCp
    ? (JSON.parse(existingCp.step_digests_json) as Record<
        string,
        StepDigestSnapshot
      >)
    : {};
  const nextStepDigests: Record<string, StepDigestSnapshot> = { ...oldStepDigests };
  const rootSessionKey = await computePseudonymousSessionKey(
    params.devicePseudonymKey,
    rootSessionId,
  );
  const eventIdSessionSeed = resolveImmutableEventIdSeed({
    stateDb: params.stateDb,
    existingSeed: existingCp?.event_id_seed,
    sessionId,
    pathHash: pHash,
    surface,
    rootId,
  });

  let bypassDroppedSteps = 0;
  let deduplicatedStepsCount = 0;
  let upsertedQueueEvents = 0;
  let newScannedStepsCount = 0;
  let newScannedCostMicroUsd = 0;
  const newScannedStepsByBucket: Record<
    string,
    { stepsCount: number; costMicroUsd: number }
  > = {};
  let inheritedModel = existingCp?.current_inherited_model ?? "unknown";
  let activeContextTokens: number | null =
    typeof existingCp?.last_context_tokens === "number" &&
    existingCp.last_context_tokens > 0
      ? existingCp.last_context_tokens
      : null;
  let activeCacheHitRatio =
    typeof existingCp?.last_cache_hit_ratio === "number"
      ? existingCp.last_cache_hit_ratio
      : 1;

  const pendingQueueUpserts: Array<{
    event: OutboundUsageEvent;
    payloadJson: string;
  }> = [];
  const rollupDeltas: Array<{
    hourKeyMs: number;
    accountBlindId: string;
    rootSessionKey: string;
    bucketId: string;
    modelNormalized: string;
    dSteps: number;
    dIn: number;
    dOut: number;
    dCr: number;
    dCw: number;
    dThinking: number;
    dCompaction: number;
    dTotal: number;
    dCost: number;
    dProv: number;
  }> = [];
  const releasedOwnedStepIndices: number[] = [];
  const claimedFingerprints: Array<{
    storageKey: string;
    stepIdx: number;
    kind: StepFingerprintKind;
    accountBlindId: string;
    createdAtMs: number;
  }> = [];

  const selectOwnerStmt = params.stateDb.db.prepare(
    "SELECT owner_path_hash, owner_session_id, owner_step_index FROM step_fingerprint_owners WHERE fingerprint = ?",
  );

  for (const step of extracted.steps) {
    const promptWindow = step.inputTokens + step.cacheReadTokens;
    if (promptWindow > 0) {
      activeContextTokens = promptWindow;
      activeCacheHitRatio = step.cacheReadTokens / promptWindow;
    }
    if (step.model && step.model !== "unknown") {
      inheritedModel = step.model;
    }

    const resolvedAccount = params.stateDb.resolveAccountAtTimestamp(
      step.createdAtMs,
      params.fallbackAccountOrBypass,
      {
        strictCompletedAtMs: step.strictCompletedAtMs ?? null,
      },
    );
    if (isPersonalBypassAttribution(resolvedAccount)) {
      bypassDroppedSteps++;
      continue;
    }

    const stepBlobDigest =
      step.stepBlobDigest ??
      (step.stepFingerprint ? step.stepFingerprint.split(":")[0] : undefined) ??
      computeMetadataBlobDigest(
        Buffer.from(
          `sqlite:${step.stepIndex}:${step.model}:${step.createdAtMs}:${step.inputTokens}:${step.outputTokens}:${step.cacheReadTokens}:${step.thinkingTokens}`,
          "utf8",
        ),
      );
    const stepFingerprint =
      step.stepFingerprint ?? formatStepFingerprint(stepBlobDigest, 0);
    const stepFingerprintKind: StepFingerprintKind = "blob";
    const storageKey = buildStepFingerprintStorageKey(
      stepFingerprintKind,
      sessionId,
      stepFingerprint,
    );

    // Find latest existing slot for this `step.stepIndex` (base `N` or `#rK`)
    let latestSlotKey = String(step.stepIndex);
    let latestRevision = 0;
    let latestOldDig: StepDigestSnapshot | undefined = oldStepDigests[latestSlotKey];
    for (const [k, d] of Object.entries(oldStepDigests)) {
      const parsed = parseStepSlotKey(k);
      if (
        !parsed ||
        parsed.stepIndex !== step.stepIndex ||
        parsed.isCompaction ||
        parsed.isCanceled
      ) {
        continue;
      }
      if (!latestOldDig || parsed.revision >= latestRevision) {
        latestSlotKey = k;
        latestRevision = parsed.revision;
        latestOldDig = d;
      }
    }

    const existingOwner = selectOwnerStmt.get(storageKey) as
      | {
          owner_path_hash: string;
          owner_session_id: string;
          owner_step_index: number;
        }
      | undefined;
    if (existingOwner && existingOwner.owner_path_hash !== pHash) {
      deduplicatedStepsCount++;
      delete nextStepDigests[latestSlotKey];
      continue;
    }

    const standaloneThinking = step.thinkingAlreadyInOutput
      ? 0
      : step.thinkingTokens;
    const rawModel =
      step.model !== "unknown"
        ? step.model
        : inheritedModel !== "unknown"
          ? inheritedModel
          : latestOldDig && latestOldDig.model !== "unknown"
            ? latestOldDig.model
            : "unknown";

    // Rewind/cancel isolation: when the latest slot already exists with a different blob digest
    // and either tokens shrunk or this is a non-streaming replacement (timestamp/model change),
    // allocate a fresh `${stepIndex}#rN` slot and `#rN`-salted eventId instead of overwriting in place.
    const isRewindOrReplacement =
      Boolean(latestOldDig) &&
      Boolean(latestOldDig!.stepBlobDigest) &&
      latestOldDig!.stepBlobDigest !== stepBlobDigest &&
      (step.inputTokens < latestOldDig!.inTokens ||
        step.outputTokens < latestOldDig!.outTokens ||
        step.cacheReadTokens < latestOldDig!.crTokens ||
        standaloneThinking < latestOldDig!.thinkingTokens ||
        (typeof latestOldDig!.createdAtMs === "number" &&
          Number.isFinite(latestOldDig!.createdAtMs) &&
          Math.abs(step.createdAtMs - latestOldDig!.createdAtMs) > 1_000) ||
        (latestOldDig!.model !== "unknown" &&
          rawModel !== "unknown" &&
          rawModel !== latestOldDig!.model));
    const slotRevision = isRewindOrReplacement ? latestRevision + 1 : latestRevision;
    const slotKey = isRewindOrReplacement
      ? formatStepSlotKey(step.stepIndex, slotRevision, false, false)
      : latestSlotKey;
    const oldDig = isRewindOrReplacement ? undefined : latestOldDig;

    const priced = priceTokenUsage({
      model: rawModel,
      occurredAtMs: step.createdAtMs,
      catalog: params.priceCatalog,
      usage: {
        inputTokens: step.inputTokens,
        outputTokens: step.outputTokens,
        cacheReadTokens: step.cacheReadTokens,
        cacheWriteTokens: 0,
        thinkingTokens: standaloneThinking,
        thinkingAlreadyInOutput: standaloneThinking === 0,
      },
    });

    const bucketId = priced.defaultFiveHourBucketId;
    const weeklyCandidateId = priced.defaultWeeklyBucketId;
    const shouldEmitWeekly =
      Boolean(params.emitWeeklyBucket) ||
      Boolean(params.windowResetByBucketId?.has(weeklyCandidateId)) ||
      Boolean(params.activeBucketIds?.has(weeklyCandidateId));
    const weeklyBucketId = shouldEmitWeekly ? weeklyCandidateId : null;

    const rawDbCompletedAtMs = step.completedAtMs ?? null;
    const dbBillingInstantMs =
      typeof rawDbCompletedAtMs === "number" &&
      Number.isFinite(rawDbCompletedAtMs) &&
      rawDbCompletedAtMs >= step.createdAtMs &&
      rawDbCompletedAtMs - step.createdAtMs <= 30 * 60_000
        ? rawDbCompletedAtMs
        : step.createdAtMs;
    const dbClockOffsetMs =
      typeof params.clockOffsetMs === "number" && Number.isFinite(params.clockOffsetMs)
        ? Math.trunc(params.clockOffsetMs)
        : 0;
    const dbAdjustedBillingInstantMs = dbBillingInstantMs + dbClockOffsetMs;
    const dbBillingMinuteMs = Math.floor(dbBillingInstantMs / 60_000) * 60_000;
    const windowResetAtMs = resolveStepWindowResetAtMs(
      dbBillingMinuteMs,
      dbAdjustedBillingInstantMs,
      params.windowResetByBucketId?.get(bucketId),
      FIVE_HOUR_WINDOW_MS,
    );
    const weeklyWindowResetAtMs = weeklyBucketId
      ? resolveStepWindowResetAtMs(
          dbBillingMinuteMs,
          dbAdjustedBillingInstantMs,
          params.windowResetByBucketId?.get(weeklyBucketId),
          WEEKLY_WINDOW_MS,
        )
      : null;
    const preserveOldDbOccurredTs =
      Boolean(oldDig) && oldDig!.windowResetAtMs === windowResetAtMs;
    const occurredMinuteMs = preserveOldDbOccurredTs
      ? oldDig!.occurredMinuteMs
      : dbBillingMinuteMs;
    const hourKeyMs = preserveOldDbOccurredTs
      ? oldDig!.hourKeyMs
      : Math.floor(dbBillingInstantMs / 3_600_000) * 3_600_000;

    const slotEventSeed = formatStepRevisionSeed(
      eventIdSessionSeed,
      slotRevision,
      false,
      false,
    );
    const eventId =
      oldDig?.eventId ??
      (await computeIdempotentEventId(
        params.devicePseudonymKey,
        slotEventSeed,
        step.stepIndex,
      ));
    const weeklyEventId = weeklyBucketId
      ? (oldDig?.weeklyEventId ??
        (await computeIdempotentEventId(
          params.devicePseudonymKey,
          `${slotEventSeed}#bucket:${weeklyBucketId}`,
          step.stepIndex,
        )))
      : null;

    const stepHash = await computePayloadHash({
      accountBlindId: resolvedAccount,
      bucketId,
      weeklyBucketId,
      model: priced.normalizedModel,
      in: step.inputTokens,
      out: step.outputTokens,
      cr: step.cacheReadTokens,
      cw: 0,
      th: standaloneThinking,
      cost: priced.costMicroUsd,
      status: priced.pricingStatus,
      occurredMinuteMs,
      windowResetAtMs,
      weeklyWindowResetAtMs,
    });

    const newDig: StepDigestSnapshot = {
      hash: stepHash,
      model: priced.normalizedModel,
      bucketId,
      weeklyBucketId,
      accountBlindId: resolvedAccount,
      inTokens: step.inputTokens,
      outTokens: step.outputTokens,
      crTokens: step.cacheReadTokens,
      cwTokens: 0,
      thinkingTokens: standaloneThinking,
      totalTokens: priced.totalTokens,
      costMicroUsd: priced.costMicroUsd,
      isProvisional: priced.pricingStatus === "provisional_priced" ? 1 : 0,
      ...(step.stepType === 23 ? { isCompaction: 1 as const } : {}),
      createdAtMs: step.createdAtMs,
      occurredMinuteMs,
      hourKeyMs,
      windowResetAtMs,
      weeklyWindowResetAtMs,
      eventId,
      weeklyEventId,
      stepBlobDigest,
      stepFingerprint,
      stepFingerprintKind,
      stepFingerprintStorageKey: storageKey,
    };
    nextStepDigests[slotKey] = newDig;

    if (
      oldDig?.stepFingerprintStorageKey &&
      oldDig.stepFingerprintStorageKey !== storageKey
    ) {
      releasedOwnedStepIndices.push(step.stepIndex);
    }
    claimedFingerprints.push({
      storageKey,
      stepIdx: step.stepIndex,
      kind: stepFingerprintKind,
      accountBlindId: resolvedAccount,
      createdAtMs: step.createdAtMs,
    });

    if (oldDig && oldDig.hash === newDig.hash) {
      continue;
    }

    if (!oldDig) {
      newScannedStepsCount += 1;
      newScannedCostMicroUsd += newDig.costMicroUsd;
      const bkt = newScannedStepsByBucket[newDig.bucketId] ?? {
        stepsCount: 0,
        costMicroUsd: 0,
      };
      bkt.stepsCount += 1;
      bkt.costMicroUsd += newDig.costMicroUsd;
      newScannedStepsByBucket[newDig.bucketId] = bkt;
    } else {
      const dCost = newDig.costMicroUsd - oldDig.costMicroUsd;
      if (dCost > 0) {
        newScannedCostMicroUsd += dCost;
        const bkt = newScannedStepsByBucket[newDig.bucketId] ?? {
          stepsCount: 0,
          costMicroUsd: 0,
        };
        bkt.costMicroUsd += dCost;
        newScannedStepsByBucket[newDig.bucketId] = bkt;
      }
    }

    if (oldDig) {
      rollupDeltas.push({
        hourKeyMs: oldDig.hourKeyMs,
        accountBlindId: oldDig.accountBlindId,
        rootSessionKey,
        bucketId: oldDig.bucketId,
        modelNormalized: oldDig.model,
        dSteps: -1,
        dIn: -oldDig.inTokens,
        dOut: -oldDig.outTokens,
        dCr: -oldDig.crTokens,
        dCw: -oldDig.cwTokens,
        dThinking: -oldDig.thinkingTokens,
        dCompaction: oldDig.isCompaction ? -oldDig.totalTokens : 0,
        dTotal: -oldDig.totalTokens,
        dCost: -oldDig.costMicroUsd,
        dProv: -oldDig.isProvisional,
      });
    }
    rollupDeltas.push({
      hourKeyMs: newDig.hourKeyMs,
      accountBlindId: newDig.accountBlindId,
      rootSessionKey,
      bucketId: newDig.bucketId,
      modelNormalized: newDig.model,
      dSteps: 1,
      dIn: newDig.inTokens,
      dOut: newDig.outTokens,
      dCr: newDig.crTokens,
      dCw: 0,
      dThinking: newDig.thinkingTokens,
      dCompaction: newDig.isCompaction ? newDig.totalTokens : 0,
      dTotal: newDig.totalTokens,
      dCost: newDig.costMicroUsd,
      dProv: newDig.isProvisional,
    });

    if (params.familyId && isFamilyAccountAttribution(resolvedAccount)) {
      const emitTargets: Array<{
        eventId: string;
        bucketId: string;
        windowResetAtMs: number;
      }> = [{ eventId, bucketId, windowResetAtMs }];
      if (weeklyBucketId && weeklyEventId && weeklyWindowResetAtMs !== null) {
        emitTargets.push({
          eventId: weeklyEventId,
          bucketId: weeklyBucketId,
          windowResetAtMs: weeklyWindowResetAtMs,
        });
      }

      for (const tgt of emitTargets) {
        const shouldEncrypt =
          (params.privacyMode ?? "e2ee_strict") === "e2ee_strict" &&
          Boolean(params.kE2ee);
        const e2eeDetailBlob =
          shouldEncrypt && params.kE2ee
            ? await encryptE2eeBlob(
                params.kE2ee,
                {
                  model: priced.normalizedModel,
                  in: step.inputTokens,
                  out: step.outputTokens,
                  cr: step.cacheReadTokens,
                  cw: 0,
                  th: standaloneThinking,
                  rootKey: rootSessionKey.slice(0, 16),
                },
                {
                  familyId: params.familyId,
                  recordType: "event_detail",
                  accountBlindId: resolvedAccount,
                  eventId: tgt.eventId,
                  occurredMinuteMs,
                },
              )
            : null;
        const unsignedCore = {
          eventId: tgt.eventId,
          accountBlindId: resolvedAccount,
          bucketId: tgt.bucketId,
          occurredMinuteMs,
          windowResetAtMs: tgt.windowResetAtMs,
          totalTokens: priced.totalTokens,
          costMicroUsd: priced.costMicroUsd,
          pricingStatus: priced.pricingStatus,
          e2eeDetailBlob,
        };
        const payloadHash = await computePayloadHash(unsignedCore);
        const outboundEvent = OutboundUsageEventSchema.parse({
          ...unsignedCore,
          payloadHash,
        });
        assertZeroForbiddenOutboundData(outboundEvent, "$.queuedOutboundEvent");
        pendingQueueUpserts.push({
          event: outboundEvent,
          payloadJson: JSON.stringify(outboundEvent),
        });
      }
    }
  }

  const prevCompactionRecorded = Number(
    existingCp?.compaction_tokens_recorded ?? 0,
  );
  const currCompactionTotal = extracted.compactionTokensTotal;
  const compactionDelta = Math.max(0, currCompactionTotal - prevCompactionRecorded);
  if (
    compactionDelta > 0 &&
    (deduplicatedStepsCount === 0 || Object.keys(nextStepDigests).length > 0)
  ) {
    const compactionAccount = params.stateDb.resolveAccountAtTimestamp(
      nowMs,
      params.fallbackAccountOrBypass,
    );
    if (!isPersonalBypassAttribution(compactionAccount)) {
      const orderedDigests = Object.entries(nextStepDigests)
        .sort((a, b) => compareStepSlotKeysDesc(a[0], b[0]))
        .map(([, d]) => d);
      const targetDig =
        orderedDigests.find((d) => d.accountBlindId === compactionAccount) ??
        orderedDigests[0];
      const compactionHourKeyMs = Math.floor(nowMs / 3_600_000) * 3_600_000;
      rollupDeltas.push({
        hourKeyMs: targetDig?.hourKeyMs ?? compactionHourKeyMs,
        accountBlindId: compactionAccount,
        rootSessionKey,
        bucketId: targetDig?.bucketId ?? "3p-5h",
        modelNormalized: targetDig?.model ?? "unknown",
        dSteps: 0,
        dIn: 0,
        dOut: 0,
        dCr: 0,
        dCw: 0,
        dThinking: 0,
        dCompaction: compactionDelta,
        dTotal: 0,
        dCost: 0,
        dProv: 0,
      });
    }
  }

  const upsertCpStmt = params.stateDb.db.prepare(`
    INSERT INTO scanner_checkpoints (
      path_hash, transcript_path, session_id, root_session_id,
      file_len, mtime_ms, head_sha256, safe_newline_offset,
      current_inherited_model, step_digests_json, compaction_tokens_recorded,
      wal_mtime_ms, wal_size, last_context_tokens, last_cache_hit_ratio,
      surface, root_id, event_id_seed
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(path_hash) DO UPDATE SET
      transcript_path = excluded.transcript_path,
      session_id = excluded.session_id,
      root_session_id = excluded.root_session_id,
      file_len = excluded.file_len,
      mtime_ms = excluded.mtime_ms,
      head_sha256 = excluded.head_sha256,
      safe_newline_offset = excluded.safe_newline_offset,
      current_inherited_model = excluded.current_inherited_model,
      step_digests_json = excluded.step_digests_json,
      compaction_tokens_recorded = excluded.compaction_tokens_recorded,
      wal_mtime_ms = excluded.wal_mtime_ms,
      wal_size = excluded.wal_size,
      last_context_tokens = excluded.last_context_tokens,
      last_cache_hit_ratio = excluded.last_cache_hit_ratio,
      surface = excluded.surface,
      root_id = excluded.root_id,
      event_id_seed = excluded.event_id_seed
  `);
  const upsertRollupStmt = params.stateDb.db.prepare(`
    INSERT INTO local_hourly_rollups (
      hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized,
      steps_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
      thinking_tokens, compaction_tokens, total_tokens, cost_micro_usd, provisional_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized) DO UPDATE SET
      steps_count = MAX(0, local_hourly_rollups.steps_count + excluded.steps_count),
      input_tokens = MAX(0, local_hourly_rollups.input_tokens + excluded.input_tokens),
      output_tokens = MAX(0, local_hourly_rollups.output_tokens + excluded.output_tokens),
      cache_read_tokens = MAX(0, local_hourly_rollups.cache_read_tokens + excluded.cache_read_tokens),
      cache_write_tokens = MAX(0, local_hourly_rollups.cache_write_tokens + excluded.cache_write_tokens),
      thinking_tokens = MAX(0, local_hourly_rollups.thinking_tokens + excluded.thinking_tokens),
      compaction_tokens = MAX(0, local_hourly_rollups.compaction_tokens + excluded.compaction_tokens),
      total_tokens = MAX(0, local_hourly_rollups.total_tokens + excluded.total_tokens),
      cost_micro_usd = MAX(0, local_hourly_rollups.cost_micro_usd + excluded.cost_micro_usd),
      provisional_count = MAX(0, local_hourly_rollups.provisional_count + excluded.provisional_count)
  `);
  const upsertQueueStmt = params.stateDb.db.prepare(`
    INSERT INTO outbound_events_queue (
      event_id, account_blind_id, bucket_id, occurred_minute_ms,
      payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 0)
    ON CONFLICT(event_id) DO UPDATE SET
      account_blind_id = excluded.account_blind_id,
      bucket_id = excluded.bucket_id,
      occurred_minute_ms = excluded.occurred_minute_ms,
      payload_json = excluded.payload_json,
      payload_hash = excluded.payload_hash,
      retry_count = CASE
        WHEN outbound_events_queue.payload_hash != excluded.payload_hash THEN 0
        ELSE outbound_events_queue.retry_count
      END,
      next_retry_at_ms = CASE
        WHEN outbound_events_queue.payload_hash != excluded.payload_hash THEN 0
        ELSE outbound_events_queue.next_retry_at_ms
      END
  `);
  const deleteOwnerByStepStmt = params.stateDb.db.prepare(
    "DELETE FROM step_fingerprint_owners WHERE owner_path_hash = ? AND owner_step_index = ?",
  );
  const upsertOwnerStmt = params.stateDb.db.prepare(`
    INSERT INTO step_fingerprint_owners (
      fingerprint, owner_path_hash, owner_session_id, owner_step_index,
      owner_surface, fingerprint_kind, account_blind_id, created_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(fingerprint) DO UPDATE SET
      owner_session_id = excluded.owner_session_id,
      owner_step_index = excluded.owner_step_index,
      owner_surface = excluded.owner_surface,
      fingerprint_kind = excluded.fingerprint_kind,
      account_blind_id = excluded.account_blind_id,
      created_at_ms = excluded.created_at_ms
    WHERE step_fingerprint_owners.owner_path_hash = excluded.owner_path_hash
  `);

  params.stateDb.db.exec("BEGIN IMMEDIATE");
  try {
    // Parsing and encryption await outside the write transaction. Another
    // hook may have committed these exact deltas or claimed a shared fingerprint!
    if (!isDeepStrictEqual(existingCp, readCheckpoint())) {
      params.stateDb.db.exec("ROLLBACK");
      if (retries === 0) return Promise.reject(new Error("scanner_checkpoint_busy"));
      return scanConversationDbIncrementalAttempt(
        { ...params, fastCheckpointIndex: undefined, preExtractedDb: undefined },
        retries - 1,
      );
    }
    for (const c of claimedFingerprints) {
      const liveOwner = selectOwnerStmt.get(c.storageKey) as
        | { owner_path_hash: string }
        | undefined;
      if (liveOwner && liveOwner.owner_path_hash !== pHash) {
        params.stateDb.db.exec("ROLLBACK");
        if (retries === 0) return Promise.reject(new Error("scanner_fingerprint_owner_race"));
        return scanConversationDbIncrementalAttempt(
          { ...params, fastCheckpointIndex: undefined, preExtractedDb: undefined },
          retries - 1,
        );
      }
    }

    for (const relIdx of releasedOwnedStepIndices) {
      deleteOwnerByStepStmt.run(pHash, relIdx);
    }
    for (const c of claimedFingerprints) {
      upsertOwnerStmt.run(
        c.storageKey,
        pHash,
        sessionId,
        c.stepIdx,
        surface,
        c.kind,
        c.accountBlindId,
        c.createdAtMs,
      );
    }

    upsertCpStmt.run(
      pHash,
      resolvedPath,
      sessionId,
      rootSessionId,
      fileLen,
      mtimeMs,
      "",
      fileLen,
      inheritedModel,
      JSON.stringify(nextStepDigests),
      Math.max(prevCompactionRecorded, currCompactionTotal),
      walMtimeMs,
      walSize,
      activeContextTokens,
      activeCacheHitRatio,
      surface,
      rootId,
      eventIdSessionSeed,
    );
    for (const d of rollupDeltas) {
      upsertRollupStmt.run(
        d.hourKeyMs,
        d.accountBlindId,
        d.rootSessionKey,
        d.bucketId,
        d.modelNormalized,
        d.dSteps,
        d.dIn,
        d.dOut,
        d.dCr,
        d.dCw,
        d.dThinking,
        d.dCompaction,
        d.dTotal,
        d.dCost,
        d.dProv,
      );
    }
    for (const q of pendingQueueUpserts) {
      upsertQueueStmt.run(
        q.event.eventId,
        q.event.accountBlindId,
        q.event.bucketId,
        q.event.occurredMinuteMs,
        q.payloadJson,
        q.event.payloadHash,
      );
      upsertedQueueEvents++;
    }
    params.stateDb.db.exec("COMMIT");
  } catch (err) {
    params.stateDb.db.exec("ROLLBACK");
    throw err;
  }

  return {
    skippedO1: false,
    fullRescanned: false,
    safeNewlineOffset: fileLen,
    inheritedModel,
    bypassDroppedSteps,
    upsertedQueueEvents,
    activeContextTokens,
    activeCacheHitRatio,
    scanCompleted: true,
    usageThroughAtMs: nowMs,
    scannedSurfaces: [surface],
    newScannedStepsCount,
    newScannedCostMicroUsd,
    deduplicatedStepsCount,
    newScannedStepsByBucket,
  };
}

export interface BrainDirectoryScanSummary {
  readonly totalSessionsChecked: number;
  readonly skippedO1Count: number;
  readonly scannedCount: number;
  readonly upsertedQueueEvents: number;
  readonly bypassDroppedSteps: number;
  readonly latestContextTokens: number;
  readonly latestCacheHitRatio: number;
  /** Additive v0.8.2 scan coverage & breakdown fields for verified sync watermarks and `"核对这次变化"`. */
  readonly scanCompleted: boolean;
  readonly usageThroughAtMs: number;
  readonly scannedSurfaces: readonly ScannedSurface[];
  readonly newScannedStepsCount: number;
  readonly newScannedCostMicroUsd: number;
  readonly deduplicatedStepsCount: number;
  readonly oversizedLinesSkipped?: number;
  readonly budgetExceeded?: boolean;
  readonly newScannedStepsByBucket?: Readonly<
    Record<string, { readonly stepsCount: number; readonly costMicroUsd: number }>
  >;
}

interface DiscoveredSessionCandidate {
  readonly kind: "jsonl" | "sqlite";
  readonly surface: ScannedSurface;
  readonly rootId: string;
  readonly sessionId: string;
  readonly filePath: string;
  readonly pathHash: string;
  readonly pairedDbPath: string | null;
  readonly fileLen: number;
  readonly walSize?: number;
  readonly mtimeMs: number;
  readonly birthtimeMs: number;
  readonly alreadyKnownOwner: boolean;
  readonly isUnchanged: boolean;
  readonly fastCp?: FastCheckpointEntry;
  readonly canonicalKey: string;
  earliestStepTsMs: number;
  stepCount: number;
  preExtractedDb?: ExtractedConversationDbResult;
  preParsedBatch?: PreParsedJsonlBatch;
}

/**
 * Scans all paired Antigravity usage roots (`brain/` + per-root `conversations/` across Desktop,
 * Antigravity 2.x standalone IDE, CLI, and hosted roots), using a single preloaded checkpoint index
 * so 1,000 unchanged historical sessions skip in `<15ms` (`O(1)` per session!).
 *
 * All dirty/new session sources across ALL surfaces are sorted deterministically and OS-independently
 * (safely handling Linux `birthtimeMs === 0`), then scanned with unified step-fingerprint fork
 * deduplication and verified same-origin cross-endpoint copy protection (`7 / 3 / 5 / 5`, order-invariant!).
 */
export async function scanBrainDirectoryIncremental(params: {
  stateDb: LocalStateDatabase;
  brainRootDirs: readonly string[];
  /** Explicit per-root `(brainDir, conversationsDir)` pairs (preferred over single legacy `conversationsDbDir`). */
  usageRoots?: readonly AntigravityUsageRoot[];
  conversationsDbDir?: string | null;
  rootByConversationId?: ReadonlyMap<string, string>;
  fallbackAccountOrBypass: string;
  familyId?: string | null;
  privacyMode?: PrivacyMode;
  devicePseudonymKey: webcrypto.CryptoKey;
  kE2ee?: webcrypto.CryptoKey | null;
  windowResetByBucketId?: ReadonlyMap<string, number>;
  activeBucketIds?: ReadonlySet<string>;
  emitWeeklyBucket?: boolean;
  priceCatalog?: readonly PriceCatalogEntry[];
  nowMs?: number;
  /** Optional clock skew offset (`serverTimeMs - localTimeMs`) for quota window reset alignment. */
  clockOffsetMs?: number;
  maxLineBytes?: number;
  maxTailBytes?: number;
  /** Test hook simulating Linux filesystems where `stat.birthtimeMs === 0`. */
  simulateZeroBirthtime?: boolean;
}): Promise<BrainDirectoryScanSummary> {
  const nowMs = Math.trunc(params.nowMs ?? Date.now());
  const fastCheckpointIndex = params.stateDb.preloadCheckpointFastIndex();
  const sqliteBatchBudget: SqliteScanBatchBudget = { bytesCopiedSoFar: 0 };
  const seenFileInodes = new Set<string>();
  const scannedSurfacesSet = new Set<ScannedSurface>();

  let scanCompleted = true;
  let budgetExceeded = false;
  let totalSessionsChecked = 0;
  let skippedO1Count = 0;
  let scannedCount = 0;
  let upsertedQueueEvents = 0;
  let bypassDroppedSteps = 0;
  let newScannedStepsCount = 0;
  let newScannedCostMicroUsd = 0;
  let deduplicatedStepsCount = 0;
  let oversizedLinesSkipped = 0;
  let scannedContextTokens = 0;
  let scannedCacheHitRatio = 1;
  let cachedContextTokens = 0;
  let cachedCacheHitRatio = 1;
  const newScannedStepsByBucket: Record<
    string,
    { stepsCount: number; costMicroUsd: number }
  > = {};

  // Build deduplicated `(brainDir, conversationsDir)` root pairs with canonical surface tags
  const rootPairs: Array<{
    surface: ScannedSurface;
    rootId: string;
    brainDir: string;
    conversationsDir: string | null;
  }> = [];
  const seenRootKeys = new Set<string>();

  if (params.usageRoots && params.usageRoots.length > 0) {
    for (const root of params.usageRoots) {
      const resolvedBrain = path.resolve(root.brainDir);
      const resolvedConv = root.conversationsDir
        ? path.resolve(root.conversationsDir)
        : null;
      const bKey =
        (fs.existsSync(resolvedBrain) ? getFileInodeKey(resolvedBrain) : null) ??
        resolvedBrain.toLowerCase();
      const cKey = resolvedConv
        ? ((fs.existsSync(resolvedConv) ? getFileInodeKey(resolvedConv) : null) ??
          resolvedConv.toLowerCase())
        : "";
      const rootKey = `${bKey}|${cKey}`;
      if (seenRootKeys.has(rootKey)) continue;
      seenRootKeys.add(rootKey);
      rootPairs.push({
        surface:
          root.surface ??
          inferScannedSurfaceFromSourceAndPath(root.source, root.baseDir),
        rootId: root.rootId,
        brainDir: resolvedBrain,
        conversationsDir: resolvedConv,
      });
    }
  } else {
    const singleRootLegacyConv =
      params.brainRootDirs.length === 1 && params.conversationsDbDir
        ? path.resolve(params.conversationsDbDir)
        : null;
    for (const brainDir of params.brainRootDirs) {
      const resolvedBrain = path.resolve(brainDir);
      const bKey =
        (fs.existsSync(resolvedBrain) ? getFileInodeKey(resolvedBrain) : null) ??
        resolvedBrain.toLowerCase();
      if (seenRootKeys.has(bKey)) continue;
      seenRootKeys.add(bKey);
      const siblingConvDir = path.join(
        path.dirname(resolvedBrain),
        "conversations",
      );
      const conversationsDir =
        singleRootLegacyConv ??
        (fs.existsSync(siblingConvDir)
          ? siblingConvDir
          : params.conversationsDbDir
            ? path.resolve(params.conversationsDbDir)
            : null);
      rootPairs.push({
        surface: inferScannedSurfaceFromSourceAndPath(
          null,
          path.dirname(resolvedBrain),
        ),
        rootId: "",
        brainDir: resolvedBrain,
        conversationsDir,
      });
    }
  }

  // Phase 1: Discover ALL candidate session sources across ALL surfaces (fast stat-only metadata collection!)
  const dirtyCandidates: DiscoveredSessionCandidate[] = [];

  for (const pair of rootPairs) {
    const brainDirExists = fs.existsSync(pair.brainDir);
    const rootConvDir = pair.conversationsDir;
    const convDirExists = Boolean(rootConvDir && fs.existsSync(rootConvDir));
    if (brainDirExists || convDirExists) {
      scannedSurfacesSet.add(pair.surface);
    }

    // Track JSONL sessions discovered within THIS root so Pass 2 only pairs/skips `<sid>.db`
    // in the same root, while STILL discovering same-`sessionId` DB copies in OTHER roots!
    const rootJsonlSessions = new Set<string>();

    // Pass 1: Tier-A `brain/<session>/.system_generated/logs/transcript*.jsonl`
    if (brainDirExists) {
      let dirEntries: fs.Dirent[];
      try {
        dirEntries = fs.readdirSync(pair.brainDir, { withFileTypes: true });
      } catch {
        scanCompleted = false;
        dirEntries = [];
      }

      for (const ent of dirEntries) {
        if (!ent.isDirectory() || ent.isSymbolicLink()) {
          continue;
        }
        const sessionId = ent.name;
        const logsDir = path.join(
          pair.brainDir,
          sessionId,
          ".system_generated",
          "logs",
        );
        const fullJsonl = path.join(logsDir, "transcript_full.jsonl");
        const compactJsonl = path.join(logsDir, "transcript.jsonl");
        const transcriptPath = fs.existsSync(fullJsonl)
          ? fullJsonl
          : fs.existsSync(compactJsonl)
            ? compactJsonl
            : null;

        if (!transcriptPath) {
          continue;
        }

        const resolvedTp = path.resolve(transcriptPath);
        const inodeKey = getFileInodeKey(resolvedTp);
        if (inodeKey) {
          if (seenFileInodes.has(inodeKey)) {
            continue;
          }
          seenFileInodes.add(inodeKey);
        }

        let stat: fs.Stats;
        try {
          stat = fs.statSync(resolvedTp);
        } catch {
          scanCompleted = false;
          continue;
        }

        rootJsonlSessions.add(sessionId);
        totalSessionsChecked++;

        const fileLen = stat.size;
        const mtimeMs = Math.trunc(stat.mtimeMs);
        const birthtimeMs = params.simulateZeroBirthtime
          ? 0
          : Number.isFinite(stat.birthtimeMs) && stat.birthtimeMs > 0
            ? Math.trunc(stat.birthtimeMs)
            : 0;
        const pHash = canonicalPathHash(resolvedTp);
        const fastCp = fastCheckpointIndex.get(pHash);
        const isUnchanged = Boolean(
          fastCp &&
            fastCp.fileLen === fileLen &&
            fastCp.safeNewlineOffset === (fastCp.logicalEof ?? fastCp.fileLen) &&
            fastCp.mtimeMs === mtimeMs,
        );

        if (isUnchanged && fastCp) {
          skippedO1Count++;
          if (
            typeof fastCp.lastContextTokens === "number" &&
            fastCp.lastContextTokens > 0 &&
            cachedContextTokens === 0
          ) {
            cachedContextTokens = fastCp.lastContextTokens;
            cachedCacheHitRatio = fastCp.lastCacheHitRatio ?? 1;
          }
          continue;
        }

        const sessionSqliteDbPath =
          convDirExists && rootConvDir
            ? path.join(rootConvDir, `${sessionId}.db`)
            : null;

        dirtyCandidates.push({
          kind: "jsonl",
          surface: pair.surface,
          rootId: pair.rootId,
          sessionId,
          filePath: resolvedTp,
          pathHash: pHash,
          pairedDbPath: sessionSqliteDbPath,
          fileLen,
          mtimeMs,
          birthtimeMs,
          alreadyKnownOwner: Boolean(fastCp),
          isUnchanged: false,
          fastCp,
          canonicalKey: `${pair.surface}:${pair.rootId}:${sessionId}:jsonl:${pHash.slice(0, 12)}`,
          earliestStepTsMs: Number.POSITIVE_INFINITY,
          stepCount: 0,
        });
      }
    }

    // Pass 2: Direct `conversations/*.db` fallback for sessions lacking `transcript*.jsonl` in THIS root
    if (convDirExists && rootConvDir) {
      let dbFiles: fs.Dirent[];
      try {
        dbFiles = fs.readdirSync(rootConvDir, { withFileTypes: true });
      } catch {
        scanCompleted = false;
        dbFiles = [];
      }

      for (const dbEnt of dbFiles) {
        if (
          !dbEnt.isFile() ||
          dbEnt.isSymbolicLink() ||
          !dbEnt.name.toLowerCase().endsWith(".db")
        ) {
          continue;
        }
        const lowerName = dbEnt.name.toLowerCase();
        if (lowerName === "conversation_summaries.db") {
          continue;
        }
        const sessionId = dbEnt.name.slice(0, -3);
        if (!sessionId || rootJsonlSessions.has(sessionId)) {
          continue;
        }

        const fullDbPath = path.resolve(path.join(rootConvDir, dbEnt.name));
        const inodeKey = getFileInodeKey(fullDbPath);
        if (inodeKey) {
          if (seenFileInodes.has(inodeKey)) {
            continue;
          }
          seenFileInodes.add(inodeKey);
        }

        let stat: fs.Stats;
        try {
          stat = fs.statSync(fullDbPath);
        } catch {
          scanCompleted = false;
          continue;
        }

        totalSessionsChecked++;

        const fileLen = stat.size;
        const mtimeMs = Math.trunc(stat.mtimeMs);
        const birthtimeMs = params.simulateZeroBirthtime
          ? 0
          : Number.isFinite(stat.birthtimeMs) && stat.birthtimeMs > 0
            ? Math.trunc(stat.birthtimeMs)
            : 0;
        const { walMtimeMs, walSize } = getWalMeta(fullDbPath);
        const pHash = canonicalPathHash(fullDbPath);
        const fastCp = fastCheckpointIndex.get(pHash);
        const isUnchanged = Boolean(
          fastCp &&
            fastCp.fileLen === fileLen &&
            fastCp.mtimeMs === mtimeMs &&
            (fastCp.walMtimeMs ?? 0) === walMtimeMs &&
            (fastCp.walSize ?? 0) === walSize,
        );

        if (isUnchanged && fastCp) {
          skippedO1Count++;
          if (
            typeof fastCp.lastContextTokens === "number" &&
            fastCp.lastContextTokens > 0 &&
            cachedContextTokens === 0
          ) {
            cachedContextTokens = fastCp.lastContextTokens;
            cachedCacheHitRatio = fastCp.lastCacheHitRatio ?? 1;
          }
          continue;
        }

        dirtyCandidates.push({
          kind: "sqlite",
          surface: pair.surface,
          rootId: pair.rootId,
          sessionId,
          filePath: fullDbPath,
          pathHash: pHash,
          pairedDbPath: null,
          fileLen,
          walSize,
          mtimeMs,
          birthtimeMs,
          alreadyKnownOwner: Boolean(fastCp),
          isUnchanged: false,
          fastCp,
          canonicalKey: `${pair.surface}:${pair.rootId}:${sessionId}:sqlite:${pHash.slice(0, 12)}`,
          earliestStepTsMs: Number.POSITIVE_INFINITY,
          stepCount: 0,
        });
      }
    }
  }

  // Phase 2: Pre-extract metadata for dirty candidates (once per file!) and sort deterministically
  // across ALL surfaces so parent sessions ALWAYS precede forks/copies regardless of root order or OS birthtime!
  if (dirtyCandidates.length >= 2) {
    const maxLineBytes = Math.max(
      1024,
      Math.trunc(params.maxLineBytes ?? MAX_JSONL_LINE_BYTES),
    );
    const maxTailBytes = Math.max(
      maxLineBytes,
      Math.trunc(params.maxTailBytes ?? MAX_JSONL_TAIL_BYTES),
    );
    const readCpMetaStmt = params.stateDb.db.prepare(
      `SELECT file_len, logical_eof, mtime_ms, head_sha256, safe_newline_offset, current_inherited_model,
              step_digests_json, rewind_barrier_epoch, last_step_index
       FROM scanner_checkpoints WHERE path_hash = ?`,
    );

    // Extract SQLite candidates in ascending `(fileLen + walSize)` order so smaller active DBs
    // are never starved by a giant WAL hitting the 128 MiB batch snapshot budget.
    const sqliteBySize = dirtyCandidates
      .filter((c) => c.kind === "sqlite")
      .sort((a, b) => a.fileLen + (a.walSize ?? 0) - (b.fileLen + (b.walSize ?? 0)));
    for (const cand of sqliteBySize) {
      const extracted = extractStepsFromConversationSqlite(
        cand.filePath,
        sqliteBatchBudget,
      );
      cand.preExtractedDb = extracted;
      if (extracted.budgetExceeded) {
        budgetExceeded = true;
        scanCompleted = false;
      }
      if (extracted.ok) {
        cand.stepCount = extracted.steps.length;
        let minTs = Number.POSITIVE_INFINITY;
        for (const st of extracted.steps) {
          if (Number.isFinite(st.createdAtMs) && st.createdAtMs > 0 && st.createdAtMs < minTs) {
            minTs = st.createdAtMs;
          }
        }
        cand.earliestStepTsMs = minTs;
      }
    }

    for (const cand of dirtyCandidates) {
      if (cand.kind === "sqlite") {
        continue;
      } else {
        try {
          const cpRow = readCpMetaStmt.get(cand.pathHash) as
            | {
                file_len: number;
                logical_eof?: number | null;
                mtime_ms: number;
                head_sha256: string;
                safe_newline_offset: number;
                current_inherited_model: string;
                step_digests_json: string;
                rewind_barrier_epoch?: number | null;
                last_step_index?: number | null;
              }
            | undefined;
          const batch = readJsonlBatchBounded({
            resolvedPath: cand.filePath,
            fileLen: cand.fileLen,
            mtimeMs: cand.mtimeMs,
            nowMs,
            existingCp: cpRow,
            maxLineBytes,
            maxTailBytes,
          });
          cand.preParsedBatch = batch;

          let minTs = Number.POSITIVE_INFINITY;
          const slotTrackers = new Map<
            string,
            StepSlotSnapshotComparable & {
              readonly slotKey: string;
              readonly revision: number;
            }
          >();
          const slotKeys = new Set<string>();
          let phase2LastStepIdx: number | null = null;
          if (cpRow && !batch.fullRescanned) {
            try {
              const oldDigests = JSON.parse(cpRow.step_digests_json) as Record<
                string,
                StepDigestSnapshot
              >;
              let maxOldIdx = -1;
              for (const [k, d] of Object.entries(oldDigests)) {
                slotKeys.add(k);
                const digTs =
                  typeof d.createdAtMs === "number" &&
                  Number.isFinite(d.createdAtMs) &&
                  d.createdAtMs > 0
                    ? d.createdAtMs
                    : d.occurredMinuteMs;
                if (Number.isFinite(digTs) && digTs > 0 && digTs < minTs) {
                  minTs = digTs;
                }
                const parsed = parseStepSlotKey(k);
                if (parsed) {
                  if (parsed.stepIndex > maxOldIdx) maxOldIdx = parsed.stepIndex;
                  const famKey = formatStepSlotFamilyKey(
                    parsed.stepIndex,
                    parsed.isCompaction,
                    parsed.isCanceled,
                  );
                  const prev = slotTrackers.get(famKey);
                  if (!prev || parsed.revision > prev.revision) {
                    slotTrackers.set(famKey, {
                      slotKey: k,
                      revision: parsed.revision,
                      model: d.model,
                      isCompaction: parsed.isCompaction || d.isCompaction === 1,
                      isCanceled: d.isCanceled === 1,
                      inTokens: d.inTokens,
                      outTokens: d.outTokens,
                      crTokens: d.crTokens,
                      cwTokens: d.cwTokens,
                      createdAtMs: d.createdAtMs,
                      hasExplicitTimestamp: d.hasExplicitTimestamp,
                      requestId: d.requestId,
                      checkpointEpoch: d.checkpointEpoch,
                      occurredMinuteMs: d.occurredMinuteMs,
                    });
                  }
                }
              }
              if (
                typeof cpRow.last_step_index === "number" &&
                Number.isInteger(cpRow.last_step_index)
              ) {
                phase2LastStepIdx = cpRow.last_step_index;
              } else if (maxOldIdx >= 0) {
                phase2LastStepIdx = maxOldIdx;
              }
            } catch {
              // Ignore malformed legacy checkpoint
            }
          }
          for (const st of batch.parsedStepsInBatch) {
            if (Number.isFinite(st.createdAtMs) && st.createdAtMs > 0 && st.createdAtMs < minTs) {
              minTs = st.createdAtMs;
            }
            const intervened =
              phase2LastStepIdx !== null && phase2LastStepIdx !== st.stepIndex;
            phase2LastStepIdx = st.stepIndex;
            const stMinuteMs = Math.floor(st.createdAtMs / 60_000) * 60_000;
            const stIsCompaction = Boolean(st.isCompaction);
            const stIsCanceled = Boolean(st.isCanceled);
            const matched = resolveMatchingSlotForStep(
              slotTrackers,
              st,
              intervened,
            );
            const { familyKey: famKey, latest, isAmendment, slotIsCanceled } = matched;
            if (isAmendment && latest) {
              slotTrackers.set(famKey, {
                ...latest,
                model: st.explicitModel ?? latest.model,
                isCompaction: stIsCompaction,
                isCanceled: stIsCanceled,
                inTokens: st.inputTokens,
                outTokens: st.outputTokens,
                crTokens: st.cacheReadTokens,
                cwTokens: st.cacheWriteTokens,
                createdAtMs: st.createdAtMs,
                hasExplicitTimestamp: st.hasExplicitTimestamp,
                requestId: st.explicitRequestId ?? latest.requestId,
                checkpointEpoch: st.checkpointEpoch,
                occurredMinuteMs: stMinuteMs,
              });
            } else {
              const nextRev = latest ? latest.revision + 1 : 0;
              const nextKey = formatStepSlotKey(
                st.stepIndex,
                nextRev,
                stIsCompaction,
                slotIsCanceled,
              );
              slotKeys.add(nextKey);
              slotTrackers.set(famKey, {
                slotKey: nextKey,
                revision: nextRev,
                model:
                  st.explicitModel ??
                  (st.inheritedModelAtStep !== "unknown"
                    ? st.inheritedModelAtStep
                    : undefined),
                isCompaction: stIsCompaction,
                isCanceled: stIsCanceled,
                inTokens: st.inputTokens,
                outTokens: st.outputTokens,
                crTokens: st.cacheReadTokens,
                cwTokens: st.cacheWriteTokens,
                createdAtMs: st.createdAtMs,
                hasExplicitTimestamp: st.hasExplicitTimestamp,
                requestId: st.explicitRequestId,
                checkpointEpoch: st.checkpointEpoch,
                occurredMinuteMs: stMinuteMs,
              });
            }
          }
          cand.stepCount = slotKeys.size;
          cand.earliestStepTsMs = minTs;
        } catch {
          scanCompleted = false;
        }
      }
    }

    dirtyCandidates.sort(compareCandidateSessionSources);
  }

  // Phase 3: Scan sorted candidates with unified cross-surface fork + cross-endpoint copy dedup
  for (const cand of dirtyCandidates) {
    const res =
      cand.kind === "jsonl"
        ? await scanTranscriptIncremental({
            stateDb: params.stateDb,
            transcriptPath: cand.filePath,
            sessionId: cand.sessionId,
            rootByConversationId: params.rootByConversationId,
            sessionSqliteDbPath: cand.pairedDbPath,
            sqliteBatchBudget,
            fallbackAccountOrBypass: params.fallbackAccountOrBypass,
            familyId: params.familyId,
            privacyMode: params.privacyMode,
            devicePseudonymKey: params.devicePseudonymKey,
            kE2ee: params.kE2ee,
            windowResetByBucketId: params.windowResetByBucketId,
            activeBucketIds: params.activeBucketIds,
            emitWeeklyBucket: params.emitWeeklyBucket,
            priceCatalog: params.priceCatalog,
            fastCheckpointIndex,
            nowMs,
            clockOffsetMs: params.clockOffsetMs,
            surface: cand.surface,
            rootId: cand.rootId,
            maxLineBytes: params.maxLineBytes,
            maxTailBytes: params.maxTailBytes,
            preParsedBatch: cand.preParsedBatch,
          })
        : await scanConversationDbIncremental({
            stateDb: params.stateDb,
            sessionDbPath: cand.filePath,
            sessionId: cand.sessionId,
            rootByConversationId: params.rootByConversationId,
            sqliteBatchBudget,
            fallbackAccountOrBypass: params.fallbackAccountOrBypass,
            familyId: params.familyId,
            privacyMode: params.privacyMode,
            devicePseudonymKey: params.devicePseudonymKey,
            kE2ee: params.kE2ee,
            windowResetByBucketId: params.windowResetByBucketId,
            activeBucketIds: params.activeBucketIds,
            emitWeeklyBucket: params.emitWeeklyBucket,
            priceCatalog: params.priceCatalog,
            fastCheckpointIndex,
            nowMs,
            clockOffsetMs: params.clockOffsetMs,
            surface: cand.surface,
            rootId: cand.rootId,
            preExtractedDb: cand.preExtractedDb,
          });

    if (res.budgetExceeded) {
      budgetExceeded = true;
    }
    if (!res.scanCompleted) {
      scanCompleted = false;
    }
    if (res.skippedO1) {
      skippedO1Count++;
      if (
        res.activeContextTokens !== null &&
        res.activeContextTokens > 0 &&
        cachedContextTokens === 0
      ) {
        cachedContextTokens = res.activeContextTokens;
        cachedCacheHitRatio = res.activeCacheHitRatio;
      }
    } else {
      scannedCount++;
      upsertedQueueEvents += res.upsertedQueueEvents;
      bypassDroppedSteps += res.bypassDroppedSteps;
      newScannedStepsCount += res.newScannedStepsCount;
      newScannedCostMicroUsd += res.newScannedCostMicroUsd;
      deduplicatedStepsCount += res.deduplicatedStepsCount;
      oversizedLinesSkipped += res.oversizedLinesSkipped ?? 0;
      if (res.newScannedStepsByBucket) {
        for (const [bucketId, delta] of Object.entries(
          res.newScannedStepsByBucket,
        )) {
          const acc = newScannedStepsByBucket[bucketId] ?? {
            stepsCount: 0,
            costMicroUsd: 0,
          };
          acc.stepsCount += delta.stepsCount;
          acc.costMicroUsd += delta.costMicroUsd;
          newScannedStepsByBucket[bucketId] = acc;
        }
      }
      if (res.activeContextTokens !== null && res.activeContextTokens > 0) {
        scannedContextTokens = res.activeContextTokens;
        scannedCacheHitRatio = res.activeCacheHitRatio;
      }
    }
  }

  const scannedSurfaces = CANONICAL_SURFACE_ORDER.filter((s) =>
    scannedSurfacesSet.has(s),
  );

  return {
    totalSessionsChecked,
    skippedO1Count,
    scannedCount,
    upsertedQueueEvents,
    bypassDroppedSteps,
    latestContextTokens:
      scannedContextTokens > 0 ? scannedContextTokens : cachedContextTokens,
    latestCacheHitRatio:
      scannedContextTokens > 0 ? scannedCacheHitRatio : cachedCacheHitRatio,
    scanCompleted,
    usageThroughAtMs: scanCompleted ? nowMs : 0,
    scannedSurfaces,
    newScannedStepsCount,
    newScannedCostMicroUsd,
    deduplicatedStepsCount,
    oversizedLinesSkipped,
    ...(budgetExceeded ? { budgetExceeded: true } : {}),
    newScannedStepsByBucket,
  };
}
