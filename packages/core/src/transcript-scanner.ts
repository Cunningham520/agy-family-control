import { createHash, type webcrypto } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  computeIdempotentEventId,
  computePayloadHash,
  computePseudonymousSessionKey,
  encryptE2eeBlob,
} from "./crypto-e2ee.ts";
import { priceTokenUsage, type PriceCatalogEntry } from "./pricing-catalog.ts";
import {
  assertZeroForbiddenOutboundData,
  OutboundUsageEventSchema,
  type OutboundUsageEvent,
  type PrivacyMode,
} from "./schemas.ts";
import {
  calibrateSessionFromSqlite,
  type SqliteScanBatchBudget,
} from "./sqlite-calibrator.ts";
import { ensureDirSync } from "./win32-fs-safe.ts";

export const LOCAL_ROLLUP_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 days (`docs/03` §3.2)
export const SYNCED_QUEUE_RETENTION_MS = 14 * 24 * 60 * 60 * 1000; // 14 days for already-synced outbound queue rows
const HEAD_HASH_BYTES = 4096;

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
  readonly occurredMinuteMs: number;
  readonly hourKeyMs: number;
  readonly windowResetAtMs: number;
  readonly weeklyWindowResetAtMs?: number | null;
  readonly eventId: string;
  readonly weeklyEventId?: string | null;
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

export interface SingleFileScanSummary {
  readonly skippedO1: boolean;
  readonly fullRescanned: boolean;
  readonly safeNewlineOffset: number;
  readonly inheritedModel: string;
  readonly bypassDroppedSteps: number;
  readonly upsertedQueueEvents: number;
  readonly activeContextTokens: number;
  readonly activeCacheHitRatio: number;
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

function extractModelSelectionFromUserInput(
  row: Record<string, unknown>,
): string | null {
  if (typeof row.model === "string" && row.model.trim().length > 0) {
    const m = row.model.trim();
    if (m.toLowerCase() !== "auto" && m.toLowerCase() !== "unknown") {
      return m;
    }
  }
  const textCandidates = [row.content, row.text, row.system_note];
  for (const cand of textCandidates) {
    if (typeof cand !== "string" || !cand.includes("Model Selection")) {
      continue;
    }
    const match = cand.match(
      /Model Selection[^\r\n]*?(?:\bto\s+|:\s*)["'`]?([A-Za-z0-9][A-Za-z0-9._:/-]{1,96})["'`]?/i,
    );
    if (match?.[1]) {
      return match[1].replace(/[.,;]+$/, "");
    }
  }
  return null;
}

interface RawParsedStep {
  readonly stepIndex: number;
  readonly explicitModel: string | null;
  readonly inheritedModelAtStep: string;
  readonly createdAtMs: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
}

function toNonNegInt(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
    return Math.trunc(v);
  }
  return 0;
}

function parseTimestampMs(raw: unknown, fallbackMs: number): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw < 10_000_000_000 ? Math.trunc(raw * 1000) : Math.trunc(raw);
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallbackMs;
}

/**
 * Local SQLite State & Incremental Dual-Track Transcript Scanner (`docs/03` §3.2).
 */
export class LocalStateDatabase {
  public readonly dbPath: string;
  public readonly db: DatabaseSync;

  constructor(pluginDataDir: string) {
    ensureDirSync(pluginDataDir);
    this.dbPath = path.join(pluginDataDir, "local-state.db");
    this.db = new DatabaseSync(this.dbPath, { open: true });
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 2500;

      CREATE TABLE IF NOT EXISTS scanner_checkpoints (
        path_hash                TEXT PRIMARY KEY,
        transcript_path          TEXT NOT NULL,
        session_id               TEXT NOT NULL,
        root_session_id          TEXT,
        file_len                 INTEGER NOT NULL DEFAULT 0,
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
    `);

    // Additive column for session-level compaction delta tracking (`B-39`)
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
    } catch {
      // Non-fatal schema upgrade check
    }
  }

  public close(): void {
    this.db.close();
  }

  /**
   * Appends a new `(account_blind_id | 'local_bypass', since_ms)` transition to `account_timeline`
   * only when the active account actually changed.
   */
  public recordAccountTimelineTransition(
    accountBlindIdOrBypass: string,
    sinceMs: number = Date.now(),
  ): void {
    const latest = this.db
      .prepare(
        "SELECT account_blind_id, since_ms FROM account_timeline ORDER BY since_ms DESC, id DESC LIMIT 1",
      )
      .get() as { account_blind_id?: string; since_ms?: number } | undefined;

    if (latest?.account_blind_id === accountBlindIdOrBypass) {
      return;
    }
    this.db
      .prepare(
        "INSERT INTO account_timeline (account_blind_id, since_ms) VALUES (?, ?)",
      )
      .run(accountBlindIdOrBypass, Math.trunc(sinceMs));
  }

  public resolveAccountAtTimestamp(
    occurredAtMs: number,
    fallbackAccountOrBypass: string,
  ): string {
    const row = this.db
      .prepare(
        "SELECT account_blind_id FROM account_timeline WHERE since_ms <= ? ORDER BY since_ms DESC, id DESC LIMIT 1",
      )
      .get(Math.trunc(occurredAtMs)) as
      | { account_blind_id?: string }
      | undefined;

    return row?.account_blind_id ?? fallbackAccountOrBypass;
  }

  public preloadCheckpointFastIndex(): Map<
    string,
    { fileLen: number; mtimeMs: number; safeNewlineOffset: number }
  > {
    const rows = this.db
      .prepare(
        "SELECT path_hash, file_len, mtime_ms, safe_newline_offset FROM scanner_checkpoints",
      )
      .all() as Array<{
      path_hash: string;
      file_len: number;
      mtime_ms: number;
      safe_newline_offset: number;
    }>;

    const map = new Map<
      string,
      { fileLen: number; mtimeMs: number; safeNewlineOffset: number }
    >();
    for (const r of rows) {
      map.set(r.path_hash, {
        fileLen: r.file_len,
        mtimeMs: r.mtime_ms,
        safeNewlineOffset: r.safe_newline_offset,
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
             WHERE (synced_hash IS NULL OR synced_hash != payload_hash)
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
    for (const r of rows) {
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
    }
    return out;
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
        const delaySec = Math.min(1800, 30 * Math.pow(2, item.retryCount));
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
               AND (synced_hash IS NULL OR synced_hash != payload_hash)`,
          )
          .get(accountBlindId) as { cnt?: number } | undefined)
      : (this.db
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM outbound_events_queue
             WHERE synced_hash IS NULL OR synced_hash != payload_hash`,
          )
          .get() as { cnt?: number } | undefined);
    return Number(row?.cnt ?? 0);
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
    // Keep at most 48h of sample points per bucket to bound local-state.db size
    const pruneCutoff = Math.trunc(point.sampledAtMs - 48 * 3_600_000);
    this.db
      .prepare("DELETE FROM local_quota_samples WHERE sampled_at_ms < ?")
      .run(pruneCutoff);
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
         ORDER BY sampled_at_ms ASC
         LIMIT ?`,
      )
      .all(bucketId, Math.trunc(sinceMs), Math.max(1, Math.min(500, limit))) as Array<{
      bucket_id: string;
      sampled_at_ms: number;
      remaining_ppm: number;
      reset_at_ms: number | null;
    }>;
    return rows.map((r) => ({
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
    const upsertQueueStmt = this.db.prepare(`
      INSERT INTO outbound_events_queue (
        event_id, account_blind_id, bucket_id, occurred_minute_ms,
        payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 0)
      ON CONFLICT(event_id) DO UPDATE SET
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
        if (
          repriced.pricingStatus === "provisional_priced" &&
          repriced.costMicroUsd === dig.costMicroUsd
        ) {
          continue;
        }
        const nextIsProv = repriced.pricingStatus === "provisional_priced" ? 1 : 0;
        const nextHash = await computePayloadHash({
          accountBlindId: dig.accountBlindId,
          bucketId: dig.bucketId,
          weeklyBucketId: dig.weeklyBucketId ?? null,
          model: repriced.normalizedModel,
          in: dig.inTokens,
          out: dig.outTokens,
          cr: dig.crTokens,
          cw: dig.cwTokens,
          th: dig.thinkingTokens,
          cost: repriced.costMicroUsd,
          status: repriced.pricingStatus,
          occurredMinuteMs: dig.occurredMinuteMs,
          windowResetAtMs: dig.windowResetAtMs,
          weeklyWindowResetAtMs: dig.weeklyWindowResetAtMs ?? null,
        });

        digests[idxKey] = {
          ...dig,
          hash: nextHash,
          costMicroUsd: repriced.costMicroUsd,
          totalTokens: repriced.totalTokens,
          isProvisional: nextIsProv,
        };
        changed = true;
        repricedStepsCount += 1;

        rollupAdjustments.push({
          dCost: repriced.costMicroUsd - dig.costMicroUsd,
          dProv: nextIsProv - dig.isProvisional,
          hourKeyMs: dig.hourKeyMs,
          accountBlindId: dig.accountBlindId,
          bucketId: dig.bucketId,
          model: dig.model,
        });

        if (params.familyId && /^[0-9a-f]{64}$/.test(dig.accountBlindId)) {
          const targets: Array<{
            eventId: string;
            bucketId: string;
            windowResetAtMs: number;
          }> = [
            {
              eventId: dig.eventId,
              bucketId: dig.bucketId,
              windowResetAtMs: dig.windowResetAtMs,
            },
          ];
          if (dig.weeklyEventId && dig.weeklyBucketId) {
            targets.push({
              eventId: dig.weeklyEventId,
              bucketId: dig.weeklyBucketId,
              windowResetAtMs:
                dig.weeklyWindowResetAtMs ??
                dig.occurredMinuteMs + 7 * 86_400_000,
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
  readonly fastCheckpointIndex?: ReadonlyMap<
    string,
    { fileLen: number; mtimeMs: number; safeNewlineOffset: number }
  >;
  readonly nowMs?: number;
}

/**
 * Incremental JSONL + Optional Tier-B SQLite Dual-Track Scanner (`docs/03` §3.2):
 * - `O(1)` skip when `file_len` & `mtime_ms` match and no trailing partial line is pending;
 * - Safe `0x0A` (`\n`) boundary holding half-flushed streaming JSON without advancing `safe_newline_offset`;
 * - Persistent `current_inherited_model` across incremental offsets;
 * - `step_index` last-row-wins deduplication & net `(new - old)` amendment deltas;
 * - Automatic full single-file rescan + delta reconciliation on file truncation/rewrite (`file_len < safe_newline_offset` or 4KB `head_sha256` change);
 * - Zero outbound queuing for `'local_bypass'` personal non-family timeline intervals!
 */
export async function scanTranscriptIncremental(
  params: ScanTranscriptParams,
): Promise<SingleFileScanSummary> {
  const resolvedPath = path.resolve(params.transcriptPath);
  if (!fs.existsSync(resolvedPath)) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: 0,
      inheritedModel: "unknown",
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens: 0,
      activeCacheHitRatio: 1,
    };
  }

  const stat = fs.statSync(resolvedPath);
  const fileLen = stat.size;
  const mtimeMs = Math.trunc(stat.mtimeMs);
  const pHash = canonicalPathHash(resolvedPath);

  // Fast O(1) pre-indexed skip (no SQLite per-file query needed when unchanged & cleanly newline-aligned!)
  const fastCp = params.fastCheckpointIndex?.get(pHash);
  if (
    fastCp &&
    fastCp.fileLen === fileLen &&
    fastCp.safeNewlineOffset === fileLen &&
    fastCp.mtimeMs === mtimeMs
  ) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: fastCp.safeNewlineOffset,
      inheritedModel: "unknown",
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens: 0,
      activeCacheHitRatio: 1,
    };
  }

  const existingCp = params.stateDb.db
    .prepare(
      `SELECT file_len, mtime_ms, head_sha256, safe_newline_offset, current_inherited_model, step_digests_json, compaction_tokens_recorded
       FROM scanner_checkpoints WHERE path_hash = ?`,
    )
    .get(pHash) as
    | {
        file_len: number;
        mtime_ms: number;
        head_sha256: string;
        safe_newline_offset: number;
        current_inherited_model: string;
        step_digests_json: string;
        compaction_tokens_recorded?: number;
      }
    | undefined;

  if (
    existingCp &&
    existingCp.file_len === fileLen &&
    existingCp.safe_newline_offset === fileLen &&
    existingCp.mtime_ms === mtimeMs
  ) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: existingCp.safe_newline_offset,
      inheritedModel: existingCp.current_inherited_model,
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens: 0,
      activeCacheHitRatio: 1,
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

  // Read file head (<= 4096 bytes) & incremental tail safely via file descriptor
  const fd = fs.openSync(resolvedPath, "r");
  let headSha256 = "";
  let fullRescanned = false;
  let readStartOffset = 0;
  let inheritedModel = "unknown";
  let tailBuffer: Buffer;

  try {
    const headLen = Math.min(HEAD_HASH_BYTES, fileLen);
    const headBuf = Buffer.allocUnsafe(headLen);
    if (headLen > 0) {
      fs.readSync(fd, headBuf, 0, headLen, 0);
      headSha256 = fastSha256Hex(headBuf);
    }

    const prevSafeOffset = existingCp?.safe_newline_offset ?? 0;
    const prevHeadLen = Math.min(HEAD_HASH_BYTES, prevSafeOffset);
    // Fix `B-39`: compare hash of first `min(4096, prevSafeOffset)` bytes against stored `existingCp.head_sha256`,
    // catching BOTH same-size AND grown `<4KB` in-place rewrites without any tautology!
    const sub4kHeadChanged =
      existingCp !== undefined &&
      prevSafeOffset > 0 &&
      prevSafeOffset < HEAD_HASH_BYTES &&
      fileLen >= prevSafeOffset &&
      existingCp.head_sha256 !== "" &&
      fastSha256Hex(headBuf.subarray(0, prevSafeOffset)) !==
        existingCp.head_sha256;

    const truncatedOrRewritten =
      existingCp !== undefined &&
      (fileLen < prevSafeOffset ||
        (prevHeadLen >= HEAD_HASH_BYTES &&
          headSha256 !== existingCp.head_sha256) ||
        sub4kHeadChanged);

    if (truncatedOrRewritten) {
      fullRescanned = true;
      readStartOffset = 0;
      inheritedModel = "unknown";
    } else if (existingCp) {
      readStartOffset = prevSafeOffset;
      inheritedModel = existingCp.current_inherited_model || "unknown";
    }

    const bytesToRead = Math.max(0, fileLen - readStartOffset);
    tailBuffer = Buffer.allocUnsafe(bytesToRead);
    let totalRead = 0;
    while (totalRead < bytesToRead) {
      const n = fs.readSync(
        fd,
        tailBuffer,
        totalRead,
        bytesToRead - totalRead,
        readStartOffset + totalRead,
      );
      if (n <= 0) {
        break;
      }
      totalRead += n;
    }
    if (totalRead < bytesToRead) {
      tailBuffer = tailBuffer.subarray(0, totalRead);
    }
  } finally {
    fs.closeSync(fd);
  }

  // Parse ONLY complete `\n` (0x0A)-terminated valid JSON lines!
  const parsedStepsInBatch = new Map<number, RawParsedStep>();
  let safeOffsetInBuf = 0;
  let lineStart = 0;
  const nowMs = params.nowMs ?? Date.now();

  for (let i = 0; i < tailBuffer.length; i++) {
    if (tailBuffer[i] !== 0x0a) {
      continue;
    }

    const lineSlice = tailBuffer.subarray(lineStart, i);
    const lineText = lineSlice.toString("utf8").trim();
    lineStart = i + 1;

    if (lineText.length === 0) {
      safeOffsetInBuf = i + 1;
      continue;
    }

    let parsedRow: Record<string, unknown>;
    try {
      const val = JSON.parse(lineText);
      if (!val || typeof val !== "object" || Array.isArray(val)) {
        safeOffsetInBuf = i + 1;
        continue;
      }
      parsedRow = val as Record<string, unknown>;
    } catch {
      // Malformed JSON on a newline-terminated line: advance cursor past bad line so scanner never deadlocks
      safeOffsetInBuf = i + 1;
      continue;
    }

    safeOffsetInBuf = i + 1;
    const rowType =
      typeof parsedRow.type === "string" ? parsedRow.type : "";

    if (rowType === "USER_INPUT") {
      const switchedModel = extractModelSelectionFromUserInput(parsedRow);
      if (switchedModel) {
        inheritedModel = switchedModel;
      }
      continue;
    }

    if (rowType === "PLANNER_RESPONSE") {
      // Only bill finalized `DONE` steps (`audit/01` M-01)
      if (
        typeof parsedRow.status === "string" &&
        parsedRow.status.toUpperCase() !== "DONE"
      ) {
        continue;
      }

      const rawStepIdx = parsedRow.step_index ?? parsedRow.stepIndex;
      if (
        typeof rawStepIdx !== "number" ||
        !Number.isInteger(rawStepIdx) ||
        rawStepIdx < 0
      ) {
        continue;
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

      const explicitModel =
        typeof parsedRow.model === "string" &&
        parsedRow.model.trim().length > 0 &&
        parsedRow.model.trim().toLowerCase() !== "auto" &&
        parsedRow.model.trim().toLowerCase() !== "unknown"
          ? parsedRow.model.trim()
          : null;

      const createdAtMs = parseTimestampMs(
        parsedRow.created_at ?? parsedRow.createdAt ?? parsedRow.timestamp,
        mtimeMs || nowMs,
      );

      // Same `step_index` appearing multiple times -> last row overwrites earlier rows!
      parsedStepsInBatch.set(rawStepIdx, {
        stepIndex: rawStepIdx,
        explicitModel,
        inheritedModelAtStep: inheritedModel,
        createdAtMs,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheWriteTokens,
      });
    }
  }

  const newSafeNewlineOffset = readStartOffset + safeOffsetInBuf;
  // Recompute headSha256 restricted to `min(4096, newSafeNewlineOffset)` so partial unparsed bytes < 4KB never trigger false rewrite rescans!
  let checkpointHeadSha256 = headSha256;
  if (newSafeNewlineOffset < HEAD_HASH_BYTES) {
    const fdHead = fs.openSync(resolvedPath, "r");
    try {
      const hLen = Math.min(HEAD_HASH_BYTES, newSafeNewlineOffset);
      const hBuf = Buffer.allocUnsafe(hLen);
      if (hLen > 0) {
        fs.readSync(fdHead, hBuf, 0, hLen, 0);
        checkpointHeadSha256 = fastSha256Hex(hBuf);
      } else {
        checkpointHeadSha256 = "";
      }
    } finally {
      fs.closeSync(fdHead);
    }
  }

  // Optional Tier-B lock-free SQLite calibration (runs only when steps changed or fullRescanned)
  const sqliteCal =
    (parsedStepsInBatch.size > 0 || fullRescanned) && params.sessionSqliteDbPath
      ? calibrateSessionFromSqlite(
          params.sessionSqliteDbPath,
          params.sqliteBatchBudget,
        )
      : null;

  const rootSessionKey = await computePseudonymousSessionKey(
    params.devicePseudonymKey,
    rootSessionId,
  );

  const nextStepDigests: Record<string, StepDigestSnapshot> = fullRescanned
    ? {}
    : { ...oldStepDigests };

  let bypassDroppedSteps = 0;
  let upsertedQueueEvents = 0;
  let activeContextTokens = 0;
  let activeCacheHitRatio = 1;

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

  const checkSyncedStmt = params.stateDb.db.prepare(
    "SELECT synced_hash FROM outbound_events_queue WHERE event_id = ?",
  );

  // If fullRescanned, check if any previously recorded step_index disappeared due to truncation!
  if (fullRescanned) {
    for (const [oldIdxStr, oldDig] of Object.entries(oldStepDigests)) {
      const oldIdx = Number(oldIdxStr);
      if (!parsedStepsInBatch.has(oldIdx)) {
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
          dCompaction: 0,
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

  // Track compaction token delta (`B-39`) to attach to the session's rollup row
  const prevCompactionRecorded = Number(
    existingCp?.compaction_tokens_recorded ?? 0,
  );
  const currCompactionTotal = sqliteCal?.compactionTokensTotal ?? prevCompactionRecorded;
  let remainingCompactionDelta = Math.max(
    0,
    currCompactionTotal - prevCompactionRecorded,
  );

  for (const [stepIdx, step] of parsedStepsInBatch.entries()) {
    const promptWindow = step.inputTokens + step.cacheReadTokens;
    if (promptWindow > 0) {
      activeContextTokens = promptWindow;
      activeCacheHitRatio = step.cacheReadTokens / promptWindow;
    }

    const resolvedAccount = params.stateDb.resolveAccountAtTimestamp(
      step.createdAtMs,
      params.fallbackAccountOrBypass,
    );

    if (resolvedAccount === "local_bypass") {
      bypassDroppedSteps++;
      continue;
    }

    // 3-Tier Historical Model Resolution + Anti-Regression (`audit/01` §4.1)
    const oldDig = oldStepDigests[String(stepIdx)];
    const tierBModel = sqliteCal?.stepModels.get(stepIdx) ?? null;
    const rawResolvedModel =
      step.explicitModel ??
      (step.inheritedModelAtStep !== "unknown"
        ? step.inheritedModelAtStep
        : null) ??
      tierBModel ??
      (oldDig && oldDig.model !== "unknown" ? oldDig.model : null) ??
      "unknown";

    // `B-11`: strictly use tag 9 thinking tokens, and NEVER double-bill if already included in outputTokens!
    const rawThinking = sqliteCal?.stepThinkingTokens.get(stepIdx) ?? 0;
    const thinkingAlreadyInOutput =
      sqliteCal?.stepThinkingAlreadyInOutput.get(stepIdx) ?? rawThinking === 0;
    const standaloneThinking = thinkingAlreadyInOutput ? 0 : rawThinking;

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

    const occurredMinuteMs = Math.floor(step.createdAtMs / 60_000) * 60_000;
    const hourKeyMs = Math.floor(step.createdAtMs / 3_600_000) * 3_600_000;
    const windowResetAtMs =
      params.windowResetByBucketId?.get(bucketId) ??
      occurredMinuteMs + 5 * 3_600_000;
    const weeklyWindowResetAtMs = weeklyBucketId
      ? (params.windowResetByBucketId?.get(weeklyBucketId) ??
        occurredMinuteMs + 7 * 86_400_000)
      : null;

    const eventId = await computeIdempotentEventId(
      params.devicePseudonymKey,
      sessionId,
      stepIdx,
    );
    const weeklyEventId = weeklyBucketId
      ? await computeIdempotentEventId(
          params.devicePseudonymKey,
          `${sessionId}#bucket:${weeklyBucketId}`,
          stepIdx,
        )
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
      occurredMinuteMs,
      hourKeyMs,
      windowResetAtMs,
      weeklyWindowResetAtMs,
      eventId,
      weeklyEventId,
    };
    nextStepDigests[String(stepIdx)] = newDig;

    if (oldDig && oldDig.hash === newDig.hash) {
      continue;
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
        dCompaction: 0,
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
      dCompaction: 0,
      dTotal: newDig.totalTokens,
      dCost: newDig.costMicroUsd,
      dProv: newDig.isProvisional,
    });

    // Only enqueue into `outbound_events_queue` when a real 64-hex `accountBlindId` & `familyId` are configured
    if (params.familyId && /^[0-9a-f]{64}$/.test(resolvedAccount)) {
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

  // v0.5.0: Attribute compaction token deltas strictly via `account_timeline` at `nowMs`
  // (NEVER `Object.values(nextStepDigests)[0]`!). If active account is `local_bypass`, drop
  // compaction tokens cleanly so zero non-family tokens ever spill onto a prior family account.
  if (remainingCompactionDelta > 0) {
    const compactionAccount = params.stateDb.resolveAccountAtTimestamp(
      nowMs,
      params.fallbackAccountOrBypass,
    );
    if (compactionAccount !== "local_bypass") {
      const orderedDigests = Object.entries(nextStepDigests)
        .sort((a, b) => Number(b[0]) - Number(a[0]))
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

  // Commit checkpoint, rollup deltas, and outbound queue atomically in a single SQLite transaction
  const upsertCpStmt = params.stateDb.db.prepare(`
    INSERT INTO scanner_checkpoints (
      path_hash, transcript_path, session_id, root_session_id,
      file_len, mtime_ms, head_sha256, safe_newline_offset,
      current_inherited_model, step_digests_json, compaction_tokens_recorded
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      compaction_tokens_recorded = excluded.compaction_tokens_recorded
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

  params.stateDb.db.exec("BEGIN IMMEDIATE");
  try {
    upsertCpStmt.run(
      pHash,
      resolvedPath,
      sessionId,
      rootSessionId,
      fileLen,
      mtimeMs,
      checkpointHeadSha256,
      newSafeNewlineOffset,
      inheritedModel,
      JSON.stringify(nextStepDigests),
      Math.max(prevCompactionRecorded, currCompactionTotal),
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

  return {
    skippedO1: false,
    fullRescanned,
    safeNewlineOffset: newSafeNewlineOffset,
    inheritedModel,
    bypassDroppedSteps,
    upsertedQueueEvents,
    activeContextTokens,
    activeCacheHitRatio,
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
}

/**
 * Scans all `<brainDir>/<conv-uuid>/.system_generated/logs/transcript*.jsonl` sessions using a single
 * preloaded checkpoint index so 1,000 unchanged historical sessions skip in `<15ms` (`O(1)` per session!).
 */
export async function scanBrainDirectoryIncremental(params: {
  stateDb: LocalStateDatabase;
  brainRootDirs: readonly string[];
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
}): Promise<BrainDirectoryScanSummary> {
  const fastCheckpointIndex = params.stateDb.preloadCheckpointFastIndex();
  const sqliteBatchBudget: SqliteScanBatchBudget = { bytesCopiedSoFar: 0 };
  const seenSessions = new Set<string>();

  let totalSessionsChecked = 0;
  let skippedO1Count = 0;
  let scannedCount = 0;
  let upsertedQueueEvents = 0;
  let bypassDroppedSteps = 0;
  let latestContextTokens = 0;
  let latestCacheHitRatio = 1;

  for (const brainDir of params.brainRootDirs) {
    if (!fs.existsSync(brainDir)) {
      continue;
    }
    let dirEntries: fs.Dirent[];
    try {
      dirEntries = fs.readdirSync(brainDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const ent of dirEntries) {
      if (!ent.isDirectory() || ent.isSymbolicLink()) {
        continue;
      }
      const sessionId = ent.name;
      if (seenSessions.has(sessionId)) {
        continue;
      }

      const logsDir = path.join(
        brainDir,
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

      seenSessions.add(sessionId);
      totalSessionsChecked++;

      const sessionSqliteDbPath = params.conversationsDbDir
        ? path.join(params.conversationsDbDir, `${sessionId}.db`)
        : null;

      const res = await scanTranscriptIncremental({
        stateDb: params.stateDb,
        transcriptPath,
        sessionId,
        rootByConversationId: params.rootByConversationId,
        sessionSqliteDbPath,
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
        nowMs: params.nowMs,
      });

      if (res.skippedO1) {
        skippedO1Count++;
      } else {
        scannedCount++;
        upsertedQueueEvents += res.upsertedQueueEvents;
        bypassDroppedSteps += res.bypassDroppedSteps;
        if (res.activeContextTokens > 0) {
          latestContextTokens = res.activeContextTokens;
          latestCacheHitRatio = res.activeCacheHitRatio;
        }
      }
    }
  }

  return {
    totalSessionsChecked,
    skippedO1Count,
    scannedCount,
    upsertedQueueEvents,
    bypassDroppedSteps,
    latestContextTokens,
    latestCacheHitRatio,
  };
}
