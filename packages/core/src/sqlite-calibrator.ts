import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import {
  decodeCompactionCheckpointTokens,
  decodeGenMetadataBlob,
  decodeStepCompletionTimestampMs,
  decodeStepCreatedTimestampMs,
  decodeStepDirectUsageMetadata,
  decodeStepGenMetadataIndex,
  decodeStepStrictCompletionTimestampMs,
  getGlobalLsSchemaHealth,
} from "./protobuf-lite.ts";
import { loadSqliteSync } from "./quiet-sqlite-warning.ts";
import type { LsSchemaHealth } from "./schemas.ts";
import {
  ensureDirSync,
  safeCopyFileSync,
  safeRemoveRecursiveSync,
} from "./win32-fs-safe.ts";

export const MAX_SINGLE_DB_SNAPSHOT_BYTES = 64 * 1024 * 1024; // 64 MiB per DB (`docs/03` §3.2(3))
export const MAX_BATCH_SNAPSHOT_BYTES = 128 * 1024 * 1024; // 128 MiB per scan batch
export const SQLITE_READ_BUSY_TIMEOUT_MS = 5_000;

/**
 * Computes deterministic 22-char base64url SHA-256 digest of a raw SQLite metadata blob
 * (matches reference `sha256(rawMetadataBlob).base64url.slice(0, 22)`).
 */
export function computeMetadataBlobDigest(blob: Uint8Array): string {
  return createHash("sha256").update(blob).digest("base64url").slice(0, 22);
}

/**
 * Combines a 22-char base blob digest with its per-session occurrence ordinal (`:0`, `:1`, ...)
 * so genuinely repeated identical turns within one conversation are NEVER dropped.
 */
export function formatStepFingerprint(
  baseDigest: string,
  ordinal: number,
): string {
  const safeOrd =
    Number.isInteger(ordinal) && ordinal >= 0 ? ordinal : 0;
  return `${baseDigest}:${safeOrd}`;
}

function computeSqliteStepBlobDigest(
  metaBytes: Uint8Array | null,
  genBytes: Uint8Array | null,
  hasDirectUsageInMeta: boolean,
): string | null {
  if (metaBytes && metaBytes.byteLength > 0) {
    if (hasDirectUsageInMeta || !genBytes || genBytes.byteLength === 0) {
      return computeMetadataBlobDigest(metaBytes);
    }
    // When `steps.metadata` is only a tiny `gen_metadata` index pointer without embedded usage,
    // combine both blobs so two independent sessions with identical idx=1 never falsely collide,
    // while forks/copies carrying both blobs still produce the exact same deterministic digest.
    const combined = new Uint8Array(metaBytes.byteLength + 1 + genBytes.byteLength);
    combined.set(metaBytes, 0);
    combined[metaBytes.byteLength] = 0x00;
    combined.set(genBytes, metaBytes.byteLength + 1);
    return computeMetadataBlobDigest(combined);
  }
  if (genBytes && genBytes.byteLength > 0) {
    return computeMetadataBlobDigest(genBytes);
  }
  return null;
}

function applyBusyTimeoutPragma(db: DatabaseSync): void {
  try {
    db.exec(`PRAGMA busy_timeout = ${SQLITE_READ_BUSY_TIMEOUT_MS};`);
  } catch {
    // Immutable / read-only connections already receive the constructor `timeout` option
  }
}

export interface SqliteScanBatchBudget {
  bytesCopiedSoFar: number;
  readonly maxSingleDbBytes?: number;
  readonly maxBatchBytes?: number;
  readonly tempRootDir?: string;
}

function getFileStatOrZero(filePath: string): fs.Stats | null {
  try {
    return fs.statSync(filePath);
  } catch {
    return null;
  }
}

function buildStatFingerprint(stat: fs.Stats): string {
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
}

function toImmutableSqliteUri(filePath: string): string {
  const fileUrl = pathToFileURL(path.resolve(filePath)).href;
  return `${fileUrl.replace(/^file:\/\/\//, "file:/")}?mode=ro&immutable=1`;
}

function copyHotDbSnapshotAndQuery<T>(
  resolvedDbPath: string,
  walPath: string,
  walSize: number,
  dbSize: number,
  budget: SqliteScanBatchBudget,
  queryFn: (db: DatabaseSync) => T,
): T {
  const maxSingle = budget.maxSingleDbBytes ?? MAX_SINGLE_DB_SNAPSHOT_BYTES;
  const maxBatch = budget.maxBatchBytes ?? MAX_BATCH_SNAPSHOT_BYTES;
  const totalCopyBytes = dbSize + walSize;

  if (totalCopyBytes > maxSingle) {
    throw new RangeError(
      `Active WAL database exceeds single-DB snapshot cap (${totalCopyBytes} > ${maxSingle})`,
    );
  }
  if (budget.bytesCopiedSoFar + totalCopyBytes > maxBatch) {
    throw new RangeError(
      `Batch WAL snapshot budget exhausted (${budget.bytesCopiedSoFar + totalCopyBytes} > ${maxBatch})`,
    );
  }

  const tempBase = budget.tempRootDir ?? os.tmpdir();
  ensureDirSync(tempBase);
  const snapDir = path.join(tempBase, `agy-fc-ro-${randomUUID()}`);
  ensureDirSync(snapDir);

  const snapDbPath = path.join(snapDir, "snapshot.db");
  const snapWalPath = path.join(snapDir, "snapshot.db-wal");

  let db: DatabaseSync | null = null;
  try {
    safeCopyFileSync(resolvedDbPath, snapDbPath);
    if (walSize > 0 && fs.existsSync(walPath)) {
      safeCopyFileSync(walPath, snapWalPath);
    }
    budget.bytesCopiedSoFar += totalCopyBytes;

    // Open isolated snapshot copy in `%TEMP%` so WAL merges locally with 0 locks on the live IDE session DB!
    const { DatabaseSync: SqliteDatabaseSync } = loadSqliteSync();
    db = new SqliteDatabaseSync(snapDbPath, {
      open: true,
      timeout: SQLITE_READ_BUSY_TIMEOUT_MS,
    });
    applyBusyTimeoutPragma(db);
    return queryFn(db);
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close error on snapshot
    }
    safeRemoveRecursiveSync(snapDir);
  }
}

/**
 * Windows Lock-Free Read-Only SQLite Opener (`docs/03` §3.2(3) & `audit/02` §1.3 `openReadOnlyDatabase`):
 * 1) Cold DB (`no -journal` and absent/0-byte `-wal`): zero-copy `file:<path>?mode=ro&immutable=1` with pre/post stat fingerprint check.
 *    If the DB wakes up mid-read (fingerprint changed), transparently falls back to isolated `%TEMP%` snapshot!
 * 2) Active WAL DB (`-journal` or non-empty `-wal`): copies `.db` + `.db-wal` to `%TEMP%\agy-fc-ro-<uuid>\` (`<= 64 MiB` / `128 MiB` cap),
 *    queries the private snapshot with **0 `-shm` touch and 0 `SQLITE_BUSY` interference** on `language_server`, and cleans up in `finally`!
 */
export function openReadOnlyDatabase<T>(
  dbPath: string,
  queryFn: (db: DatabaseSync) => T,
  batchBudget?: SqliteScanBatchBudget,
): T {
  const resolvedDbPath = path.resolve(dbPath);
  const statBefore = getFileStatOrZero(resolvedDbPath);
  if (!statBefore || !statBefore.isFile()) {
    throw new Error(`SQLite file not found: ${resolvedDbPath}`);
  }

  const journalPath = `${resolvedDbPath}-journal`;
  const walPath = `${resolvedDbPath}-wal`;
  const hasJournal = fs.existsSync(journalPath);
  const walStat = getFileStatOrZero(walPath);
  const walSize = walStat ? walStat.size : 0;

  const budget: SqliteScanBatchBudget = batchBudget ?? { bytesCopiedSoFar: 0 };

  if (!hasJournal && walSize === 0) {
    const fpBefore = buildStatFingerprint(statBefore);
    let roDb: DatabaseSync | null = null;
    try {
      const { DatabaseSync: SqliteDatabaseSync } = loadSqliteSync();
      roDb = new SqliteDatabaseSync(toImmutableSqliteUri(resolvedDbPath), {
        open: true,
        readOnly: true,
        timeout: SQLITE_READ_BUSY_TIMEOUT_MS,
      });
      applyBusyTimeoutPragma(roDb);
      const result = queryFn(roDb);
      roDb.close();
      roDb = null;

      const statAfter = getFileStatOrZero(resolvedDbPath);
      const walAfter = getFileStatOrZero(walPath);
      if (
        statAfter &&
        buildStatFingerprint(statAfter) === fpBefore &&
        (!walAfter || walAfter.size === 0)
      ) {
        return result;
      }
      // File woke up concurrently during immutable read -> retry cleanly via `%TEMP%` snapshot
    } catch {
      try {
        roDb?.close();
      } catch {
        // Ignore
      }
    }

    const latestStat = getFileStatOrZero(resolvedDbPath) ?? statBefore;
    const latestWal = getFileStatOrZero(walPath);
    return copyHotDbSnapshotAndQuery(
      resolvedDbPath,
      walPath,
      latestWal ? latestWal.size : 0,
      latestStat.size,
      budget,
      queryFn,
    );
  }

  return copyHotDbSnapshotAndQuery(
    resolvedDbPath,
    walPath,
    walSize,
    statBefore.size,
    budget,
    queryFn,
  );
}

export interface SessionSqliteCalibrationResult {
  readonly calibrated: boolean;
  /** Map of `stepIndex -> thinkingTokens` extracted strictly from verified Protobuf `usage` tag 9 (`B-11`). */
  readonly stepThinkingTokens: ReadonlyMap<number, number>;
  /** Map of `stepIndex -> true` when `outputTokens` already includes `thinkingTokens` (prevents double-billing). */
  readonly stepThinkingAlreadyInOutput: ReadonlyMap<number, boolean>;
  /** Map of `stepIndex -> fallback modelName` extracted from `gen_metadata` (`field 1 -> 21 / 19`). */
  readonly stepModels: ReadonlyMap<number, string>;
  /** Map of `stepIndex -> exact ms creation timestamp` (`steps.metadata` `tag 1` ONLY). */
  readonly stepCreatedAtMs?: ReadonlyMap<number, number>;
  /** Map of `stepIndex -> step completion timestamp ms` (`steps.metadata` `tag 8` / `tag 7`). */
  readonly stepCompletedAtMs: ReadonlyMap<number, number>;
  /** Map of `stepIndex -> strict step completion timestamp ms` (`steps.metadata` `tag 8` ONLY, never `tag 7`). */
  readonly stepStrictCompletedAtMs?: ReadonlyMap<number, number>;
  /** Map of `stepIndex -> SQLite step_type` (`15` planner turn or `23` billed compaction). */
  readonly stepTypes?: ReadonlyMap<number, number>;
  /** Map of `stepIndex -> deterministic stepFingerprint` (`sha256(rawMetadataBlob).base64url.slice(0,22):ordinal`). */
  readonly stepFingerprints?: ReadonlyMap<number, string>;
  /** Map of `stepIndex -> base 22-char metadata blob digest` without repeat ordinal. */
  readonly stepBlobDigests?: ReadonlyMap<number, string>;
  /** Sum of hidden background compaction tokens (`steps` `step_type = 23`). */
  readonly compactionTokensTotal: number;
  /** Latest Protobuf wire schema drift health snapshot (`D-10`). */
  readonly schemaHealth?: LsSchemaHealth;
  /** True when snapshot copy failed due to the 64 MiB single-DB or 128 MiB batch WAL cap. */
  readonly budgetExceeded?: boolean;
}

function isThinkingAlreadyInOutput(
  outputTokens: number,
  thinkingTokens: number,
  responseTokens: number,
): boolean {
  if (thinkingTokens <= 0) return false;
  return responseTokens > 0
    ? outputTokens >= thinkingTokens + responseTokens
    : outputTokens === thinkingTokens;
}

function toUint8Array(val: unknown): Uint8Array | null {
  if (val instanceof Uint8Array) {
    return val;
  }
  if (Buffer.isBuffer(val)) {
    return new Uint8Array(val);
  }
  return null;
}

/**
 * Tier-B Optional SQLite Calibrator (`docs/03` §3.2(3)):
 * Supplements Tier-A JSONL with `thinkingTokens`, `step_type = 23` compaction tokens, and 3rd-tier historical model names.
 * Wrapped in non-fatal `try/catch` so any internal Antigravity `.db` schema change gracefully degrades to Tier-A JSONL!
 */
export function calibrateSessionFromSqlite(
  sessionDbPath: string,
  batchBudget?: SqliteScanBatchBudget,
): SessionSqliteCalibrationResult {
  const emptyResult: SessionSqliteCalibrationResult = {
    calibrated: false,
    stepThinkingTokens: new Map(),
    stepThinkingAlreadyInOutput: new Map(),
    stepModels: new Map(),
    stepCreatedAtMs: new Map(),
    stepCompletedAtMs: new Map(),
    stepStrictCompletedAtMs: new Map(),
    stepTypes: new Map(),
    stepFingerprints: new Map(),
    stepBlobDigests: new Map(),
    compactionTokensTotal: 0,
    schemaHealth: getGlobalLsSchemaHealth(),
  };

  if (!fs.existsSync(sessionDbPath)) {
    return emptyResult;
  }

  try {
    return openReadOnlyDatabase(
      sessionDbPath,
      (db) => {
        const tablesRows = db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all() as Array<{ name?: string }>;
        const tableNames = new Set(
          tablesRows.map((r) => String(r.name ?? "")),
        );

        const genByIdx = new Map<
          number,
          {
            modelName: string | null;
            thinkingTokens: number | null;
            thinkingAlreadyInOutput: boolean;
            rawBytes: Uint8Array;
          }
        >();

        if (tableNames.has("gen_metadata")) {
          const genRows = db
            .prepare("SELECT idx, data FROM gen_metadata ORDER BY idx ASC")
            .all() as Array<{ idx?: number; data?: unknown }>;
          for (const row of genRows) {
            if (typeof row.idx !== "number") {
              continue;
            }
            const bytes = toUint8Array(row.data);
            if (!bytes) {
              continue;
            }
            const decoded = decodeGenMetadataBlob(bytes);
            const think = decoded.thinkingTokens ?? 0;
            const outTok = decoded.outputTokens ?? 0;
            const respTok = decoded.responseTokens ?? 0;
            // If outputTokens already covers both thinkingTokens and responseTokens (including
            // proto3-omitted responseTokens=0 on thinking-only turns where outTok === think),
            // NEVER double-bill thinking!
            const thinkingAlreadyInOutput = isThinkingAlreadyInOutput(
              outTok,
              think,
              respTok,
            );
            genByIdx.set(row.idx, {
              modelName: decoded.modelName,
              thinkingTokens: decoded.thinkingTokens,
              thinkingAlreadyInOutput,
              rawBytes: bytes,
            });
          }
        }

        const stepThinkingTokens = new Map<number, number>();
        const stepThinkingAlreadyInOutput = new Map<number, boolean>();
        const stepModels = new Map<number, string>();
        const stepCreatedAtMs = new Map<number, number>();
        const stepCompletedAtMs = new Map<number, number>();
        const stepStrictCompletedAtMs = new Map<number, number>();
        const stepTypes = new Map<number, number>();
        const stepFingerprints = new Map<number, string>();
        const stepBlobDigests = new Map<number, string>();
        const digestRepeatCounts = new Map<string, number>();
        const consumedGenIndices = new Set<number>();
        let compactionTokensTotal = 0;
        let stepRowCount = 0;

        const recordStepFingerprint = (stepIdx: number, baseDigest: string | null) => {
          if (!baseDigest) return;
          const ordinal = digestRepeatCounts.get(baseDigest) ?? 0;
          digestRepeatCounts.set(baseDigest, ordinal + 1);
          stepBlobDigests.set(stepIdx, baseDigest);
          stepFingerprints.set(stepIdx, formatStepFingerprint(baseDigest, ordinal));
        };

        if (tableNames.has("steps")) {
          const stepCols = new Set(
            (
              db
                .prepare("PRAGMA table_info(steps)")
                .all() as Array<{ name?: string }>
            ).map((c) => String(c.name ?? "")),
          );
          const hasStatusCol = stepCols.has("status");
          const stepRows = db
            .prepare(
              hasStatusCol
                ? "SELECT idx, step_type, status, metadata FROM steps WHERE step_type IN (15, 23) ORDER BY idx ASC"
                : "SELECT idx, step_type, metadata FROM steps WHERE step_type IN (15, 23) ORDER BY idx ASC",
            )
            .all() as Array<{
            idx?: number;
            step_type?: number;
            status?: number | null;
            metadata?: unknown;
          }>;
          stepRowCount = stepRows.length;
          const hasAnyExplicitGenLink = stepRows.some((r) => {
            const mb = toUint8Array(r.metadata);
            return mb ? decodeStepGenMetadataIndex(mb) !== null : false;
          });

          for (const sRow of stepRows) {
            const stepIdx = typeof sRow.idx === "number" ? sRow.idx : -1;
            const metaBytes = toUint8Array(sRow.metadata);

            if (sRow.step_type === 23) {
              const direct = metaBytes
                ? decodeStepDirectUsageMetadata(metaBytes)
                : null;
              if (metaBytes && stepIdx >= 0) {
                const createdMs = decodeStepCreatedTimestampMs(metaBytes);
                if (createdMs !== null && createdMs > 0) {
                  stepCreatedAtMs.set(stepIdx, createdMs);
                }
                const completedMs = decodeStepCompletionTimestampMs(metaBytes);
                if (completedMs !== null && completedMs > 0) {
                  stepCompletedAtMs.set(stepIdx, completedMs);
                }
                const strictCompletedMs =
                  decodeStepStrictCompletionTimestampMs(metaBytes);
                if (strictCompletedMs !== null && strictCompletedMs > 0) {
                  stepStrictCompletedAtMs.set(stepIdx, strictCompletedMs);
                }
              }
              const isBilledStatus =
                stepIdx >= 0 &&
                (!hasStatusCol ||
                  typeof sRow.status !== "number" ||
                  BILLED_STEP_STATUSES.has(sRow.status));
              const explicitGenIdx =
                isBilledStatus && metaBytes
                  ? decodeStepGenMetadataIndex(metaBytes)
                  : null;
              // Modern Antigravity `step_type = 23` embeds its own usage & model in `tag 9` (`direct`),
              // while `tag 20 -> tag 3` holds the counter for the NEXT `step_type = 15` turn.
              // Only fall back to `gen_metadata` when `direct` is absent.
              const gen =
                isBilledStatus && !direct && explicitGenIdx !== null
                  ? genByIdx.get(explicitGenIdx)
                  : undefined;
              // Only accumulate legacy unbilled compaction checkpoint tokens when neither `direct`
              // nor `gen` will bill this compaction step as `isCompaction: 1`.
              if (metaBytes && !(isBilledStatus && (direct || gen))) {
                compactionTokensTotal += decodeCompactionCheckpointTokens(metaBytes);
              }
              if (isBilledStatus && (direct || gen)) {
                stepTypes.set(stepIdx, 23);
                if (gen && explicitGenIdx !== null) {
                  consumedGenIndices.add(explicitGenIdx);
                }
                if (gen) {
                  if (
                    typeof gen.thinkingTokens === "number" &&
                    gen.thinkingTokens > 0
                  ) {
                    stepThinkingTokens.set(stepIdx, gen.thinkingTokens);
                    stepThinkingAlreadyInOutput.set(
                      stepIdx,
                      gen.thinkingAlreadyInOutput,
                    );
                  }
                  if (gen.modelName) {
                    stepModels.set(stepIdx, gen.modelName);
                  }
                } else if (direct) {
                  if (direct.thinkingTokens > 0) {
                    stepThinkingTokens.set(stepIdx, direct.thinkingTokens);
                    stepThinkingAlreadyInOutput.set(
                      stepIdx,
                      isThinkingAlreadyInOutput(
                        direct.outputTokens,
                        direct.thinkingTokens,
                        direct.responseTokens,
                      ),
                    );
                  }
                  if (direct.modelName) {
                    stepModels.set(stepIdx, direct.modelName);
                  }
                }
                recordStepFingerprint(
                  stepIdx,
                  computeSqliteStepBlobDigest(
                    metaBytes,
                    gen?.rawBytes ?? null,
                    Boolean(direct),
                  ),
                );
              }
            } else if (sRow.step_type === 15 && stepIdx >= 0) {
              // Retain `status = 5` (compacted billed steps) along with completed/terminal statuses (3, 6, 7) or null.
              if (
                hasStatusCol &&
                typeof sRow.status === "number" &&
                !BILLED_STEP_STATUSES.has(sRow.status)
              ) {
                continue;
              }
              stepTypes.set(stepIdx, 15);
              if (metaBytes) {
                const createdMs = decodeStepCreatedTimestampMs(metaBytes);
                if (createdMs !== null && createdMs > 0) {
                  stepCreatedAtMs.set(stepIdx, createdMs);
                }
                const completedMs = decodeStepCompletionTimestampMs(metaBytes);
                if (completedMs !== null && completedMs > 0) {
                  stepCompletedAtMs.set(stepIdx, completedMs);
                }
                const strictCompletedMs =
                  decodeStepStrictCompletionTimestampMs(metaBytes);
                if (strictCompletedMs !== null && strictCompletedMs > 0) {
                  stepStrictCompletedAtMs.set(stepIdx, strictCompletedMs);
                }
              }
              const direct = metaBytes
                ? decodeStepDirectUsageMetadata(metaBytes)
                : null;
              const explicitGenIdx = metaBytes
                ? decodeStepGenMetadataIndex(metaBytes)
                : null;
              const gen =
                explicitGenIdx !== null
                  ? genByIdx.get(explicitGenIdx)
                  : !hasAnyExplicitGenLink
                    ? genByIdx.get(stepIdx)
                    : undefined;
              if (gen) {
                consumedGenIndices.add(
                  explicitGenIdx !== null ? explicitGenIdx : stepIdx,
                );
                if (
                  typeof gen.thinkingTokens === "number" &&
                  gen.thinkingTokens > 0
                ) {
                  stepThinkingTokens.set(stepIdx, gen.thinkingTokens);
                  stepThinkingAlreadyInOutput.set(
                    stepIdx,
                    gen.thinkingAlreadyInOutput,
                  );
                }
                if (gen.modelName) {
                  stepModels.set(stepIdx, gen.modelName);
                }
              } else if (direct) {
                if (direct.thinkingTokens > 0) {
                  stepThinkingTokens.set(stepIdx, direct.thinkingTokens);
                  stepThinkingAlreadyInOutput.set(
                    stepIdx,
                    isThinkingAlreadyInOutput(
                      direct.outputTokens,
                      direct.thinkingTokens,
                      direct.responseTokens,
                    ),
                  );
                }
                if (direct.modelName) {
                  stepModels.set(stepIdx, direct.modelName);
                }
              }
              recordStepFingerprint(
                stepIdx,
                computeSqliteStepBlobDigest(
                  metaBytes,
                  gen?.rawBytes ?? null,
                  Boolean(direct),
                ),
              );
            }
          }
        }

        // Only synthesize direct `gen_metadata.idx` rows when `steps` returned zero rows (legacy schema).
        if (stepRowCount === 0 && genByIdx.size > 0) {
          for (const [gIdx, gen] of genByIdx.entries()) {
            if (consumedGenIndices.has(gIdx)) {
              continue;
            }
            if (
              !stepThinkingTokens.has(gIdx) &&
              typeof gen.thinkingTokens === "number" &&
              gen.thinkingTokens > 0
            ) {
              stepThinkingTokens.set(gIdx, gen.thinkingTokens);
              stepThinkingAlreadyInOutput.set(gIdx, gen.thinkingAlreadyInOutput);
            }
            if (!stepModels.has(gIdx) && gen.modelName) {
              stepModels.set(gIdx, gen.modelName);
            }
            if (!stepFingerprints.has(gIdx)) {
              recordStepFingerprint(
                gIdx,
                computeSqliteStepBlobDigest(null, gen.rawBytes, false),
              );
            }
          }
        }

        return {
          calibrated: true,
          stepThinkingTokens,
          stepThinkingAlreadyInOutput,
          stepModels,
          stepCreatedAtMs,
          stepCompletedAtMs,
          stepStrictCompletedAtMs,
          stepTypes,
          stepFingerprints,
          stepBlobDigests,
          compactionTokensTotal,
          schemaHealth: getGlobalLsSchemaHealth(),
        };
      },
      batchBudget,
    );
  } catch (err) {
    if (err instanceof RangeError) {
      return { ...emptyResult, budgetExceeded: true };
    }
    return emptyResult;
  }
}

export interface ConversationSummaryIndexSnapshot {
  readonly hasParentIndex?: boolean;
  readonly parentByConversationId: ReadonlyMap<string, string>;
  readonly rootByConversationId: ReadonlyMap<string, string>;
  readonly notFullyIdleConversationIds: ReadonlySet<string>;
}

/**
 * Lock-freely reads `%USERPROFILE%\.gemini\antigravity\conversation_summaries.db` (`conversation_summaries` & `conversation_parents`)
 * to discover nested subagent / Swarm worker topology and `not_fully_idle` flags (`docs/03` §3.1(2)).
 */
export function readConversationSummariesIndex(
  summariesDbPath: string,
  batchBudget?: SqliteScanBatchBudget,
): ConversationSummaryIndexSnapshot {
  let hasParentIndex = false;
  const parentMap = new Map<string, string>();
  const rootMap = new Map<string, string>();
  const notIdleSet = new Set<string>();

  if (!fs.existsSync(summariesDbPath)) {
    return {
      parentByConversationId: parentMap,
      rootByConversationId: rootMap,
      notFullyIdleConversationIds: notIdleSet,
    };
  }

  try {
    openReadOnlyDatabase(
      summariesDbPath,
      (db) => {
        const tables = new Set(
          (
            db
              .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
              .all() as Array<{ name?: string }>
          ).map((r) => String(r.name ?? "")),
        );

        if (tables.has("conversation_parents")) {
          hasParentIndex = true;
          const rows = db
            .prepare(
              "SELECT conversation_id, parent_id FROM conversation_parents",
            )
            .all() as Array<{ conversation_id?: string; parent_id?: string }>;
          for (const r of rows) {
            if (r.conversation_id && r.parent_id) {
              parentMap.set(r.conversation_id, r.parent_id);
            }
          }
        }

        if (tables.has("conversation_summaries")) {
          const cols = new Set(
            (
              db
                .prepare("PRAGMA table_info(conversation_summaries)")
                .all() as Array<{ name?: string }>
            ).map((c) => String(c.name ?? "")),
          );

          const hasParentCol = cols.has("parent_conversation_id");
          if (hasParentCol) hasParentIndex = true;
          const hasNotIdleCol = cols.has("not_fully_idle");
          const selectCols = [
            "conversation_id",
            ...(hasParentCol ? ["parent_conversation_id"] : []),
            ...(hasNotIdleCol ? ["not_fully_idle"] : []),
          ].join(", ");

          const rows = db
            .prepare(`SELECT ${selectCols} FROM conversation_summaries`)
            .all() as Array<{
            conversation_id?: string;
            parent_conversation_id?: string | null;
            not_fully_idle?: number | boolean | null;
          }>;

          for (const r of rows) {
            if (!r.conversation_id) {
              continue;
            }
            if (r.parent_conversation_id && !parentMap.has(r.conversation_id)) {
              parentMap.set(r.conversation_id, r.parent_conversation_id);
            }
            if (r.not_fully_idle) {
              notIdleSet.add(r.conversation_id);
            }
          }
        }
      },
      batchBudget,
    );

    // Resolve transitive root conversation IDs with cycle guard
    for (const childId of parentMap.keys()) {
      let curr = childId;
      const visited = new Set<string>([curr]);
      while (parentMap.has(curr)) {
        const next = parentMap.get(curr)!;
        if (visited.has(next)) {
          break;
        }
        visited.add(next);
        curr = next;
      }
      rootMap.set(childId, curr);
    }
  } catch {
    hasParentIndex = false;
    // Non-fatal fallback
  }

  return {
    hasParentIndex,
    parentByConversationId: parentMap,
    rootByConversationId: rootMap,
    notFullyIdleConversationIds: notIdleSet,
  };
}

export interface ExtractedConversationDbStep {
  readonly stepIndex: number;
  /** SQLite step_type: `15` for model planner turns, `23` for billed compaction LLM turns. */
  readonly stepType?: number;
  readonly model: string;
  readonly createdAtMs: number;
  /** Finalized completion timestamp (`steps.metadata` `tag 8` / `tag 7`) when available. */
  readonly completedAtMs?: number | null;
  /** Strict finalized completion timestamp (`steps.metadata` `tag 8` ONLY, never `tag 7`). */
  readonly strictCompletedAtMs?: number | null;
  readonly status: number | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly thinkingTokens: number;
  readonly thinkingAlreadyInOutput: boolean;
  /** Raw 22-char base64url SHA-256 digest of the step metadata blob (without ordinal). */
  readonly stepBlobDigest?: string;
  /** Deterministic step fingerprint: `<baseDigest>:<perSessionOrdinal>` (`:0`, `:1`, ...). */
  readonly stepFingerprint?: string;
}

export interface ExtractedConversationDbResult {
  readonly ok: boolean;
  readonly steps: readonly ExtractedConversationDbStep[];
  readonly compactionTokensTotal: number;
  readonly schemaHealth?: LsSchemaHealth;
  readonly budgetExceeded?: boolean;
}

function normalizeDbTimestampMs(raw: unknown, fallbackMs: number): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    // Handle Unix seconds vs milliseconds
    return raw < 10_000_000_000 ? Math.trunc(raw * 1000) : Math.trunc(raw);
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    const trimmed = raw.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const num = Number(trimmed);
      if (Number.isFinite(num) && num > 0) {
        return num < 10_000_000_000 ? Math.trunc(num * 1000) : Math.trunc(num);
      }
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.trunc(parsed);
    }
  }
  return fallbackMs;
}

const BILLED_STEP_STATUSES = new Set([3, 5, 6, 7]);

/**
 * Direct `conversations/*.db` fallback extractor (v0.7.0 P0-12 / 01-P0-3):
 * Used when a session has no `transcript*.jsonl` (e.g., IDE/CLI/hosted roots that only emit SQLite DBs).
 * Preserves lock-free Windows `%TEMP%` snapshot copy via `openReadOnlyDatabase()` and retains `status = 5`
 * compacted billed steps alongside completed statuses (3, 6, 7).
 */
export function extractStepsFromConversationSqlite(
  sessionDbPath: string,
  batchBudget?: SqliteScanBatchBudget,
): ExtractedConversationDbResult {
  const emptyResult: ExtractedConversationDbResult = {
    ok: false,
    steps: [],
    compactionTokensTotal: 0,
    schemaHealth: getGlobalLsSchemaHealth(),
  };

  if (!fs.existsSync(sessionDbPath)) {
    return emptyResult;
  }

  let fallbackTimeMs = Date.now();
  try {
    const stat = fs.statSync(sessionDbPath);
    if (Number.isFinite(stat.mtimeMs) && stat.mtimeMs > 0) {
      fallbackTimeMs = Math.trunc(stat.mtimeMs);
    }
  } catch {
    // Keep Date.now() fallback
  }

  try {
    return openReadOnlyDatabase(
      sessionDbPath,
      (db) => {
        const tablesRows = db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all() as Array<{ name?: string }>;
        const tableNames = new Set(
          tablesRows.map((r) => String(r.name ?? "")),
        );

        const genByIdx = new Map<
          number,
          {
            modelName: string | null;
            inputTokens: number;
            outputTokens: number;
            cacheReadTokens: number;
            thinkingTokens: number;
            thinkingAlreadyInOutput: boolean;
            rawBytes: Uint8Array;
          }
        >();

        if (tableNames.has("gen_metadata")) {
          const genRows = db
            .prepare("SELECT idx, data FROM gen_metadata ORDER BY idx ASC")
            .all() as Array<{ idx?: number; data?: unknown }>;
          for (const row of genRows) {
            if (typeof row.idx !== "number") {
              continue;
            }
            const bytes = toUint8Array(row.data);
            if (!bytes) {
              continue;
            }
            const decoded = decodeGenMetadataBlob(bytes);
            const think = decoded.thinkingTokens ?? 0;
            const outTok = decoded.outputTokens ?? 0;
            const respTok = decoded.responseTokens ?? 0;
            const thinkingAlreadyInOutput = isThinkingAlreadyInOutput(
              outTok,
              think,
              respTok,
            );
            genByIdx.set(row.idx, {
              modelName: decoded.modelName,
              inputTokens: decoded.inputTokens ?? 0,
              outputTokens: outTok,
              cacheReadTokens: decoded.cacheReadTokens ?? 0,
              thinkingTokens: think,
              thinkingAlreadyInOutput,
              rawBytes: bytes,
            });
          }
        }

        const extractedSteps: ExtractedConversationDbStep[] = [];
        const consumedGenIndices = new Set<number>();
        const digestRepeatCounts = new Map<string, number>();
        let compactionTokensTotal = 0;
        let stepRowCount = 0;

        const nextStepFingerprint = (
          metaBytes: Uint8Array | null,
          genBytes: Uint8Array | null,
          hasDirectUsageInMeta: boolean,
          fallbackKey: string,
        ): { stepBlobDigest: string; stepFingerprint: string } => {
          const baseDigest =
            computeSqliteStepBlobDigest(metaBytes, genBytes, hasDirectUsageInMeta) ??
            createHash("sha256").update(fallbackKey).digest("base64url").slice(0, 22);
          const ordinal = digestRepeatCounts.get(baseDigest) ?? 0;
          digestRepeatCounts.set(baseDigest, ordinal + 1);
          return {
            stepBlobDigest: baseDigest,
            stepFingerprint: formatStepFingerprint(baseDigest, ordinal),
          };
        };

        if (tableNames.has("steps")) {
          const stepCols = new Set(
            (
              db
                .prepare("PRAGMA table_info(steps)")
                .all() as Array<{ name?: string }>
            ).map((c) => String(c.name ?? "")),
          );
          const hasStatus = stepCols.has("status");
          const timeCol = stepCols.has("created_at_ms")
            ? "created_at_ms"
            : stepCols.has("created_at")
              ? "created_at"
              : stepCols.has("updated_at_ms")
                ? "updated_at_ms"
                : stepCols.has("updated_at")
                  ? "updated_at"
                  : stepCols.has("timestamp")
                    ? "timestamp"
                    : null;

          const selectParts = [
            "idx",
            "step_type",
            ...(hasStatus ? ["status"] : []),
            ...(timeCol ? [`${timeCol} AS ts_val`] : []),
            "metadata",
          ];
          const stepRows = db
            .prepare(
              `SELECT ${selectParts.join(", ")} FROM steps WHERE step_type IN (15, 23) ORDER BY idx ASC`,
            )
            .all() as Array<{
            idx?: number;
            step_type?: number;
            status?: number | null;
            ts_val?: unknown;
            metadata?: unknown;
          }>;
          stepRowCount = stepRows.length;
          const hasAnyExplicitGenLink = stepRows.some((r) => {
            const mb = toUint8Array(r.metadata);
            return mb ? decodeStepGenMetadataIndex(mb) !== null : false;
          });

          const resolveDbStepCreatedAtMs = (
            tsVal: unknown,
            tag1CreatedMs: number | null,
            directTimestampMs: number | null | undefined,
          ): number => {
            if (tsVal !== undefined && tsVal !== null && String(tsVal).trim() !== "") {
              const rawColMs = normalizeDbTimestampMs(tsVal, fallbackTimeMs);
              if (
                tag1CreatedMs !== null &&
                rawColMs % 1000 === 0 &&
                tag1CreatedMs >= rawColMs &&
                tag1CreatedMs < rawColMs + 1_000
              ) {
                return tag1CreatedMs;
              }
              return rawColMs;
            }
            if (tag1CreatedMs !== null && tag1CreatedMs > 0) {
              return tag1CreatedMs;
            }
            return normalizeDbTimestampMs(directTimestampMs, fallbackTimeMs);
          };

          for (const sRow of stepRows) {
            const stepIdx = typeof sRow.idx === "number" ? sRow.idx : -1;
            const metaBytes = toUint8Array(sRow.metadata);

            if (sRow.step_type === 23) {
              const direct = metaBytes
                ? decodeStepDirectUsageMetadata(metaBytes)
                : null;
              const isBilledStatus =
                stepIdx >= 0 &&
                (!hasStatus ||
                  typeof sRow.status !== "number" ||
                  BILLED_STEP_STATUSES.has(sRow.status));
              const explicitGenIdx =
                isBilledStatus && metaBytes
                  ? decodeStepGenMetadataIndex(metaBytes)
                  : null;
              // Prefer embedded `tag 9` `direct` usage on `step_type = 23` so its `tag 20 -> 3`
              // counter never steals the following `step_type = 15` turn's `gen_metadata`.
              const gen =
                isBilledStatus && !direct && explicitGenIdx !== null
                  ? genByIdx.get(explicitGenIdx)
                  : undefined;
              // Only accumulate unbilled legacy compaction checkpoint tokens when neither `direct`
              // nor `gen` bills this compaction step.
              if (metaBytes && !(isBilledStatus && (direct || gen))) {
                compactionTokensTotal += decodeCompactionCheckpointTokens(metaBytes);
              }
              // Handle billed step_type = 23 compaction/summarization LLM calls cleanly where present!
              if (!isBilledStatus || (!direct && !gen)) {
                continue;
              }
              if (gen && explicitGenIdx !== null) {
                consumedGenIndices.add(explicitGenIdx);
              }
              const inputTokens = Math.max(
                0,
                gen?.inputTokens && gen.inputTokens > 0
                  ? gen.inputTokens
                  : (direct?.inputTokens ?? 0),
              );
              const outputTokens = Math.max(
                0,
                gen?.outputTokens && gen.outputTokens > 0
                  ? gen.outputTokens
                  : (direct?.outputTokens ?? 0),
              );
              const cacheReadTokens = Math.max(
                0,
                gen?.cacheReadTokens && gen.cacheReadTokens > 0
                  ? gen.cacheReadTokens
                  : (direct?.cacheReadTokens ?? 0),
              );
              const thinkingTokens = Math.max(
                0,
                gen?.thinkingTokens && gen.thinkingTokens > 0
                  ? gen.thinkingTokens
                  : (direct?.thinkingTokens ?? 0),
              );
              const thinkingAlreadyInOutput = gen
                ? gen.thinkingAlreadyInOutput
                : isThinkingAlreadyInOutput(
                    outputTokens,
                    thinkingTokens,
                    direct?.responseTokens ?? 0,
                  );

              if (
                inputTokens === 0 &&
                outputTokens === 0 &&
                cacheReadTokens === 0 &&
                thinkingTokens === 0
              ) {
                continue;
              }

              const model = gen?.modelName ?? direct?.modelName ?? "unknown";
              const tag1CreatedMs = metaBytes
                ? decodeStepCreatedTimestampMs(metaBytes)
                : null;
              const createdAtMs = resolveDbStepCreatedAtMs(
                sRow.ts_val,
                tag1CreatedMs,
                direct?.timestampMs,
              );
              const completedAtMs = metaBytes
                ? decodeStepCompletionTimestampMs(metaBytes)
                : null;
              const strictCompletedAtMs = metaBytes
                ? decodeStepStrictCompletionTimestampMs(metaBytes)
                : null;
              const { stepBlobDigest, stepFingerprint } = nextStepFingerprint(
                metaBytes,
                gen?.rawBytes ?? null,
                Boolean(direct),
                `23:${stepIdx}:${model}:${createdAtMs}:${inputTokens}:${outputTokens}:${cacheReadTokens}:${thinkingTokens}`,
              );
              extractedSteps.push({
                stepIndex: stepIdx,
                stepType: 23,
                model,
                createdAtMs,
                ...(completedAtMs !== null && completedAtMs > 0
                  ? { completedAtMs }
                  : {}),
                ...(strictCompletedAtMs !== null && strictCompletedAtMs > 0
                  ? { strictCompletedAtMs }
                  : {}),
                status: typeof sRow.status === "number" ? sRow.status : null,
                inputTokens,
                outputTokens,
                cacheReadTokens,
                thinkingTokens,
                thinkingAlreadyInOutput,
                stepBlobDigest,
                stepFingerprint,
              });
              continue;
            }
            if (sRow.step_type !== 15 || stepIdx < 0) {
              continue;
            }
            // Retain status = 5 (compacted billed steps) plus 3, 6, 7 or null/absent.
            if (
              hasStatus &&
              typeof sRow.status === "number" &&
              !BILLED_STEP_STATUSES.has(sRow.status)
            ) {
              continue;
            }

            const explicitGenIdx = metaBytes
              ? decodeStepGenMetadataIndex(metaBytes)
              : null;
            const gen =
              explicitGenIdx !== null
                ? genByIdx.get(explicitGenIdx)
                : !hasAnyExplicitGenLink
                  ? genByIdx.get(stepIdx)
                  : undefined;
            if (gen) {
              consumedGenIndices.add(
                explicitGenIdx !== null ? explicitGenIdx : stepIdx,
              );
            }
            const direct = metaBytes
              ? decodeStepDirectUsageMetadata(metaBytes)
              : null;

            const inputTokens = Math.max(
              0,
              gen?.inputTokens && gen.inputTokens > 0
                ? gen.inputTokens
                : (direct?.inputTokens ?? 0),
            );
            const outputTokens = Math.max(
              0,
              gen?.outputTokens && gen.outputTokens > 0
                ? gen.outputTokens
                : (direct?.outputTokens ?? 0),
            );
            const cacheReadTokens = Math.max(
              0,
              gen?.cacheReadTokens && gen.cacheReadTokens > 0
                ? gen.cacheReadTokens
                : (direct?.cacheReadTokens ?? 0),
            );
            const thinkingTokens = Math.max(
              0,
              gen?.thinkingTokens && gen.thinkingTokens > 0
                ? gen.thinkingTokens
                : (direct?.thinkingTokens ?? 0),
            );
            const thinkingAlreadyInOutput = gen
              ? gen.thinkingAlreadyInOutput
              : isThinkingAlreadyInOutput(
                  outputTokens,
                  thinkingTokens,
                  direct?.responseTokens ?? 0,
                );

            if (
              inputTokens === 0 &&
              outputTokens === 0 &&
              cacheReadTokens === 0 &&
              thinkingTokens === 0
            ) {
              continue;
            }

            const model = gen?.modelName ?? direct?.modelName ?? "unknown";
            const tag1CreatedMs = metaBytes
              ? decodeStepCreatedTimestampMs(metaBytes)
              : null;
            const createdAtMs = resolveDbStepCreatedAtMs(
              sRow.ts_val,
              tag1CreatedMs,
              direct?.timestampMs,
            );
            const completedAtMs = metaBytes
              ? decodeStepCompletionTimestampMs(metaBytes)
              : null;
            const strictCompletedAtMs = metaBytes
              ? decodeStepStrictCompletionTimestampMs(metaBytes)
              : null;
            const { stepBlobDigest, stepFingerprint } = nextStepFingerprint(
              metaBytes,
              gen?.rawBytes ?? null,
              Boolean(direct),
              `15:${stepIdx}:${model}:${createdAtMs}:${inputTokens}:${outputTokens}:${cacheReadTokens}:${thinkingTokens}`,
            );
            extractedSteps.push({
              stepIndex: stepIdx,
              stepType: 15,
              model,
              createdAtMs,
              ...(completedAtMs !== null && completedAtMs > 0
                ? { completedAtMs }
                : {}),
              ...(strictCompletedAtMs !== null && strictCompletedAtMs > 0
                ? { strictCompletedAtMs }
                : {}),
              status: typeof sRow.status === "number" ? sRow.status : null,
              inputTokens,
              outputTokens,
              cacheReadTokens,
              thinkingTokens,
              thinkingAlreadyInOutput,
              stepBlobDigest,
              stepFingerprint,
            });
          }
        }

        // Handle DBs with direct `gen_metadata` entries ONLY when `steps` returned zero rows
        if (stepRowCount === 0 && genByIdx.size > 0) {
          for (const [gIdx, gen] of genByIdx.entries()) {
            if (consumedGenIndices.has(gIdx)) {
              continue;
            }
            if (
              gen.inputTokens === 0 &&
              gen.outputTokens === 0 &&
              gen.cacheReadTokens === 0 &&
              gen.thinkingTokens === 0
            ) {
              continue;
            }
            const model = gen.modelName ?? "unknown";
            const { stepBlobDigest, stepFingerprint } = nextStepFingerprint(
              null,
              gen.rawBytes,
              false,
              `gen:${gIdx}:${model}:${fallbackTimeMs}:${gen.inputTokens}:${gen.outputTokens}:${gen.cacheReadTokens}:${gen.thinkingTokens}`,
            );
            extractedSteps.push({
              stepIndex: gIdx,
              stepType: 15,
              model,
              createdAtMs: fallbackTimeMs,
              status: null,
              inputTokens: gen.inputTokens,
              outputTokens: gen.outputTokens,
              cacheReadTokens: gen.cacheReadTokens,
              thinkingTokens: gen.thinkingTokens,
              thinkingAlreadyInOutput: gen.thinkingAlreadyInOutput,
              stepBlobDigest,
              stepFingerprint,
            });
          }
        }

        return {
          ok: true,
          steps: extractedSteps,
          compactionTokensTotal,
          schemaHealth: getGlobalLsSchemaHealth(),
        };
      },
      batchBudget,
    );
  } catch (err) {
    if (err instanceof RangeError) {
      return { ...emptyResult, budgetExceeded: true };
    }
    return emptyResult;
  }
}
