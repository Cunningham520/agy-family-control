import {
  clearPoolCalibrationOverride,
  dispatchZeroPiiWebhooks,
  getFamilyExpectedClientHashes,
  getFamilyV2Keys,
  getPendingRefreshJobForDevice,
  getPriceCatalogForFamily,
  listGrantsWithVotes,
  listPolicyViolationAlerts,
  markMemberPluginInstalled,
  MEMBER_ONLINE_WINDOW_MS,
  MEMBER_IDLE_WINDOW_MS,
  pickWorstIntegrityStatus,
  pruneExpiredD1Records,
  recordAdminAuditEvent,
  recordPolicyViolationAlert,
  resolvePolicyTailFields,
  updateDeviceCoverageAndPolicyReceipt,
  updateDeviceIntegrityTelemetry,
  upsertOwnerSealedModelBlobs,
  upsertPoolCalibration,
  utcDayKeyFromMs,
} from "./d1-storage.ts";
import { isMissingSchemaError } from "./db-adapter.ts";
import {
  type DynamicBucketBurstParams,
  type DynamicBucketBurstResult,
  checkAndUpdateSessionWatermarks,
  classifyHubBucketLimitStatus,
  classifySessionWipeSeverity,
  computeDynamicBucketBurstPpm,
  computeMemberLockedBuckets,
  defaultFullPoolMicroUsd,
  defaultTailWindowMinutes,
  isWeeklyOr7dBucket,
  memberCeilingPpm,
  detectLockBypass,
  detectPayloadAnomaly,
  getFamilyExpectedHooksHashes,
  getFamilyMinClientVersion,
  invalidateOverlappingSoloSamples,
  isClientVersionBlocked,
  markDeviceVersionRecovered,
  recordDeviceVersionBlocked,
  recordDropSnapshot,
  recordForensicsEvent,
  recordSoloWindowSample,
  upsertBucketHighWaterMonotonic,
} from "./forensics.ts";
import {
  inferSeatAllocationMode,
  resolveDefaultUnconfiguredAllocatedPpm,
} from "./seat-allocation.ts";
import { HUB_VERSION, compareSemver } from "./security.ts";
import {
  type AnalysisSeverity,
  type CalibrationMode,
  D1_PRUNE_INTERVAL_MS,
  DEFAULT_ALLOCATED_PPM,
  DEFAULT_BURST_MAX_PPM,
  DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
  DEFAULT_TAIL_BURST_MAX_PPM,
  DEFAULT_TAIL_POOL_FLOOR_PPM,
  DEVICE_FLUSH_TOUCH_INTERVAL_MS,
  DO_FLUSH_INTERVAL_MS,
  type Env,
  INGESTED_RETENTION_MS,
  type IntegrityStatus,
  LEASE_MAX_TTL_MS,
  MAX_FUTURE_RESET_MS,
  type MemberStatus,
  type MyBucketBudgetView,
  NONCE_TTL_MS,
  type PeerActiveLeaseView,
  type PendingGrantSummary,
  type PendingRefreshJobHint,
  type PolicyViolationAlert,
  type PoolVerificationSummary,
  type PriceCatalogWireItem,
  RECONCILIATION_ALERT_COOLDOWN_MS,
  RECONCILIATION_GRACE_MS,
  RECONCILIATION_GRACE_PULSES,
  type ReconciliationBucketStatus,
  SELF_BOOST_MAX_SAMPLE_AGE_MS,
  type SeatAllocationMode,
  type SelfBoostBlockingReason,
  type SelfBoostReceipt,
  type SlotQueueAction,
  type SlotQueueItemView,
  type SyncPulseRequest,
  type SyncPulseResponse,
  type UnmonitoredUsageAnalysis,
  type ViolationKind,
  type ZeroPiiWebhookEvent,
  bytesToBase64Url,
  getNowMs,
  isNewQuotaWindow,
  isSameQuotaWindow,
  normalizeWindowResetAtMs,
  quotaWindowHysteresisMs,
} from "./types.ts";

export {
  computeDynamicBucketBurstPpm,
  defaultFullPoolMicroUsd,
  defaultTailWindowMinutes,
  isWeeklyOr7dBucket,
  type DynamicBucketBurstParams,
  type DynamicBucketBurstResult,
};

// 5h + 15m covers minute-floored sampledAtMs (<=60s), clock skew (<=60s),
// legacy 5-minute reset rounding (<=300s), and provider jitter, while still
// rejecting multi-hour/multi-day corrupted 5h resets (Q44).
const MAX_5H_SPAN_MS = 5 * 3_600_000 + 15 * 60_000;
const WEEK_MS = 7 * 86_400_000;

function impossibleWeeklyReset(bucket: string, reset: number, at: number): boolean {
  return isWeeklyOr7dBucket(bucket) && reset > at + WEEK_MS + quotaWindowHysteresisMs(bucket);
}
const REFILL_PEER_SKEW_MS = 5 * 60_000;
const HEAVY_COOLDOWN_MS = 2 * 60_000;
const CALIBRATION_SAMPLE_MAX_AGE_MS = 30 * 86_400_000;
const NONCE_CLEANUP_INTERVAL_MS = 60_000;
const FLUSH_EVENTS_PER_ALARM = 128;
const FLUSH_BACKLOG_DELAY_MS = 500;

function poolGroup(bucket: string): string {
  return bucket.replace(/-(?:5h|weekly|7d)$/i, "");
}

interface LedgerUsage {
  account_blind_id: string;
  window_reset_at_ms: number;
  used_cost_micro_usd?: number;
  used_estimated_ppm: number;
  official_rem_ppm: number | null;
  official_sampled_at_ms: number;
  updated_at_ms: number;
}

// A model-cost estimate is not an official quota meter. Only scale down: an
// unexplained official drop (or isolated unmonitored member consumption) must
// never be assigned to a reporting member, and 7d rolling rebounds must not
// jitter a member's usage when estimated <= attributableOfficial.
export function reconcileWindowUsage(
  rows: readonly LedgerUsage[],
  unattributedBaselinePpm = 0,
  bucketId?: string,
) {
  const reset = rows.reduce(
    (max, r) => Math.max(max, normalizeWindowResetAtMs(r.window_reset_at_ms)),
    0,
  );
  const current = rows.filter((r) =>
    isSameQuotaWindow(r.window_reset_at_ms, reset, bucketId),
  );
  const latest = current
    .filter((r) => r.official_rem_ppm !== null)
    .sort(
      (a, b) =>
        // Cost-only updates also change updated_at_ms. They never make a meter newer.
        b.official_sampled_at_ms - a.official_sampled_at_ms ||
        b.official_rem_ppm! - a.official_rem_ppm!,
    )[0];
  const remaining = latest?.official_rem_ppm ?? null;
  const estimated = current.reduce(
    (sum, r) => sum + Math.max(0, r.used_estimated_ppm),
    0,
  );
  const safeUnattributed = Math.max(0, Math.floor(unattributedBaselinePpm));
  const officialUsed =
    remaining === null ? 0 : Math.max(0, 1_000_000 - remaining);
  const attributableOfficial =
    remaining === null ? 0 : Math.max(0, officialUsed - safeUnattributed);
  const reported =
    remaining === null ? 0 : Math.min(estimated, attributableOfficial);
  const used = new Map(
    current.map((r) => {
      const memberEst = Math.max(0, r.used_estimated_ppm);
      if (remaining === null || estimated <= 0 || memberEst <= 0) {
        return [r.account_blind_id, 0] as const;
      }
      if (estimated <= attributableOfficial) {
        return [r.account_blind_id, memberEst] as const;
      }
      return [
        r.account_blind_id,
        Math.min(memberEst, Math.floor((memberEst * reported) / estimated)),
      ] as const;
    }),
  );
  return {
    reset,
    remaining,
    reported,
    attributableOfficial,
    unattributedBaselinePpm:
      remaining === null ? 0 : Math.min(officialUsed, safeUnattributed),
    used,
    sampledAt: latest?.official_sampled_at_ms ?? 0,
  };
}

// Q52. A price estimate is a ceiling, not a debt against future pool drops.
// Only new work can open a claim. A flat meter may leave it pending for any
// length of time. Once matched, never re-weight it against the entire window.
type WindowPosition = {
  account: string;
  cost: number;
  estimate: number;
  booked: number;
  pending: number;
  batch?: { sample: number; ceiling: number; weight: number; amount: number };
};

// Largest remainders keep the total exact, including after a meter rebound.
// Otherwise a stray ppm of room can discharge a much larger delayed claim.
function splitUsage(positions: WindowPosition[], field: "pending" | "booked", total: number, limit: number) {
  const claims = positions.filter(p => p[field] > 0);
  const amounts = new Map<string, number>();
  let residual = limit;
  for (const p of claims) {
    const amount = Math.floor(p[field] * limit / total);
    amounts.set(p.account, amount);
    residual -= amount;
  }
  claims.sort((a, b) => (b[field] * limit % total) -
    (a[field] * limit % total) || (a.account < b.account ? -1 : 1));
  for (const p of claims.slice(0, residual)) amounts.set(p.account, amounts.get(p.account)! + 1);
  return amounts;
}

export function settleWindowUsage(
  rows: readonly LedgerUsage[],
  baseline: number,
  bucketId: string,
  previous: readonly WindowPosition[] | null,
  manualCalibration = false,
  fullCost = defaultFullPoolMicroUsd(bucketId),
) {
  const meter = reconcileWindowUsage(rows, baseline, bucketId);
  const prior = new Map(previous?.map(p => [p.account, p]));
  const positions: WindowPosition[] = [];
  for (const row of rows) {
    if (!isSameQuotaWindow(row.window_reset_at_ms, meter.reset, bucketId)) continue;
    const account = row.account_blind_id;
    const cost = Math.max(0, row.used_cost_micro_usd ?? row.used_estimated_ppm);
    const estimate = Math.max(0, row.used_estimated_ppm);
    const last = prior.get(account);
    if (!last) {
      // Upgrade in place: take one snapshot of already visible shares. Never
      // turn previously discounted historical costs into outstanding claims.
      const booked = previous === null ? meter.used.get(account) ?? 0 : 0;
      positions.push({ account, cost, estimate, booked,
        pending: previous === null && meter.attributableOfficial > 0 ? 0 : estimate });
      continue;
    }
    // Apply the current price to both endpoints. The total estimate can
    // already be capped at 100%, even though only a fraction was booked.
    const delta = row.used_cost_micro_usd === undefined
      ? estimate - last.estimate
      : Math.round(cost * 1_000_000 / fullCost) - Math.round(last.cost * 1_000_000 / fullCost);
    const growth = Math.max(0, delta, manualCalibration ? estimate - last.estimate : 0);
    // An amendment or erasure can reduce only its owner's position.
    const booked = Math.min(estimate, last.booked);
    const pending = Math.min(estimate - booked, last.pending + growth);
    const batch = last.batch;
    const sameBatch = batch && batch.sample === meter.sampledAt &&
      batch.ceiling === meter.attributableOfficial && estimate >= last.estimate && cost >= last.cost;
    positions.push({ account, cost, estimate, booked, pending, ...(sameBatch ? { batch } : {}) });
  }
  // Two devices can report the same reading in either order. Only reopen the
  // portion booked against that exact sample, never a previous interval.
  if (positions.some(p => p.pending > 0 && !p.batch)) {
    for (const p of positions) {
      if (!p.batch) continue;
      p.booked -= p.batch.amount;
      p.pending += p.batch.weight;
      delete p.batch;
    }
  }
  const bookedTotal = positions.reduce((n, p) => n + p.booked, 0);
  const pendingTotal = positions.reduce((n, p) => n + p.pending, 0);
  const room = Math.max(0, meter.attributableOfficial - bookedTotal);
  const available = Math.min(room, pendingTotal);
  // A rounding residue cannot settle a whole group for zero.
  const canMatch = available > 0 && (room >= positions.length || room >= pendingTotal) && positions.every(p =>
    !p.pending || Math.floor(available * p.pending / pendingTotal) > 0);
  const amounts = canMatch ? splitUsage(positions, "pending", pendingTotal, available) : null;
  const rebound = bookedTotal > meter.attributableOfficial
    ? splitUsage(positions, "booked", bookedTotal, meter.attributableOfficial) : null;
  const used = new Map<string, number>();
  let reported = 0;
  for (const p of positions) {
    if (amounts && p.pending > 0) {
      // Settle the outstanding batch once. An undersized drop is not an IOU
      // that another member's later activity should pay off.
      const amount = amounts.get(p.account)!;
      p.batch = { sample: meter.sampledAt, ceiling: meter.attributableOfficial, weight: p.pending, amount };
      p.booked += amount;
      p.pending = 0;
    }
    // A temporary meter rebound can lower the display but must not erase
    // settled work. Confirmed refills clear the whole position separately.
    const value = rebound?.get(p.account) ?? p.booked;
    if (value < p.booked && meter.remaining !== null && meter.remaining < 980_000) {
      p.booked = value;
      delete p.batch;
    }
    used.set(p.account, value);
    reported += value;
  }
  return { ...meter, used, reported, positions };
}

// A cost-only pulse can update the display but must not create a new block
// or a bypass accusation during an outage. The wire format stays unchanged.
export function canEnforceMemberEstimate(bucketId: string, reset: number, sampledAt: number,
  nowMs: number, lockedSince?: number): boolean {
  if (sampledAt <= 0 || sampledAt > nowMs + 150_000) return false;
  if (nowMs - sampledAt <= 15 * 60_000) return true;
  const duration = bucketId.endsWith("-5h") ? 5 * 3600_000 : 7 * 86400_000;
  return lockedSince != null && lockedSince >= reset - duration - 150_000 &&
    lockedSince <= sampledAt + 60_000 && lockedSince < reset;
}

interface CachedMemberMeta {
  accountBlindId: string;
  role: "admin" | "member";
  accessPolicy: "authorized" | "restricted";
  status: MemberStatus;
  expiresAtMs: number | null;
}

interface CachedBucketPolicy {
  allocatedPpm: number;
  allocationMode: SeatAllocationMode;
  burstMaxPpm: number;
  elasticFreezeFloorPpm: number;
  tailBurstMaxPpm: number;
  tailPoolFloorPpm: number;
  tailWindowMinutes: number;
  pendingAllocatedPpm: number | null;
  pendingBurstMaxPpm: number | null;
  pendingAllocationMode: SeatAllocationMode | null;
  pendingEffectiveAfterResetMs: number | null;
  hardBlockEnabled: boolean;
}

interface CachedPoolCalibrationMeta {
  fullPoolMicroUsd: number;
  manualOverride: boolean;
  calibrationMode: CalibrationMode;
  priorCycleUsdPerPct: number | null;
  lastVerifiedThroughAtMs: number;
  priceCatalogVersion: number;
}

interface CachedActiveDeviceMeta {
  deviceId: string;
  accountBlindIds: string[];
  usageThroughAtMs: number;
  syncedPolicyRevision: number;
  retiredAtMs: number | null;
}

interface CachedGrant {
  grantId: string;
  accountBlindId: string;
  bucketId: string;
  windowResetAtMs: number;
  extraPpm: number;
}

interface CachedFamilyPolicySnapshot {
  familyId: string;
  policyRevision: number;
  priceCatalogVersion: number;
  wirePriceCatalog: PriceCatalogWireItem[];
  members: Map<string, CachedMemberMeta>;
  policies: Map<string, CachedBucketPolicy>; // key: "<accountBlindId>|<bucketId>"
  approvedGrants: CachedGrant[];
  pendingGrants: PendingGrantSummary[];
  pendingGrantVotes: Map<string, Map<string, "approve" | "reject">>; // grantId -> (voterBlindId -> vote)
  poolFullMicroUsd: Map<string, number>; // key: "<bucketId>"
  poolCalibrationMeta: Map<string, CachedPoolCalibrationMeta>;
  manualPoolCalibrations: Set<string>; // buckets with manual_override = 1
  activeDevices: CachedActiveDeviceMeta[];
  adminPublicKeySpkiB64: string | null;
  expectedClientHashes: string[];
  expectedHooksHashes: string[];
  minClientVersion: string | null;
  installedAccountsFromD1: Set<string>;
  recentViolations: PolicyViolationAlert[];
}

/** Sentinel error thrown inside `transactionSync` to guarantee full SQLite rollback on lease hijack (`P1-10`). */
class LeaseHijackRollbackError extends Error {
  constructor() {
    super("lease_hijack_rollback");
    this.name = "LeaseHijackRollbackError";
  }
}

const ANALYSIS_SEVERITY_RANK: Record<AnalysisSeverity, number> = {
  ok: 0,
  info_pending_install: 1,
  warn_unattributed: 2,
  critical_unattributed: 3,
  critical_violation: 4,
};

function generateAttestNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

const DEFAULT_allocatedPpm = DEFAULT_ALLOCATED_PPM;
const DEFAULT_burstMaxPpm = DEFAULT_BURST_MAX_PPM;
const DEFAULT_elasticFreezeFloorPpm = DEFAULT_ELASTIC_FREEZE_FLOOR_PPM;

function computeNumericMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid]!;
  }
  return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

function classifyThresholdTier(remainingPpm: number): "L1" | "L4" | "L5" | "L6" {
  if (remainingPpm <= 0) return "L6";
  if (remainingPpm <= 50_000) return "L5";
  if (remainingPpm <= 150_000) return "L4";
  return "L1";
}

function thresholdTierRank(tier: string): number {
  switch (tier) {
    case "L6":
      return 3;
    case "L5":
      return 2;
    case "L4":
      return 1;
    default:
      return 0;
  }
}

export interface InternalPulseEnvelope {
  familyId: string;
  deviceId: string;
  nonce: string;
  deviceLastFlushedAtMs: number;
  pulse: SyncPulseRequest;
}

export interface InternalEraseDeviceRequest {
  familyId: string;
  deviceId: string;
  nonce?: string;
}

export interface InternalPolicyNotifyRequest {
  familyId: string;
  policyRevision: number;
  reason:
    | "policy_updated"
    | "pool_calibrated"
    | "grant_decided"
    | "member_updated"
    | "v2_keys_updated"
    | "grant_created"
    | "grant_voted"
    | "price_catalog_updated";
  grantId?: string;
  accountBlindId?: string;
  bucketId?: string;
  extraPpm?: number;
}

export interface InternalCalibratePoolRequest {
  familyId: string;
  op: "set" | "reset";
  bucketId: string;
  fullPoolMicroUsd?: number;
  preserveSamples?: boolean;
  actorBlindId?: string | null;
}

export type BroadcastAudience =
  | { kind: "all" }
  | { kind: "authorized_or_admin" }
  | { kind: "accounts"; accountBlindIds: string[] };

export interface InternalBroadcastRequest {
  familyId: string;
  frame: Record<string, unknown>;
  reloadPolicy?: boolean;
  audience?: BroadcastAudience;
}

export interface InternalSlotQueueRequest {
  familyId: string;
  actorAccountBlindId: string;
  actorIsAdmin: boolean;
  deviceId?: string | null;
  action: SlotQueueAction;
}

interface DeviceRefreshReceipt {
  requestId: string;
  familyId: string;
  accountId: string;
  sentAtMs: number;
  completedAtMs?: number;
  status: "pending" | "completed" | "failed";
}

/**
 * `FamilyHubDO` — Single-family SQLite Durable Object coordinator (v0.4.0).
 *
 * Implements:
 *   1. Embedded SQLite tables for leases, live window ledger, 90d dedup, chunked D1 flush,
 *      durable rollup breakdowns, calibration samples, multi-device activity, and slot queue;
 *   2. Atomic 120s Nonce anti-replay (`409 replay_detected`);
 *   3. 5-minute `window_reset_at_ms` normalization + monotonic `sampledAtMinuteMs`;
 *   4. Rolling-median `pool_calibrations` (4-30 clean samples and window-aware reductions);
 *   5. Reconciliation 10m/2-pulse grace period, dynamic backfill auto-clear, and 15m alert cooldown;
 *   6. Targeted WebSocket Hibernation (`acct:`/`policy:` tag filtering + `agy-fc-dash-v2` subprotocol echo);
 *   7. Atomic per-chunk D1 flush + low-frequency 24h D1 TTL pruning in `alarm()`.
 */
export class FamilyHubDO implements DurableObject {
  protected readonly ctx: DurableObjectState;
  protected readonly env: Env;
  private schemaReady = false;
  private familyIdHint: string | null = null;
  private cachedPolicy: CachedFamilyPolicySnapshot | null = null;
  private cachedPolicyAtMs = 0;
  private lastNonceCleanupAtMs = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
    if (
      typeof this.ctx.setWebSocketAutoResponse === "function" &&
      typeof WebSocketRequestResponsePair !== "undefined"
    ) {
      this.ctx.setWebSocketAutoResponse(
        new WebSocketRequestResponsePair("ping", "pong"),
      );
    }
  }

  private execAlterSafe(statement: string): void {
    try {
      this.ctx.storage.sql.exec(statement);
    } catch {
      // Column already exists on upgraded DO
    }
  }

  private ensureSchema(): void {
    if (this.schemaReady) return;
    const sql = this.ctx.storage.sql;

    // 1. 180-second self-healing cooperative lease table
    sql.exec(`
      CREATE TABLE IF NOT EXISTS active_leases (
        lease_id             TEXT PRIMARY KEY,
        device_id            TEXT NOT NULL,
        account_blind_id     TEXT NOT NULL,
        bucket_id            TEXT NOT NULL,
        workload_kind        TEXT NOT NULL CHECK (workload_kind IN ('interactive', 'heavy_goal', 'heavy_swarm')),
        est_burn_ppm_per_min INTEGER NOT NULL DEFAULT 0,
        e2ee_hint_blob       TEXT,
        started_at_ms        INTEGER NOT NULL,
        expires_at_ms        INTEGER NOT NULL
      )
    `);

    // 2. Current quota window hot ledger cache
    sql.exec(`
      CREATE TABLE IF NOT EXISTS window_ledger_live (
        account_blind_id       TEXT NOT NULL,
        bucket_id              TEXT NOT NULL,
        window_reset_at_ms     INTEGER NOT NULL,
        used_cost_micro_usd    INTEGER NOT NULL DEFAULT 0,
        used_estimated_ppm     INTEGER NOT NULL DEFAULT 0,
        official_rem_ppm       INTEGER,
        official_sampled_at_ms INTEGER NOT NULL DEFAULT 0,
        updated_at_ms          INTEGER NOT NULL,
        PRIMARY KEY (account_blind_id, bucket_id)
      )
    `);
    this.execAlterSafe(
      `ALTER TABLE window_ledger_live ADD COLUMN official_sampled_at_ms INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE window_ledger_live ADD COLUMN official_device_id TEXT NOT NULL DEFAULT ''`,
    );
    // One bounded snapshot per family bucket. The live event ledger remains
    // the source of cost, deduplication and amendments across all devices.
    sql.exec(`CREATE TABLE IF NOT EXISTS window_member_positions (
      bucket_id TEXT PRIMARY KEY, window_reset_at_ms INTEGER NOT NULL, positions_json TEXT NOT NULL
    )`);

    // One row per member and model, shared by every device in this family.
    sql.exec(`CREATE TABLE IF NOT EXISTS member_self_boost (
      account_blind_id TEXT NOT NULL, bucket_id TEXT NOT NULL, window_reset_at_ms INTEGER NOT NULL,
      PRIMARY KEY(account_blind_id, bucket_id))`);

    // 3. Cross-flush 90-day idempotent deduplication & step-amendment baseline table
    sql.exec(`
      CREATE TABLE IF NOT EXISTS ingested_events (
        device_id            TEXT NOT NULL,
        event_id             TEXT NOT NULL,
        account_blind_id     TEXT NOT NULL,
        bucket_id            TEXT NOT NULL,
        day_key              TEXT NOT NULL,
        window_reset_at_ms   INTEGER NOT NULL,
        total_tokens         INTEGER NOT NULL,
        cost_micro_usd       INTEGER NOT NULL,
        pricing_status       TEXT NOT NULL CHECK (pricing_status IN ('priced', 'provisional_priced')),
        payload_hash         TEXT NOT NULL,
        ingested_at_ms       INTEGER NOT NULL,
        PRIMARY KEY (device_id, event_id)
      )
    `);
    // Legacy rows predate any refill boundary observed by this version.
    this.execAlterSafe(
      "ALTER TABLE ingested_events ADD COLUMN occurred_minute_ms INTEGER NOT NULL DEFAULT 0",
    );
    // Covering index for both per-pulse high-water SUM and refill/rollover `sumWindowCost`.
    sql.exec(`CREATE INDEX IF NOT EXISTS idx_ingested_events_window_cover
      ON ingested_events(account_blind_id, bucket_id, window_reset_at_ms, occurred_minute_ms, total_tokens, cost_micro_usd)`);
    // Retention cleanup index for 90-day alarm purge (`DELETE FROM ingested_events WHERE ingested_at_ms <= ?`).
    sql.exec(`CREATE INDEX IF NOT EXISTS idx_ingested_events_ingested_at
      ON ingested_events(ingested_at_ms)`);
    // Superseded by `idx_ingested_events_window_cover`; drop to avoid +1 `rows_written` per event write.
    sql.exec(`DROP INDEX IF EXISTS events_by_pool_reset`);
    sql.exec(`CREATE TABLE IF NOT EXISTS pool_refills (
      bucket_id TEXT PRIMARY KEY, reset_ms INTEGER NOT NULL,
      cutoff_ms INTEGER NOT NULL DEFAULT 0, candidate_ms INTEGER NOT NULL DEFAULT 0,
      pre_rem_ppm INTEGER NOT NULL DEFAULT -1,
      first_high_ms INTEGER NOT NULL DEFAULT 0,
      pre_device_id TEXT NOT NULL DEFAULT ''
    )`);
    this.execAlterSafe(
      "ALTER TABLE pool_refills ADD COLUMN pre_rem_ppm INTEGER NOT NULL DEFAULT -1",
    );
    this.execAlterSafe(
      "ALTER TABLE pool_refills ADD COLUMN first_high_ms INTEGER NOT NULL DEFAULT 0",
    );
    this.execAlterSafe(
      "ALTER TABLE pool_refills ADD COLUMN pre_device_id TEXT NOT NULL DEFAULT ''",
    );
    sql.exec(`CREATE TABLE IF NOT EXISTS calibration_holds (
      pool_group TEXT PRIMARY KEY, until_ms INTEGER NOT NULL,
      solo_cleared_ms INTEGER NOT NULL DEFAULT 0
    )`);
    this.execAlterSafe(
      "ALTER TABLE calibration_holds ADD COLUMN solo_cleared_ms INTEGER NOT NULL DEFAULT 0",
    );
    sql.exec(`CREATE TABLE IF NOT EXISTS deferred_calibrations (
      bucket_id TEXT PRIMARY KEY, reset_ms INTEGER NOT NULL, full_micro_usd INTEGER NOT NULL,
      sample_count INTEGER NOT NULL, catalog_version INTEGER NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS pool_device_spend_clock (
      pool_group TEXT NOT NULL, device_id TEXT NOT NULL, account_blind_id TEXT NOT NULL DEFAULT '',
      last_spend_at_ms INTEGER NOT NULL,
      PRIMARY KEY (pool_group, device_id, account_blind_id)
    )`);
    this.execAlterSafe(
      `ALTER TABLE pool_device_spend_clock ADD COLUMN account_blind_id TEXT NOT NULL DEFAULT ''`,
    );
    sql.exec(`CREATE TABLE IF NOT EXISTS solo_checkpoint_clears (
      bucket_id TEXT NOT NULL, device_id TEXT NOT NULL, cleared_at_ms INTEGER NOT NULL,
      PRIMARY KEY (bucket_id, device_id)
    )`);
    // A lost acknowledgement must not turn an old payload into a new amendment.
    sql.exec(`CREATE TABLE IF NOT EXISTS superseded_payloads (
      device_id TEXT NOT NULL, event_id TEXT NOT NULL, payload_hash TEXT NOT NULL,
      superseded_at_ms INTEGER NOT NULL, PRIMARY KEY (device_id,event_id,payload_hash))`);
    sql.exec(`CREATE INDEX IF NOT EXISTS superseded_time ON superseded_payloads(superseded_at_ms)`);

    // 4. 5-minute batch D1 flush net-delta buffer
    sql.exec(`
      CREATE TABLE IF NOT EXISTS pending_d1_flush (
        device_id             TEXT NOT NULL,
        event_id              TEXT NOT NULL,
        account_blind_id      TEXT NOT NULL,
        bucket_id             TEXT NOT NULL,
        day_key               TEXT NOT NULL,
        occurred_minute_ms    INTEGER NOT NULL,
        window_reset_at_ms    INTEGER NOT NULL,
        latest_total_tokens   INTEGER NOT NULL,
        latest_cost_micro_usd INTEGER NOT NULL,
        latest_pricing_status TEXT NOT NULL CHECK (latest_pricing_status IN ('priced', 'provisional_priced')),
        e2ee_detail_blob      TEXT,
        payload_hash          TEXT NOT NULL,
        delta_steps_count     INTEGER NOT NULL DEFAULT 0,
        delta_total_tokens    INTEGER NOT NULL DEFAULT 0,
        delta_cost_micro_usd  INTEGER NOT NULL DEFAULT 0,
        delta_provisional     INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (device_id, event_id)
      )
    `);

    // 5. 120-second sliding anti-replay Nonce table
    sql.exec(`
      CREATE TABLE IF NOT EXISTS seen_nonces (
        nonce_key            TEXT PRIMARY KEY,
        expires_at_ms        INTEGER NOT NULL
      )
    `);
    sql.exec(`CREATE INDEX IF NOT EXISTS idx_seen_nonces_expires_at
      ON seen_nonces(expires_at_ms)`);

    // 6. Real-time Anti-Carpool Pool Reconciliation state (grace + dynamic clear + cooldown)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS pool_reconciliation_state (
        bucket_id               TEXT PRIMARY KEY,
        window_reset_at_ms      INTEGER NOT NULL DEFAULT 0,
        last_official_rem_ppm   INTEGER NOT NULL DEFAULT 1000000,
        last_reported_total_ppm INTEGER NOT NULL DEFAULT 0,
        last_sum_estimated_ppm  INTEGER NOT NULL DEFAULT 0,
        unattributed_ppm        INTEGER NOT NULL DEFAULT 0,
        ghost_drop_ppm          INTEGER NOT NULL DEFAULT 0,
        drift_streak            INTEGER NOT NULL DEFAULT 0,
        pending_ghost_ppm       INTEGER NOT NULL DEFAULT 0,
        pending_ghost_since_ms  INTEGER NOT NULL DEFAULT 0,
        pending_ghost_pulses    INTEGER NOT NULL DEFAULT 0,
        last_alert_status       TEXT NOT NULL DEFAULT 'reconciled',
        last_alert_broadcast_ms INTEGER NOT NULL DEFAULT 0,
        last_threshold_tier     TEXT NOT NULL DEFAULT 'L1',
        updated_at_ms           INTEGER NOT NULL
      )
    `);
    this.execAlterSafe(
      `ALTER TABLE pool_reconciliation_state ADD COLUMN last_sum_estimated_ppm INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE pool_reconciliation_state ADD COLUMN unattributed_ppm INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE pool_reconciliation_state ADD COLUMN pending_ghost_ppm INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE pool_reconciliation_state ADD COLUMN pending_ghost_since_ms INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE pool_reconciliation_state ADD COLUMN pending_ghost_pulses INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE pool_reconciliation_state ADD COLUMN last_alert_status TEXT NOT NULL DEFAULT 'reconciled'`,
    );
    this.execAlterSafe(
      `ALTER TABLE pool_reconciliation_state ADD COLUMN last_alert_broadcast_ms INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE pool_reconciliation_state ADD COLUMN last_threshold_tier TEXT NOT NULL DEFAULT 'L1'`,
    );

    // 7. Live installed-plugin seat pulse tracker (legacy + multi-device B-27)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS member_activity_live (
        account_blind_id        TEXT PRIMARY KEY,
        device_id               TEXT NOT NULL,
        last_pulse_at_ms        INTEGER NOT NULL
      )
    `);
    sql.exec(`
      CREATE TABLE IF NOT EXISTS member_device_activity_live (
        account_blind_id        TEXT NOT NULL,
        device_id               TEXT NOT NULL,
        last_pulse_at_ms        INTEGER NOT NULL,
        PRIMARY KEY (account_blind_id, device_id)
      )
    `);

    this.execAlterSafe(
      `ALTER TABLE member_device_activity_live ADD COLUMN last_conversation_ms INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE member_device_activity_live ADD COLUMN usage_through_at_ms INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE member_device_activity_live ADD COLUMN retired_at_ms INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE member_device_activity_live ADD COLUMN scan_incomplete INTEGER NOT NULL DEFAULT 0`,
    );

    // 8. Durable encrypted daily rollup breakdowns (survives DO eviction/hibernation, B-26)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS pending_rollup_breakdowns (
        rollup_key           TEXT PRIMARY KEY,
        day_key              TEXT NOT NULL,
        account_blind_id     TEXT NOT NULL,
        bucket_id            TEXT NOT NULL,
        e2ee_model_breakdown TEXT NOT NULL,
        updated_at_ms        INTEGER NOT NULL
      )
    `);

    // 9. Case-3 old-key rollup deduction buffer (when amended event changes day/bucket/account)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS pending_d1_rollup_adjustments (
        adj_id               TEXT PRIMARY KEY,
        day_key              TEXT NOT NULL,
        account_blind_id     TEXT NOT NULL,
        bucket_id            TEXT NOT NULL,
        delta_steps          INTEGER NOT NULL DEFAULT 0,
        delta_tokens         INTEGER NOT NULL DEFAULT 0,
        delta_cost           INTEGER NOT NULL DEFAULT 0,
        delta_prov           INTEGER NOT NULL DEFAULT 0,
        created_at_ms        INTEGER NOT NULL
      )
    `);

    // 10. Calibration sample rolling buffer (6-30 samples per bucket, B-12 + v0.8.2 solo/full-coverage tagging)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS calibration_samples_buffer (
        sample_id              TEXT PRIMARY KEY,
        bucket_id              TEXT NOT NULL,
        device_id              TEXT NOT NULL,
        implied_full_micro_usd INTEGER NOT NULL,
        sampled_at_ms          INTEGER NOT NULL
      )
    `);
    this.execAlterSafe(
      `ALTER TABLE calibration_samples_buffer ADD COLUMN sample_source TEXT NOT NULL DEFAULT 'legacy'`,
    );
    this.execAlterSafe(
      `ALTER TABLE calibration_samples_buffer ADD COLUMN price_catalog_version INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE calibration_samples_buffer ADD COLUMN interval_start_ms INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE calibration_samples_buffer ADD COLUMN interval_end_ms INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE calibration_samples_buffer ADD COLUMN window_reset_at_ms INTEGER NOT NULL DEFAULT 0`,
    );
    sql.exec(`CREATE INDEX IF NOT EXISTS idx_calibration_samples_bucket_source_time
      ON calibration_samples_buffer(bucket_id, sample_source, sampled_at_ms DESC)`);

    // 10b. Full-family verified coverage watermarks for multi-device Q37 calibration learning
    sql.exec(`
      CREATE TABLE IF NOT EXISTS pool_coverage_watermarks (
        bucket_id                    TEXT PRIMARY KEY,
        window_reset_at_ms           INTEGER NOT NULL DEFAULT 0,
        covered_total_cost_micro_usd INTEGER NOT NULL DEFAULT 0,
        official_rem_ppm             INTEGER NOT NULL DEFAULT 1000000,
        verified_through_at_ms       INTEGER NOT NULL DEFAULT 0,
        price_catalog_version        INTEGER NOT NULL DEFAULT 0,
        updated_at_ms                INTEGER NOT NULL DEFAULT 0
      )
    `);

    // 11. Cooperative Slot Queue ("排麦 / 预约", B-35)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS slot_queue (
        queue_id              TEXT PRIMARY KEY,
        account_blind_id      TEXT NOT NULL,
        device_id             TEXT,
        bucket_id             TEXT NOT NULL,
        workload_kind         TEXT NOT NULL CHECK (workload_kind IN ('interactive', 'heavy_goal', 'heavy_swarm')),
        status                TEXT NOT NULL CHECK (status IN ('waiting', 'active', 'grace_requested', 'released', 'expired')),
        reserved_from_ms      INTEGER NOT NULL,
        reserved_until_ms     INTEGER NOT NULL,
        grace_requested_at_ms INTEGER,
        target_lease_id       TEXT,
        created_at_ms         INTEGER NOT NULL,
        updated_at_ms         INTEGER NOT NULL
      )
    `);

    // Keep alarm expiry checks independent of the last 24h of closed reservations.
    sql.exec(`CREATE INDEX IF NOT EXISTS idx_slot_queue_open_expiry
      ON slot_queue(reserved_until_ms) WHERE status IN ('waiting', 'active', 'grace_requested')`);
    sql.exec(`CREATE INDEX IF NOT EXISTS idx_slot_queue_closed_updated
      ON slot_queue(updated_at_ms) WHERE status IN ('released', 'expired')`);

    // 12. Device Anti-Tamper Integrity & Attestation State (v0.5.0 + v0.8.1 dual-nonce grace + v0.8.8 nonce streak)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS device_integrity_state (
        device_id              TEXT PRIMARY KEY,
        account_blind_id       TEXT NOT NULL,
        integrity_status       TEXT NOT NULL DEFAULT 'unknown',
        client_version         TEXT,
        last_manifest_hash     TEXT,
        last_hooks_config_hash TEXT,
        last_hook_seq          INTEGER NOT NULL DEFAULT 0,
        last_hook_at_ms        INTEGER,
        state_tamper_count     INTEGER NOT NULL DEFAULT 0,
        expected_attest_nonce  TEXT,
        last_attest_issued_ms  INTEGER NOT NULL DEFAULT 0,
        prev_attest_nonce      TEXT,
        prev_attest_issued_ms  INTEGER NOT NULL DEFAULT 0,
        stagnant_drop_streak   INTEGER NOT NULL DEFAULT 0,
        nonce_mismatch_streak  INTEGER NOT NULL DEFAULT 0,
        updated_at_ms          INTEGER NOT NULL
      )
    `);
    this.execAlterSafe(
      `ALTER TABLE device_integrity_state ADD COLUMN prev_attest_nonce TEXT`,
    );
    this.execAlterSafe(
      `ALTER TABLE device_integrity_state ADD COLUMN prev_attest_issued_ms INTEGER NOT NULL DEFAULT 0`,
    );
    this.execAlterSafe(
      `ALTER TABLE device_integrity_state ADD COLUMN nonce_mismatch_streak INTEGER NOT NULL DEFAULT 0`,
    );

    // 13. Per-member locked bucket timestamps (for `lock.bypassed` 3-minute grace window)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS member_locked_buckets (
        account_blind_id TEXT NOT NULL,
        bucket_id        TEXT NOT NULL,
        locked_since_ms  INTEGER NOT NULL,
        PRIMARY KEY (account_blind_id, bucket_id)
      )
    `);

    // A rolling restart may inherit leases acquired before the hold table existed.
    for (const lease of sql.exec<{bucket_id: string; expires_at_ms: number}>(
      `SELECT bucket_id, MAX(expires_at_ms) expires_at_ms FROM active_leases
       WHERE workload_kind IN ('heavy_swarm','heavy_goal') AND expires_at_ms>? GROUP BY bucket_id`,
      getNowMs(this.env) - HEAVY_COOLDOWN_MS,
    ).toArray()) {
      this.holdCalibration(lease.bucket_id, lease.expires_at_ms);
    }
    // Seed per-device pool spend clocks once on rolling upgrade so post-peer solo
    // checkpoints already open across a peer's recent spend are fenced immediately.
    const hasSeededSpendClock =
      sql.exec("SELECT 1 FROM pool_device_spend_clock LIMIT 1").toArray().length > 0;
    if (!hasSeededSpendClock) {
      for (const r of sql.exec<{ bucket_id: string; device_id: string; account_blind_id: string; last_ms: number }>(
        `SELECT bucket_id, device_id, account_blind_id, MAX(ingested_at_ms) AS last_ms
         FROM ingested_events
         WHERE cost_micro_usd > 0
         GROUP BY bucket_id, device_id, account_blind_id`,
      ).toArray()) {
        this.recordDevicePoolSpend(r.bucket_id, r.device_id, r.account_blind_id, r.last_ms);
      }
    }
    this.schemaReady = true;
  }

  private async rememberFamilyId(familyId: string): Promise<void> {
    if (this.familyIdHint !== familyId) {
      this.familyIdHint = familyId;
      await this.ctx.storage.put("meta:family_id", familyId);
    }
  }

  private async resolveFamilyId(): Promise<string | null> {
    if (this.familyIdHint) return this.familyIdHint;
    const stored = await this.ctx.storage.get<string>("meta:family_id");
    if (stored) {
      this.familyIdHint = stored;
      return stored;
    }
    if (this.ctx.id.name) {
      this.familyIdHint = this.ctx.id.name;
      return this.ctx.id.name;
    }
    return null;
  }

  private triggerWebhookAsync(event: ZeroPiiWebhookEvent): void {
    const task = dispatchZeroPiiWebhooks(this.env, event).catch(() => {});
    if (typeof this.ctx.waitUntil === "function") {
      this.ctx.waitUntil(task);
    }
  }

  private checkAndRecordNonceSync(
    deviceId: string,
    nonce: string,
    nowMs: number,
  ): boolean {
    this.ensureSchema();
    const sql = this.ctx.storage.sql;
    const nonceKey = `${deviceId}:${nonce}`;
    const shouldCleanup =
      this.lastNonceCleanupAtMs === 0 ||
      nowMs < this.lastNonceCleanupAtMs ||
      nowMs - this.lastNonceCleanupAtMs >= NONCE_CLEANUP_INTERVAL_MS;

    const accepted = this.ctx.storage.transactionSync(() => {
      const existing = sql
        .exec<{ expires_at_ms: number }>(
          `SELECT expires_at_ms FROM seen_nonces WHERE nonce_key = ?`,
          nonceKey,
        )
        .toArray();
      if (existing.length > 0 && existing[0]!.expires_at_ms > nowMs) {
        return false;
      }
      if (shouldCleanup) {
        sql.exec(`DELETE FROM seen_nonces WHERE expires_at_ms <= ?`, nowMs);
      }
      sql.exec(
        `INSERT OR REPLACE INTO seen_nonces (nonce_key, expires_at_ms) VALUES (?, ?)`,
        nonceKey,
        nowMs + NONCE_TTL_MS,
      );
      return true;
    });

    if (accepted && shouldCleanup) {
      this.lastNonceCleanupAtMs = nowMs;
    }
    return accepted;
  }

  private async loadPolicySnapshot(
    familyId: string,
    forceReload = false,
  ): Promise<CachedFamilyPolicySnapshot> {
    const nowMs = getNowMs(this.env);
    if (
      !forceReload &&
      this.cachedPolicy &&
      this.cachedPolicy.familyId === familyId
    ) {
      // Self-heal if an out-of-band D1 write (e.g. price-catalog sync cron) bumped `policy_revision`
      // without invoking `/internal/notify-policy-updated`. Check at most once per 60s.
      if (nowMs - this.cachedPolicyAtMs < 60_000) {
        return this.cachedPolicy;
      }
      try {
        const revCheck = await this.env.DB.prepare(
          `SELECT policy_revision FROM families WHERE family_id = ?`,
        )
          .bind(familyId)
          .first<{ policy_revision: number }>();
        if (
          revCheck &&
          Number(revCheck.policy_revision) === this.cachedPolicy.policyRevision
        ) {
          this.cachedPolicyAtMs = nowMs;
          return this.cachedPolicy;
        }
      } catch {
        this.cachedPolicyAtMs = nowMs;
        return this.cachedPolicy;
      }
    }

    const fetchMembers = async () => {
      try {
        return await this.env.DB.prepare(
          `SELECT account_blind_id, role, access_policy, status, expires_at_ms
           FROM family_accounts
           WHERE family_id = ?`,
        )
          .bind(familyId)
          .all<{
            account_blind_id: string;
            role: "admin" | "member";
            access_policy: "authorized" | "restricted";
            status?: MemberStatus;
            expires_at_ms?: number | null;
          }>();
      } catch {
        return await this.env.DB.prepare(
          `SELECT account_blind_id, role, access_policy
           FROM family_accounts
           WHERE family_id = ?`,
        )
          .bind(familyId)
          .all<{
            account_blind_id: string;
            role: "admin" | "member";
            access_policy: "authorized" | "restricted";
            status?: MemberStatus;
            expires_at_ms?: number | null;
          }>();
      }
    };

    const [
      familyRow,
      membersRes,
      policiesRes,
      grantsRes,
      calibrationsRes,
      v2KeysRow,
      pendingGrantsList,
      grantVotesRes,
      catalogRes,
      expectedClientHashes,
      expectedHooksHashes,
      minClientVersion,
      installedD1Res,
      recentViolations,
      activeDevicesD1Res,
      deviceBindingsD1Res,
    ] = await Promise.all([
      this.env.DB.prepare(
        `SELECT family_id, policy_revision FROM families WHERE family_id = ?`,
      )
        .bind(familyId)
        .first<{ family_id: string; policy_revision: number }>(),
      fetchMembers(),
      (async () => {
        try {
          return await this.env.DB.prepare(
            `SELECT account_blind_id, bucket_id, allocated_ppm, allocation_mode,
                    burst_max_ppm, elastic_freeze_floor_ppm, tail_burst_max_ppm,
                    tail_pool_floor_ppm, tail_window_minutes,
                    pending_allocated_ppm, pending_burst_max_ppm,
                    pending_allocation_mode, pending_effective_after_reset_ms,
                    hard_block_enabled
             FROM member_quota_policies
             WHERE family_id = ?`,
          )
            .bind(familyId)
            .all<{
              account_blind_id: string;
              bucket_id: string;
              allocated_ppm: number;
              allocation_mode?: SeatAllocationMode | null;
              burst_max_ppm: number;
              elastic_freeze_floor_ppm: number;
              tail_burst_max_ppm?: number | null;
              tail_pool_floor_ppm?: number | null;
              tail_window_minutes?: number | null;
              pending_allocated_ppm?: number | null;
              pending_burst_max_ppm?: number | null;
              pending_allocation_mode?: SeatAllocationMode | null;
              pending_effective_after_reset_ms?: number | null;
              hard_block_enabled: number;
            }>();
        } catch (err) {
          if (!isMissingSchemaError(err)) throw err;
          try {
            return await this.env.DB.prepare(
              `SELECT account_blind_id, bucket_id, allocated_ppm, burst_max_ppm,
                      elastic_freeze_floor_ppm, tail_burst_max_ppm, tail_pool_floor_ppm,
                      tail_window_minutes, hard_block_enabled
               FROM member_quota_policies
               WHERE family_id = ?`,
            )
              .bind(familyId)
              .all<{
                account_blind_id: string;
                bucket_id: string;
                allocated_ppm: number;
                allocation_mode?: SeatAllocationMode | null;
                burst_max_ppm: number;
                elastic_freeze_floor_ppm: number;
                tail_burst_max_ppm?: number | null;
                tail_pool_floor_ppm?: number | null;
                tail_window_minutes?: number | null;
                pending_allocated_ppm?: number | null;
                pending_burst_max_ppm?: number | null;
                pending_allocation_mode?: SeatAllocationMode | null;
                pending_effective_after_reset_ms?: number | null;
                hard_block_enabled: number;
              }>();
          } catch (err2) {
            if (!isMissingSchemaError(err2)) throw err2;
            return await this.env.DB.prepare(
              `SELECT account_blind_id, bucket_id, allocated_ppm, burst_max_ppm,
                      elastic_freeze_floor_ppm, hard_block_enabled
               FROM member_quota_policies
               WHERE family_id = ?`,
            )
              .bind(familyId)
              .all<{
                account_blind_id: string;
                bucket_id: string;
                allocated_ppm: number;
                allocation_mode?: SeatAllocationMode | null;
                burst_max_ppm: number;
                elastic_freeze_floor_ppm: number;
                tail_burst_max_ppm?: number | null;
                tail_pool_floor_ppm?: number | null;
                tail_window_minutes?: number | null;
                pending_allocated_ppm?: number | null;
                pending_burst_max_ppm?: number | null;
                pending_allocation_mode?: SeatAllocationMode | null;
                pending_effective_after_reset_ms?: number | null;
                hard_block_enabled: number;
              }>();
          }
        }
      })(),
      this.env.DB.prepare(
        `SELECT grant_id, account_blind_id, bucket_id, window_reset_at_ms, extra_ppm
         FROM quota_override_grants
         WHERE family_id = ? AND status = 'approved'`,
      )
        .bind(familyId)
        .all<{
          grant_id: string;
          account_blind_id: string;
          bucket_id: string;
          window_reset_at_ms: number;
          extra_ppm: number;
        }>(),
      (async () => {
        try {
          return await this.env.DB.prepare(
            `SELECT bucket_id, median_full_pool_micro_usd, manual_override,
                    prior_cycle_usd_per_pct, calibration_mode,
                    last_verified_through_at_ms, price_catalog_version
             FROM pool_calibrations
             WHERE family_id = ?`,
          )
            .bind(familyId)
            .all<{
              bucket_id: string;
              median_full_pool_micro_usd: number;
              manual_override?: number;
              prior_cycle_usd_per_pct?: number | null;
              calibration_mode?: CalibrationMode | null;
              last_verified_through_at_ms?: number | null;
              price_catalog_version?: number | null;
            }>();
        } catch (err) {
          if (!isMissingSchemaError(err)) throw err;
          try {
            return await this.env.DB.prepare(
              `SELECT bucket_id, median_full_pool_micro_usd, manual_override
               FROM pool_calibrations
               WHERE family_id = ?`,
            )
              .bind(familyId)
              .all<{
                bucket_id: string;
                median_full_pool_micro_usd: number;
                manual_override?: number;
                prior_cycle_usd_per_pct?: number | null;
                calibration_mode?: CalibrationMode | null;
                last_verified_through_at_ms?: number | null;
                price_catalog_version?: number | null;
              }>();
          } catch (err2) {
            if (!isMissingSchemaError(err2)) throw err2;
            return await this.env.DB.prepare(
              `SELECT bucket_id, median_full_pool_micro_usd
               FROM pool_calibrations
               WHERE family_id = ?`,
            )
              .bind(familyId)
              .all<{
                bucket_id: string;
                median_full_pool_micro_usd: number;
                manual_override?: number;
                prior_cycle_usd_per_pct?: number | null;
                calibration_mode?: CalibrationMode | null;
                last_verified_through_at_ms?: number | null;
                price_catalog_version?: number | null;
              }>();
          }
        }
      })(),
      getFamilyV2Keys(this.env.DB, familyId),
      listGrantsWithVotes(this.env.DB, {
        familyId,
        pendingOnly: true,
        nowMs,
      }).catch(() => [] as PendingGrantSummary[]),
      this.env.DB.prepare(
        `SELECT grant_id, voter_account_blind_id, vote
         FROM quota_grant_votes
         WHERE family_id = ? AND grant_id IN (
           SELECT grant_id FROM quota_override_grants WHERE family_id=? AND status='pending'
         )`,
      )
        .bind(familyId, familyId)
        .all<{
          grant_id: string;
          voter_account_blind_id: string;
          vote: "approve" | "reject";
        }>()
        .catch(() => ({ results: [] })),
      getPriceCatalogForFamily(this.env.DB, familyId).catch(() => ({
        priceCatalogVersion: 1,
        entries: [],
        wireCatalog: [] as PriceCatalogWireItem[],
      })),
      getFamilyExpectedClientHashes(this.env.DB, familyId),
      getFamilyExpectedHooksHashes(this.env.DB, familyId),
      getFamilyMinClientVersion(this.env.DB, familyId),
      this.env.DB.prepare(
        `SELECT account_blind_id FROM family_member_identities
         WHERE family_id = ? AND plugin_installed = 1`,
      )
        .bind(familyId)
        .all<{ account_blind_id: string }>()
        .catch(() => ({ results: [] })),
      listPolicyViolationAlerts(this.env.DB, { familyId, limit: 30 }),
      (async () => {
        try {
          return await this.env.DB.prepare(
            `SELECT device_id, bound_account_blind_id, usage_through_at_ms,
                    synced_policy_revision, retired_at_ms
             FROM devices
             WHERE family_id = ? AND status = 'active'`,
          )
            .bind(familyId)
            .all<{
              device_id: string;
              bound_account_blind_id?: string | null;
              usage_through_at_ms?: number;
              synced_policy_revision?: number;
              retired_at_ms?: number | null;
            }>();
        } catch {
          return await this.env.DB.prepare(
            `SELECT device_id, bound_account_blind_id
             FROM devices
             WHERE family_id = ? AND status = 'active'`,
          )
            .bind(familyId)
            .all<{
              device_id: string;
              bound_account_blind_id?: string | null;
              usage_through_at_ms?: number;
              synced_policy_revision?: number;
              retired_at_ms?: number | null;
            }>()
            .catch(() => ({ results: [] }));
        }
      })(),
      this.env.DB.prepare(
        `SELECT device_id, account_blind_id FROM device_bound_accounts WHERE family_id = ?`,
      )
        .bind(familyId)
        .all<{ device_id: string; account_blind_id: string }>()
        .catch(() => ({ results: [] })),
    ]);

    const members = new Map<string, CachedMemberMeta>();
    for (const m of membersRes.results ?? []) {
      const status: MemberStatus =
        m.status === "paused"
          ? "paused"
          : m.status === "expired" ||
              (m.expires_at_ms != null && m.expires_at_ms <= nowMs)
            ? "expired"
            : "active";
      members.set(m.account_blind_id, {
        accountBlindId: m.account_blind_id,
        role: m.role,
        accessPolicy: status === "active" ? m.access_policy : "restricted",
        status,
        expiresAtMs: m.expires_at_ms ?? null,
      });
    }

    const policies = new Map<string, CachedBucketPolicy>();
    for (const p of policiesRes.results ?? []) {
      const tailFields = resolvePolicyTailFields(p);
      policies.set(`${p.account_blind_id}|${p.bucket_id}`, {
        allocatedPpm: p.allocated_ppm,
        allocationMode:
          p.allocated_ppm <= 0 && p.burst_max_ppm <= 0
            ? "excluded"
            : inferSeatAllocationMode(p.allocated_ppm, p.allocation_mode),
        burstMaxPpm: p.burst_max_ppm,
        elasticFreezeFloorPpm: p.elastic_freeze_floor_ppm,
        ...tailFields,
        pendingAllocatedPpm: p.pending_allocated_ppm ?? null,
        pendingBurstMaxPpm: p.pending_burst_max_ppm ?? null,
        pendingAllocationMode: p.pending_allocation_mode ?? null,
        pendingEffectiveAfterResetMs: p.pending_effective_after_reset_ms ?? null,
        hardBlockEnabled: p.hard_block_enabled === 1,
      });
    }

    const approvedGrants: CachedGrant[] = (grantsRes.results ?? []).map(
      (g) => ({
        grantId: g.grant_id,
        accountBlindId: g.account_blind_id,
        bucketId: g.bucket_id,
        windowResetAtMs: normalizeWindowResetAtMs(g.window_reset_at_ms),
        extraPpm: g.extra_ppm,
      }),
    );

    const pendingGrantVotes = new Map<
      string,
      Map<string, "approve" | "reject">
    >();
    for (const v of grantVotesRes.results ?? []) {
      const m =
        pendingGrantVotes.get(v.grant_id) ??
        new Map<string, "approve" | "reject">();
      m.set(v.voter_account_blind_id, v.vote);
      pendingGrantVotes.set(v.grant_id, m);
    }

    const poolFullMicroUsd = new Map<string, number>();
    const poolCalibrationMeta = new Map<string, CachedPoolCalibrationMeta>();
    const manualPoolCalibrations = new Set<string>();
    for (const c of calibrationsRes.results ?? []) {
      const isManual = (c.manual_override ?? 0) === 1;
      const mode: CalibrationMode =
        c.calibration_mode ??
        (isManual ? "manual_override" : "provisional_default");
      if (c.median_full_pool_micro_usd > 0) {
        poolFullMicroUsd.set(c.bucket_id, c.median_full_pool_micro_usd);
        poolCalibrationMeta.set(c.bucket_id, {
          fullPoolMicroUsd: c.median_full_pool_micro_usd,
          manualOverride: isManual,
          calibrationMode: mode,
          priorCycleUsdPerPct: c.prior_cycle_usd_per_pct ?? null,
          lastVerifiedThroughAtMs: c.last_verified_through_at_ms ?? 0,
          priceCatalogVersion: c.price_catalog_version ?? 0,
        });
      }
      if (isManual) {
        manualPoolCalibrations.add(c.bucket_id);
      }
    }

    const deviceBindsMap = new Map<string, Set<string>>();
    for (const b of deviceBindingsD1Res.results ?? []) {
      const s = deviceBindsMap.get(b.device_id) ?? new Set<string>();
      s.add(b.account_blind_id);
      deviceBindsMap.set(b.device_id, s);
    }
    const activeDevices: CachedActiveDeviceMeta[] = (
      activeDevicesD1Res.results ?? []
    ).map((d) => {
      const accts = new Set<string>(deviceBindsMap.get(d.device_id) ?? []);
      if (d.bound_account_blind_id) accts.add(d.bound_account_blind_id);
      return {
        deviceId: d.device_id,
        accountBlindIds: Array.from(accts),
        usageThroughAtMs: Number(d.usage_through_at_ms ?? 0),
        syncedPolicyRevision: Number(d.synced_policy_revision ?? 0),
        retiredAtMs: d.retired_at_ms ?? null,
      };
    });

    const installedAccountsFromD1 = new Set<string>(
      (installedD1Res.results ?? []).map((r) => r.account_blind_id),
    );

    const snapshot: CachedFamilyPolicySnapshot = {
      familyId,
      policyRevision: familyRow?.policy_revision ?? 1,
      priceCatalogVersion: catalogRes.priceCatalogVersion,
      wirePriceCatalog: catalogRes.wireCatalog,
      members,
      policies,
      approvedGrants,
      pendingGrants: pendingGrantsList,
      pendingGrantVotes,
      poolFullMicroUsd,
      poolCalibrationMeta,
      manualPoolCalibrations,
      activeDevices,
      adminPublicKeySpkiB64: v2KeysRow?.admin_public_key_spki_b64 ?? null,
      expectedClientHashes,
      expectedHooksHashes,
      minClientVersion,
      installedAccountsFromD1,
      recentViolations,
    };
    this.cachedPolicy = snapshot;
    this.cachedPolicyAtMs = nowMs;
    return snapshot;
  }

  private estimatePpm(
    usedCostMicroUsd: number,
    bucketId: string,
    policySnap: CachedFamilyPolicySnapshot | null,
  ): number {
    const fullMicroUsd =
      policySnap?.poolFullMicroUsd.get(bucketId) ??
      defaultFullPoolMicroUsd(bucketId);
    if (usedCostMicroUsd <= 0) return 0;
    return Math.min(
      1_000_000,
      Math.max(0, Math.round((usedCostMicroUsd * 1_000_000) / fullMicroUsd)),
    );
  }

  /**
   * Dynamically recomputes `used_estimated_ppm` from `used_cost_micro_usd` against the current
   * calibrated/default `poolFullMicroUsd` on EVERY read path so calibration updates or manual
   * overrides immediately heal historical live-window rows without stale $25/$5 artifacts.
   * Falls back to stored `used_estimated_ppm` only when `used_cost_micro_usd` is absent/0.
   */
  private resolveLiveRowEstimatedPpm(
    row: {
      bucket_id: string;
      used_cost_micro_usd?: number | null;
      used_estimated_ppm: number;
    },
    policySnap: CachedFamilyPolicySnapshot | null,
  ): number {
    const cost = row.used_cost_micro_usd ?? 0;
    if (cost > 0) {
      return this.estimatePpm(cost, row.bucket_id, policySnap);
    }
    return Math.max(0, row.used_estimated_ppm);
  }

  private healLiveWindowEstimatedPpmForBucketSync(
    bucketId: string,
    fullPoolMicroUsd: number,
  ): void {
    if (!Number.isFinite(fullPoolMicroUsd) || fullPoolMicroUsd <= 0) return;
    this.ctx.storage.sql.exec(
      `UPDATE window_ledger_live
       SET used_estimated_ppm = MIN(1000000, MAX(0, CAST(ROUND((used_cost_micro_usd * 1000000.0) / ?) AS INTEGER)))
       WHERE bucket_id = ? AND used_cost_micro_usd > 0`,
      fullPoolMicroUsd,
      bucketId,
    );
  }

  /**
   * Computes independent per-pool sync verification coverage (`Section 4`) across active
   * non-retired devices participating in each pool (`gemini` vs `3p` isolated independently).
   * - Excludes `0%`-share non-participants with 0 usage in the current window.
   * - Excludes retired devices (`retired_at_ms > 0`) and devices never active in the current cycle.
   * - Tracks `unverifiedPeerAccountIdsByBucket` so deferred personal locking triggers ONLY
   *   when a different peer in the same pool has unverified coverage.
   */
  private computePoolVerificationSummaries(
    nowMs: number,
    policySnap: CachedFamilyPolicySnapshot | null,
    allLiveRows: ReadonlyArray<
      LedgerUsage & { bucket_id: string }
    >,
  ): {
    summaries: PoolVerificationSummary[];
    byBucket: Map<string, PoolVerificationSummary>;
    unverifiedAccountsByBucket: Map<string, Set<string>>;
  } {
    const sql = this.ctx.storage.sql;
    const devActRows = sql
      .exec<{
        account_blind_id: string;
        device_id: string;
        last_pulse_at_ms: number;
        usage_through_at_ms: number;
        retired_at_ms: number;
        scan_incomplete: number;
      }>(
        `SELECT account_blind_id, device_id, last_pulse_at_ms,
                COALESCE(usage_through_at_ms, 0) AS usage_through_at_ms,
                COALESCE(retired_at_ms, 0) AS retired_at_ms,
                COALESCE(scan_incomplete, 0) AS scan_incomplete
         FROM member_device_activity_live`,
      )
      .toArray();

    const doDevById = new Map<
      string,
      {
        accountBlindIds: Set<string>;
        lastPulseAtMs: number;
        usageThroughAtMs: number;
        retiredAtMs: number;
        scanIncomplete: boolean;
      }
    >();
    for (const r of devActRows) {
      const cur = doDevById.get(r.device_id) ?? {
        accountBlindIds: new Set<string>(),
        lastPulseAtMs: 0,
        usageThroughAtMs: 0,
        retiredAtMs: 0,
        scanIncomplete: false,
      };
      cur.accountBlindIds.add(r.account_blind_id);
      cur.lastPulseAtMs = Math.max(cur.lastPulseAtMs, r.last_pulse_at_ms);
      cur.usageThroughAtMs = Math.max(cur.usageThroughAtMs, r.usage_through_at_ms);
      cur.retiredAtMs = Math.max(cur.retiredAtMs, r.retired_at_ms);
      cur.scanIncomplete = cur.scanIncomplete || r.scan_incomplete === 1;
      doDevById.set(r.device_id, cur);
    }

    // Merge D1 active devices with DO live device state
    const mergedDevices = new Map<
      string,
      {
        deviceId: string;
        accountBlindIds: Set<string>;
        lastPulseAtMs: number;
        usageThroughAtMs: number;
        retired: boolean;
        scanIncomplete: boolean;
      }
    >();
    for (const d of policySnap?.activeDevices ?? []) {
      const live = doDevById.get(d.deviceId);
      const retired =
        (d.retiredAtMs != null && d.retiredAtMs > 0) ||
        (live?.retiredAtMs ?? 0) > 0;
      const accts = new Set<string>(d.accountBlindIds);
      for (const a of live?.accountBlindIds ?? []) accts.add(a);
      mergedDevices.set(d.deviceId, {
        deviceId: d.deviceId,
        accountBlindIds: accts,
        lastPulseAtMs: live?.lastPulseAtMs ?? 0,
        usageThroughAtMs: Math.max(d.usageThroughAtMs, live?.usageThroughAtMs ?? 0),
        retired,
        scanIncomplete: live?.scanIncomplete ?? false,
      });
    }
    for (const [deviceId, live] of doDevById.entries()) {
      if (mergedDevices.has(deviceId)) continue;
      mergedDevices.set(deviceId, {
        deviceId,
        accountBlindIds: new Set(live.accountBlindIds),
        lastPulseAtMs: live.lastPulseAtMs,
        usageThroughAtMs: live.usageThroughAtMs,
        retired: live.retiredAtMs > 0,
        scanIncomplete: live.scanIncomplete,
      });
    }

    const rowsByBucket = new Map<string, Array<LedgerUsage & { bucket_id: string }>>();
    for (const r of allLiveRows) {
      if (r.bucket_id.toLowerCase().includes("flow")) continue;
      const list = rowsByBucket.get(r.bucket_id) ?? [];
      list.push(r);
      rowsByBucket.set(r.bucket_id, list);
    }

    const summaries: PoolVerificationSummary[] = [];
    const byBucket = new Map<string, PoolVerificationSummary>();
    const unverifiedAccountsByBucket = new Map<string, Set<string>>();

    for (const [bucketId, bRows] of Array.from(rowsByBucket.entries()).sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const meter = reconcileWindowUsage(bRows, 0, bucketId);
      const officialSampleAtMs = meter.sampledAt > 0 ? meter.sampledAt : null;
      const currentRows = bRows.filter((r) =>
        isSameQuotaWindow(r.window_reset_at_ms, meter.reset, bucketId),
      );
      const windowDurationMs = bucketId.endsWith("-5h")
        ? 5 * 3_600_000
        : 7 * 86_400_000;
      const windowStartMs =
        meter.reset > windowDurationMs ? meter.reset - windowDurationMs : 0;

      const memberHasUsageInWindow = new Set<string>();
      let lastUploadAtMs: number | null = null;
      for (const r of currentRows) {
        if ((r.used_cost_micro_usd ?? 0) > 0 || r.used_estimated_ppm > 0) {
          memberHasUsageInWindow.add(r.account_blind_id);
        }
        if (r.updated_at_ms > 0) {
          lastUploadAtMs =
            lastUploadAtMs === null
              ? r.updated_at_ms
              : Math.max(lastUploadAtMs, r.updated_at_ms);
        }
      }

      const activeAuthorizedIds = policySnap
        ? Array.from(policySnap.members.values())
            .filter((m) => m.status === "active" && m.accessPolicy === "authorized")
            .map((m) => m.accountBlindId)
        : [];
      const configuredForBucket = new Map<
        string,
        { allocatedPpm: number; allocationMode?: SeatAllocationMode }
      >();
      if (policySnap) {
        for (const acctId of activeAuthorizedIds) {
          const p = policySnap.policies.get(`${acctId}|${bucketId}`);
          if (p) {
            configuredForBucket.set(acctId, {
              allocatedPpm: p.allocatedPpm,
              allocationMode: p.allocationMode,
            });
          }
        }
      }

      const participatingMembers = new Set<string>();
      for (const acctId of activeAuthorizedIds) {
        const cfg = configuredForBucket.get(acctId);
        const alloc = cfg
          ? cfg.allocatedPpm
          : resolveDefaultUnconfiguredAllocatedPpm({
              bucketId,
              accountBlindId: acctId,
              activeAuthorizedBlindIds: activeAuthorizedIds,
              configuredPolicies: configuredForBucket,
            });
        // Exclude 0%-share non-participating seats with 0 usage in this pool!
        if (alloc > 0 || memberHasUsageInWindow.has(acctId)) {
          participatingMembers.add(acctId);
        }
      }

      // Expected devices for this pool: active non-retired devices bound to participating members
      // that have been active since the prior cycle (avoiding permanently abandoned devices).
      let expectedDeviceCount = 0;
      let coveredDeviceCount = 0;
      let minCoveredThroughAtMs: number | null = null;
      const unverifiedAccounts = new Set<string>();
      const activeHorizonMs = Math.max(0, windowStartMs - windowDurationMs);

      for (const dev of mergedDevices.values()) {
        if (dev.retired) continue;
        const matchedParticipants = Array.from(dev.accountBlindIds).filter((id) =>
          participatingMembers.has(id),
        );
        if (matchedParticipants.length === 0) continue;
        const devLastActivity = Math.max(dev.lastPulseAtMs, dev.usageThroughAtMs);
        const inactive = devLastActivity <= 0 || devLastActivity < activeHorizonMs;
        // A prior-window spare with explicit, complete coverage need not wake
        // for this sample. A pulse without coverage is still unverified.
        const dormant =
          devLastActivity < windowStartMs &&
          windowStartMs <= nowMs &&
          officialSampleAtMs !== null &&
          officialSampleAtMs >= windowStartMs &&
          dev.usageThroughAtMs > 0 &&
          !dev.scanIncomplete;
        if (inactive || dormant) {
          // Current spend overrides stale activity records. The primary-key
          // prefix includes every account bound to this device in this pool.
          const spent = windowStartMs > 0 && sql.exec(
            `SELECT 1 FROM pool_device_spend_clock
             WHERE pool_group = ? AND device_id = ? AND last_spend_at_ms >= ? LIMIT 1`,
            poolGroup(bucketId), dev.deviceId, windowStartMs,
          ).toArray().length > 0;
          if (!spent) continue;
        }
        expectedDeviceCount += 1;

        let isCovered = false;
        let effectiveThrough = 0;
        if (officialSampleAtMs === null) {
          isCovered = false;
        } else if (dev.scanIncomplete) {
          isCovered = false;
        } else if (dev.usageThroughAtMs > 0) {
          effectiveThrough = dev.usageThroughAtMs;
          // `sampledAtMinuteMs` is minute-floored; require coverage within the same minute (<=60s lag)
          isCovered = dev.usageThroughAtMs >= officialSampleAtMs - 60_000;
        } else {
          // Legacy pre-0.8.2 device without explicit syncCoverage: covered only if pulsed near sample
          effectiveThrough = dev.lastPulseAtMs;
          isCovered = dev.lastPulseAtMs >= officialSampleAtMs - 5 * 60_000;
        }

        if (isCovered) {
          coveredDeviceCount += 1;
          minCoveredThroughAtMs =
            minCoveredThroughAtMs === null
              ? effectiveThrough
              : Math.min(minCoveredThroughAtMs, effectiveThrough);
        } else {
          for (const id of matchedParticipants) {
            unverifiedAccounts.add(id);
          }
        }
      }

      const unverifiedDeviceCount = Math.max(
        0,
        expectedDeviceCount - coveredDeviceCount,
      );
      const isOfficialStale =
        officialSampleAtMs === null ||
        nowMs - officialSampleAtMs > SELF_BOOST_MAX_SAMPLE_AGE_MS;
      const state: PoolVerificationSummary["state"] = isOfficialStale
        ? "stale_official"
        : unverifiedDeviceCount > 0
          ? "pending_peer_sync"
          : "verified";

      const calMeta = policySnap?.poolCalibrationMeta.get(bucketId);
      const calibrationMode: CalibrationMode =
        calMeta?.calibrationMode ??
        (policySnap?.manualPoolCalibrations.has(bucketId)
          ? "manual_override"
          : "provisional_default");

      const summary: PoolVerificationSummary = {
        bucketId,
        state,
        coveredDeviceCount,
        expectedDeviceCount,
        unverifiedDeviceCount,
        verifiedThroughAtMs:
          unverifiedDeviceCount === 0 ? minCoveredThroughAtMs : null,
        officialSampleAtMs,
        lastUploadAtMs,
        calibrationMode,
      };
      summaries.push(summary);
      byBucket.set(bucketId, summary);
      unverifiedAccountsByBucket.set(bucketId, unverifiedAccounts);
    }

    return { summaries, byBucket, unverifiedAccountsByBucket };
  }

  private memberUsage(
    rows: readonly LedgerUsage[], baseline: number, bucketId: string,
    policy: CachedFamilyPolicySnapshot | null, write: "read" | "seed" | "settle" = "read",
  ) {
    const sql = this.ctx.storage.sql;
    const reset = rows.reduce((r, row) => Math.max(r, normalizeWindowResetAtMs(row.window_reset_at_ms)), 0);
    const saved = sql.exec<{ window_reset_at_ms: number; positions_json: string }>(
      "SELECT window_reset_at_ms, positions_json FROM window_member_positions WHERE bucket_id=?", bucketId,
    ).toArray()[0];
    const same = saved && isSameQuotaWindow(saved.window_reset_at_ms, reset, bucketId);
    const prior: WindowPosition[] | null = same ? JSON.parse(saved.positions_json) :
      write === "settle" ? [] : null;
    const result = settleWindowUsage(rows, baseline, bucketId, prior,
      policy?.manualPoolCalibrations.has(bucketId), policy?.poolFullMicroUsd.get(bucketId));
    if (reset > 0 && (write === "settle" || (write === "seed" && !same))) {
      const encoded = JSON.stringify(result.positions);
      if (!same || saved.positions_json !== encoded) {
        sql.exec(`INSERT OR REPLACE INTO window_member_positions
          (bucket_id,window_reset_at_ms,positions_json) VALUES (?,?,?)`, bucketId, reset, encoded);
      }
    }
    return result;
  }

  private getStoredUnattributedBaselinePpm(
    bucketId: string,
    windowResetAtMs: number,
  ): number {
    if (windowResetAtMs <= 0) return 0;
    const row = this.ctx.storage.sql
      .exec<{ window_reset_at_ms: number; unattributed_ppm: number }>(
        `SELECT window_reset_at_ms, unattributed_ppm
         FROM pool_reconciliation_state
         WHERE bucket_id = ?`,
        bucketId,
      )
      .toArray()[0];
    if (!row || !isSameQuotaWindow(row.window_reset_at_ms, windowResetAtMs, bucketId)) {
      return 0;
    }
    return Math.max(0, row.unattributed_ppm ?? 0);
  }

  private listPeerLeasesForDevice(
    excludeDeviceId: string | null,
    nowMs: number,
    recipientAccountBlindId?: string | null,
  ): PeerActiveLeaseView[] {
    const sql = this.ctx.storage.sql;
    const rows = excludeDeviceId
      ? sql
          .exec<{
            lease_id: string;
            account_blind_id: string;
            bucket_id: string;
            workload_kind: "interactive" | "heavy_goal" | "heavy_swarm";
            est_burn_ppm_per_min: number;
            expires_at_ms: number;
            e2ee_hint_blob: string | null;
          }>(
            `SELECT lease_id, account_blind_id, bucket_id, workload_kind,
                    est_burn_ppm_per_min, expires_at_ms, e2ee_hint_blob
             FROM active_leases
             WHERE expires_at_ms > ? AND device_id != ?
             ORDER BY expires_at_ms DESC`,
            nowMs,
            excludeDeviceId,
          )
          .toArray()
      : sql
          .exec<{
            lease_id: string;
            account_blind_id: string;
            bucket_id: string;
            workload_kind: "interactive" | "heavy_goal" | "heavy_swarm";
            est_burn_ppm_per_min: number;
            expires_at_ms: number;
            e2ee_hint_blob: string | null;
          }>(
            `SELECT lease_id, account_blind_id, bucket_id, workload_kind,
                    est_burn_ppm_per_min, expires_at_ms, e2ee_hint_blob
             FROM active_leases
             WHERE expires_at_ms > ?
             ORDER BY expires_at_ms DESC`,
            nowMs,
          )
          .toArray();

    // Strictly omit accountBlindId, deviceId, and startedAtMs for intra-family privacy!
    // Expose `isOwnOtherDevice: true` when recipient's own second device holds the lease (`B-27`).
    return rows.map((r) => {
      const base: PeerActiveLeaseView = {
        leaseId: r.lease_id,
        bucketId: r.bucket_id,
        workloadKind: r.workload_kind,
        estBurnPpmPerMin: r.est_burn_ppm_per_min,
        expiresAtMs: r.expires_at_ms,
      };
      if (r.e2ee_hint_blob) {
        base.e2eeHintBlob = r.e2ee_hint_blob;
      }
      if (
        recipientAccountBlindId &&
        r.account_blind_id === recipientAccountBlindId
      ) {
        base.isOwnOtherDevice = true;
      }
      return base;
    });
  }

  private liveSockets(): WebSocket[] {
    const now = getNowMs(this.env);
    return this.ctx.getWebSockets().filter((ws) => {
      const tags = this.ctx.getTags(ws);
      const isDashboard = tags.some((tag) => tag.startsWith("dashboard:"));
      const isAgent = tags.some(
        (tag) => tag.startsWith("agent:") || tag.startsWith("device:"),
      );
      if (!isDashboard && !isAgent) return true;
      const expiresTag = tags.find((tag) => tag.startsWith("expires:"));
      if (!expiresTag) {
        // Dashboard sockets always require valid expires; legacy agent sockets without expires stay open until closed
        if (!isDashboard) return true;
        try {
          ws.close(1008, "session_expired");
        } catch {
          // Ignore already closed
        }
        return false;
      }
      const expires = Number(expiresTag.slice(8));
      if (Number.isFinite(expires) && expires > now) return true;
      try {
        ws.close(1008, "session_expired");
      } catch {
        // Ignore already closed
      }
      return false;
    });
  }

  /**
   * Returns account blind IDs with an ACTIVE Agent WebSocket (`P1-6`):
   * strictly excludes `dashboard:*` web sockets so browser viewers are never falsely
   * marked as `pluginInstalled = true`.
   */
  private getOnlineAgentAccountBlindIds(): Set<string> {
    const onlineWsSet = new Set<string>();
    for (const ws of this.liveSockets()) {
      const tags = this.ctx.getTags(ws);
      if (tags.some((t) => t.startsWith("dashboard:"))) continue;
      if (!tags.some((t) => t.startsWith("agent:") || t.startsWith("device:"))) {
        continue;
      }
      for (const tag of tags) {
        if (tag.startsWith("acct:")) {
          const acctId = tag.slice(5);
          if (acctId) onlineWsSet.add(acctId);
        }
      }
    }
    return onlineWsSet;
  }

  private closeDashboardSockets(accountId?: string): void {
    for (const ws of this.ctx.getWebSockets()) {
      const tags = this.ctx.getTags(ws);
      if (
        tags.some((tag) => tag.startsWith("dashboard:")) &&
        (!accountId || tags.includes("acct:" + accountId))
      ) {
        try {
          ws.close(1008, "authorization_changed");
        } catch {
          // Ignore already closed
        }
      }
    }
  }

  /**
   * Revokes hibernating Agent WebSockets on member restrict/pause/expire/revoke (`P1-4`).
   */
  private closeAgentSockets(opts?: {
    accountId?: string;
    deviceId?: string;
  }): void {
    for (const ws of this.ctx.getWebSockets()) {
      const tags = this.ctx.getTags(ws);
      if (tags.some((tag) => tag.startsWith("dashboard:"))) continue;
      const isAgent = tags.some(
        (tag) => tag.startsWith("agent:") || tag.startsWith("device:"),
      );
      if (!isAgent) continue;
      if (opts?.accountId && !tags.includes(`acct:${opts.accountId}`)) continue;
      if (
        opts?.deviceId &&
        !tags.includes(`device:${opts.deviceId}`) &&
        !tags.includes(`agent:${opts.deviceId}`)
      ) {
        continue;
      }
      try {
        ws.close(1008, "authorization_changed");
      } catch {
        // Ignore already closed
      }
    }
  }

  private broadcastLeaseUpdated(nowMs: number): void {
    const sockets = this.liveSockets();
    if (sockets.length === 0) return;

    for (const ws of sockets) {
      const tags = this.ctx.getTags(ws);
      const deviceTag = tags.find((t) => t.startsWith("device:"));
      const acctTag = tags.find((t) => t.startsWith("acct:"));
      const recipientDeviceId = deviceTag ? deviceTag.slice(7) : null;
      const recipientAccountBlindId = acctTag ? acctTag.slice(5) : null;
      const peerActiveLeases = this.listPeerLeasesForDevice(
        recipientDeviceId,
        nowMs,
        recipientAccountBlindId,
      );
      try {
        ws.send(
          JSON.stringify({
            type: "LEASE_UPDATED",
            serverTimeMs: nowMs,
            peerActiveLeases,
          }),
        );
      } catch {
        // Disconnected socket will be cleaned up by webSocketClose/webSocketError
      }
    }
  }

  private broadcastPolicyUpdated(
    nowMs: number,
    payload: InternalPolicyNotifyRequest,
  ): void {
    const sockets = this.liveSockets();
    if (sockets.length === 0) return;
    const frame = JSON.stringify({
      type: "POLICY_UPDATED",
      serverTimeMs: nowMs,
      policyRevision: payload.policyRevision,
      reason: payload.reason,
      ...(payload.grantId ? { grantId: payload.grantId } : {}),
      ...(payload.accountBlindId
        ? { accountBlindId: payload.accountBlindId }
        : {}),
      ...(payload.bucketId ? { bucketId: payload.bucketId } : {}),
      ...(typeof payload.extraPpm === "number"
        ? { extraPpm: payload.extraPpm }
        : {}),
    });
    for (const ws of sockets) {
      try {
        ws.send(frame);
      } catch {
        // Ignore stale socket send error
      }
    }
  }

  /**
   * Targeted WebSocket broadcast respecting `acct:` and `policy:` tags (`B-03`).
   */
  private broadcastGenericFrame(
    frame: Record<string, unknown>,
    explicitAudience?: BroadcastAudience,
  ): void {
    const sockets = this.liveSockets();
    if (sockets.length === 0) return;

    const frameType = typeof frame.type === "string" ? frame.type : "";
    let audience: BroadcastAudience = explicitAudience ?? { kind: "all" };
    if (!explicitAudience) {
      if (
        frameType.startsWith("GRANT_") ||
        frameType === "SLOT_QUEUE_UPDATED"
      ) {
        audience = { kind: "authorized_or_admin" };
      }
    }

    const accountSet =
      audience.kind === "accounts" ? new Set(audience.accountBlindIds) : null;
    const raw = JSON.stringify(frame);

    for (const ws of sockets) {
      const tags = this.ctx.getTags(ws);
      if (audience.kind === "accounts" && accountSet) {
        const acctTag = tags.find((t) => t.startsWith("acct:"));
        const acctId = acctTag ? acctTag.slice(5) : "";
        if (!acctId || !accountSet.has(acctId)) {
          continue;
        }
      } else if (audience.kind === "authorized_or_admin") {
        const isAllowed =
          tags.includes("policy:authorized") ||
          tags.includes("dashboard:admin");
        if (!isAllowed) {
          continue;
        }
      }

      try {
        ws.send(raw);
      } catch {
        // Ignore stale socket send error
      }
    }
  }

  private getLatestBucketOfficialRemainingMap(): Map<string, number> {
    const sql = this.ctx.storage.sql;
    const rows = sql
      .exec<{
        bucket_id: string;
        official_rem_ppm: number | null;
        official_sampled_at_ms: number;
        updated_at_ms: number;
      }>(
        `SELECT bucket_id, official_rem_ppm, official_sampled_at_ms, updated_at_ms
         FROM window_ledger_live
         WHERE official_rem_ppm IS NOT NULL`,
      )
      .toArray();
    const best = new Map<
      string,
      { rem: number; sampled: number; updated: number }
    >();
    for (const r of rows) {
      if (r.official_rem_ppm === null) continue;
      const cur = best.get(r.bucket_id);
      if (
        !cur ||
        r.official_sampled_at_ms > cur.sampled ||
        (r.official_sampled_at_ms === cur.sampled &&
          r.updated_at_ms > cur.updated)
      ) {
        best.set(r.bucket_id, {
          rem: r.official_rem_ppm,
          sampled: r.official_sampled_at_ms,
          updated: r.updated_at_ms,
        });
      }
    }
    const out = new Map<string, number>();
    for (const [k, v] of best.entries()) {
      out.set(k, v.rem);
    }
    return out;
  }

  private computeReconciliationStatuses(
    nowMs: number,
    policySnap: CachedFamilyPolicySnapshot | null,
    updateGhostTracker = false,
    backfillOpts?: {
      costOnlyBackfill?: boolean;
      backfillByBucketPpm?: ReadonlyMap<string, number>;
      confirmedRefillBuckets?: ReadonlySet<string>;
    },
  ): {
    statuses: ReconciliationBucketStatus[];
    unmonitoredAnalysis: UnmonitoredUsageAnalysis;
    shouldBroadcastAlert: boolean;
    webhookEvents: ZeroPiiWebhookEvent[];
    maxOfficialDropThisPulsePpm: number;
    bucketDropMetaById: Map<
      string,
      {
        stateTransition: boolean;
        unexplainedDropPpm: number;
        officialDropPpm: number;
        windowResetAtMs: number;
        latestOfficialRemPpm: number;
      }
    >;
  } {
    const sql = this.ctx.storage.sql;
    const allLiveRows = sql
      .exec<{
        account_blind_id: string;
        bucket_id: string;
        window_reset_at_ms: number;
        used_cost_micro_usd: number;
        used_estimated_ppm: number;
        official_rem_ppm: number | null;
        official_sampled_at_ms: number;
        updated_at_ms: number;
      }>(
        `SELECT account_blind_id, bucket_id, window_reset_at_ms, used_cost_micro_usd,
                used_estimated_ppm, official_rem_ppm, official_sampled_at_ms, updated_at_ms
         FROM window_ledger_live`,
      )
      .toArray()
      .map((r) => ({
        ...r,
        used_estimated_ppm: this.resolveLiveRowEstimatedPpm(r, policySnap),
      }));

    const activityRows = sql
      .exec<{ account_blind_id: string; last_pulse_at_ms: number }>(
        `SELECT account_blind_id, MAX(last_pulse_at_ms) AS last_pulse_at_ms
         FROM (
           SELECT account_blind_id, last_pulse_at_ms FROM member_device_activity_live
           UNION ALL
           SELECT account_blind_id, last_pulse_at_ms FROM member_activity_live
         )
         GROUP BY account_blind_id`,
      )
      .toArray();
    const lastPulseByMember = new Map<string, number>();
    const monitoredSet = new Set<string>();
    for (const r of activityRows) {
      monitoredSet.add(r.account_blind_id);
      lastPulseByMember.set(r.account_blind_id, r.last_pulse_at_ms);
    }
    if (policySnap) {
      for (const id of policySnap.installedAccountsFromD1) {
        monitoredSet.add(id);
      }
    }

    const onlineWsSet = this.getOnlineAgentAccountBlindIds();

    const integrityRows = sql
      .exec<{ account_blind_id: string; integrity_status: IntegrityStatus }>(
        `SELECT account_blind_id, integrity_status FROM device_integrity_state WHERE updated_at_ms >= ?`,
        nowMs - MEMBER_IDLE_WINDOW_MS,
      )
      .toArray();
    const integrityListByMember = new Map<string, IntegrityStatus[]>();
    for (const r of integrityRows) {
      const list = integrityListByMember.get(r.account_blind_id) ?? [];
      list.push(r.integrity_status);
      integrityListByMember.set(r.account_blind_id, list);
    }

    const authorizedNotInstalledBlindIds: string[] = [];
    const authorizedOfflineOrSuspectBlindIds: string[] = [];
    const restrictedViolationSet = new Set<string>();

    if (policySnap) {
      const recentCutoff = nowMs - 24 * 60 * 60_000;
      for (const v of policySnap.recentViolations) {
        if (
          v.occurredAtMs >= recentCutoff &&
          (v.violationKind === "restricted_usage_attempt" ||
            v.violationKind === "restricted_usage_recorded")
        ) {
          restrictedViolationSet.add(v.accountBlindId);
        }
      }

      for (const m of policySnap.members.values()) {
        if (m.status !== "active" || m.accessPolicy !== "authorized") {
          continue;
        }
        if (!monitoredSet.has(m.accountBlindId)) {
          authorizedNotInstalledBlindIds.push(m.accountBlindId);
        } else {
          const worstIntegrity = pickWorstIntegrityStatus(
            integrityListByMember.get(m.accountBlindId) ?? [],
          );
          const isSuspectIntegrity =
            worstIntegrity === "mismatch" ||
            worstIntegrity === "hook_suspect" ||
            worstIntegrity === "state_tampered";
          const lastPulse = lastPulseByMember.get(m.accountBlindId) ?? 0;
          const isOffline =
            !onlineWsSet.has(m.accountBlindId) &&
            (lastPulse === 0 || nowMs - lastPulse > 30 * 60_000);
          if (isSuspectIntegrity || isOffline) {
            authorizedOfflineOrSuspectBlindIds.push(m.accountBlindId);
          }
        }
      }
    }
    authorizedNotInstalledBlindIds.sort();
    authorizedOfflineOrSuspectBlindIds.sort();
    const restrictedViolationBlindIds = Array.from(restrictedViolationSet).sort();
    const unmonitoredCount = authorizedNotInstalledBlindIds.length;

    const byBucket = new Map<
      string,
      Array<{
        account_blind_id: string;
        window_reset_at_ms: number;
        used_estimated_ppm: number;
        official_rem_ppm: number | null;
        official_sampled_at_ms: number;
        updated_at_ms: number;
      }>
    >();
    for (const row of allLiveRows) {
      if (row.bucket_id.toLowerCase().includes("flow")) continue;
      const list = byBucket.get(row.bucket_id) ?? [];
      list.push(row);
      byBucket.set(row.bucket_id, list);
    }

    const results: ReconciliationBucketStatus[] = [];
    let shouldBroadcastAlert = false;
    const webhookEvents: ZeroPiiWebhookEvent[] = [];
    let maxOfficialDropThisPulsePpm = 0;
    const bucketDropMetaById = new Map<
      string,
      {
        stateTransition: boolean;
        unexplainedDropPpm: number;
        officialDropPpm: number;
        windowResetAtMs: number;
        latestOfficialRemPpm: number;
      }
    >();

    for (const [bucketId, rows] of Array.from(byBucket.entries()).sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const baseMeter = reconcileWindowUsage(rows, 0, bucketId);
      const currentWindow = baseMeter.reset;
      const latestOfficialRemPpm = baseMeter.remaining;
      if (latestOfficialRemPpm === null) continue;

      const currentRows = rows.filter((r) =>
        isSameQuotaWindow(r.window_reset_at_ms, currentWindow, bucketId),
      );
      const sumEstimatedPpm = currentRows.reduce(
        (acc, r) => acc + Math.max(0, r.used_estimated_ppm),
        0,
      );

      const prevState = sql
        .exec<{
          window_reset_at_ms: number;
          last_official_rem_ppm: number;
          last_reported_total_ppm: number;
          last_sum_estimated_ppm: number;
          unattributed_ppm: number;
          ghost_drop_ppm: number;
          drift_streak: number;
          pending_ghost_ppm: number;
          pending_ghost_since_ms: number;
          pending_ghost_pulses: number;
          last_alert_status: string;
          last_alert_broadcast_ms: number;
          last_threshold_tier: string;
        }>(
          `SELECT window_reset_at_ms, last_official_rem_ppm, last_reported_total_ppm,
                  last_sum_estimated_ppm, unattributed_ppm,
                  ghost_drop_ppm, drift_streak, pending_ghost_ppm, pending_ghost_since_ms,
                  pending_ghost_pulses, last_alert_status, last_alert_broadcast_ms,
                  last_threshold_tier
           FROM pool_reconciliation_state
           WHERE bucket_id = ?`,
          bucketId,
        )
        .toArray()[0];

      let unattributedPpm =
        prevState && isSameQuotaWindow(currentWindow, prevState.window_reset_at_ms, bucketId)
          ? Math.max(0, prevState.unattributed_ppm ?? 0)
          : 0;
      let ghostDropPpm = prevState?.ghost_drop_ppm ?? 0;
      let driftStreak = prevState?.drift_streak ?? 0;
      let pendingGhostPpm = prevState?.pending_ghost_ppm ?? 0;
      let pendingGhostSinceMs = prevState?.pending_ghost_since_ms ?? 0;
      let pendingGhostPulses = prevState?.pending_ghost_pulses ?? 0;
      let lastAlertStatus = prevState?.last_alert_status ?? "reconciled";
      let lastAlertBroadcastMs = prevState?.last_alert_broadcast_ms ?? 0;
      let lastThresholdTier = prevState?.last_threshold_tier ?? "L1";

      const rawOfficialUsedPpm = Math.max(
        0,
        Math.min(1_000_000, 1_000_000 - latestOfficialRemPpm),
      );
      const hasUnmonitoredOrOffline =
        authorizedNotInstalledBlindIds.length +
          authorizedOfflineOrSuspectBlindIds.length >
        0;

      const refillConfirmed = Boolean(
        backfillOpts?.confirmedRefillBuckets?.has(bucketId),
      );

      // Update unattributed gap isolation BEFORE computing attributable reportedTotalPpm!
      if (updateGhostTracker || backfillOpts?.costOnlyBackfill) {
        const windowRolledForUnattrib =
          Boolean(prevState) &&
          isNewQuotaWindow(currentWindow, prevState!.window_reset_at_ms, bucketId);
        const quotaReboundedForUnattrib =
          refillConfirmed ||
          (Boolean(prevState) &&
            prevState!.last_official_rem_ppm <= 200_000 &&
            latestOfficialRemPpm >= 950_000);

        if (!prevState || windowRolledForUnattrib || quotaReboundedForUnattrib) {
          if (
            hasUnmonitoredOrOffline &&
            rawOfficialUsedPpm > Math.round(1.5 * sumEstimatedPpm)
          ) {
            unattributedPpm = Math.min(
              Math.max(0, rawOfficialUsedPpm - sumEstimatedPpm),
              rawOfficialUsedPpm - Math.round(1.5 * sumEstimatedPpm),
            );
          } else {
            unattributedPpm = 0;
          }
        } else {
          const officialDropForUnattrib = Math.max(
            0,
            prevState.last_official_rem_ppm - latestOfficialRemPpm,
          );
          const officialReboundForUnattrib = Math.max(
            0,
            latestOfficialRemPpm - prevState.last_official_rem_ppm,
          );
          const estimatedGrowthForUnattrib = Math.max(
            0,
            sumEstimatedPpm - (prevState.last_sum_estimated_ppm ?? 0),
          );

          if (officialReboundForUnattrib > 0) {
            unattributedPpm = Math.max(
              0,
              unattributedPpm - officialReboundForUnattrib,
            );
          }
          const backfillReduction =
            officialDropForUnattrib === 0
              ? estimatedGrowthForUnattrib
              : Math.min(
                  estimatedGrowthForUnattrib,
                  backfillOpts?.backfillByBucketPpm?.get(bucketId) ?? 0,
                );
          if (backfillReduction > 0) {
            unattributedPpm = Math.max(0, unattributedPpm - backfillReduction);
          }
          if (
            hasUnmonitoredOrOffline &&
            officialDropForUnattrib > Math.round(1.5 * estimatedGrowthForUnattrib)
          ) {
            const excessDrop =
              officialDropForUnattrib -
              Math.round(1.5 * estimatedGrowthForUnattrib);
            const maxGap = Math.max(0, rawOfficialUsedPpm - sumEstimatedPpm);
            unattributedPpm = Math.min(maxGap, unattributedPpm + excessDrop);
          }
          unattributedPpm = Math.max(
            0,
            Math.min(rawOfficialUsedPpm, unattributedPpm),
          );
        }
      }

      const { reported: reportedTotalPpm } = this.memberUsage(
        rows,
        unattributedPpm,
        bucketId,
        policySnap,
        updateGhostTracker || backfillOpts?.costOnlyBackfill ? "settle" : "read",
      );
      const rawGapPpm = Math.max(0, rawOfficialUsedPpm - reportedTotalPpm);

      if (
        !updateGhostTracker &&
        backfillOpts?.costOnlyBackfill &&
        prevState &&
        isSameQuotaWindow(currentWindow, prevState.window_reset_at_ms, bucketId)
      ) {
        const reportedGrowthCostOnly = Math.max(
          0,
          reportedTotalPpm - prevState.last_reported_total_ppm,
        );
        if (reportedGrowthCostOnly > 0) {
          pendingGhostPpm = Math.min(
            rawGapPpm,
            Math.max(0, pendingGhostPpm - reportedGrowthCostOnly),
          );
          ghostDropPpm = Math.min(
            rawGapPpm,
            Math.max(0, ghostDropPpm - reportedGrowthCostOnly),
          );
        }
        sql.exec(
          `UPDATE pool_reconciliation_state
           SET last_reported_total_ppm = ?,
               last_sum_estimated_ppm = ?,
               unattributed_ppm = ?,
               pending_ghost_ppm = ?,
               ghost_drop_ppm = ?,
               updated_at_ms = ?
           WHERE bucket_id = ?`,
          reportedTotalPpm,
          sumEstimatedPpm,
          unattributedPpm,
          pendingGhostPpm,
          ghostDropPpm,
          nowMs,
          bucketId,
        );
      }

      let bucketOfficialDropPpm = 0;
      let bucketUnexplainedDropPpm = 0;
      let bucketStateTransition = false;

      if (updateGhostTracker) {
        const windowRolled =
          Boolean(prevState) &&
          isNewQuotaWindow(currentWindow, prevState!.window_reset_at_ms, bucketId);
        const quotaRebounded =
          refillConfirmed ||
          (Boolean(prevState) &&
            prevState!.last_official_rem_ppm <= 200_000 &&
            latestOfficialRemPpm >= 950_000);

        if (!prevState || windowRolled) {
          ghostDropPpm = 0;
          driftStreak = 0;
          pendingGhostPpm = 0;
          pendingGhostSinceMs = 0;
          pendingGhostPulses = 0;
          lastThresholdTier = classifyThresholdTier(latestOfficialRemPpm);

          if ((windowRolled || quotaRebounded) && policySnap) {
            webhookEvents.push({
              eventType: "quota_reset",
              severity: "info",
              familyId: policySnap.familyId,
              bucketId,
              remainingPct: Math.round((latestOfficialRemPpm / 10_000) * 10) / 10,
              resetAtMs: currentWindow,
              occurredAtMs: nowMs,
            });
          }
        } else {
          if (quotaRebounded) {
            ghostDropPpm = 0;
            driftStreak = 0;
            pendingGhostPpm = 0;
            pendingGhostSinceMs = 0;
            pendingGhostPulses = 0;
            if (policySnap) {
              webhookEvents.push({
                eventType: "quota_reset",
                severity: "info",
                familyId: policySnap.familyId,
                bucketId,
                remainingPct: Math.round((latestOfficialRemPpm / 10_000) * 10) / 10,
                resetAtMs: currentWindow,
                occurredAtMs: nowMs,
              });
            }
            lastThresholdTier = classifyThresholdTier(latestOfficialRemPpm);
          }

          const officialDropPpm = Math.max(
            0,
            prevState.last_official_rem_ppm - latestOfficialRemPpm,
          );
          bucketOfficialDropPpm = officialDropPpm;
          if (officialDropPpm > maxOfficialDropThisPulsePpm) {
            maxOfficialDropThisPulsePpm = officialDropPpm;
          }
          const reportedGrowthPpm = Math.max(
            0,
            reportedTotalPpm - prevState.last_reported_total_ppm,
          );

          // B-13 Dynamic auto-clear when delayed Stop events arrive!
          if (reportedGrowthPpm > 0) {
            pendingGhostPpm = Math.max(0, pendingGhostPpm - reportedGrowthPpm);
            ghostDropPpm = Math.max(0, ghostDropPpm - reportedGrowthPpm);
          }
          // Cap by actual current unattributed gap so ghostDrop always clears when reconciled
          pendingGhostPpm = Math.min(pendingGhostPpm, rawGapPpm);
          ghostDropPpm = Math.min(ghostDropPpm, rawGapPpm);

          // Detect new unexplained drop >= 5% (exceeding any simultaneous reported growth)
          let observedDropThisPulse = false;
          const unexplainedDropPpm = Math.max(
            0,
            officialDropPpm - reportedGrowthPpm,
          );
          bucketUnexplainedDropPpm = unexplainedDropPpm;
          if (unexplainedDropPpm >= 50_000) {
            observedDropThisPulse = true;
            pendingGhostPpm = Math.min(
              rawGapPpm,
              pendingGhostPpm + unexplainedDropPpm,
            );
            if (pendingGhostSinceMs === 0) {
              pendingGhostSinceMs = nowMs;
              pendingGhostPulses = 1;
            } else {
              pendingGhostPulses += 1;
            }
          } else if (pendingGhostPpm >= 50_000) {
            // Subsequent pulse while pending shadow drain remains unresolved
            pendingGhostPulses += 1;
          }

          // 10-minute / 2-pulse backfill grace before flagging alert_ghost_drop (`B-13`)
          if (pendingGhostPpm >= 50_000) {
            const graceElapsed =
              pendingGhostPulses >= RECONCILIATION_GRACE_PULSES ||
              (pendingGhostSinceMs > 0 &&
                nowMs - pendingGhostSinceMs >= RECONCILIATION_GRACE_MS);
            if (graceElapsed) {
              ghostDropPpm = Math.min(
                rawGapPpm,
                Math.max(ghostDropPpm, pendingGhostPpm),
              );
            }
          } else if (!observedDropThisPulse) {
            pendingGhostSinceMs = 0;
            pendingGhostPulses = 0;
          }

          if (rawGapPpm >= 120_000) {
            driftStreak += 1;
          } else if (rawGapPpm < 60_000) {
            driftStreak = 0;
          }

          // Pool threshold webhook trigger (L4 <=15%, L5 <=5%, L6 0%)
          const nextTier = classifyThresholdTier(latestOfficialRemPpm);
          if (
            policySnap &&
            thresholdTierRank(nextTier) > thresholdTierRank(lastThresholdTier)
          ) {
            webhookEvents.push({
              eventType: "pool_threshold",
              severity: nextTier === "L6" || nextTier === "L5" ? "critical" : "warning",
              familyId: policySnap.familyId,
              bucketId,
              remainingPct: Math.round((latestOfficialRemPpm / 10_000) * 10) / 10,
              resetAtMs: currentWindow,
              occurredAtMs: nowMs,
            });
          }
          lastThresholdTier = nextTier;
        }
      }

      const officialUsedPct =
        Math.round((rawOfficialUsedPpm / 10_000) * 10) / 10;
      const reportedTotalUsedPct =
        Math.round((Math.min(2_000_000, reportedTotalPpm) / 10_000) * 10) / 10;
      const unattributedGapPct =
        Math.round(Math.max(0, officialUsedPct - reportedTotalUsedPct) * 10) /
        10;
      const ghostDropPct = Math.round((ghostDropPpm / 10_000) * 10) / 10;
      const inBackfillGrace =
        pendingGhostPpm >= 50_000 &&
        ghostDropPpm < 50_000 &&
        pendingGhostPulses < RECONCILIATION_GRACE_PULSES &&
        pendingGhostSinceMs > 0 &&
        nowMs - pendingGhostSinceMs < RECONCILIATION_GRACE_MS;
      const nonGraceGapPct = inBackfillGrace
        ? Math.round(
            (Math.max(0, rawGapPpm - pendingGhostPpm) / 10_000) * 10,
          ) / 10
        : unattributedGapPct;

      let status: ReconciliationBucketStatus["status"] = "reconciled";
      if (ghostDropPct >= 5) {
        status = "alert_ghost_drop";
      } else if (
        nonGraceGapPct >= 12 ||
        (nonGraceGapPct >= 8 && unmonitoredCount > 0)
      ) {
        status = "alert_unattributed";
      } else if (unattributedGapPct >= 6) {
        status = "minor_drift";
      }

      if (updateGhostTracker) {
        const isAlert =
          status === "alert_ghost_drop" || status === "alert_unattributed";
        const stateTransition = status !== lastAlertStatus;
        bucketStateTransition = stateTransition;
        const cooldownExpired =
          nowMs - lastAlertBroadcastMs >= RECONCILIATION_ALERT_COOLDOWN_MS;

        if (isAlert && (stateTransition || cooldownExpired)) {
          shouldBroadcastAlert = true;
          lastAlertBroadcastMs = nowMs;
          if (policySnap) {
            webhookEvents.push({
              eventType: "reconciliation_alert",
              severity: status === "alert_ghost_drop" ? "critical" : "warning",
              familyId: policySnap.familyId,
              bucketId,
              unattributedGapPct,
              ghostDropPct,
              occurredAtMs: nowMs,
            });
          }
        }
        lastAlertStatus = status;

        sql.exec(
          `INSERT INTO pool_reconciliation_state (
             bucket_id, window_reset_at_ms, last_official_rem_ppm,
             last_reported_total_ppm, last_sum_estimated_ppm, unattributed_ppm,
             ghost_drop_ppm, drift_streak,
             pending_ghost_ppm, pending_ghost_since_ms, pending_ghost_pulses,
             last_alert_status, last_alert_broadcast_ms, last_threshold_tier, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(bucket_id) DO UPDATE SET
             window_reset_at_ms = excluded.window_reset_at_ms,
             last_official_rem_ppm = excluded.last_official_rem_ppm,
             last_reported_total_ppm = excluded.last_reported_total_ppm,
             last_sum_estimated_ppm = excluded.last_sum_estimated_ppm,
             unattributed_ppm = excluded.unattributed_ppm,
             ghost_drop_ppm = excluded.ghost_drop_ppm,
             drift_streak = excluded.drift_streak,
             pending_ghost_ppm = excluded.pending_ghost_ppm,
             pending_ghost_since_ms = excluded.pending_ghost_since_ms,
             pending_ghost_pulses = excluded.pending_ghost_pulses,
             last_alert_status = excluded.last_alert_status,
             last_alert_broadcast_ms = excluded.last_alert_broadcast_ms,
             last_threshold_tier = excluded.last_threshold_tier,
             updated_at_ms = excluded.updated_at_ms`,
          bucketId,
          currentWindow,
          latestOfficialRemPpm,
          reportedTotalPpm,
          sumEstimatedPpm,
          unattributedPpm,
          ghostDropPpm,
          driftStreak,
          pendingGhostPpm,
          pendingGhostSinceMs,
          pendingGhostPulses,
          lastAlertStatus,
          lastAlertBroadcastMs,
          lastThresholdTier,
          nowMs,
        );
      }

      let analysisSeverity: AnalysisSeverity = "ok";
      if (restrictedViolationBlindIds.length > 0) {
        analysisSeverity = "critical_violation";
      } else if (
        status === "alert_ghost_drop" ||
        (status === "alert_unattributed" &&
          (authorizedNotInstalledBlindIds.length > 0 ||
            authorizedOfflineOrSuspectBlindIds.length > 0))
      ) {
        analysisSeverity = "critical_unattributed";
      } else if (
        status === "alert_unattributed" ||
        (status === "minor_drift" &&
          (authorizedNotInstalledBlindIds.length > 0 ||
            authorizedOfflineOrSuspectBlindIds.length > 0))
      ) {
        analysisSeverity = "warn_unattributed";
      } else if (authorizedNotInstalledBlindIds.length > 0) {
        analysisSeverity = "info_pending_install";
      }

      bucketDropMetaById.set(bucketId, {
        stateTransition: bucketStateTransition,
        unexplainedDropPpm: bucketUnexplainedDropPpm,
        officialDropPpm: bucketOfficialDropPpm,
        windowResetAtMs: currentWindow,
        latestOfficialRemPpm,
      });

      results.push({
        bucketId,
        officialUsedPct,
        reportedTotalUsedPct,
        unattributedGapPct,
        ghostDropPct,
        status,
        suspectCount:
          authorizedNotInstalledBlindIds.length +
          authorizedOfflineOrSuspectBlindIds.length,
        authorizedNotInstalledBlindIds,
        authorizedOfflineOrSuspectBlindIds,
        restrictedViolationBlindIds,
        analysisSeverity,
      });
    }

    let worstBucket: ReconciliationBucketStatus | null = null;
    for (const r of results) {
      if (!worstBucket) {
        worstBucket = r;
        continue;
      }
      const rankR = ANALYSIS_SEVERITY_RANK[r.analysisSeverity ?? "ok"];
      const rankW = ANALYSIS_SEVERITY_RANK[worstBucket.analysisSeverity ?? "ok"];
      if (
        rankR > rankW ||
        (rankR === rankW &&
          r.ghostDropPct + r.unattributedGapPct >
            worstBucket.ghostDropPct + worstBucket.unattributedGapPct)
      ) {
        worstBucket = r;
      }
    }

    const fallbackSeverity: AnalysisSeverity =
      restrictedViolationBlindIds.length > 0
        ? "critical_violation"
        : authorizedNotInstalledBlindIds.length > 0
          ? "info_pending_install"
          : "ok";

    const unmonitoredAnalysis: UnmonitoredUsageAnalysis = {
      analysisSeverity: worstBucket?.analysisSeverity ?? fallbackSeverity,
      authorizedNotInstalledBlindIds,
      authorizedOfflineOrSuspectBlindIds,
      restrictedViolationBlindIds,
      worstBucketId: worstBucket?.bucketId ?? null,
      officialUsedPct: worstBucket?.officialUsedPct ?? 0,
      reportedTotalUsedPct: worstBucket?.reportedTotalUsedPct ?? 0,
      unattributedGapPct: worstBucket?.unattributedGapPct ?? 0,
      ghostDropPct: worstBucket?.ghostDropPct ?? 0,
    };

    return {
      statuses: results,
      unmonitoredAnalysis,
      shouldBroadcastAlert,
      webhookEvents,
      maxOfficialDropThisPulsePpm,
      bucketDropMetaById,
    };
  }

  private holdCalibration(bucket: string, expiresAt: number): void {
    const sql = this.ctx.storage.sql;
    const group = poolGroup(bucket);
    sql.exec(
      `INSERT INTO calibration_holds(pool_group, until_ms, solo_cleared_ms) VALUES(?, ?, 0)
       ON CONFLICT(pool_group) DO UPDATE SET
         until_ms = MAX(until_ms, excluded.until_ms),
         solo_cleared_ms = 0`,
      group,
      expiresAt + HEAVY_COOLDOWN_MS,
    );
    sql.exec(
      "DELETE FROM pool_coverage_watermarks WHERE bucket_id IN (?,?,?)",
      group + "-5h",
      group + "-weekly",
      group + "-7d",
    );
  }

  private calibrationHeld(bucket: string, sampledAt: number): boolean {
    const sql = this.ctx.storage.sql;
    const hold = sql.exec<{ until_ms: number }>(
      "SELECT until_ms FROM calibration_holds WHERE pool_group=?",
      poolGroup(bucket),
    ).toArray()[0];
    return Boolean(hold && sampledAt <= hold.until_ms);
  }

  private recordDevicePoolSpend(
    bucket: string,
    deviceId: string,
    accountBlindId: string,
    atMs: number,
  ): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO pool_device_spend_clock (pool_group, device_id, account_blind_id, last_spend_at_ms)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(pool_group, device_id, account_blind_id) DO UPDATE SET
         last_spend_at_ms = MAX(pool_device_spend_clock.last_spend_at_ms, excluded.last_spend_at_ms)`,
      poolGroup(bucket),
      deviceId,
      accountBlindId,
      atMs,
    );
  }

  /**
   * Solo client segments carry no `segmentStartAtMs`, so the first sample arriving after
   * either a heavy-lease cooldown OR another device's spend in the same pool may have
   * bridged that peer/heavy interval. Skip one boundary sample per `(bucket, device)`
   * (causing the client to advance its local checkpoint) before resuming solo learning.
   */
  private consumeSoloCalibrationFence(
    bucket: string,
    deviceId: string,
    accountBlindId: string,
    sampledAt: number,
    windowResetAtMs: number,
    thisDeviceHasRecentUsage: boolean,
  ): boolean {
    const sql = this.ctx.storage.sql;
    const group = poolGroup(bucket);
    const hold = sql.exec<{ until_ms: number }>(
      "SELECT until_ms FROM calibration_holds WHERE pool_group=?",
      group,
    ).toArray()[0];
    const holdUntilMs = hold?.until_ms ?? 0;
    if (holdUntilMs > 0 && sampledAt <= holdUntilMs) {
      return true;
    }

    const otherMemberSpendMs =
      sql
        .exec<{ last_ms: number }>(
          `SELECT COALESCE(MAX(last_spend_at_ms), 0) AS last_ms
           FROM pool_device_spend_clock
           WHERE pool_group = ? AND account_blind_id != ?`,
          group,
          accountBlindId,
        )
        .toArray()[0]?.last_ms ?? 0;
    const sameMemberOtherDeviceSpendMs = thisDeviceHasRecentUsage
      ? (sql
          .exec<{ last_ms: number }>(
            `SELECT COALESCE(MAX(last_spend_at_ms), 0) AS last_ms
             FROM pool_device_spend_clock
             WHERE pool_group = ? AND account_blind_id = ? AND device_id != ?`,
            group,
            accountBlindId,
            deviceId,
          )
          .toArray()[0]?.last_ms ?? 0)
      : 0;
    const peerLastSpendMs = Math.max(otherMemberSpendMs, sameMemberOtherDeviceSpendMs);
    const windowDurationMs = isWeeklyOr7dBucket(bucket)
      ? 7 * 24 * 3_600_000
      : 5 * 3_600_000;
    const normReset = normalizeWindowResetAtMs(windowResetAtMs);
    const windowStartMs =
      normReset > windowDurationMs ? normReset - windowDurationMs : 0;
    const tol = quotaWindowHysteresisMs(bucket);

    const effectiveHoldMs =
      holdUntilMs > 0 && !(windowStartMs > holdUntilMs + tol) ? holdUntilMs : 0;
    const effectivePeerMs =
      peerLastSpendMs > 0 && !(windowStartMs > peerLastSpendMs + tol)
        ? peerLastSpendMs
        : 0;
    const fenceMs = Math.max(effectiveHoldMs, effectivePeerMs);
    if (fenceMs <= 0) return false;
    if (sampledAt <= fenceMs) return true;

    const clearedMs =
      sql
        .exec<{ cleared_at_ms: number }>(
          `SELECT cleared_at_ms FROM solo_checkpoint_clears
           WHERE bucket_id = ? AND device_id = ?`,
          bucket,
          deviceId,
        )
        .toArray()[0]?.cleared_at_ms ?? 0;
    if (clearedMs <= fenceMs) {
      sql.exec(
        `INSERT INTO solo_checkpoint_clears (bucket_id, device_id, cleared_at_ms)
         VALUES (?, ?, ?)
         ON CONFLICT(bucket_id, device_id) DO UPDATE SET
           cleared_at_ms = MAX(solo_checkpoint_clears.cleared_at_ms, excluded.cleared_at_ms)`,
        bucket,
        deviceId,
        sampledAt,
      );
      return true;
    }
    return sampledAt <= clearedMs;
  }

  private hasPendingRefillCandidate(bucket: string, reset: number): boolean {
    const row = this.ctx.storage.sql.exec<{ candidate_ms: number }>(
      "SELECT candidate_ms FROM pool_refills WHERE bucket_id=? AND ABS(reset_ms-?)<=?",
      bucket,
      reset,
      quotaWindowHysteresisMs(bucket),
    ).toArray()[0];
    return Boolean(row && row.candidate_ms > 0);
  }

  /**
   * Syncs a suspended request's `policySnap` if an Admin concurrently applied a manual override
   * while an async D1 calibration write was in flight (`#15`). Returns true if manually locked.
   */
  private isManuallyOverriddenNow(
    bucketId: string,
    policySnap: CachedFamilyPolicySnapshot,
  ): boolean {
    const latest = this.cachedPolicy;
    if (latest && latest.familyId === policySnap.familyId && latest.manualPoolCalibrations.has(bucketId)) {
      policySnap.manualPoolCalibrations.add(bucketId);
      const latestFull = latest.poolFullMicroUsd.get(bucketId);
      if (latestFull !== undefined) {
        policySnap.poolFullMicroUsd.set(bucketId, latestFull);
      }
      const latestMeta = latest.poolCalibrationMeta.get(bucketId);
      if (latestMeta) {
        policySnap.poolCalibrationMeta.set(bucketId, { ...latestMeta });
      }
      return true;
    }
    return policySnap.manualPoolCalibrations.has(bucketId);
  }

  /**
   * Q37-Hardened Calibration Ingestion:
   * - NEVER accepts single-device `localCost / sharedDeltaPpm` samples when `otherActiveAuthorizedCount > 0`
   *   (eliminates the symmetric multi-device concurrent bias that halved `$800 -> $400`!).
   * - Filters out legacy concurrent-poisoned outliers (`sample_source = 'legacy'` mixed with verified samples
   *   or pre-catalog-change rows) and requires >= 4 clean samples.
   * - Respects manual Admin overrides (`pool_calibrations.manual_override = 1`) until reset to Auto.
   * - Defer reductions until a new window so learning cannot inflate past usage.
   */
  private async ingestCalibrationSamples(
    familyId: string,
    deviceId: string,
    accountBlindId: string,
    samples: NonNullable<SyncPulseRequest["calibrationSamples"]>,
    policySnap: CachedFamilyPolicySnapshot,
    nowMs: number,
    otherActiveAuthorizedCount = 0,
    thisDeviceHasRecentUsage = false,
  ): Promise<void> {
    if (samples.length === 0) return;
    // Q37 Core Fix: When multiple authorized members are concurrently active, a single device's
    // `deltaCost / sharedOfficialDelta` is systematically biased downward. Reject it here;
    // multi-device pools learn via `maybeLearnFullCoverageCalibration` (total family USD / official drop)!
    if (otherActiveAuthorizedCount > 0) return;

    const sql = this.ctx.storage.sql;
    const touchedBuckets = new Set<string>();
    const catalogVer = policySnap.priceCatalogVersion ?? 1;

    this.ctx.storage.transactionSync(() => {
      for (const s of samples) {
        if (s.bucketId.toLowerCase().includes("flow")) continue;
        if (
          this.consumeSoloCalibrationFence(
            s.bucketId,
            deviceId,
            accountBlindId,
            Math.min(nowMs, s.sampledAtMinuteMs),
            s.windowResetAtMs,
            thisDeviceHasRecentUsage,
          )
        ) {
          continue;
        }
        const minDeltaPpm = isWeeklyOr7dBucket(s.bucketId) ? 5_000 : 15_000;
        if (s.deltaRemainingPpm < minDeltaPpm || s.deltaCostMicroUsd <= 0) {
          continue;
        }
        const impliedFull = Math.round(
          (s.deltaCostMicroUsd * 1_000_000) / s.deltaRemainingPpm,
        );
        // Guard against wildly unrealistic micro-outliers (e.g. $1.66 live VPS poisoned sample)
        // while preserving legitimate Pro-tier 5h pools ($10-$20) and Ultra weekly pools ($800+).
        const defFull = defaultFullPoolMicroUsd(s.bucketId);
        const minReasonableFull = isWeeklyOr7dBucket(s.bucketId)
          ? 20_000_000
          : 5_000_000;
        const maxReasonableFull = Math.min(20_000_000_000, Math.round(defFull * 15));
        if (impliedFull < minReasonableFull || impliedFull > maxReasonableFull) {
          continue;
        }

        // Purge legacy unverified/catalog-mismatched buffer rows before mixing clean solo samples
        sql.exec(
          `DELETE FROM calibration_samples_buffer
           WHERE bucket_id = ?
             AND (sample_source = 'legacy' OR (price_catalog_version > 0 AND price_catalog_version != ?))`,
          s.bucketId,
          catalogVer,
        );

        const sampleId = `${deviceId}:${s.bucketId}:${s.sampledAtMinuteMs}:${s.deltaRemainingPpm}`;
        sql.exec(
          `INSERT OR REPLACE INTO calibration_samples_buffer (
             sample_id, bucket_id, device_id, implied_full_micro_usd,
             sampled_at_ms, sample_source, price_catalog_version,
             interval_start_ms, interval_end_ms
           ) VALUES (?, ?, ?, ?, ?, 'solo_verified', ?, 0, 0)`,
          sampleId,
          s.bucketId,
          deviceId,
          impliedFull,
          s.sampledAtMinuteMs,
          catalogVer,
        );
        // Retain newest 30 solo_verified samples per bucket without evicting full_coverage_verified rows
        sql.exec(
          `DELETE FROM calibration_samples_buffer
           WHERE bucket_id = ? AND sample_source = 'solo_verified' AND sample_id NOT IN (
             SELECT sample_id FROM calibration_samples_buffer
             WHERE bucket_id = ? AND sample_source = 'solo_verified'
             ORDER BY sampled_at_ms DESC
             LIMIT 30
           )`,
          s.bucketId,
          s.bucketId,
        );
        touchedBuckets.add(s.bucketId);
      }
    });

    for (const bucketId of touchedBuckets) {
      if (this.isManuallyOverriddenNow(bucketId, policySnap)) {
        continue;
      }
      await this.recomputePoolCalibrationFromBuffer(
        familyId,
        bucketId,
        policySnap,
        "solo_verified",
        nowMs,
      );
    }
  }

  /**
   * Adopts staged downward calibrations (`deferred_calibrations`) before solo/full-coverage
   * learning runs so new samples in the rolled-over window cannot push `reset_ms` forward.
   * Re-verifies manual overrides after async D1 writes to prevent concurrent admin clobbering.
   */
  private async adoptPendingDeferredCalibrations(
    familyId: string,
    policySnap: CachedFamilyPolicySnapshot,
    allLiveRows: ReadonlyArray<LedgerUsage & { bucket_id: string }>,
    nowMs: number,
  ): Promise<boolean> {
    const sql = this.ctx.storage.sql;
    const catalogVer = policySnap.priceCatalogVersion ?? 1;
    const pendingRows = sql
      .exec<{
        bucket_id: string;
        reset_ms: number;
        full_micro_usd: number;
        sample_count: number;
        catalog_version: number;
      }>("SELECT bucket_id, reset_ms, full_micro_usd, sample_count, catalog_version FROM deferred_calibrations")
      .toArray();
    if (pendingRows.length === 0) return false;

    let adoptedAny = false;
    for (const pending of pendingRows) {
      const bucketId = pending.bucket_id;
      if (
        pending.catalog_version !== catalogVer ||
        this.isManuallyOverriddenNow(bucketId, policySnap)
      ) {
        sql.exec(
          `DELETE FROM deferred_calibrations
           WHERE bucket_id=? AND reset_ms=? AND full_micro_usd=? AND catalog_version=?`,
          bucketId,
          pending.reset_ms,
          pending.full_micro_usd,
          pending.catalog_version,
        );
        continue;
      }

      const bRows = allLiveRows.filter((r) => r.bucket_id === bucketId);
      const meter = reconcileWindowUsage(bRows, 0, bucketId);
      if (
        meter.remaining === null ||
        meter.reset <= nowMs ||
        nowMs - meter.sampledAt > SELF_BOOST_MAX_SAMPLE_AGE_MS
      ) {
        continue;
      }

      const currentWindowCost = bRows
        .filter((r) => isSameQuotaWindow(r.window_reset_at_ms, meter.reset, bucketId))
        .reduce((sum, r) => sum + Math.max(0, r.used_cost_micro_usd ?? 0), 0);
      const rolledToNewWindow = isNewQuotaWindow(meter.reset, pending.reset_ms, bucketId);
      const clearedByRefill =
        isSameQuotaWindow(meter.reset, pending.reset_ms, bucketId) && currentWindowCost === 0;
      if (!rolledToNewWindow && !clearedByRefill) {
        continue;
      }

      const full = pending.full_micro_usd;
      await upsertPoolCalibration(this.env.DB, {
        familyId,
        bucketId,
        medianFullPoolMicroUsd: full,
        sampleCount: pending.sample_count,
        calibrationMode: "prior_cycle_baseline",
        priorCycleUsdPerPct: full / 100_000_000,
        priceCatalogVersion: catalogVer,
        nowMs,
      });

      // Re-check manual override after async D1 write so an interleaved admin override wins!
      if (this.isManuallyOverriddenNow(bucketId, policySnap)) {
        sql.exec(
          `DELETE FROM deferred_calibrations
           WHERE bucket_id=? AND reset_ms=? AND full_micro_usd=? AND catalog_version=?`,
          bucketId,
          pending.reset_ms,
          pending.full_micro_usd,
          pending.catalog_version,
        );
        continue;
      }

      policySnap.poolFullMicroUsd.set(bucketId, full);
      policySnap.poolCalibrationMeta.set(bucketId, {
        fullPoolMicroUsd: full,
        manualOverride: false,
        calibrationMode: "prior_cycle_baseline",
        priorCycleUsdPerPct: full / 100_000_000,
        lastVerifiedThroughAtMs: 0,
        priceCatalogVersion: catalogVer,
      });
      if (
        this.cachedPolicy &&
        this.cachedPolicy !== policySnap &&
        this.cachedPolicy.familyId === familyId &&
        !this.cachedPolicy.manualPoolCalibrations.has(bucketId)
      ) {
        this.cachedPolicy.poolFullMicroUsd.set(bucketId, full);
        this.cachedPolicy.poolCalibrationMeta.set(bucketId, {
          fullPoolMicroUsd: full,
          manualOverride: false,
          calibrationMode: "prior_cycle_baseline",
          priorCycleUsdPerPct: full / 100_000_000,
          lastVerifiedThroughAtMs: 0,
          priceCatalogVersion: catalogVer,
        });
      }
      this.healLiveWindowEstimatedPpmForBucketSync(bucketId, full);
      sql.exec(
        `DELETE FROM deferred_calibrations
         WHERE bucket_id=? AND reset_ms=? AND full_micro_usd=? AND catalog_version=?`,
        bucketId,
        pending.reset_ms,
        pending.full_micro_usd,
        pending.catalog_version,
      );
      adoptedAny = true;
    }
    return adoptedAny;
  }

  /**
   * Learns full-pool USD/1% from **full-family verified coverage watermarks** (Q37 + Section 4):
   * Whenever ALL expected active devices in a pool are verified-covered (`coveredDeviceCount === expectedDeviceCount`),
   * divides TOTAL family USD growth across the covered interval by the shared official pool drop.
   * Also preserves `prior_cycle_usd_per_pct` across window rollovers and invalidates on quota rebound
   * or price-catalog version changes.
   */
  private async maybeLearnFullCoverageCalibration(
    familyId: string,
    policySnap: CachedFamilyPolicySnapshot,
    poolVerifByBucket: ReadonlyMap<string, PoolVerificationSummary>,
    allLiveRows: ReadonlyArray<LedgerUsage & { bucket_id: string }>,
    nowMs: number,
  ): Promise<void> {
    const sql = this.ctx.storage.sql;
    const catalogVer = policySnap.priceCatalogVersion ?? 1;

    for (const [bucketId, verif] of poolVerifByBucket.entries()) {
      if (bucketId.toLowerCase().includes("flow")) continue;
      if (verif.expectedDeviceCount <= 0) continue;

      const bRows = allLiveRows.filter((r) => r.bucket_id === bucketId);
      const meter = reconcileWindowUsage(bRows, 0, bucketId);
      if (meter.remaining === null || meter.reset <= 0) continue;
      const currentRows = bRows.filter((r) =>
        isSameQuotaWindow(r.window_reset_at_ms, meter.reset, bucketId),
      );
      const totalFamilyCostMicroUsd = currentRows.reduce(
        (sum, r) => sum + Math.max(0, r.used_cost_micro_usd ?? 0),
        0,
      );

      const prevWm = sql
        .exec<{
          window_reset_at_ms: number;
          covered_total_cost_micro_usd: number;
          official_rem_ppm: number;
          verified_through_at_ms: number;
          price_catalog_version: number;
        }>(
          `SELECT window_reset_at_ms, covered_total_cost_micro_usd, official_rem_ppm,
                  verified_through_at_ms, price_catalog_version
           FROM pool_coverage_watermarks
           WHERE bucket_id = ?`,
          bucketId,
        )
        .toArray()[0];

      // Window rolled over -> retain prior-cycle verified baseline (`prior_cycle_usd_per_pct`)
      if (prevWm && isNewQuotaWindow(meter.reset, prevWm.window_reset_at_ms, bucketId)) {
        const prevFull = policySnap.poolFullMicroUsd.get(bucketId);
        const prevMeta = policySnap.poolCalibrationMeta.get(bucketId);
        if (
          prevFull &&
          prevFull > 0 &&
          !this.isManuallyOverriddenNow(bucketId, policySnap) &&
          (prevMeta?.calibrationMode === "solo_verified" ||
            prevMeta?.calibrationMode === "full_coverage_verified")
        ) {
          const priorUsdPerPct = prevFull / 100 / 1_000_000;
          await upsertPoolCalibration(this.env.DB, {
            familyId,
            bucketId,
            medianFullPoolMicroUsd: prevFull,
            sampleCount: 4,
            calibrationMode: "prior_cycle_baseline",
            priorCycleUsdPerPct: priorUsdPerPct,
            lastVerifiedThroughAtMs: prevMeta.lastVerifiedThroughAtMs,
            priceCatalogVersion: catalogVer,
            nowMs,
          });
          if (!this.isManuallyOverriddenNow(bucketId, policySnap)) {
            policySnap.poolCalibrationMeta.set(bucketId, {
              fullPoolMicroUsd: prevFull,
              manualOverride: false,
              calibrationMode: "prior_cycle_baseline",
              priorCycleUsdPerPct: priorUsdPerPct,
              lastVerifiedThroughAtMs: prevMeta.lastVerifiedThroughAtMs,
              priceCatalogVersion: catalogVer,
            });
          }
        }
      }

      // Never bridge an excluded interval or anchor a watermark on an unconfirmed refill jump.
      if (this.calibrationHeld(bucketId, Math.min(nowMs, meter.sampledAt))) {
        sql.exec("DELETE FROM pool_coverage_watermarks WHERE bucket_id=?", bucketId);
        continue;
      }
      if (this.hasPendingRefillCandidate(bucketId, meter.reset)) {
        continue;
      }
      // Only advance or learn from STRICT full-family verified coverage watermarks where
      // every expected device's `usageThroughAtMs` covers the official sample timestamp!
      if (
        verif.state !== "verified" ||
        verif.coveredDeviceCount !== verif.expectedDeviceCount ||
        verif.verifiedThroughAtMs === null ||
        verif.officialSampleAtMs === null ||
        verif.verifiedThroughAtMs < verif.officialSampleAtMs
      ) {
        continue;
      }

      // Invalidate watermark cleanly on window rollover, price catalog bump, or official quota rebound
      const sameWindow =
        prevWm !== undefined &&
        isSameQuotaWindow(meter.reset, prevWm.window_reset_at_ms, bucketId);
      const sameCatalog =
        prevWm !== undefined && prevWm.price_catalog_version === catalogVer;
      const rebounded =
        prevWm !== undefined && meter.remaining > prevWm.official_rem_ppm + 20_000;

      if (!prevWm || !sameWindow || !sameCatalog || rebounded) {
        if (rebounded || (prevWm && !sameCatalog)) {
          sql.exec(
            `DELETE FROM calibration_samples_buffer
             WHERE bucket_id = ? AND price_catalog_version != ?`,
            bucketId,
            catalogVer,
          );
        }
        sql.exec(
          `INSERT OR REPLACE INTO pool_coverage_watermarks (
             bucket_id, window_reset_at_ms, covered_total_cost_micro_usd,
             official_rem_ppm, verified_through_at_ms, price_catalog_version, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          bucketId,
          meter.reset,
          totalFamilyCostMicroUsd,
          meter.remaining,
          verif.verifiedThroughAtMs,
          catalogVer,
          nowMs,
        );
        continue;
      }

      const deltaDropPpm = prevWm.official_rem_ppm - meter.remaining;
      const deltaFamilyCost =
        totalFamilyCostMicroUsd - prevWm.covered_total_cost_micro_usd;
      const minDeltaPpm = isWeeklyOr7dBucket(bucketId) ? 5_000 : 15_000;

      if (
        verif.verifiedThroughAtMs > prevWm.verified_through_at_ms &&
        deltaDropPpm >= minDeltaPpm &&
        deltaFamilyCost > 0
      ) {
        const impliedFull = Math.round(
          (deltaFamilyCost * 1_000_000) / deltaDropPpm,
        );
        const defFull = defaultFullPoolMicroUsd(bucketId);
        const minReasonableFull = isWeeklyOr7dBucket(bucketId)
          ? 20_000_000
          : 5_000_000;
        const maxReasonableFull = Math.min(20_000_000_000, Math.round(defFull * 15));

        if (impliedFull >= minReasonableFull && impliedFull <= maxReasonableFull) {
          this.ctx.storage.transactionSync(() => {
            sql.exec(
              `DELETE FROM calibration_samples_buffer
               WHERE bucket_id = ? AND sample_source = 'legacy'`,
              bucketId,
            );
            const sampleId = `fullcov:${bucketId}:${verif.verifiedThroughAtMs}:${deltaDropPpm}`;
            sql.exec(
              `INSERT OR REPLACE INTO calibration_samples_buffer (
                 sample_id, bucket_id, device_id, implied_full_micro_usd,
                 sampled_at_ms, sample_source, price_catalog_version,
                 interval_start_ms, interval_end_ms, window_reset_at_ms
               ) VALUES (?, ?, 'full_family', ?, ?, 'full_coverage_verified', ?, ?, ?, ?)`,
              sampleId,
              bucketId,
              impliedFull,
              nowMs,
              catalogVer,
              prevWm.verified_through_at_ms,
              verif.verifiedThroughAtMs,
              meter.reset,
            );
            // Retain newest 30 full_coverage_verified samples per bucket independently of solo_verified
            sql.exec(
              `DELETE FROM calibration_samples_buffer
               WHERE bucket_id = ? AND sample_source = 'full_coverage_verified' AND sample_id NOT IN (
                 SELECT sample_id FROM calibration_samples_buffer
                 WHERE bucket_id = ? AND sample_source = 'full_coverage_verified'
                 ORDER BY sampled_at_ms DESC
                 LIMIT 30
               )`,
              bucketId,
              bucketId,
            );
            sql.exec(
              `INSERT OR REPLACE INTO pool_coverage_watermarks (
                 bucket_id, window_reset_at_ms, covered_total_cost_micro_usd,
                 official_rem_ppm, verified_through_at_ms, price_catalog_version, updated_at_ms
               ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
              bucketId,
              meter.reset,
              totalFamilyCostMicroUsd,
              meter.remaining,
              verif.verifiedThroughAtMs,
              catalogVer,
              nowMs,
            );
          });

          if (!this.isManuallyOverriddenNow(bucketId, policySnap)) {
            await this.recomputePoolCalibrationFromBuffer(
              familyId,
              bucketId,
              policySnap,
              "full_coverage_verified",
              nowMs,
              verif.verifiedThroughAtMs,
            );
          }
        }
      }
    }
  }

  private async recomputePoolCalibrationFromBuffer(
    familyId: string,
    bucketId: string,
    policySnap: CachedFamilyPolicySnapshot,
    sourceMode: "solo_verified" | "full_coverage_verified",
    nowMs: number,
    verifiedThroughAtMs = 0,
    allowImmediateDownward = false,
  ): Promise<{ promoted: boolean; sampleCount: number }> {
    const sql = this.ctx.storage.sql;
    const catalogVer = policySnap.priceCatalogVersion ?? 1;
    const minSampledAtMs = nowMs - CALIBRATION_SAMPLE_MAX_AGE_MS;
    let soloMinSampledAtMs = minSampledAtMs;
    if (sourceMode === "solo_verified") {
      // Never let stale pre-multi-device solo samples revive an older baseline over a
      // fresher full_coverage_verified calibration: require fresh solo samples strictly
      // newer than the latest full_coverage_verified sample once full coverage is established.
      const fullCov = sql
        .exec<{ cnt: number; latest_ms: number }>(
          `SELECT COUNT(*) AS cnt, COALESCE(MAX(sampled_at_ms), 0) AS latest_ms
           FROM calibration_samples_buffer
           WHERE bucket_id = ?
             AND sample_source = 'full_coverage_verified'
             AND (price_catalog_version = 0 OR price_catalog_version = ?)
             AND sampled_at_ms >= ?`,
          bucketId,
          catalogVer,
          minSampledAtMs,
        )
        .toArray()[0];
      if (fullCov && fullCov.cnt >= 4 && fullCov.latest_ms > 0) {
        soloMinSampledAtMs = Math.max(soloMinSampledAtMs, fullCov.latest_ms + 1);
      }
    }
    const rows = sql
      .exec<{
        device_id: string;
        implied_full_micro_usd: number;
        sample_source: string;
        sampled_at_ms: number;
        interval_end_ms: number;
      }>(
        sourceMode === "full_coverage_verified"
          ? `SELECT device_id, implied_full_micro_usd, COALESCE(sample_source, 'legacy') AS sample_source,
                    sampled_at_ms, COALESCE(interval_end_ms, 0) AS interval_end_ms
             FROM calibration_samples_buffer
             WHERE bucket_id = ?
               AND sample_source = 'full_coverage_verified'
               AND (price_catalog_version = 0 OR price_catalog_version = ?)
               AND sampled_at_ms >= ?
             ORDER BY sampled_at_ms DESC
             LIMIT 30`
          : `SELECT device_id, implied_full_micro_usd, COALESCE(sample_source, 'legacy') AS sample_source,
                    sampled_at_ms, COALESCE(interval_end_ms, 0) AS interval_end_ms
             FROM calibration_samples_buffer
             WHERE bucket_id = ?
               AND sample_source = 'solo_verified'
               AND (price_catalog_version = 0 OR price_catalog_version = ?)
               AND sampled_at_ms >= ?
             ORDER BY sampled_at_ms DESC
             LIMIT 30`,
        bucketId,
        catalogVer,
        sourceMode === "full_coverage_verified" ? minSampledAtMs : soloMinSampledAtMs,
      )
      .toArray();

    // Full scan coverage cannot establish that in-flight requests have landed.
    const minSamples = 4;
    if (rows.length < minSamples) return { promoted: false, sampleCount: 0 };

    if (sourceMode === "solo_verified") {
      const byDevice = new Map<string, number[]>();
      for (const r of rows) {
        const list = byDevice.get(r.device_id) ?? [];
        list.push(r.implied_full_micro_usd);
        byDevice.set(r.device_id, list);
      }
      const devMedians: number[] = [];
      for (const vals of byDevice.values()) {
        if (vals.length >= 2) {
          devMedians.push(computeNumericMedian(vals));
        }
      }
      if (devMedians.length >= 2) {
        const minM = Math.min(...devMedians);
        const maxM = Math.max(...devMedians);
        if (minM > 0 && (maxM - minM) / minM > 0.55) {
          return { promoted: false, sampleCount: 0 };
        }
      }
    }

    const allValues = rows.map((r) => r.implied_full_micro_usd);
    const rawMedian = computeNumericMedian(allValues);
    if (rawMedian <= 0) return { promoted: false, sampleCount: 0 };

    // Allow up to 55% dispersion around the median to accommodate real cache-hit variance
    // across sessions (e.g. 90% cache-read vs 30% fresh input on Gemini/Claude).
    const cleanRows = rows.filter(
      (r) => Math.abs(r.implied_full_micro_usd - rawMedian) / rawMedian <= 0.55,
    );
    const cleanValues = cleanRows.map((r) => r.implied_full_micro_usd);
    if (cleanValues.length < minSamples) {
      return { promoted: false, sampleCount: 0 };
    }

    const finalMedian = computeNumericMedian(cleanValues);
    if (this.isManuallyOverriddenNow(bucketId, policySnap)) {
      return { promoted: false, sampleCount: 0 };
    }
    const current = policySnap.poolFullMicroUsd.get(bucketId) ?? defaultFullPoolMicroUsd(bucketId);
    if (!allowImmediateDownward && finalMedian < current) {
      const reset = sql.exec<{ r: number }>(
        "SELECT MAX(window_reset_at_ms) r FROM window_ledger_live WHERE bucket_id=? AND used_cost_micro_usd>0",
        bucketId,
      ).toArray()[0]?.r ?? 0;
      if (reset > nowMs) {
        sql.exec(
          `INSERT INTO deferred_calibrations
             (bucket_id, reset_ms, full_micro_usd, sample_count, catalog_version)
           VALUES(?, ?, ?, ?, ?)
           ON CONFLICT(bucket_id) DO UPDATE SET
             reset_ms = CASE
               WHEN deferred_calibrations.catalog_version = excluded.catalog_version
                 THEN MIN(deferred_calibrations.reset_ms, excluded.reset_ms)
               ELSE excluded.reset_ms
             END,
             full_micro_usd = excluded.full_micro_usd,
             sample_count = excluded.sample_count,
             catalog_version = excluded.catalog_version`,
          bucketId,
          reset,
          finalMedian,
          cleanValues.length,
          catalogVer,
        );
        return { promoted: false, sampleCount: 0 };
      }
    }
    const prevMeta = policySnap.poolCalibrationMeta.get(bucketId);
    const maxCleanVerifiedMs = cleanRows.reduce(
      (maxTs, r) =>
        Math.max(maxTs, r.interval_end_ms > 0 ? r.interval_end_ms : r.sampled_at_ms),
      0,
    );
    const nextVerifiedThrough = Math.max(
      prevMeta?.lastVerifiedThroughAtMs ?? 0,
      verifiedThroughAtMs,
      maxCleanVerifiedMs,
    );

    await upsertPoolCalibration(this.env.DB, {
      familyId,
      bucketId,
      medianFullPoolMicroUsd: finalMedian,
      sampleCount: cleanValues.length,
      calibrationMode: sourceMode,
      priorCycleUsdPerPct: prevMeta?.priorCycleUsdPerPct ?? null,
      lastVerifiedThroughAtMs: nextVerifiedThrough,
      priceCatalogVersion: catalogVer,
      nowMs,
    });

    // Re-check manual override after async D1 write so a concurrent admin override is never clobbered!
    if (this.isManuallyOverriddenNow(bucketId, policySnap)) {
      return { promoted: false, sampleCount: 0 };
    }

    sql.exec("DELETE FROM deferred_calibrations WHERE bucket_id=?", bucketId);
    policySnap.poolFullMicroUsd.set(bucketId, finalMedian);
    const updatedMeta: CachedPoolCalibrationMeta = {
      fullPoolMicroUsd: finalMedian,
      manualOverride: false,
      calibrationMode: sourceMode,
      priorCycleUsdPerPct: prevMeta?.priorCycleUsdPerPct ?? null,
      lastVerifiedThroughAtMs: nextVerifiedThrough,
      priceCatalogVersion: catalogVer,
    };
    policySnap.poolCalibrationMeta.set(bucketId, updatedMeta);
    if (
      this.cachedPolicy &&
      this.cachedPolicy !== policySnap &&
      this.cachedPolicy.familyId === familyId &&
      !this.cachedPolicy.manualPoolCalibrations.has(bucketId)
    ) {
      this.cachedPolicy.poolFullMicroUsd.set(bucketId, finalMedian);
      this.cachedPolicy.poolCalibrationMeta.set(bucketId, { ...updatedMeta });
    }

    // Immediately heal raw `window_ledger_live.used_estimated_ppm` (#10 Anomaly #5a)
    this.healLiveWindowEstimatedPpmForBucketSync(bucketId, finalMedian);
    return { promoted: true, sampleCount: cleanValues.length };
  }

  // ============================================================================
  // Cooperative Slot Queue ("排麦 / 预约", `B-35`)
  // ============================================================================

  private expireAndPromoteSlotQueueSync(
    nowMs: number,
  ): { changed: boolean; promotedBuckets: Array<{ bucketId: string; queueDepth: number }> } {
    const sql = this.ctx.storage.sql;
    let changed = false;
    const promotedBuckets: Array<{ bucketId: string; queueDepth: number }> = [];

    this.ctx.storage.transactionSync(() => {
      const expiring = sql
        .exec<{ queue_id: string; bucket_id: string }>(
          `SELECT queue_id, bucket_id
           FROM slot_queue
           WHERE status IN ('waiting', 'active', 'grace_requested') AND reserved_until_ms <= ?`,
          nowMs,
        )
        .toArray();

      if (expiring.length > 0) {
        sql.exec(
          `UPDATE slot_queue
           SET status = 'expired', updated_at_ms = ?
           WHERE status IN ('waiting', 'active', 'grace_requested') AND reserved_until_ms <= ?`,
          nowMs,
          nowMs,
        );
        changed = true;
      }
      // A lease can expire or be removed without any reservation expiring.
      for (const {bucket_id} of sql.exec<{bucket_id:string}>(
        `SELECT DISTINCT bucket_id FROM slot_queue WHERE status='waiting' AND reserved_until_ms > ?`, nowMs).toArray()) {
        const promoted = this.promoteNextWaitingSlotInner(bucket_id, nowMs);
        if (promoted) {
          changed = true;
          promotedBuckets.push({ bucketId: bucket_id, queueDepth: promoted.queueDepth });
        }
      }
      // Cleanup old released/expired rows > 24h
      sql.exec(
        `DELETE FROM slot_queue WHERE status IN ('released', 'expired') AND updated_at_ms < ?`,
        nowMs - 86_400_000,
      );
    });

    return { changed, promotedBuckets };
  }

  private promoteNextWaitingSlotInner(
    bucketId: string,
    nowMs: number,
  ): { promotedQueueId: string; queueDepth: number } | null {
    const sql = this.ctx.storage.sql;
    const activeCnt =
      sql
        .exec<{ cnt: number }>(
          `SELECT COUNT(*) AS cnt FROM slot_queue
           WHERE bucket_id = ? AND status IN ('active', 'grace_requested') AND reserved_until_ms > ?`,
          bucketId,
          nowMs,
        )
        .toArray()[0]?.cnt ?? 0;

    if (activeCnt > 0) return null;

    const nextWaiting = sql
      .exec<{ queue_id: string; account_blind_id:string }>(
        `SELECT queue_id, account_blind_id FROM slot_queue
         WHERE bucket_id = ? AND status = 'waiting' AND reserved_until_ms > ?
         ORDER BY created_at_ms ASC, rowid ASC
         LIMIT 1`,
        bucketId,
        nowMs,
      )
      .toArray()[0];
    if (nextWaiting && sql.exec(`SELECT 1 FROM active_leases WHERE bucket_id=? AND expires_at_ms>?
      AND workload_kind IN ('heavy_goal','heavy_swarm') AND account_blind_id != ? LIMIT 1`,
      bucketId, nowMs, nextWaiting.account_blind_id).toArray().length) return null;

    if (!nextWaiting) return null;

    sql.exec(
      `UPDATE slot_queue
       SET status = 'active', reserved_from_ms = ?, updated_at_ms = ?
       WHERE queue_id = ?`,
      nowMs,
      nowMs,
      nextWaiting.queue_id,
    );

    const depth =
      sql
        .exec<{ cnt: number }>(
          `SELECT COUNT(*) AS cnt FROM slot_queue
           WHERE bucket_id = ? AND status IN ('waiting', 'active', 'grace_requested') AND reserved_until_ms > ?`,
          bucketId,
          nowMs,
        )
        .toArray()[0]?.cnt ?? 1;

    return { promotedQueueId: nextWaiting.queue_id, queueDepth: depth };
  }

  private listActiveSlotQueue(
    nowMs: number,
    viewerAccountBlindId?: string | null,
  ): SlotQueueItemView[] {
    const sql = this.ctx.storage.sql;
    const rows = sql
      .exec<{
        queue_id: string;
        account_blind_id: string;
        bucket_id: string;
        workload_kind: "interactive" | "heavy_goal" | "heavy_swarm";
        status: "waiting" | "active" | "grace_requested" | "released" | "expired";
        reserved_from_ms: number;
        reserved_until_ms: number;
        grace_requested_at_ms: number | null;
      }>(
        `SELECT queue_id, account_blind_id, bucket_id, workload_kind, status,
                reserved_from_ms, reserved_until_ms, grace_requested_at_ms
         FROM slot_queue
         WHERE status IN ('waiting', 'active', 'grace_requested') AND reserved_until_ms > ?
         ORDER BY reserved_from_ms ASC, created_at_ms ASC
         LIMIT 32`,
        nowMs,
      )
      .toArray();

    return rows.map((r) => ({
      queueId: r.queue_id,
      accountBlindId: r.account_blind_id,
      bucketId: r.bucket_id,
      workloadKind: r.workload_kind,
      status: r.status,
      reservedFromMs: r.reserved_from_ms,
      reservedUntilMs: r.reserved_until_ms,
      graceRequestedAtMs: r.grace_requested_at_ms,
      ...(viewerAccountBlindId
        ? { isOwn: r.account_blind_id === viewerAccountBlindId }
        : {}),
    }));
  }

  private async handleSlotQueueMutation(
    req: InternalSlotQueueRequest,
    nowMs: number,
  ): Promise<{
    status: number;
    body: Record<string, unknown>;
  }> {
    this.ensureSchema();
    await this.rememberFamilyId(req.familyId);
    this.expireAndPromoteSlotQueueSync(nowMs);

    const sql = this.ctx.storage.sql;
    const { action } = req;
    const promotedBuckets: Array<{ bucketId: string; queueDepth: number }> = [];
    let affectedQueueId: string | null = null;
    let errorRes: { status: number; error: string } | null = null;

    this.ctx.storage.transactionSync(() => {
      if (action.op === "reserve") {
        if (!action.bucketId || !action.workloadKind) {
          errorRes = { status: 400, error: "bucket_and_workload_required" };
          return;
        }
        const durationMs = (action.durationMinutes ?? 30) * 60_000;
        const queueId = (action.queueId ?? crypto.randomUUID()).toLowerCase();

        // Check if another active slot or active heavy lease holds this bucket
        const existingActive =
          sql
            .exec<{ cnt: number }>(
              `SELECT COUNT(*) AS cnt FROM slot_queue
               WHERE bucket_id = ? AND status IN ('active', 'grace_requested')
                 AND reserved_until_ms > ? AND account_blind_id != ?`,
              action.bucketId,
              nowMs,
              req.actorAccountBlindId,
            )
            .toArray()[0]?.cnt ?? 0;

        const activeHeavyLeases =
          sql
            .exec<{ cnt: number }>(
              `SELECT COUNT(*) AS cnt FROM active_leases
               WHERE bucket_id = ? AND expires_at_ms > ?
                 AND workload_kind IN ('heavy_goal', 'heavy_swarm')
                 AND account_blind_id != ?`,
              action.bucketId,
              nowMs,
              req.actorAccountBlindId,
            )
            .toArray()[0]?.cnt ?? 0;

        const initialStatus: "active" | "waiting" =
          existingActive === 0 && activeHeavyLeases === 0 ? "active" : "waiting";

        // Replace any prior active/waiting reservation by the same member on the same bucket
        sql.exec(
          `UPDATE slot_queue
           SET status = 'released', updated_at_ms = ?
           WHERE account_blind_id = ? AND bucket_id = ?
             AND status IN ('waiting', 'active', 'grace_requested')`,
          nowMs,
          req.actorAccountBlindId,
          action.bucketId,
        );

        sql.exec(
          `INSERT INTO slot_queue (
             queue_id, account_blind_id, device_id, bucket_id, workload_kind, status,
             reserved_from_ms, reserved_until_ms, grace_requested_at_ms, target_lease_id,
             created_at_ms, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
          queueId,
          req.actorAccountBlindId,
          req.deviceId ?? null,
          action.bucketId,
          action.workloadKind,
          initialStatus,
          nowMs,
          nowMs + durationMs,
          nowMs,
          nowMs,
        );
        affectedQueueId = queueId;
      } else if (action.op === "release") {
        const targetRows = action.queueId
          ? sql
              .exec<{ queue_id: string; account_blind_id: string; bucket_id: string }>(
                `SELECT queue_id, account_blind_id, bucket_id FROM slot_queue
                 WHERE queue_id = ? AND status IN ('waiting', 'active', 'grace_requested')`,
                action.queueId.toLowerCase(),
              )
              .toArray()
          : action.bucketId
            ? sql
                .exec<{ queue_id: string; account_blind_id: string; bucket_id: string }>(
                  `SELECT queue_id, account_blind_id, bucket_id FROM slot_queue
                   WHERE account_blind_id = ? AND bucket_id = ?
                     AND status IN ('waiting', 'active', 'grace_requested')`,
                  req.actorAccountBlindId,
                  action.bucketId,
                )
                .toArray()
            : sql
                .exec<{ queue_id: string; account_blind_id: string; bucket_id: string }>(
                  `SELECT queue_id, account_blind_id, bucket_id FROM slot_queue
                   WHERE account_blind_id = ?
                     AND status IN ('waiting', 'active', 'grace_requested')`,
                  req.actorAccountBlindId,
                )
                .toArray();

        if (targetRows.length === 0) {
          errorRes = { status: 404, error: "slot_not_found" };
          return;
        }
        for (const r of targetRows) {
          if (
            !req.actorIsAdmin &&
            r.account_blind_id !== req.actorAccountBlindId
          ) {
            errorRes = { status: 403, error: "slot_release_forbidden" };
            return;
          }
        }
        const touchedBuckets = new Set<string>();
        for (const r of targetRows) {
          sql.exec(
            `UPDATE slot_queue SET status = 'released', updated_at_ms = ? WHERE queue_id = ?`,
            nowMs,
            r.queue_id,
          );
          affectedQueueId = r.queue_id;
          touchedBuckets.add(r.bucket_id);
        }
        for (const bId of touchedBuckets) {
          const promoted = this.promoteNextWaitingSlotInner(bId, nowMs);
          if (promoted) {
            promotedBuckets.push({ bucketId: bId, queueDepth: promoted.queueDepth });
          }
        }
      } else if (action.op === "request_grace") {
        if (!action.bucketId) {
          errorRes = { status: 400, error: "bucket_required" };
          return;
        }
        const graceMs = (action.graceSeconds ?? 120) * 1000;
        const existingSlot = sql
          .exec<{ queue_id: string }>(
            `SELECT queue_id FROM slot_queue
             WHERE account_blind_id = ? AND bucket_id = ?
               AND status IN ('waiting', 'active', 'grace_requested')
               AND reserved_until_ms > ?
             LIMIT 1`,
            req.actorAccountBlindId,
            action.bucketId,
            nowMs,
          )
          .toArray()[0];

        if (existingSlot) {
          sql.exec(
            `UPDATE slot_queue
             SET status = 'grace_requested',
                 grace_requested_at_ms = ?,
                 target_lease_id = COALESCE(?, target_lease_id),
                 reserved_until_ms = MAX(reserved_until_ms, ?),
                 updated_at_ms = ?
             WHERE queue_id = ?`,
            nowMs,
            action.targetLeaseId ?? null,
            nowMs + graceMs,
            nowMs,
            existingSlot.queue_id,
          );
          affectedQueueId = existingSlot.queue_id;
        } else {
          const queueId = crypto.randomUUID().toLowerCase();
          sql.exec(
            `INSERT INTO slot_queue (
               queue_id, account_blind_id, device_id, bucket_id, workload_kind, status,
               reserved_from_ms, reserved_until_ms, grace_requested_at_ms, target_lease_id,
               created_at_ms, updated_at_ms
             ) VALUES (?, ?, ?, ?, ?, 'grace_requested', ?, ?, ?, ?, ?, ?)`,
            queueId,
            req.actorAccountBlindId,
            req.deviceId ?? null,
            action.bucketId,
            action.workloadKind ?? "heavy_swarm",
            nowMs,
            nowMs + graceMs,
            nowMs,
            action.targetLeaseId ?? null,
            nowMs,
            nowMs,
          );
          affectedQueueId = queueId;
        }
      }
    });

    if (errorRes !== null) {
      const err = errorRes as { status: number; error: string };
      return {
        status: err.status,
        body: { error: err.error, serverTimeMs: nowMs },
      };
    }

    const slotQueue = this.listActiveSlotQueue(nowMs, req.actorAccountBlindId);
    this.broadcastGenericFrame(
      {
        type: "SLOT_QUEUE_UPDATED",
        serverTimeMs: nowMs,
        slotQueue: this.listActiveSlotQueue(nowMs, null),
      },
      { kind: "authorized_or_admin" },
    );

    for (const p of promotedBuckets) {
      this.triggerWebhookAsync({
        eventType: "slot_queue_ready",
        severity: "info",
        familyId: req.familyId,
        bucketId: p.bucketId,
        queueDepth: p.queueDepth,
        occurredAtMs: nowMs,
      });
    }

    await this.scheduleNextAlarmIfNeeded(nowMs);

    return {
      status: 200,
      body: {
        ok: true,
        queueId: affectedQueueId,
        slotQueue,
        serverTimeMs: nowMs,
      },
    };
  }

  /**
   * Schedules next `alarm()` ONLY when pending D1 flush rows, pending breakdowns,
   * active leases, or active/waiting slot queue entries exist.
   * When idle, registers NO alarm so DO enters 100% 0-cost deep hibernation!
   */
  private async scheduleNextAlarmIfNeeded(nowMs: number, drainingEvents = false): Promise<void> {
    const sql = this.ctx.storage.sql;
    const hasEvents = sql.exec(`SELECT 1 FROM pending_d1_flush LIMIT 1`).toArray().length > 0;
    const hasPendingWork =
      hasEvents ||
      sql.exec(`SELECT 1 FROM pending_rollup_breakdowns LIMIT 1`).toArray()
        .length > 0 ||
      sql
        .exec(`SELECT 1 FROM pending_d1_rollup_adjustments LIMIT 1`)
        .toArray().length > 0;

    const earliestLeaseExpiry =
      sql
        .exec<{ min_exp: number | null }>(
          `SELECT MIN(expires_at_ms) AS min_exp FROM active_leases WHERE expires_at_ms > ?`,
          nowMs,
        )
        .toArray()[0]?.min_exp ?? null;

    const earliestSlotExpiry =
      sql
        .exec<{ min_exp: number | null }>(
          `SELECT MIN(reserved_until_ms) AS min_exp FROM slot_queue
           WHERE status IN ('waiting', 'active', 'grace_requested') AND reserved_until_ms > ?`,
          nowMs,
        )
        .toArray()[0]?.min_exp ?? null;

    if (
      !hasPendingWork &&
      earliestLeaseExpiry === null &&
      earliestSlotExpiry === null
    ) {
      return;
    }

    let targetAlarmMs = nowMs + DO_FLUSH_INTERVAL_MS;
    if (earliestLeaseExpiry !== null && earliestLeaseExpiry < targetAlarmMs) {
      targetAlarmMs = Math.max(nowMs + 1_000, earliestLeaseExpiry);
    }
    if (earliestSlotExpiry !== null && earliestSlotExpiry < targetAlarmMs) {
      targetAlarmMs = Math.max(nowMs + 1_000, earliestSlotExpiry);
    }

    if (drainingEvents && hasEvents) {
      targetAlarmMs = Math.min(targetAlarmMs, nowMs + FLUSH_BACKLOG_DELAY_MS);
    }
    const existingAlarm = await this.ctx.storage.getAlarm();
    if (existingAlarm === null || targetAlarmMs < existingAlarm) {
      await this.ctx.storage.setAlarm(targetAlarmMs);
    }
  }

  public async handlePulse(
    envelope: InternalPulseEnvelope,
    nowMs: number,
  ): Promise<{
    status: number;
    body:
      | SyncPulseResponse
      | {
          error: string;
          serverTimeMs: number;
          minClientVersion?: string;
          clientVersion?: string | null;
        };
  }> {
    this.ensureSchema();
    await this.rememberFamilyId(envelope.familyId);

    // Atomic 120s Nonce anti-replay check inside DO SQLite
    const nonceFresh = this.checkAndRecordNonceSync(
      envelope.deviceId,
      envelope.nonce,
      nowMs,
    );
    if (!nonceFresh) {
      return {
        status: 409,
        body: { error: "replay_detected", serverTimeMs: nowMs },
      };
    }

    const { pulse } = envelope;

    // B-01 Anti-poisoning: reject absurd future `resetAtMs > now + 8d`
    const maxAllowedResetMs = nowMs + MAX_FUTURE_RESET_MS;
    if (pulse.quotaSample) {
      for (const b of pulse.quotaSample.buckets) {
        if (b.resetAtMs !== null && b.resetAtMs > maxAllowedResetMs) {
          return {
            status: 400,
            body: { error: "invalid_reset_at_ms", serverTimeMs: nowMs },
          };
        }
      }
    }
    for (const ev of pulse.eventsBatch) {
      if (ev.windowResetAtMs > maxAllowedResetMs) {
        return {
          status: 400,
          body: { error: "invalid_reset_at_ms", serverTimeMs: nowMs },
        };
      }
    }

    if (envelope.deviceLastFlushedAtMs > 0) {
      await this.ctx.storage.put(
        `dev_touch:${envelope.deviceId}`,
        envelope.deviceLastFlushedAtMs,
      );
    }

    const policySnap = await this.loadPolicySnapshot(envelope.familyId);
    const activeMember = policySnap.members.get(pulse.activeAccountBlindId);

    // ZERO-LEAKAGE PERSONAL ACCOUNT ISOLATION (docs/03 §5.3):
    if (!activeMember) {
      return {
        status: 200,
        body: {
          serverTimeMs: nowMs,
          accountMatched: false,
        },
      };
    }

    // v0.6.0/v0.7.0 `minClientVersion` HTTP 426 Upgrade Required gate + recovery tracking
    if (policySnap.minClientVersion) {
      const incomingVersion = pulse.clientIntegrity?.clientVersion ?? null;
      const gate = isClientVersionBlocked(
        incomingVersion,
        policySnap.minClientVersion,
      );
      if (gate.blocked && gate.requiredVersion && activeMember.role !== "admin") {
        await recordDeviceVersionBlocked(this.env.DB, {
          familyId: envelope.familyId,
          deviceId: envelope.deviceId,
          accountBlindId: pulse.activeAccountBlindId,
          clientVersion: incomingVersion,
          requiredVersion: gate.requiredVersion,
          nowMs,
        });
        return {
          status: 426,
          body: {
            error: "client_upgrade_required",
            minClientVersion: gate.requiredVersion,
            clientVersion: incomingVersion,
            serverTimeMs: nowMs,
          },
        };
      }
      if (!gate.blocked && incomingVersion) {
        await markDeviceVersionRecovered(this.env.DB, {
          familyId: envelope.familyId,
          deviceId: envelope.deviceId,
          clientVersion: incomingVersion,
          nowMs,
        });
      }
    }

    const sql = this.ctx.storage.sql;
    let leaseChanged = false;
    let leaseHijackDetected = false;
    let memberFirstOnline = false;
    const ack = { inserted: 0, updated: 0, unchanged: 0 };
    const droppedRestricted: string[] = [];
    const restrictedUsageObserved = new Map<
      string,
      { accountBlindId: string; actorRole: "admin" | "member"; bucketId: string }
    >();
    const amendedShrinkObservations: Array<{
      accountBlindId: string;
      bucketId: string;
      detailCode: "event_tokens_shrunk" | "event_cost_shrunk";
      deltaMetric: number;
    }> = [];
    const touchedWindowBuckets = new Map<
      string,
      {
        accountBlindId: string;
        bucketId: string;
        windowResetAtMs: number;
        deltaCost: number;
        deltaTokens: number;
        liveDeltaCost: number;
        liveDeltaTokens: number;
        provisionalMigrationTokens: number;
      }
    >();
    const prevSampledAtRows = sql
      .exec<{ bucket_id: string; max_sampled_at_ms: number }>(
        `SELECT bucket_id, MAX(official_sampled_at_ms) AS max_sampled_at_ms
         FROM window_ledger_live
         WHERE official_rem_ppm IS NOT NULL
         GROUP BY bucket_id`,
      )
      .toArray();
    const prevSampledAtByBucket = new Map<string, number>(
      prevSampledAtRows.map((r) => [r.bucket_id, r.max_sampled_at_ms ?? 0]),
    );
    const backfillCostByBucket = new Map<string, number>();
    const confirmedRefillBuckets = new Set<string>();
    const revisedIntervals = new Set<string>();
    const lateMinutesByBucket = new Map<
      string,
      Map<string, { minute: number; resetMs: number }>
    >();
    const peerEventOverlapByBucket = new Map<string, Set<number>>();

    // Snapshot previous active lock timestamps BEFORE updating live ledger so lock.bypassed checks prior locks
    const prevLockedRows = sql
      .exec<{ bucket_id: string; locked_since_ms: number }>(
        `SELECT bucket_id, locked_since_ms FROM member_locked_buckets WHERE account_blind_id = ?`,
        pulse.activeAccountBlindId,
      )
      .toArray();
    const prevLockSinceByBucket = new Map<string, number>(
      prevLockedRows.map((r) => [r.bucket_id, r.locked_since_ms]),
    );
    const prePulseBudgets = this.computeMyBucketBudgets(
      pulse.activeAccountBlindId,
      activeMember.accessPolicy,
      policySnap,
      undefined, {nowMs, prevLockSinceByBucket, seedPositions: true},
    );
    const prePulseLockedBuckets = computeMemberLockedBuckets(
      activeMember.accessPolicy,
      prePulseBudgets, nowMs,
    );

    try {
      this.ctx.storage.transactionSync(() => {
      // 0. Record active plugin heartbeat for this family seat + device (`B-27` + v0.5.0 first-online detect)
      const prevActivity = sql
        .exec<{ last_pulse_at_ms: number }>(
          `SELECT last_pulse_at_ms FROM member_activity_live WHERE account_blind_id = ?`,
          pulse.activeAccountBlindId,
        )
        .toArray()[0];
      if (!prevActivity) {
        memberFirstOnline = true;
      }
      sql.exec(
        `INSERT INTO member_activity_live (account_blind_id, device_id, last_pulse_at_ms)
         VALUES (?, ?, ?)
         ON CONFLICT(account_blind_id) DO UPDATE SET
           device_id = excluded.device_id,
           last_pulse_at_ms = excluded.last_pulse_at_ms`,
        pulse.activeAccountBlindId,
        envelope.deviceId,
        nowMs,
      );
      // Use event time, not upload time. An empty refresh, an old offline batch
      // or a connected WebSocket must not restart the conversation window.
      const lastConversation = pulse.eventsBatch.reduce((latest, event) =>
        event.accountBlindId === pulse.activeAccountBlindId && event.occurredMinuteMs <= nowMs
          ? Math.max(latest, event.occurredMinuteMs) : latest, 0);
      // Section 4: `usage_through_at_ms` advances ONLY when explicit scanCompleted && batchComplete!
      // Heartbeat alone NEVER advances verified usage coverage.
      const verifiedCoverageThroughMs =
        pulse.syncCoverage &&
        pulse.syncCoverage.scanCompleted &&
        pulse.syncCoverage.batchComplete &&
        pulse.syncCoverage.usageThroughAtMs > 0
          ? Math.min(nowMs + 60_000, pulse.syncCoverage.usageThroughAtMs)
          : 0;
      const hasExplicitCoverage = Boolean(pulse.syncCoverage);
      const scanIncompleteFlag =
        pulse.syncCoverage &&
        (!pulse.syncCoverage.scanCompleted || !pulse.syncCoverage.batchComplete)
          ? 1
          : 0;
      sql.exec(
        `INSERT INTO member_device_activity_live (
           account_blind_id, device_id, last_pulse_at_ms, last_conversation_ms,
           usage_through_at_ms, retired_at_ms, scan_incomplete
         )
         VALUES (?, ?, ?, ?, ?, 0, ?)
         ON CONFLICT(account_blind_id, device_id) DO UPDATE SET
           last_pulse_at_ms = excluded.last_pulse_at_ms,
           last_conversation_ms = MAX(last_conversation_ms, excluded.last_conversation_ms),
           usage_through_at_ms = CASE
             WHEN excluded.usage_through_at_ms > 0
               THEN MAX(COALESCE(usage_through_at_ms, 0), excluded.usage_through_at_ms)
             ELSE COALESCE(usage_through_at_ms, 0)
           END,
           retired_at_ms = 0,
           scan_incomplete = CASE
             WHEN excluded.usage_through_at_ms > 0 THEN 0
             WHEN ? = 1 THEN excluded.scan_incomplete
             ELSE COALESCE(scan_incomplete, 0)
           END`,
        pulse.activeAccountBlindId,
        envelope.deviceId,
        nowMs,
        lastConversation,
        verifiedCoverageThroughMs,
        scanIncompleteFlag,
        hasExplicitCoverage ? 1 : 0,
      );

      // 1. Reclaim expired leases first
      const hasExpiredLeases =
        sql
          .exec(`SELECT 1 FROM active_leases WHERE expires_at_ms <= ? LIMIT 1`, nowMs)
          .toArray().length > 0;
      if (hasExpiredLeases) {
        sql.exec(`DELETE FROM active_leases WHERE expires_at_ms <= ?`, nowMs);
        leaseChanged = true;
      }

      // 2. Apply official quotaSample to `window_ledger_live` with 5-min reset normalization
      //    & monotonic `sampledAtMinuteMs` (`B-13`)
      if (
        pulse.quotaSample &&
        activeMember.accessPolicy === "authorized" &&
        !pulse.reportingPaused
      ) {
        const sampledAtMs = pulse.quotaSample.sampledAtMinuteMs;
        for (const b of pulse.quotaSample.buckets) {
          if (b.bucketId.toLowerCase().includes("flow")) continue;
          const normResetMs = normalizeWindowResetAtMs(b.resetAtMs);
          if (impossibleWeeklyReset(b.bucketId, normResetMs, Math.min(sampledAtMs, nowMs))) continue;
          if (b.bucketId.endsWith("-5h") && normResetMs > sampledAtMs + MAX_5H_SPAN_MS) continue;
          if (
            this.observePoolSample(
              b.bucketId,
              normResetMs,
              b.remainingPpm,
              sampledAtMs,
              nowMs,
              policySnap,
              envelope.deviceId,
            )
          ) {
            confirmedRefillBuckets.add(b.bucketId);
          }
          const existing = sql
            .exec<{
              window_reset_at_ms: number;
              used_cost_micro_usd: number;
              official_sampled_at_ms: number;
            }>(
              `SELECT window_reset_at_ms, used_cost_micro_usd, official_sampled_at_ms
               FROM window_ledger_live
               WHERE account_blind_id = ? AND bucket_id = ?`,
              pulse.activeAccountBlindId,
              b.bucketId,
            )
            .toArray()[0];

          // A freshly replenished pool may have no next reset timestamp until
          // first use. An expired or poisoned far-future 5h allowance must not survive that interval.
          if (b.resetAtMs === null && b.remainingPpm === 1_000_000 && b.bucketId.endsWith("-5h")) {
            const poisoned5h = sql
              .exec<{ account_blind_id: string }>(
                `SELECT account_blind_id FROM window_ledger_live
                 WHERE bucket_id = ? AND official_sampled_at_ms > 0
                   AND official_sampled_at_ms < ?
                   AND window_reset_at_ms > official_sampled_at_ms + ?`,
                b.bucketId,
                sampledAtMs,
                MAX_5H_SPAN_MS,
              )
              .toArray();
            const hasPlausibleFuture =
              sql
                .exec<{ cnt: number }>(
                  `SELECT COUNT(*) AS cnt FROM window_ledger_live
                   WHERE bucket_id = ? AND window_reset_at_ms > ?
                     AND (
                       (official_sampled_at_ms > 0 AND window_reset_at_ms <= official_sampled_at_ms + ?)
                       OR (official_sampled_at_ms = 0 AND window_reset_at_ms <= updated_at_ms + ?)
                     )`,
                  b.bucketId,
                  Math.min(nowMs, sampledAtMs),
                  MAX_5H_SPAN_MS,
                  MAX_5H_SPAN_MS,
                )
                .toArray()[0]?.cnt ?? 0;
            if (
              poisoned5h.length > 0 &&
              hasPlausibleFuture === 0 &&
              sampledAtMs <= nowMs + 60_000 &&
              nowMs - sampledAtMs <= SELF_BOOST_MAX_SAMPLE_AGE_MS
            ) {
              sql.exec(
                `UPDATE window_ledger_live SET used_cost_micro_usd=0, used_estimated_ppm=0,
                 official_rem_ppm=1000000, official_sampled_at_ms=?, official_device_id=?, window_reset_at_ms=0, updated_at_ms=?
                 WHERE bucket_id=? AND official_sampled_at_ms <= ?`,
                sampledAtMs,
                envelope.deviceId,
                nowMs,
                b.bucketId,
                sampledAtMs,
              );
              this.clearPoolObservations(b.bucketId);
            } else {
              sql.exec(
                `UPDATE window_ledger_live SET used_cost_micro_usd=0, used_estimated_ppm=0,
                 official_rem_ppm=1000000, official_sampled_at_ms=?, official_device_id=?, window_reset_at_ms=0, updated_at_ms=?
                 WHERE bucket_id=? AND window_reset_at_ms <= ? AND official_sampled_at_ms <= ?`,
                sampledAtMs,
                envelope.deviceId,
                nowMs,
                b.bucketId,
                Math.min(nowMs, sampledAtMs),
                sampledAtMs,
              );
            }
            if (existing) continue;
          }
          if (!existing) {
            const initCost =
              normResetMs > 0
                ? this.sumWindowCost(
                    b.bucketId,
                    normResetMs,
                    pulse.activeAccountBlindId,
                    this.refillCutoff(b.bucketId, normResetMs),
                  )
                : 0;
            sql.exec(
              `INSERT INTO window_ledger_live (
                 account_blind_id, bucket_id, window_reset_at_ms,
                 used_cost_micro_usd, used_estimated_ppm, official_rem_ppm,
                 official_sampled_at_ms, official_device_id, updated_at_ms
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              pulse.activeAccountBlindId,
              b.bucketId,
              normResetMs,
              initCost,
              this.estimatePpm(initCost, b.bucketId, policySnap),
              b.remainingPpm,
              sampledAtMs,
              envelope.deviceId,
              nowMs,
            );
          } else if (
            normResetMs > 0 && sampledAtMs >= existing.official_sampled_at_ms &&
            isNewQuotaWindow(normResetMs, existing.window_reset_at_ms, b.bucketId)
          ) {
            // Genuine window rollover (> prev + 150s) -> rebuild from any already-ingested events for this window
            const initCost = this.sumWindowCost(
              b.bucketId,
              normResetMs,
              pulse.activeAccountBlindId,
              this.refillCutoff(b.bucketId, normResetMs),
            );
            sql.exec(
              `UPDATE window_ledger_live
               SET window_reset_at_ms = ?,
                   used_cost_micro_usd = ?,
                   used_estimated_ppm = ?,
                   official_rem_ppm = ?,
                   official_sampled_at_ms = ?,
                   official_device_id = ?,
                   updated_at_ms = ?
               WHERE account_blind_id = ? AND bucket_id = ?`,
              normResetMs,
              initCost,
              this.estimatePpm(initCost, b.bucketId, policySnap),
              b.remainingPpm,
              sampledAtMs,
              envelope.deviceId,
              nowMs,
              pulse.activeAccountBlindId,
              b.bucketId,
            );
          } else if (isSameQuotaWindow(normResetMs, existing.window_reset_at_ms, b.bucketId) &&
                     sampledAtMs >= existing.official_sampled_at_ms) {
            // Monotonic sampledAtMinuteMs guard: ignore stale offline samples (`B-13`)
            sql.exec(
              `UPDATE window_ledger_live
               SET official_rem_ppm = ?,
                   official_sampled_at_ms = ?,
                   official_device_id = ?,
                   updated_at_ms = ?
               WHERE account_blind_id = ? AND bucket_id = ?`,
              b.remainingPpm,
              sampledAtMs,
              envelope.deviceId,
              nowMs,
              pulse.activeAccountBlindId,
              b.bucketId,
            );
          }
        }
      }

      // 3. Process cooperative lease action (`acquire` / `renew` / `release`) with B-01 hijack guard!
      if (pulse.leaseAction) {
        if (
          (pulse.leaseAction.op === "acquire" ||
            pulse.leaseAction.op === "renew") &&
          activeMember.accessPolicy === "authorized"
        ) {
          const existingLease = sql
            .exec<{ device_id: string; expires_at_ms: number }>(
              `SELECT device_id, expires_at_ms FROM active_leases WHERE lease_id = ?`,
              pulse.leaseAction.leaseId,
            )
            .toArray()[0];

          if (
            existingLease &&
            existingLease.device_id !== envelope.deviceId &&
            existingLease.expires_at_ms > nowMs
          ) {
            leaseHijackDetected = true;
            throw new LeaseHijackRollbackError();
          }

          const requestedExpiry =
            pulse.leaseAction.expiresAtMs ??
            nowMs + (pulse.leaseAction.ttlMs ?? LEASE_MAX_TTL_MS);
          const clampedExpiry = Math.min(
            nowMs + LEASE_MAX_TTL_MS,
            Math.max(nowMs + 1_000, requestedExpiry),
          );
          if (pulse.leaseAction.workloadKind === "heavy_swarm" || pulse.leaseAction.workloadKind === "heavy_goal") {
            this.holdCalibration(pulse.leaseAction.bucketId, clampedExpiry);
          }

          sql.exec(
            `INSERT INTO active_leases (
               lease_id, device_id, account_blind_id, bucket_id, workload_kind,
               est_burn_ppm_per_min, e2ee_hint_blob, started_at_ms, expires_at_ms
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(lease_id) DO UPDATE SET
               device_id = excluded.device_id,
               account_blind_id = excluded.account_blind_id,
               bucket_id = excluded.bucket_id,
               workload_kind = excluded.workload_kind,
               est_burn_ppm_per_min = excluded.est_burn_ppm_per_min,
               e2ee_hint_blob = excluded.e2ee_hint_blob,
               expires_at_ms = excluded.expires_at_ms
             WHERE active_leases.device_id = excluded.device_id
                OR active_leases.expires_at_ms <= ?`,
            pulse.leaseAction.leaseId,
            envelope.deviceId,
            pulse.activeAccountBlindId,
            pulse.leaseAction.bucketId,
            pulse.leaseAction.workloadKind,
            pulse.leaseAction.estBurnPpmPerMin,
            pulse.leaseAction.e2eeHintBlob ?? null,
            nowMs,
            clampedExpiry,
            nowMs,
          );
          leaseChanged = true;
        } else if (pulse.leaseAction.op === "release") {
          if (pulse.leaseAction.leaseId) {
            const before =
              sql
                .exec<{ cnt: number }>(
                  `SELECT COUNT(*) AS cnt FROM active_leases WHERE device_id = ? AND lease_id = ?`,
                  envelope.deviceId,
                  pulse.leaseAction.leaseId,
                )
                .toArray()[0]?.cnt ?? 0;
            if (before > 0) {
              sql.exec(
                `DELETE FROM active_leases WHERE device_id = ? AND lease_id = ?`,
                envelope.deviceId,
                pulse.leaseAction.leaseId,
              );
              leaseChanged = true;
            }
          } else {
            const before =
              sql
                .exec<{ cnt: number }>(
                  `SELECT COUNT(*) AS cnt FROM active_leases WHERE device_id = ?`,
                  envelope.deviceId,
                )
                .toArray()[0]?.cnt ?? 0;
            if (before > 0) {
              sql.exec(
                `DELETE FROM active_leases WHERE device_id = ?`,
                envelope.deviceId,
              );
              leaseChanged = true;
            }
          }
        }
      }

      // 4. Exact Idempotent Event Ingestion & Step-Amendment State Machine
      const watermarks = new Map((pulse.eventsBatch.length ? sql.exec<{
        bucket_id: string; window_reset_at_ms: number; verified_through_at_ms: number;
      }>("SELECT bucket_id,window_reset_at_ms,verified_through_at_ms FROM pool_coverage_watermarks").toArray()
        : []).map(row => [row.bucket_id, row]));
      const checkLate = (bucket: string, reset: number, minute: number) => {
        const wm = watermarks.get(bucket);
        if (
          wm &&
          isSameQuotaWindow(wm.window_reset_at_ms, reset, bucket) &&
          minute <= Math.floor(wm.verified_through_at_ms / 60_000) * 60_000
        ) {
          revisedIntervals.add(bucket);
        }
        const mins =
          lateMinutesByBucket.get(bucket) ??
          new Map<string, { minute: number; resetMs: number }>();
        mins.set(`${minute}|${reset}`, { minute, resetMs: reset });
        lateMinutesByBucket.set(bucket, mins);
      };
      const recordPeerOverlap = (bucket: string, minute: number) => {
        const mins = peerEventOverlapByBucket.get(bucket) ?? new Set<number>();
        mins.add(minute);
        peerEventOverlapByBucket.set(bucket, mins);
      };
      for (const ev of pulse.eventsBatch) {
        const evMember = policySnap.members.get(ev.accountBlindId);
        if (!evMember || evMember.accessPolicy !== "authorized") {
          // B-14a: return droppedRestricted IDs so restricted clients drain their queue cleanly
          droppedRestricted.push(ev.eventId);
          // v0.5.0 Fair Enforcement: record public violation alert when ANY restricted seat
          // (including a restricted admin!) generates Antigravity usage events!
          if (evMember && evMember.accessPolicy === "restricted") {
            const key = `${ev.accountBlindId}|${ev.bucketId}`;
            if (!restrictedUsageObserved.has(key)) {
              restrictedUsageObserved.set(key, {
                accountBlindId: ev.accountBlindId,
                actorRole: evMember.role,
                bucketId: ev.bucketId,
              });
            }
          }
          continue;
        }

        const dayKey = utcDayKeyFromMs(ev.occurredMinuteMs);
        const rawReset = normalizeWindowResetAtMs(ev.windowResetAtMs);
        let normEventResetMs = rawReset;
        const newIsProv = ev.pricingStatus === "provisional_priced" ? 1 : 0;

        const existingIngested = sql
          .exec<{
            account_blind_id: string;
            bucket_id: string;
            day_key: string;
            occurred_minute_ms: number;
            window_reset_at_ms: number;
            total_tokens: number;
            cost_micro_usd: number;
            pricing_status: "priced" | "provisional_priced";
            payload_hash: string;
          }>(
            `SELECT account_blind_id, bucket_id, day_key, occurred_minute_ms, window_reset_at_ms,
                    total_tokens, cost_micro_usd, pricing_status, payload_hash
             FROM ingested_events
             WHERE device_id = ? AND event_id = ?`,
            envelope.deviceId,
            ev.eventId,
          )
          .toArray()[0];

        // Q51: normalize once, before the live, history and amendment paths fork.
        // With no credible anchor keep the history but do not advance the week.
        if (impossibleWeeklyReset(ev.bucketId, rawReset, Math.min(ev.occurredMinuteMs, nowMs))) {
          const lower = ev.occurredMinuteMs;
          const upper = Math.min(lower, nowMs) + WEEK_MS + quotaWindowHysteresisMs(ev.bucketId);
          if (existingIngested && existingIngested.account_blind_id === ev.accountBlindId &&
              existingIngested.bucket_id === ev.bucketId &&
              existingIngested.window_reset_at_ms > lower && existingIngested.window_reset_at_ms <= upper) {
            normEventResetMs = existingIngested.window_reset_at_ms;
          } else {
            normEventResetMs = sql.exec<{ window_reset_at_ms: number }>(
              `SELECT window_reset_at_ms FROM window_ledger_live
               WHERE bucket_id=? AND window_reset_at_ms>? AND window_reset_at_ms<=?
                 AND official_rem_ppm IS NOT NULL AND official_sampled_at_ms>0
               ORDER BY (account_blind_id=?) DESC, official_sampled_at_ms DESC LIMIT 1`,
              ev.bucketId, lower, upper, ev.accountBlindId,
            ).toArray()[0]?.window_reset_at_ms ?? rawReset;
          }
        }
        if (!existingIngested) {
          // Case 1: First arrival -> `inserted`
          sql.exec(
            `INSERT INTO ingested_events (
               device_id, event_id, account_blind_id, bucket_id, day_key,
               window_reset_at_ms, total_tokens, cost_micro_usd, pricing_status,
               payload_hash, ingested_at_ms, occurred_minute_ms
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            envelope.deviceId,
            ev.eventId,
            ev.accountBlindId,
            ev.bucketId,
            dayKey,
            normEventResetMs,
            ev.totalTokens,
            ev.costMicroUsd,
            ev.pricingStatus,
            ev.payloadHash,
            nowMs,
            ev.occurredMinuteMs,
          );

          this.applyLiveWindowDeltaSync(
            ev.accountBlindId,
            ev.bucketId,
            normEventResetMs,
            ev.costMicroUsd,
            ev.occurredMinuteMs,
            nowMs,
            policySnap,
          );

          sql.exec(
            `INSERT INTO pending_d1_flush (
               device_id, event_id, account_blind_id, bucket_id, day_key,
               occurred_minute_ms, window_reset_at_ms, latest_total_tokens,
               latest_cost_micro_usd, latest_pricing_status, e2ee_detail_blob,
               payload_hash, delta_steps_count, delta_total_tokens,
               delta_cost_micro_usd, delta_provisional
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
             ON CONFLICT(device_id, event_id) DO UPDATE SET
               account_blind_id = excluded.account_blind_id,
               bucket_id = excluded.bucket_id,
               day_key = excluded.day_key,
               occurred_minute_ms = excluded.occurred_minute_ms,
               window_reset_at_ms = excluded.window_reset_at_ms,
               latest_total_tokens = excluded.latest_total_tokens,
               latest_cost_micro_usd = excluded.latest_cost_micro_usd,
               latest_pricing_status = excluded.latest_pricing_status,
               e2ee_detail_blob = COALESCE(excluded.e2ee_detail_blob, pending_d1_flush.e2ee_detail_blob),
               payload_hash = excluded.payload_hash,
               delta_steps_count = pending_d1_flush.delta_steps_count + 1,
               delta_total_tokens = pending_d1_flush.delta_total_tokens + excluded.delta_total_tokens,
               delta_cost_micro_usd = pending_d1_flush.delta_cost_micro_usd + excluded.delta_cost_micro_usd,
               delta_provisional = pending_d1_flush.delta_provisional + excluded.delta_provisional`,
            envelope.deviceId,
            ev.eventId,
            ev.accountBlindId,
            ev.bucketId,
            dayKey,
            ev.occurredMinuteMs,
            normEventResetMs,
            ev.totalTokens,
            ev.costMicroUsd,
            ev.pricingStatus,
            ev.e2eeDetailBlob ?? null,
            ev.payloadHash,
            ev.totalTokens,
            ev.costMicroUsd,
            newIsProv,
          );

          ack.inserted += 1;
          if (ev.costMicroUsd > 0) {
            this.recordDevicePoolSpend(ev.bucketId, envelope.deviceId, ev.accountBlindId, nowMs);
          }
          const evCutoff = this.refillCutoff(ev.bucketId, normEventResetMs);
          const countsInLiveWindow = ev.occurredMinuteMs >= evCutoff;
          if (countsInLiveWindow) {
            checkLate(ev.bucketId, normEventResetMs, ev.occurredMinuteMs);
            if (ev.costMicroUsd > 0) {
              recordPeerOverlap(ev.bucketId, ev.occurredMinuteMs);
            }
          }
          const prevSampledAt = prevSampledAtByBucket.get(ev.bucketId) ?? 0;
          if (
            countsInLiveWindow &&
            prevSampledAt > 0 &&
            ev.occurredMinuteMs <= prevSampledAt &&
            ev.costMicroUsd > 0
          ) {
            backfillCostByBucket.set(
              ev.bucketId,
              (backfillCostByBucket.get(ev.bucketId) ?? 0) + ev.costMicroUsd,
            );
          }
          const tbKey = `${ev.accountBlindId}|${ev.bucketId}|${normEventResetMs}`;
          const prevTb = touchedWindowBuckets.get(tbKey) ?? {
            accountBlindId: ev.accountBlindId,
            bucketId: ev.bucketId,
            windowResetAtMs: normEventResetMs,
            deltaCost: 0,
            deltaTokens: 0,
            liveDeltaCost: 0,
            liveDeltaTokens: 0,
            provisionalMigrationTokens: 0,
          };
          prevTb.deltaCost += ev.costMicroUsd;
          prevTb.deltaTokens += ev.totalTokens;
          if (countsInLiveWindow) {
            prevTb.liveDeltaCost += ev.costMicroUsd;
            prevTb.liveDeltaTokens += ev.totalTokens;
          }
          touchedWindowBuckets.set(tbKey, prevTb);
        } else if (existingIngested.payload_hash === ev.payloadHash || sql.exec(
          `SELECT 1 FROM superseded_payloads WHERE device_id=? AND event_id=? AND payload_hash=?`,
          envelope.deviceId, ev.eventId, ev.payloadHash).toArray().length) {
          ack.unchanged += 1;
        } else {
          // Case 3: Step amendment or pricing calibration (`updated`, exact new - old delta!)
          if (ev.totalTokens < existingIngested.total_tokens) {
            amendedShrinkObservations.push({
              accountBlindId: existingIngested.account_blind_id,
              bucketId: ev.bucketId,
              detailCode: "event_tokens_shrunk",
              deltaMetric: existingIngested.total_tokens - ev.totalTokens,
            });
          } else if (
            existingIngested.pricing_status === "priced" &&
            ev.costMicroUsd < existingIngested.cost_micro_usd
          ) {
            // P0-SEC Fix B-1: detect cost-only tampering on finalized `priced` events while keeping
            // legitimate `provisional_priced -> priced` downward revaluations free of `event_tokens_shrunk`.
            amendedShrinkObservations.push({
              accountBlindId: existingIngested.account_blind_id,
              bucketId: ev.bucketId,
              detailCode: "event_cost_shrunk",
              deltaMetric: existingIngested.cost_micro_usd - ev.costMicroUsd,
            });
          }
          sql.exec(`INSERT OR IGNORE INTO superseded_payloads VALUES (?,?,?,?)`,
            envelope.deviceId, ev.eventId, existingIngested.payload_hash, nowMs);
          const oldIsProv =
            existingIngested.pricing_status === "provisional_priced" ? 1 : 0;
          const rollupKeyChanged =
            existingIngested.day_key !== dayKey ||
            existingIngested.bucket_id !== ev.bucketId ||
            existingIngested.account_blind_id !== ev.accountBlindId ||
            !isSameQuotaWindow(existingIngested.window_reset_at_ms, normEventResetMs, ev.bucketId);

          sql.exec(
            `UPDATE ingested_events
             SET account_blind_id = ?,
                 bucket_id = ?,
                 day_key = ?,
                 window_reset_at_ms = ?,
                 total_tokens = ?,
                 cost_micro_usd = ?,
                 pricing_status = ?,
                 payload_hash = ?,
                 ingested_at_ms = ?, occurred_minute_ms = ?
             WHERE device_id = ? AND event_id = ?`,
            ev.accountBlindId,
            ev.bucketId,
            dayKey,
            normEventResetMs,
            ev.totalTokens,
            ev.costMicroUsd,
            ev.pricingStatus,
            ev.payloadHash,
            nowMs,
            ev.occurredMinuteMs,
            envelope.deviceId,
            ev.eventId,
          );

          if (rollupKeyChanged) {
            // Deduct full old amounts from old live window & apply new (`B-26`)
            this.applyLiveWindowDeltaSync(
              existingIngested.account_blind_id,
              existingIngested.bucket_id,
              existingIngested.window_reset_at_ms,
              -existingIngested.cost_micro_usd,
              existingIngested.occurred_minute_ms,
              nowMs,
              policySnap,
            );
            this.applyLiveWindowDeltaSync(
              ev.accountBlindId,
              ev.bucketId,
              normEventResetMs,
              ev.costMicroUsd,
              ev.occurredMinuteMs,
              nowMs,
              policySnap,
            );
            // Rollups debit the actual persisted revision inside the main DB transaction.
            sql.exec(
              `INSERT INTO pending_d1_flush (
                 device_id, event_id, account_blind_id, bucket_id, day_key,
                 occurred_minute_ms, window_reset_at_ms, latest_total_tokens,
                 latest_cost_micro_usd, latest_pricing_status, e2ee_detail_blob,
                 payload_hash, delta_steps_count, delta_total_tokens,
                 delta_cost_micro_usd, delta_provisional
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
               ON CONFLICT(device_id, event_id) DO UPDATE SET
                 account_blind_id = excluded.account_blind_id,
                 bucket_id = excluded.bucket_id,
                 day_key = excluded.day_key,
                 occurred_minute_ms = excluded.occurred_minute_ms,
                 window_reset_at_ms = excluded.window_reset_at_ms,
                 latest_total_tokens = excluded.latest_total_tokens,
                 latest_cost_micro_usd = excluded.latest_cost_micro_usd,
                 latest_pricing_status = excluded.latest_pricing_status,
                 e2ee_detail_blob = COALESCE(excluded.e2ee_detail_blob, pending_d1_flush.e2ee_detail_blob),
                 payload_hash = excluded.payload_hash,
                 delta_steps_count = 1,
                 delta_total_tokens = excluded.delta_total_tokens,
                 delta_cost_micro_usd = excluded.delta_cost_micro_usd,
                 delta_provisional = excluded.delta_provisional`,
              envelope.deviceId,
              ev.eventId,
              ev.accountBlindId,
              ev.bucketId,
              dayKey,
              ev.occurredMinuteMs,
              normEventResetMs,
              ev.totalTokens,
              ev.costMicroUsd,
              ev.pricingStatus,
              ev.e2eeDetailBlob ?? null,
              ev.payloadHash,
              ev.totalTokens,
              ev.costMicroUsd,
              newIsProv,
            );
          } else {
            const dTokens = ev.totalTokens - existingIngested.total_tokens;
            const dCost = ev.costMicroUsd - existingIngested.cost_micro_usd;
            const dProv = newIsProv - oldIsProv;

            // A corrected timestamp can cross a refill without changing a day or reset.
            const cutoff = this.refillCutoff(ev.bucketId, normEventResetMs);
            const liveDelta = (ev.occurredMinuteMs >= cutoff ? ev.costMicroUsd : 0)
              - (existingIngested.occurred_minute_ms >= cutoff ? existingIngested.cost_micro_usd : 0);
            this.applyLiveWindowDeltaSync(
              ev.accountBlindId,
              ev.bucketId,
              normEventResetMs,
              liveDelta,
              Math.max(ev.occurredMinuteMs, existingIngested.occurred_minute_ms),
              nowMs,
              policySnap,
            );

            sql.exec(
              `INSERT INTO pending_d1_flush (
                 device_id, event_id, account_blind_id, bucket_id, day_key,
                 occurred_minute_ms, window_reset_at_ms, latest_total_tokens,
                 latest_cost_micro_usd, latest_pricing_status, e2ee_detail_blob,
                 payload_hash, delta_steps_count, delta_total_tokens,
                 delta_cost_micro_usd, delta_provisional
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
               ON CONFLICT(device_id, event_id) DO UPDATE SET
                 account_blind_id = excluded.account_blind_id,
                 bucket_id = excluded.bucket_id,
                 day_key = excluded.day_key,
                 occurred_minute_ms = excluded.occurred_minute_ms,
                 window_reset_at_ms = excluded.window_reset_at_ms,
                 latest_total_tokens = excluded.latest_total_tokens,
                 latest_cost_micro_usd = excluded.latest_cost_micro_usd,
                 latest_pricing_status = excluded.latest_pricing_status,
                 e2ee_detail_blob = COALESCE(excluded.e2ee_detail_blob, pending_d1_flush.e2ee_detail_blob),
                 payload_hash = excluded.payload_hash,
                 delta_steps_count = pending_d1_flush.delta_steps_count + 0,
                 delta_total_tokens = pending_d1_flush.delta_total_tokens + excluded.delta_total_tokens,
                 delta_cost_micro_usd = pending_d1_flush.delta_cost_micro_usd + excluded.delta_cost_micro_usd,
                 delta_provisional = pending_d1_flush.delta_provisional + excluded.delta_provisional`,
              envelope.deviceId,
              ev.eventId,
              ev.accountBlindId,
              ev.bucketId,
              dayKey,
              ev.occurredMinuteMs,
              normEventResetMs,
              ev.totalTokens,
              ev.costMicroUsd,
              ev.pricingStatus,
              ev.e2eeDetailBlob ?? null,
              ev.payloadHash,
              dTokens,
              dCost,
              dProv,
            );
          }

          ack.updated += 1;
          if (ev.costMicroUsd > 0 && (rollupKeyChanged || ev.costMicroUsd > existingIngested.cost_micro_usd)) {
            this.recordDevicePoolSpend(ev.bucketId, envelope.deviceId, ev.accountBlindId, nowMs);
          }
          const oldCutoff = this.refillCutoff(existingIngested.bucket_id, existingIngested.window_reset_at_ms);
          const newCutoff = this.refillCutoff(ev.bucketId, normEventResetMs);
          if (existingIngested.occurred_minute_ms >= oldCutoff) {
            checkLate(existingIngested.bucket_id, existingIngested.window_reset_at_ms, existingIngested.occurred_minute_ms);
          }
          if (ev.occurredMinuteMs >= newCutoff) {
            checkLate(ev.bucketId, normEventResetMs, ev.occurredMinuteMs);
            if (ev.costMicroUsd > 0) {
              recordPeerOverlap(ev.bucketId, ev.occurredMinuteMs);
            }
          }

          // P0-SEC Fix B-1: Always register amended buckets (and any vacated account/bucket/window)
          // in `touchedWindowBuckets` keyed by `${accountBlindId}|${bucketId}|${windowResetAtMs}`
          // so `upsertBucketHighWaterMonotonic` catches Case-3-only cost tampering, cross-window
          // laundering, and cross-account laundering on multi-account shared devices — while using
          // net deltas for `day_key`-only UTC-midnight amendments so solo samples are never inflated.
          const sameWindowBucketAccount =
            existingIngested.account_blind_id === ev.accountBlindId &&
            existingIngested.bucket_id === ev.bucketId &&
            isSameQuotaWindow(existingIngested.window_reset_at_ms, normEventResetMs, ev.bucketId);
          const tbKeyNew = `${ev.accountBlindId}|${ev.bucketId}|${normEventResetMs}`;
          const prevTbNew = touchedWindowBuckets.get(tbKeyNew) ?? {
            accountBlindId: ev.accountBlindId,
            bucketId: ev.bucketId,
            windowResetAtMs: normEventResetMs,
            deltaCost: 0,
            deltaTokens: 0,
            liveDeltaCost: 0,
            liveDeltaTokens: 0,
            provisionalMigrationTokens: 0,
          };
          if (!sameWindowBucketAccount) {
            prevTbNew.deltaCost += ev.costMicroUsd;
            prevTbNew.deltaTokens += ev.totalTokens;
            if (ev.occurredMinuteMs >= newCutoff) {
              prevTbNew.liveDeltaCost += ev.costMicroUsd;
              prevTbNew.liveDeltaTokens += ev.totalTokens;
            }
            const oldIsWeekly = isWeeklyOr7dBucket(existingIngested.bucket_id);
            const newIsWeekly = isWeeklyOr7dBucket(ev.bucketId);
            const oldIs5h = existingIngested.bucket_id.endsWith("-5h");
            const newIs5h = ev.bucketId.endsWith("-5h");
            const sameBucketHorizon =
              (oldIsWeekly && newIsWeekly) || (oldIs5h && newIs5h);
            const newHorizonMs = newIsWeekly
              ? 7 * 86_400_000
              : 5 * 3_600_000;
            const newResetTolMs = quotaWindowHysteresisMs(ev.bucketId);
            const validTargetWindow =
              rawReset > ev.occurredMinuteMs &&
              rawReset <=
                ev.occurredMinuteMs + newHorizonMs + newResetTolMs;
            const isProvisionalBucketReclass =
              existingIngested.pricing_status === "provisional_priced" &&
              ev.pricingStatus === "priced" &&
              existingIngested.account_blind_id === ev.accountBlindId &&
              ev.totalTokens >= existingIngested.total_tokens &&
              existingIngested.bucket_id !== ev.bucketId &&
              sameBucketHorizon &&
              validTargetWindow &&
              existingIngested.occurred_minute_ms === ev.occurredMinuteMs;
            const tbKeyOld = `${existingIngested.account_blind_id}|${existingIngested.bucket_id}|${existingIngested.window_reset_at_ms}`;
            if (tbKeyOld !== tbKeyNew) {
              const prevTbOld = touchedWindowBuckets.get(tbKeyOld) ?? {
                accountBlindId: existingIngested.account_blind_id,
                bucketId: existingIngested.bucket_id,
                windowResetAtMs: existingIngested.window_reset_at_ms,
                deltaCost: 0,
                deltaTokens: 0,
                liveDeltaCost: 0,
                liveDeltaTokens: 0,
                provisionalMigrationTokens: 0,
              };
              if (isProvisionalBucketReclass) {
                prevTbOld.provisionalMigrationTokens +=
                  existingIngested.total_tokens;
              }
              touchedWindowBuckets.set(tbKeyOld, prevTbOld);
            }
          } else {
            const amendDCost = ev.costMicroUsd - existingIngested.cost_micro_usd;
            const amendDTokens = ev.totalTokens - existingIngested.total_tokens;
            const liveCostDelta =
              (ev.occurredMinuteMs >= newCutoff ? ev.costMicroUsd : 0) -
              (existingIngested.occurred_minute_ms >= oldCutoff ? existingIngested.cost_micro_usd : 0);
            const liveTokenDelta =
              (ev.occurredMinuteMs >= newCutoff ? ev.totalTokens : 0) -
              (existingIngested.occurred_minute_ms >= oldCutoff ? existingIngested.total_tokens : 0);
            prevTbNew.deltaCost += amendDCost;
            prevTbNew.deltaTokens += amendDTokens;
            prevTbNew.liveDeltaCost += Math.max(0, liveCostDelta);
            prevTbNew.liveDeltaTokens += Math.max(0, liveTokenDelta);
          }
          touchedWindowBuckets.set(tbKeyNew, prevTbNew);
        }
      }
      // A late cost belongs to an already closed interval. Keep the event,
      // retract any closed full_coverage_verified sample whose interval spanned it
      // in the SAME quota window, and restart the watermark rather than adding it
      // to the next official drop.
      for (const bucket of revisedIntervals) {
        sql.exec("DELETE FROM pool_coverage_watermarks WHERE bucket_id=?", bucket);
      }
      for (const [bucket, entries] of lateMinutesByBucket.entries()) {
        const tol = quotaWindowHysteresisMs(bucket);
        for (const { minute, resetMs } of entries.values()) {
          sql.exec(
            `DELETE FROM calibration_samples_buffer
             WHERE bucket_id = ?
               AND sample_source = 'full_coverage_verified'
               AND interval_end_ms > 0
               AND (interval_start_ms / 60000) * 60000 <= ?
               AND ? <= (interval_end_ms / 60000) * 60000
               AND (window_reset_at_ms = 0 OR ? <= 0 OR ABS(window_reset_at_ms - ?) <= ?)`,
            bucket,
            minute,
            minute,
            resetMs,
            resetMs,
            tol,
          );
        }
      }
      // If another device (including the same member's 2nd device) had overlapping solo_verified
      // samples during this device's usage minutes, retract them to prevent $800 -> $400 halving.
      for (const [bucket, minutes] of peerEventOverlapByBucket.entries()) {
        for (const minute of minutes) {
          sql.exec(
            `DELETE FROM calibration_samples_buffer
             WHERE bucket_id = ?
               AND sample_source = 'solo_verified'
               AND device_id != ?
               AND sampled_at_ms BETWEEN ? AND ?`,
            bucket,
            envelope.deviceId,
            minute - 5 * 60_000,
            minute + 5 * 60_000,
          );
        }
      }

      // 5. Persist encrypted daily model breakdown updates in DO SQLite (`B-26`, survives hibernation!)
      if (pulse.rollupBreakdowns && activeMember.accessPolicy === "authorized") {
        for (const rb of pulse.rollupBreakdowns) {
          const rbMember = policySnap.members.get(rb.accountBlindId);
          if (rbMember && rbMember.accessPolicy === "authorized") {
            const rKey = `${rb.dayKey}|${rb.accountBlindId}|${rb.bucketId}`;
            sql.exec(
              `INSERT INTO pending_rollup_breakdowns (
                 rollup_key, day_key, account_blind_id, bucket_id,
                 e2ee_model_breakdown, updated_at_ms
               ) VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(rollup_key) DO UPDATE SET
                 e2ee_model_breakdown = excluded.e2ee_model_breakdown,
                 updated_at_ms = excluded.updated_at_ms`,
              rKey,
              rb.dayKey,
              rb.accountBlindId,
              rb.bucketId,
              rb.e2eeModelBreakdown,
              nowMs,
            );
          }
        }
      }
      });
    } catch (err) {
      if (err instanceof LeaseHijackRollbackError) {
        leaseHijackDetected = true;
      } else {
        throw err;
      }
    }

    if (leaseHijackDetected) {
      return {
        status: 403,
        body: { error: "lease_ownership_conflict", serverTimeMs: nowMs },
      };
    }

    if (leaseChanged) {
      this.broadcastLeaseUpdated(nowMs);
    }

    // v0.5.0 Fair Policy Violations for restricted members AND restricted admins recording usage
    for (const obs of restrictedUsageObserved.values()) {
      const alert = await recordPolicyViolationAlert(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: obs.accountBlindId,
        actorRole: obs.actorRole,
        violationKind: "restricted_usage_recorded",
        bucketId: obs.bucketId,
        detailCode: "restricted_events_received",
        occurredAtMs: nowMs,
      });
      policySnap.recentViolations = [alert, ...policySnap.recentViolations].slice(0, 30);
      this.broadcastGenericFrame(
        {
          type: "VIOLATION_ALERT",
          serverTimeMs: nowMs,
          alert,
        },
        { kind: "all" },
      );
      this.triggerWebhookAsync({
        eventType: "policy_violation",
        severity: "critical",
        familyId: envelope.familyId,
        bucketId: obs.bucketId,
        violationKind: "restricted_usage_recorded",
        actorRole: obs.actorRole,
        detailCode: "restricted_events_received",
        occurredAtMs: nowMs,
      });
    }

    // Track unexpected paid Prompt Credits drop per account (`P1-10` fix: prevents cross-member false alerts!)
    if (
      pulse.promptCredits &&
      activeMember.accessPolicy === "authorized"
    ) {
      const creditsKey = `meta:last_prompt_credits_available:${pulse.activeAccountBlindId}`;
      const prevCredits = await this.ctx.storage.get<number>(creditsKey);
      const curAvailable = pulse.promptCredits.available;
      const unexpectedDrop =
        pulse.promptCredits.unexpectedDrop === true ||
        (curAvailable !== null &&
          prevCredits !== undefined &&
          curAvailable < prevCredits);
      if (curAvailable !== null) {
        await this.ctx.storage.put(creditsKey, curAvailable);
      }
      if (unexpectedDrop) {
        this.triggerWebhookAsync({
          eventType: "prompt_credits_drop",
          severity: "critical",
          familyId: envelope.familyId,
          occurredAtMs: nowMs,
        });
      }
    }

    // Count other recently active authorized members early so Q37 calibration gate,
    // P1-5 multi-member hook_bypass_suspect, and 30d solo-rate share the exact same count!
    const recentOtherMembersRows = sql
      .exec<{ account_blind_id: string }>(
        `SELECT DISTINCT account_blind_id
         FROM (
           SELECT account_blind_id, last_pulse_at_ms FROM member_device_activity_live
           WHERE COALESCE(retired_at_ms, 0) = 0
           UNION ALL
           SELECT account_blind_id, last_pulse_at_ms FROM member_activity_live
         )
         WHERE account_blind_id != ? AND last_pulse_at_ms >= ?`,
        pulse.activeAccountBlindId,
        nowMs - 30 * 60_000,
      )
      .toArray();
    const otherActiveAuthorizedCount = recentOtherMembersRows.filter((r) => {
      const m = policySnap.members.get(r.account_blind_id);
      return Boolean(m && m.status === "active" && m.accessPolicy === "authorized");
    }).length;
    // Detect concurrent same-member multi-device usage so two active devices of one member
    // cannot both feed halved solo_verified samples (`Q37`).
    const otherActiveUsageDeviceCount =
      sql
        .exec<{ cnt: number }>(
          `SELECT COUNT(DISTINCT device_id) AS cnt
           FROM member_device_activity_live
           WHERE device_id != ?
             AND COALESCE(retired_at_ms, 0) = 0
             AND last_conversation_ms >= ?`,
          envelope.deviceId,
          nowMs - 30 * 60_000,
        )
        .toArray()[0]?.cnt ?? 0;
    const otherActiveLeaseDeviceCount =
      sql
        .exec<{ cnt: number }>(
          `SELECT COUNT(DISTINCT device_id) AS cnt
           FROM active_leases
           WHERE device_id != ? AND expires_at_ms > ?`,
          envelope.deviceId,
          nowMs,
        )
        .toArray()[0]?.cnt ?? 0;
    const thisDeviceHasRecentUsage =
      pulse.eventsBatch.length > 0 ||
      ((sql
        .exec<{ last_conversation_ms: number }>(
          `SELECT MAX(last_conversation_ms) AS last_conversation_ms
           FROM member_device_activity_live
           WHERE device_id = ?`,
          envelope.deviceId,
        )
        .toArray()[0]?.last_conversation_ms ?? 0) >= nowMs - 30 * 60_000);
    const hasConcurrentOtherDevice =
      otherActiveAuthorizedCount > 0 ||
      otherActiveLeaseDeviceCount > 0 ||
      (thisDeviceHasRecentUsage && otherActiveUsageDeviceCount > 0);

    // Persist verified usage_through_at_ms (ONLY when scanCompleted && batchComplete!)
    // and per-device policy revision receipt (`已同步 X/Y 台设备`) into D1.
    const verifiedCoverageForD1 =
      pulse.syncCoverage &&
      pulse.syncCoverage.scanCompleted &&
      pulse.syncCoverage.batchComplete &&
      pulse.syncCoverage.usageThroughAtMs > 0
        ? Math.min(nowMs + 60_000, pulse.syncCoverage.usageThroughAtMs)
        : undefined;
    const confirmedRevForD1 =
      typeof pulse.confirmedPolicyRevision === "number" &&
      pulse.confirmedPolicyRevision > 0
        ? pulse.confirmedPolicyRevision
        : pulse.knownPolicyRevision > 0
          ? pulse.knownPolicyRevision
          : undefined;
    if (verifiedCoverageForD1 !== undefined || confirmedRevForD1 !== undefined) {
      await updateDeviceCoverageAndPolicyReceipt(this.env.DB, {
        familyId: envelope.familyId,
        deviceId: envelope.deviceId,
        ...(verifiedCoverageForD1 !== undefined
          ? { usageThroughAtMs: verifiedCoverageForD1 }
          : {}),
        ...(confirmedRevForD1 !== undefined
          ? { syncedPolicyRevision: confirmedRevForD1 }
          : {}),
      });
      const devMeta = policySnap.activeDevices.find(
        (d) => d.deviceId === envelope.deviceId,
      );
      if (devMeta) {
        if (verifiedCoverageForD1 !== undefined) {
          devMeta.usageThroughAtMs = Math.max(
            devMeta.usageThroughAtMs,
            verifiedCoverageForD1,
          );
        }
        if (confirmedRevForD1 !== undefined) {
          devMeta.syncedPolicyRevision = Math.max(
            devMeta.syncedPolicyRevision,
            confirmedRevForD1,
          );
        }
      }
    }

    // Touch D1 `family_member_identities` (`plugin_installed = 1`) only on first seen or >=15m interval
    const lastMemberTouchKey = `mem_touch:${pulse.activeAccountBlindId}`;
    const lastMemberTouch =
      (await this.ctx.storage.get<number>(lastMemberTouchKey)) ?? 0;
    const isFirstInstallSeen =
      !policySnap.installedAccountsFromD1.has(pulse.activeAccountBlindId);
    if (
      lastMemberTouch === 0 ||
      isFirstInstallSeen ||
      nowMs - lastMemberTouch >= DEVICE_FLUSH_TOUCH_INTERVAL_MS
    ) {
      await markMemberPluginInstalled(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: pulse.activeAccountBlindId,
        deviceId: envelope.deviceId,
        nowMs,
      });
      policySnap.installedAccountsFromD1.add(pulse.activeAccountBlindId);
      await this.ctx.storage.put(lastMemberTouchKey, nowMs);
    }

    if (memberFirstOnline || isFirstInstallSeen) {
      this.broadcastGenericFrame(
        {
          type: "ROSTER_UPDATED",
          serverTimeMs: nowMs,
          reason: "member_online",
          accountBlindId: pulse.activeAccountBlindId,
          policyRevision: policySnap.policyRevision,
        },
        { kind: "all" },
      );
    }

    // Persist multi-device Owner-only ECDH P-256 Sealed-Box model summaries (`B-27`)
    if (
      pulse.ownerSealedModelBlobs &&
      pulse.ownerSealedModelBlobs.length > 0 &&
      activeMember.accessPolicy === "authorized"
    ) {
      await upsertOwnerSealedModelBlobs(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: pulse.activeAccountBlindId,
        deviceId: envelope.deviceId,
        items: pulse.ownerSealedModelBlobs,
        nowMs,
      });
    }

    // Auto-expire slot queue & promote waiting members
    const slotExpiry = this.expireAndPromoteSlotQueueSync(nowMs);
    if (slotExpiry.changed) {
      this.broadcastGenericFrame(
        {
          type: "SLOT_QUEUE_UPDATED",
          serverTimeMs: nowMs,
          slotQueue: this.listActiveSlotQueue(nowMs, null),
        },
        { kind: "authorized_or_admin" },
      );
      for (const p of slotExpiry.promotedBuckets) {
        this.triggerWebhookAsync({
          eventType: "slot_queue_ready",
          severity: "info",
          familyId: envelope.familyId,
          bucketId: p.bucketId,
          queueDepth: p.queueDepth,
          occurredAtMs: nowMs,
        });
      }
    }

    await this.scheduleNextAlarmIfNeeded(nowMs);

    // Compute per-pool sync verification state, adopt any ready deferred calibrations FIRST
    // (before solo/full-coverage learning can rewrite `reset_ms`), then learn clean samples!
    let liveRowsForVerif = sql
      .exec<{
        account_blind_id: string;
        bucket_id: string;
        window_reset_at_ms: number;
        used_cost_micro_usd: number;
        used_estimated_ppm: number;
        official_rem_ppm: number | null;
        official_sampled_at_ms: number;
        updated_at_ms: number;
      }>(
        `SELECT account_blind_id, bucket_id, window_reset_at_ms, used_cost_micro_usd,
                used_estimated_ppm, official_rem_ppm, official_sampled_at_ms, updated_at_ms
         FROM window_ledger_live`,
      )
      .toArray();
    if (activeMember.accessPolicy === "authorized" && !pulse.reportingPaused) {
      const adopted = await this.adoptPendingDeferredCalibrations(
        envelope.familyId,
        policySnap,
        liveRowsForVerif,
        nowMs,
      );
      if (adopted) {
        liveRowsForVerif = sql
          .exec<{
            account_blind_id: string;
            bucket_id: string;
            window_reset_at_ms: number;
            used_cost_micro_usd: number;
            used_estimated_ppm: number;
            official_rem_ppm: number | null;
            official_sampled_at_ms: number;
            updated_at_ms: number;
          }>(
            `SELECT account_blind_id, bucket_id, window_reset_at_ms, used_cost_micro_usd,
                    used_estimated_ppm, official_rem_ppm, official_sampled_at_ms, updated_at_ms
             FROM window_ledger_live`,
          )
          .toArray();
      }
    }

    // Process solo-verified calibration samples AFTER deferred rollover adoption,
    // gated on reportingPaused, complete scanCoverage, and no concurrent peer/2nd-device usage!
    const soloCoverageComplete =
      !pulse.syncCoverage ||
      (pulse.syncCoverage.scanCompleted && pulse.syncCoverage.batchComplete);
    if (
      pulse.calibrationSamples &&
      pulse.calibrationSamples.length > 0 &&
      activeMember.accessPolicy === "authorized" &&
      !pulse.reportingPaused &&
      soloCoverageComplete
    ) {
      await this.ingestCalibrationSamples(
        envelope.familyId,
        envelope.deviceId,
        pulse.activeAccountBlindId,
        pulse.calibrationSamples.filter(s => !revisedIntervals.has(s.bucketId)),
        policySnap,
        nowMs,
        hasConcurrentOtherDevice ? 1 : 0,
        thisDeviceHasRecentUsage,
      );
    }

    const poolVerif = this.computePoolVerificationSummaries(
      nowMs,
      policySnap,
      liveRowsForVerif,
    );
    if (activeMember.accessPolicy === "authorized" && !pulse.reportingPaused) {
      await this.maybeLearnFullCoverageCalibration(
        envelope.familyId,
        policySnap,
        poolVerif.byBucket,
        liveRowsForVerif,
        nowMs,
      );
    }

    const backfillByBucketPpm = new Map<string, number>();
    for (const [bId, bCost] of backfillCostByBucket.entries()) {
      backfillByBucketPpm.set(bId, this.estimatePpm(bCost, bId, policySnap));
    }
    let reconOutcome = this.computeReconciliationStatuses(
      nowMs,
      policySnap,
      Boolean(pulse.quotaSample && !pulse.reportingPaused),
      {
        costOnlyBackfill: Boolean(
          !pulse.quotaSample &&
            pulse.eventsBatch.length > 0 &&
            !pulse.reportingPaused,
        ),
        backfillByBucketPpm,
        confirmedRefillBuckets,
      },
    );
    reconOutcome = {
      ...reconOutcome,
      statuses: reconOutcome.statuses.map((st) => {
        const pv = poolVerif.byBucket.get(st.bucketId);
        return pv
          ? {
              ...st,
              officialSampleAtMs: pv.officialSampleAtMs,
              lastUploadAtMs: pv.lastUploadAtMs,
              verifiedThroughAtMs: pv.verifiedThroughAtMs,
              coveredDeviceCount: pv.coveredDeviceCount,
              expectedDeviceCount: pv.expectedDeviceCount,
              verificationState: pv.state,
              calibrationMode: pv.calibrationMode,
            }
          : st;
      }),
    };
    const myBucketBudgets = this.computeMyBucketBudgets(
      pulse.activeAccountBlindId,
      activeMember.accessPolicy,
      policySnap,
      undefined,
      {
        nowMs,
        prevLockSinceByBucket,
        poolVerifByBucket: poolVerif.byBucket,
        unverifiedAccountsByBucket: poolVerif.unverifiedAccountsByBucket,
      },
    );
    const peerActiveLeases = this.listPeerLeasesForDevice(
      envelope.deviceId,
      nowMs,
      pulse.activeAccountBlindId,
    );

    // v0.5.0/v0.7.0/v0.8.1/v0.8.8 Anti-Tamper Integrity Verification & Per-Device Challenge Nonce
    let nextAttestNonce = generateAttestNonce();
    const prevDevInt = sql
      .exec<{
        integrity_status: IntegrityStatus;
        client_version: string | null;
        last_manifest_hash: string | null;
        last_hooks_config_hash: string | null;
        last_hook_seq: number;
        last_hook_at_ms: number | null;
        state_tamper_count: number;
        expected_attest_nonce: string | null;
        last_attest_issued_ms: number;
        prev_attest_nonce: string | null;
        prev_attest_issued_ms: number;
        stagnant_drop_streak: number;
        nonce_mismatch_streak: number;
        updated_at_ms: number;
      }>(
        `SELECT integrity_status, client_version, last_manifest_hash, last_hooks_config_hash,
                last_hook_seq, last_hook_at_ms, state_tamper_count, expected_attest_nonce,
                last_attest_issued_ms, prev_attest_nonce, prev_attest_issued_ms,
                stagnant_drop_streak, nonce_mismatch_streak, updated_at_ms
         FROM device_integrity_state
         WHERE device_id = ?`,
        envelope.deviceId,
      )
      .toArray()[0];

    if (pulse.clientIntegrity) {
      const ci = pulse.clientIntegrity;
      const normalizedManifest = ci.manifestHash ? ci.manifestHash.toLowerCase() : null;
      const normalizedHooksHash = ci.hooksConfigHash?.toLowerCase() ?? null;
      const stateTamperCount = ci.stateTamperCount ?? 0;

      const integrityViolationsToRecord: Array<{
        kind: ViolationKind;
        detailCode: string;
        webhookSeverity?: "warning" | "critical";
      }> = [];

      let nextStatus: IntegrityStatus = "verified";
      let nextStagnantStreak = prevDevInt?.stagnant_drop_streak ?? 0;
      let nextNonceMismatchStreak = prevDevInt?.nonce_mismatch_streak ?? 0;

      // 1) Local state DPAPI-HMAC tamper detection
      if (stateTamperCount > 0) {
        nextStatus = "state_tampered";
        if (stateTamperCount > (prevDevInt?.state_tamper_count ?? 0)) {
          integrityViolationsToRecord.push({
            kind: "state_tamper_detected",
            detailCode: `tamper_count_${stateTamperCount}`,
          });
        }
      }

      // Pre-evaluate manifest, version, and hooks-allowlist trust before nonce convergence checks
      const hasLocalManifestMismatch = Boolean(
        ci.integrityUnavailable && normalizedManifest,
      );
      const cmpToHub = ci.clientVersion
        ? compareSemver(ci.clientVersion, HUB_VERSION)
        : null;
      const isOlderReleaseVersion =
        cmpToHub !== null &&
        cmpToHub < 0 &&
        !hasLocalManifestMismatch &&
        stateTamperCount === 0;
      const cmpTo080 = compareSemver(ci.clientVersion ?? "0.0.0", "0.8.0");
      const isPre080CrlfUnavailable =
        cmpTo080 !== null &&
        cmpTo080 < 0 &&
        Boolean(ci.integrityUnavailable) &&
        !normalizedManifest &&
        stateTamperCount === 0;

      const manifestMatchesTrustedPrev = Boolean(
        normalizedManifest &&
          !ci.integrityUnavailable &&
          prevDevInt?.last_manifest_hash === normalizedManifest &&
          (policySnap.expectedClientHashes.length === 0 ||
            policySnap.expectedClientHashes.includes(normalizedManifest) ||
            isOlderReleaseVersion),
      );
      const hooksMatchesTrustedPrev = Boolean(
        policySnap.expectedHooksHashes.length === 0 ||
          (normalizedHooksHash &&
            policySnap.expectedHooksHashes.includes(normalizedHooksHash) &&
            (!prevDevInt?.last_hooks_config_hash ||
              prevDevInt.last_hooks_config_hash === normalizedHooksHash)),
      );
      const prevStatusCleanForGrace =
        prevDevInt?.integrity_status === "verified" ||
        prevDevInt?.integrity_status === "unknown";

      // 2) Verify per-device challenge-response `attestReplyNonce` (`P0-5` + 60s dual-nonce grace
      //    + concurrent multi-process convergence without cascading nonce rotation or false tamper badges!)
      const matchesExpectedNonce =
        !prevDevInt?.expected_attest_nonce ||
        ci.attestReplyNonce === prevDevInt.expected_attest_nonce;
      const matchesPrevGraceNonce = Boolean(
        prevDevInt?.prev_attest_nonce &&
          ci.attestReplyNonce === prevDevInt.prev_attest_nonce &&
          nowMs - (prevDevInt.last_attest_issued_ms ?? 0) <= 60_000,
      );
      const isBenignRapidOverlapMissingNonce = Boolean(
        prevDevInt?.expected_attest_nonce &&
          !ci.attestReplyNonce &&
          prevStatusCleanForGrace &&
          stateTamperCount === 0 &&
          manifestMatchesTrustedPrev &&
          hooksMatchesTrustedPrev &&
          nowMs - (prevDevInt.last_attest_issued_ms ?? 0) <= 5_000,
      );
      const isBenignConcurrentPrevGraceNonce = Boolean(
        prevDevInt?.expected_attest_nonce &&
          matchesPrevGraceNonce &&
          !matchesExpectedNonce &&
          prevStatusCleanForGrace &&
          stateTamperCount === 0 &&
          manifestMatchesTrustedPrev &&
          hooksMatchesTrustedPrev,
      );
      const preserveActiveNonce = Boolean(
        (isBenignRapidOverlapMissingNonce || isBenignConcurrentPrevGraceNonce) &&
          prevDevInt?.expected_attest_nonce,
      );

      if (preserveActiveNonce && prevDevInt?.expected_attest_nonce) {
        // Keep the active challenge nonce (and its 60s grace timestamp) intact so concurrent
        // in-flight CLI/ACP/hook workers converge onto one nonce without cascading eviction!
        nextAttestNonce = prevDevInt.expected_attest_nonce;
        nextNonceMismatchStreak = 0;
      } else if (
        prevDevInt?.expected_attest_nonce &&
        !matchesExpectedNonce &&
        !matchesPrevGraceNonce
      ) {
        nextNonceMismatchStreak += 1;
        const filesVerifiedIntact =
          manifestMatchesTrustedPrev &&
          hooksMatchesTrustedPrev &&
          stateTamperCount === 0;
        // Issue #5 Q3: do not flip device badge to `"mismatch"` ("插件文件被修改") or fire critical
        // tamper webhook on a single isolated nonce mismatch when all plugin files are verified intact;
        // escalate only on consecutive mismatches (>= 2) or when manifest/hooks/state checks fail.
        const escalateNonceToMismatch =
          !filesVerifiedIntact || nextNonceMismatchStreak >= 2;
        if (escalateNonceToMismatch && nextStatus === "verified") {
          nextStatus = "mismatch";
        }
        integrityViolationsToRecord.push({
          kind: "integrity_mismatch",
          detailCode: "attest_nonce_mismatch",
          webhookSeverity: escalateNonceToMismatch ? "critical" : "warning",
        });
        await recordForensicsEvent(this.env.DB, {
          familyId: envelope.familyId,
          accountBlindId: pulse.activeAccountBlindId,
          deviceId: envelope.deviceId,
          kind: "attest.nonce_mismatch",
          severity: escalateNonceToMismatch ? "high" : "warn",
          detailCode: ci.attestReplyNonce ? "nonce_wrong" : "nonce_missing",
          occurredAtMs: nowMs,
        });
      } else {
        nextNonceMismatchStreak = 0;
      }

      // 3) Trusted clientBuildHash whitelist check:
      //    Never label unmodified older releases (`< HUB_VERSION`) or pre-0.8.0 Linux CRLF
      //    `integrityUnavailable` builds as `"mismatch"` ("插件被修改") — mark `"unknown"` without
      //    violation alert (`minClientVersion` / update banner handles version lag separately).
      if (hasLocalManifestMismatch) {
        if (nextStatus === "verified") {
          nextStatus = "mismatch";
        }
        if (
          prevDevInt?.integrity_status !== "mismatch" ||
          prevDevInt?.last_manifest_hash !== normalizedManifest ||
          prevDevInt?.client_version !== ci.clientVersion
        ) {
          integrityViolationsToRecord.push({
            kind: "integrity_mismatch",
            detailCode: "local_manifest_mismatch",
          });
        }
      } else if (isOlderReleaseVersion || isPre080CrlfUnavailable) {
        if (nextStatus === "verified") {
          nextStatus = "unknown";
        }
      } else if (
        policySnap.expectedClientHashes.length > 0 &&
        (!normalizedManifest ||
          !policySnap.expectedClientHashes.includes(normalizedManifest))
      ) {
        if (nextStatus === "verified") {
          nextStatus = "mismatch";
        }
        const detailCode = "manifest_hash_mismatch";
        if (
          prevDevInt?.integrity_status !== "mismatch" ||
          prevDevInt?.last_manifest_hash !== normalizedManifest ||
          prevDevInt?.client_version !== ci.clientVersion
        ) {
          integrityViolationsToRecord.push({
            kind: "integrity_mismatch",
            detailCode,
          });
        }
      }

      // 4) Optional `hooksConfigHash` verification when family configures an allowlist (`P0-5`)
      if (
        policySnap.expectedHooksHashes.length > 0 &&
        (!normalizedHooksHash ||
          !policySnap.expectedHooksHashes.includes(normalizedHooksHash))
      ) {
        if (nextStatus === "verified" || nextStatus === "unknown") {
          nextStatus = "mismatch";
        }
        integrityViolationsToRecord.push({
          kind: "integrity_mismatch",
          detailCode: "hooks_config_hash_mismatch",
        });
        await recordForensicsEvent(this.env.DB, {
          familyId: envelope.familyId,
          accountBlindId: pulse.activeAccountBlindId,
          deviceId: envelope.deviceId,
          kind: "hooks.hash_mismatch",
          severity: "high",
          detailCode: normalizedHooksHash ? "hooks_hash_wrong" : "hooks_hash_missing",
          occurredAtMs: nowMs,
        });
      }

      // 5) `version.downgrade` detection (semver rollback on the same device)
      if (prevDevInt?.client_version && ci.clientVersion) {
        const cmp = compareSemver(ci.clientVersion, prevDevInt.client_version);
        if (cmp !== null && cmp < 0) {
          await recordForensicsEvent(this.env.DB, {
            familyId: envelope.familyId,
            accountBlindId: pulse.activeAccountBlindId,
            deviceId: envelope.deviceId,
            kind: "version.downgrade",
            severity: "high",
            detailCode: `${prevDevInt.client_version}->${ci.clientVersion}`.slice(0, 64),
            occurredAtMs: nowMs,
          });
        }
      }

      // 6) Hook liveness check (`P1-5` + v0.8.4 false-positive elimination):
      //    NEVER falsely accuse legitimate multi-step agent turns, batched queue drains, trailing
      //    SQLite WAL flushes, or idle installed members when an unmonitored authorized seat exists!
      //    - `hook_seq_rollback`: immediate alert if `hookSeq` ever moves backwards.
      //    - `events_without_hook_advance`: ONLY when local usage events are genuinely newer than
      //      the last recorded hook heartbeat by >15m (or `hookSeq === 0` after prior pulse with
      //      fresh usage) across sustained pulses (`streak >= 3`, or `hookSeq === 0` with `streak >= 2`).
      //    - `hook_seq_stagnant_on_drop`: ONLY when NO other authorized device is active AND NO
      //      authorized family seat lacks the plugin (otherwise an unmonitored seat's drop falsely
      //      blames an idle installed member!).
      const hookSeqRolledBack =
        Boolean(prevDevInt) &&
        !preserveActiveNonce &&
        ci.hookSeq < prevDevInt!.last_hook_seq;
      const hasUnattributedPoolDrop =
        reconOutcome.unmonitoredAnalysis.unattributedGapPct >= 5 ||
        reconOutcome.unmonitoredAnalysis.ghostDropPct >= 5;
      const unmonitoredAuthorizedCount =
        reconOutcome.unmonitoredAnalysis.authorizedNotInstalledBlindIds.length;
      const latestBatchEventMs = pulse.eventsBatch.reduce(
        (max, ev) =>
          ev.accountBlindId === pulse.activeAccountBlindId &&
          ev.occurredMinuteMs <= nowMs + 60_000
            ? Math.max(max, ev.occurredMinuteMs)
            : max,
        0,
      );
      const effectiveLastHookAtMs = Math.max(
        prevDevInt?.last_hook_at_ms ?? 0,
        ci.hookLastAtMs ?? 0,
      );
      const hookNeverFiredWithFreshUsage =
        Boolean(prevDevInt) &&
        ci.hookSeq === 0 &&
        latestBatchEventMs > 0 &&
        latestBatchEventMs > (prevDevInt!.updated_at_ms ?? 0);
      const sustainedSilentUsagePastHookGrace =
        Boolean(prevDevInt) &&
        pulse.eventsBatch.length > 0 &&
        ci.hookSeq <= prevDevInt!.last_hook_seq &&
        latestBatchEventMs > 0 &&
        (hookNeverFiredWithFreshUsage ||
          (effectiveLastHookAtMs > 0 &&
            latestBatchEventMs > effectiveLastHookAtMs + 15 * 60_000));
      const soleActiveOfficialDropSilentHooks =
        Boolean(prevDevInt) &&
        otherActiveAuthorizedCount === 0 &&
        unmonitoredAuthorizedCount === 0 &&
        hasUnattributedPoolDrop &&
        reconOutcome.maxOfficialDropThisPulsePpm >= 50_000 &&
        pulse.eventsBatch.length === 0 &&
        ci.hookSeq <= prevDevInt!.last_hook_seq;

      if (hookSeqRolledBack || soleActiveOfficialDropSilentHooks) {
        nextStagnantStreak += 1;
        if (nextStatus === "verified" || nextStatus === "unknown") {
          nextStatus = "hook_suspect";
        }
        if (prevDevInt?.integrity_status !== "hook_suspect") {
          integrityViolationsToRecord.push({
            kind: "hook_bypass_suspect",
            detailCode: hookSeqRolledBack
              ? "hook_seq_rollback"
              : "hook_seq_stagnant_on_drop",
          });
        }
      } else if (sustainedSilentUsagePastHookGrace) {
        nextStagnantStreak += 1;
        const requiredStreak = hookNeverFiredWithFreshUsage ? 2 : 3;
        if (nextStagnantStreak >= requiredStreak) {
          if (nextStatus === "verified" || nextStatus === "unknown") {
            nextStatus = "hook_suspect";
          }
          if (prevDevInt?.integrity_status !== "hook_suspect") {
            integrityViolationsToRecord.push({
              kind: "hook_bypass_suspect",
              detailCode: "events_without_hook_advance",
            });
          }
        }
      } else if (prevDevInt && ci.hookSeq > prevDevInt.last_hook_seq) {
        nextStagnantStreak = 0;
      }

      if (nextStatus === "verified" && (!normalizedManifest || ci.integrityUnavailable)) nextStatus = "unknown";
      sql.exec(
        `INSERT INTO device_integrity_state (
           device_id, account_blind_id, integrity_status, client_version,
           last_manifest_hash, last_hooks_config_hash, last_hook_seq,
           last_hook_at_ms, state_tamper_count, expected_attest_nonce,
           last_attest_issued_ms, prev_attest_nonce, prev_attest_issued_ms,
           stagnant_drop_streak, nonce_mismatch_streak, updated_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET
           account_blind_id = excluded.account_blind_id,
           integrity_status = excluded.integrity_status,
           client_version = excluded.client_version,
           last_manifest_hash = excluded.last_manifest_hash,
           last_hooks_config_hash = excluded.last_hooks_config_hash,
           last_hook_seq = CASE
             WHEN excluded.expected_attest_nonce IS device_integrity_state.expected_attest_nonce
             THEN MAX(device_integrity_state.last_hook_seq, excluded.last_hook_seq)
             ELSE excluded.last_hook_seq
           END,
           last_hook_at_ms = CASE
             WHEN excluded.expected_attest_nonce IS device_integrity_state.expected_attest_nonce
               AND device_integrity_state.last_hook_at_ms IS NOT NULL
               AND (excluded.last_hook_at_ms IS NULL OR device_integrity_state.last_hook_at_ms > excluded.last_hook_at_ms)
             THEN device_integrity_state.last_hook_at_ms
             ELSE excluded.last_hook_at_ms
           END,
           state_tamper_count = excluded.state_tamper_count,
           prev_attest_nonce = CASE
             WHEN excluded.expected_attest_nonce IS device_integrity_state.expected_attest_nonce
             THEN device_integrity_state.prev_attest_nonce
             ELSE device_integrity_state.expected_attest_nonce
           END,
           prev_attest_issued_ms = CASE
             WHEN excluded.expected_attest_nonce IS device_integrity_state.expected_attest_nonce
             THEN device_integrity_state.prev_attest_issued_ms
             ELSE device_integrity_state.last_attest_issued_ms
           END,
           expected_attest_nonce = excluded.expected_attest_nonce,
           last_attest_issued_ms = CASE
             WHEN excluded.expected_attest_nonce IS device_integrity_state.expected_attest_nonce
             THEN device_integrity_state.last_attest_issued_ms
             ELSE excluded.last_attest_issued_ms
           END,
           stagnant_drop_streak = excluded.stagnant_drop_streak,
           nonce_mismatch_streak = excluded.nonce_mismatch_streak,
           updated_at_ms = excluded.updated_at_ms`,
        envelope.deviceId,
        pulse.activeAccountBlindId,
        nextStatus,
        ci.clientVersion,
        normalizedManifest,
        normalizedHooksHash,
        ci.hookSeq,
        ci.hookLastAtMs ?? null,
        stateTamperCount,
        nextAttestNonce,
        nowMs,
        prevDevInt?.expected_attest_nonce ?? null,
        prevDevInt?.last_attest_issued_ms ?? 0,
        nextStagnantStreak,
        nextNonceMismatchStreak,
        nowMs,
      );

      const shouldPersistIntegrityToD1 =
        !prevDevInt ||
        prevDevInt.integrity_status !== nextStatus ||
        prevDevInt.client_version !== ci.clientVersion ||
        prevDevInt.last_manifest_hash !== normalizedManifest ||
        nextStatus !== "verified" ||
        Math.floor(nowMs / DEVICE_FLUSH_TOUCH_INTERVAL_MS) !==
          Math.floor(prevDevInt.updated_at_ms / DEVICE_FLUSH_TOUCH_INTERVAL_MS);

      if (shouldPersistIntegrityToD1) {
        await updateDeviceIntegrityTelemetry(this.env.DB, {
          familyId: envelope.familyId,
          deviceId: envelope.deviceId,
          integrityStatus: nextStatus,
          clientVersion: ci.clientVersion,
          lastManifestHash: normalizedManifest,
          lastHookSeq: preserveActiveNonce
            ? Math.max(prevDevInt?.last_hook_seq ?? 0, ci.hookSeq)
            : ci.hookSeq,
          lastIntegrityAtMs: nowMs,
        });
      }

      for (const v of integrityViolationsToRecord) {
        const alert = await recordPolicyViolationAlert(this.env.DB, {
          familyId: envelope.familyId,
          accountBlindId: pulse.activeAccountBlindId,
          actorRole: activeMember.role,
          violationKind: v.kind,
          bucketId: reconOutcome.unmonitoredAnalysis.worstBucketId,
          detailCode: v.detailCode,
          occurredAtMs: nowMs,
        });
        policySnap.recentViolations = [alert, ...policySnap.recentViolations].slice(0, 30);
        this.broadcastGenericFrame(
          {
            type: "VIOLATION_ALERT",
            serverTimeMs: nowMs,
            alert,
          },
          { kind: "all" },
        );
        this.triggerWebhookAsync({
          eventType: "integrity_alert",
          severity: v.webhookSeverity ?? "critical",
          familyId: envelope.familyId,
          violationKind: v.kind,
          actorRole: activeMember.role,
          detailCode: v.detailCode,
          occurredAtMs: nowMs,
        });
      }
      if (integrityViolationsToRecord.length > 0) {
        const refreshed = this.computeReconciliationStatuses(
          nowMs,
          policySnap,
          false,
        );
        reconOutcome = {
          ...reconOutcome,
          statuses: refreshed.statuses,
          unmonitoredAnalysis: refreshed.unmonitoredAnalysis,
        };
      }
    } else if (policySnap.expectedClientHashes.length > 0) {
      // P0-5 Fix: Reject omitted `clientIntegrity` whenever `expectedClientHashes` is configured!
      // Explicitly downgrades `integrity_status` to `'mismatch'` (never preserving prior `'verified'`).
      sql.exec(
        `INSERT INTO device_integrity_state (
           device_id, account_blind_id, integrity_status,
           expected_attest_nonce, last_attest_issued_ms, updated_at_ms
         ) VALUES (?, ?, 'mismatch', ?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET
           account_blind_id = excluded.account_blind_id,
           integrity_status = 'mismatch',
           prev_attest_nonce = device_integrity_state.expected_attest_nonce,
           prev_attest_issued_ms = device_integrity_state.last_attest_issued_ms,
           expected_attest_nonce = excluded.expected_attest_nonce,
           last_attest_issued_ms = excluded.last_attest_issued_ms,
           updated_at_ms = excluded.updated_at_ms`,
        envelope.deviceId,
        pulse.activeAccountBlindId,
        nextAttestNonce,
        nowMs,
        nowMs,
      );
      await updateDeviceIntegrityTelemetry(this.env.DB, {
        familyId: envelope.familyId,
        deviceId: envelope.deviceId,
        integrityStatus: "mismatch",
        clientVersion: prevDevInt?.client_version ?? null,
        lastManifestHash: null,
        lastHookSeq: prevDevInt?.last_hook_seq ?? 0,
        lastIntegrityAtMs: nowMs,
      });
      if (prevDevInt?.integrity_status !== "mismatch") {
        const alert = await recordPolicyViolationAlert(this.env.DB, {
          familyId: envelope.familyId,
          accountBlindId: pulse.activeAccountBlindId,
          actorRole: activeMember.role,
          violationKind: "integrity_mismatch",
          bucketId: reconOutcome.unmonitoredAnalysis.worstBucketId,
          detailCode: "client_integrity_omitted",
          occurredAtMs: nowMs,
        });
        policySnap.recentViolations = [alert, ...policySnap.recentViolations].slice(0, 30);
        this.broadcastGenericFrame(
          { type: "VIOLATION_ALERT", serverTimeMs: nowMs, alert },
          { kind: "all" },
        );
        this.triggerWebhookAsync({
          eventType: "integrity_alert",
          severity: "critical",
          familyId: envelope.familyId,
          violationKind: "integrity_mismatch",
          actorRole: activeMember.role,
          detailCode: "client_integrity_omitted",
          occurredAtMs: nowMs,
        });
      }
      await recordForensicsEvent(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: pulse.activeAccountBlindId,
        deviceId: envelope.deviceId,
        kind: "integrity.omitted",
        severity: "critical",
        detailCode: "client_integrity_omitted",
        occurredAtMs: nowMs,
      });
      const refreshed = this.computeReconciliationStatuses(nowMs, policySnap, false);
      reconOutcome = {
        ...reconOutcome,
        statuses: refreshed.statuses,
        unmonitoredAnalysis: refreshed.unmonitoredAnalysis,
      };
    } else {
      // No hash whitelist configured: issue challenge nonce & keep unknown state
      sql.exec(
        `INSERT INTO device_integrity_state (
           device_id, account_blind_id, integrity_status,
           expected_attest_nonce, last_attest_issued_ms, updated_at_ms
         ) VALUES (?, ?, 'unknown', ?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET
           account_blind_id = excluded.account_blind_id,
           prev_attest_nonce = device_integrity_state.expected_attest_nonce,
           prev_attest_issued_ms = device_integrity_state.last_attest_issued_ms,
           expected_attest_nonce = excluded.expected_attest_nonce,
           last_attest_issued_ms = excluded.last_attest_issued_ms`,
        envelope.deviceId,
        pulse.activeAccountBlindId,
        nextAttestNonce,
        nowMs,
        nowMs,
      );
    }

    // =========================================================================
    // v0.6.0 / v0.7.0 Zero-PII Server Forensics Signals
    // =========================================================================

    // F1: Monotonic MAX() bucket high-water marks & `bucket.rollback`
    for (const shrink of amendedShrinkObservations) {
      await recordForensicsEvent(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: shrink.accountBlindId,
        deviceId: envelope.deviceId,
        kind: "bucket.rollback",
        severity: "high",
        bucketId: shrink.bucketId,
        detailCode: shrink.detailCode,
        metricNum: Math.max(0, shrink.deltaMetric),
        occurredAtMs: nowMs,
      });
    }
    for (const tb of touchedWindowBuckets.values()) {
      const resetTol = quotaWindowHysteresisMs(tb.bucketId);
      const resetLo = tb.windowResetAtMs > 0 ? tb.windowResetAtMs - resetTol : 0;
      const resetHi = tb.windowResetAtMs > 0 ? tb.windowResetAtMs + resetTol : 0;
      const totalsRow = sql
        .exec<{ sum_tokens: number; sum_cost: number; cnt_steps: number }>(
          `SELECT COALESCE(SUM(total_tokens), 0) AS sum_tokens,
                  COALESCE(SUM(cost_micro_usd), 0) AS sum_cost,
                  COUNT(*) AS cnt_steps
           FROM ingested_events
           WHERE account_blind_id = ? AND bucket_id = ?
             AND window_reset_at_ms BETWEEN ? AND ?`,
          tb.accountBlindId,
          tb.bucketId,
          resetLo,
          resetHi,
        )
        .toArray()[0];
      const sumTokens = totalsRow?.sum_tokens ?? 0;
      const sumCost = totalsRow?.sum_cost ?? 0;
      const hw = await upsertBucketHighWaterMonotonic(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: tb.accountBlindId,
        bucketId: tb.bucketId,
        windowResetAtMs: tb.windowResetAtMs,
        totalTokens: sumTokens,
        costMicroUsd: sumCost,
        stepsCount: totalsRow?.cnt_steps ?? 0,
        nowMs,
      });
      if (hw.tokenRolledBack && hw.priorTokens > sumTokens) {
        const tokenDrop = hw.priorTokens - sumTokens;
        const isExplainedProvisionalReclass =
          tb.provisionalMigrationTokens > 0 &&
          tokenDrop <= tb.provisionalMigrationTokens;
        await recordForensicsEvent(this.env.DB, {
          familyId: envelope.familyId,
          accountBlindId: tb.accountBlindId,
          deviceId: envelope.deviceId,
          kind: "bucket.rollback",
          severity: isExplainedProvisionalReclass ? "info" : "high",
          bucketId: tb.bucketId,
          detailCode: isExplainedProvisionalReclass
            ? "provisional_bucket_reclassified"
            : "monotonic_floor_breach",
          metricNum: tokenDrop,
          occurredAtMs: nowMs,
        });
      } else if (hw.costRolledBack && hw.priorCost > sumCost) {
        await recordForensicsEvent(this.env.DB, {
          familyId: envelope.familyId,
          accountBlindId: tb.accountBlindId,
          deviceId: envelope.deviceId,
          kind: "bucket.rollback",
          severity: "high",
          bucketId: tb.bucketId,
          detailCode: "cost_floor_breach",
          metricNum: hw.priorCost - sumCost,
          occurredAtMs: nowMs,
        });
      }
      if (tb.accountBlindId === pulse.activeAccountBlindId && tb.liveDeltaCost > 0) {
        // Invalidate any peer solo samples taken within the overlapping 5-minute window
        await invalidateOverlappingSoloSamples(this.env.DB, {
          familyId: envelope.familyId,
          activeAccountBlindId: pulse.activeAccountBlindId,
          bucketId: tb.bucketId,
          nowMs,
        });
        // If this member is the SOLE active authorized member AND observed a clean official drop,
        // record a 30-day solo-active-window $/1% & tokens/1% calibration sample!
        const dropPct = reconOutcome.maxOfficialDropThisPulsePpm / 10_000;
        if (otherActiveAuthorizedCount === 0 && dropPct >= 3 && dropPct <= 80) {
          await recordSoloWindowSample(this.env.DB, {
            familyId: envelope.familyId,
            accountBlindId: pulse.activeAccountBlindId,
            bucketId: tb.bucketId,
            dropPct,
            deltaMicroUsd: tb.liveDeltaCost,
            deltaTokens: tb.liveDeltaTokens,
            nowMs,
          });
        }
      }
    }

    // F2: `payload.anomaly` (zeroing / scaling mod detection)
    const anomaly = detectPayloadAnomaly(pulse.eventsBatch);
    if (anomaly.flagged) {
      await recordForensicsEvent(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: pulse.activeAccountBlindId,
        deviceId: envelope.deviceId,
        kind: "payload.anomaly",
        severity: "high",
        bucketId: pulse.eventsBatch[0]?.bucketId ?? null,
        detailCode: anomaly.detailCode,
        metricNum: anomaly.avgTokens,
        occurredAtMs: nowMs,
      });
    }

    // F3: Anonymous `K_blind`-salted `session_watermarks` (`session.wipe` detection)
    if (pulse.sessionWatermarks && pulse.sessionWatermarks.length > 0) {
      const wipes = await checkAndUpdateSessionWatermarks(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: pulse.activeAccountBlindId,
        deviceId: envelope.deviceId,
        watermarks: pulse.sessionWatermarks,
        nowMs,
      });
      for (const w of wipes) {
        await recordForensicsEvent(this.env.DB, {
          familyId: envelope.familyId,
          accountBlindId: pulse.activeAccountBlindId,
          deviceId: envelope.deviceId,
          kind: "session.wipe",
          severity: classifySessionWipeSeverity(wipes, w),
          detailCode: `digest:${w.sessionDigest.slice(0, 12)}`,
          metricNum: Math.max(0, w.priorTokens - w.incomingTokens),
          occurredAtMs: nowMs,
        });
      }
    }

    // F4: Per-pool `lockedBuckets` + `lock.bypassed` (3-minute grace window)
    const lockBypassHits = detectLockBypass({
      lockedBuckets: prePulseLockedBuckets,
      lockSinceByBucketMs: prevLockSinceByBucket,
      events: pulse.eventsBatch,
      nowMs,
    });
    for (const hit of lockBypassHits) {
      await recordForensicsEvent(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: pulse.activeAccountBlindId,
        deviceId: envelope.deviceId,
        kind: "lock.bypassed",
        severity: "critical",
        bucketId: hit.bucketId,
        detailCode: `steps_${hit.steps}_tokens_${hit.totalTokens}`.slice(0, 64),
        metricNum: hit.costMicroUsd,
        occurredAtMs: nowMs,
      });
    }

    const lockedBuckets = computeMemberLockedBuckets(
      activeMember.accessPolicy,
      myBucketBudgets, nowMs,
    );
    const lockedSet = new Set(lockedBuckets);
    this.ctx.storage.transactionSync(() => {
      for (const bId of lockedBuckets) {
        sql.exec(
          `INSERT OR IGNORE INTO member_locked_buckets (
             account_blind_id, bucket_id, locked_since_ms
           ) VALUES (?, ?, ?)`,
          pulse.activeAccountBlindId,
          bId,
          nowMs,
        );
      }
      for (const prevBId of prevLockSinceByBucket.keys()) {
        if (!lockedSet.has(prevBId)) {
          sql.exec(
            `DELETE FROM member_locked_buckets
             WHERE account_blind_id = ? AND bucket_id = ?`,
            pulse.activeAccountBlindId,
            prevBId,
          );
        }
      }
    });

    // F5: 14-day multi-drop intersection suspect snapshot (Zero-PII member state vector)
    // Deduplicated per-window via DO KV floor so stuck cooldown pulses or zero-drop ticks never
    // flood the 30-row intersection window while genuine onset / >=2% new drops still record.
    if (
      reconOutcome.shouldBroadcastAlert &&
      reconOutcome.unmonitoredAnalysis.worstBucketId &&
      reconOutcome.unmonitoredAnalysis.unattributedGapPct >= 15
    ) {
      const worstBucketId = reconOutcome.unmonitoredAnalysis.worstBucketId;
      const worstStatus = reconOutcome.statuses.find(
        (s) => s.bucketId === worstBucketId,
      );
      const worstMeta = reconOutcome.bucketDropMetaById.get(worstBucketId);
      const freshDropPpm = worstMeta?.unexplainedDropPpm ?? 0;
      const snapDropPct =
        freshDropPpm > 0
          ? freshDropPpm / 10_000
          : (worstStatus?.ghostDropPct ?? 0);
      const curResetMs = worstMeta?.windowResetAtMs ?? 0;
      const curRemPpm =
        worstMeta?.latestOfficialRemPpm ??
        Math.round(Math.max(0, 100 - (worstStatus?.officialUsedPct ?? 0)) * 10_000);
      const dropFloorKey = `drop_snap_floor:${worstBucketId}`;
      const prevFloor = await this.ctx.storage.get<{
        resetMs: number;
        minRemPpm: number;
      }>(dropFloorKey);
      const sameFloorWindow = Boolean(
        prevFloor &&
          isSameQuotaWindow(prevFloor.resetMs, curResetMs, worstBucketId) &&
          !confirmedRefillBuckets.has(worstBucketId) &&
          curRemPpm <= prevFloor.minRemPpm + 150_000,
      );
      const floorMinRemPpm = sameFloorWindow ? prevFloor!.minRemPpm : 1_000_000;
      const isFreshOnsetDrop = Boolean(
        worstMeta?.stateTransition &&
          snapDropPct > 0 &&
          ((worstMeta.officialDropPpm > 0) || (worstStatus?.ghostDropPct ?? 0) >= 5),
      );
      const isFreshDropPastFloor = Boolean(
        freshDropPpm >= 20_000 && curRemPpm <= floorMinRemPpm - 20_000,
      );

      if (snapDropPct > 0 && (isFreshOnsetDrop || isFreshDropPastFloor)) {
        const recentActiveMap = new Map<string, number>();
        for (const r of sql
          .exec<{ account_blind_id: string; last_pulse_at_ms: number }>(
            `SELECT account_blind_id, MAX(last_pulse_at_ms) AS last_pulse_at_ms
             FROM (
               SELECT account_blind_id, last_pulse_at_ms FROM member_device_activity_live
               UNION ALL
               SELECT account_blind_id, last_pulse_at_ms FROM member_activity_live
             )
             GROUP BY account_blind_id`,
          )
          .toArray()) {
          recentActiveMap.set(r.account_blind_id, r.last_pulse_at_ms);
        }
        const reportedRecentSet = new Set<string>(
          sql
            .exec<{ account_blind_id: string }>(
              `SELECT DISTINCT account_blind_id FROM window_ledger_live
               WHERE bucket_id = ? AND used_cost_micro_usd > 0`,
              worstBucketId,
            )
            .toArray()
            .map((r) => r.account_blind_id),
        );
        const memberStates: Array<{
          accountBlindId: string;
          state: "reported" | "ghost" | "offline" | "restricted";
        }> = [];
        for (const m of policySnap.members.values()) {
          if (m.accessPolicy === "restricted") {
            memberStates.push({
              accountBlindId: m.accountBlindId,
              state: "restricted",
            });
          } else if (reportedRecentSet.has(m.accountBlindId)) {
            memberStates.push({
              accountBlindId: m.accountBlindId,
              state: "reported",
            });
          } else {
            const lastSeen = recentActiveMap.get(m.accountBlindId) ?? 0;
            const isOnline = lastSeen > 0 && nowMs - lastSeen <= 30 * 60_000;
            memberStates.push({
              accountBlindId: m.accountBlindId,
              state: isOnline ? "ghost" : "offline",
            });
          }
        }
        await recordDropSnapshot(this.env.DB, {
          familyId: envelope.familyId,
          bucketId: worstBucketId,
          dropPct: snapDropPct,
          remainingPct: Math.max(0, 100 - (worstStatus?.officialUsedPct ?? 0)),
          unattributedPct: reconOutcome.unmonitoredAnalysis.unattributedGapPct,
          memberStates,
          nowMs,
        });
        await this.ctx.storage.put(dropFloorKey, {
          resetMs: curResetMs,
          minRemPpm: Math.min(floorMinRemPpm, curRemPpm),
        });
      }
    }

    if (reconOutcome.shouldBroadcastAlert) {
      this.broadcastGenericFrame({
        type: "RECONCILIATION_ALERT",
        serverTimeMs: nowMs,
        reconciliation: reconOutcome.statuses,
        unmonitoredAnalysis: reconOutcome.unmonitoredAnalysis,
      });
    }
    for (const ev of reconOutcome.webhookEvents) {
      this.triggerWebhookAsync(ev);
    }

    // B-10: Enrich pendingGrants with accurate viewer `myVote`, `requesterAccountBlindId`,
    // `bucketOfficialRemainingPpm`, `rejectCount`, `requiredApprovals`, `expiresAtMs`, `quorumMode`
    const bucketRemMap = this.getLatestBucketOfficialRemainingMap();
    const activePendingGrants: PendingGrantSummary[] =
      activeMember.accessPolicy === "authorized"
        ? policySnap.pendingGrants
            .filter(
              (g) =>
                g.status === "pending" &&
                (g.expiresAtMs == null || g.expiresAtMs > nowMs),
            )
            .map((g) => ({
              ...g,
              requesterAccountBlindId: g.accountBlindId,
              myVote:
                policySnap.pendingGrantVotes
                  .get(g.grantId)
                  ?.get(pulse.activeAccountBlindId) ?? null,
              bucketOfficialRemainingPpm: bucketRemMap.get(g.bucketId) ?? null,
            }))
        : [];

    const activeSlotQueue =
      activeMember.accessPolicy === "authorized"
        ? this.listActiveSlotQueue(nowMs, pulse.activeAccountBlindId)
        : [];

    // B-44: Deliver dynamic price catalog when client version lags family version
    const shouldDeliverPriceCatalog =
      pulse.knownPriceCatalogVersion !== undefined &&
      pulse.knownPriceCatalogVersion < policySnap.priceCatalogVersion;

    // Preserve strictObject compatibility for legacy < 0.8.1 deployed plugins (and for deployed 0.8.1
    // plugins that don't send v0.8.2 capability fields once HUB_VERSION >= 0.8.2).
    const clientVer = pulse.clientIntegrity?.clientVersion ?? null;
    const clientIsPreV081 =
      clientVer !== null &&
      (() => {
        const cmp = compareSemver(clientVer, "0.8.1");
        return cmp !== null && cmp < 0;
      })();
    const hubIsV082Plus = (compareSemver(HUB_VERSION, "0.8.2") ?? -1) >= 0;
    const clientSupportsV082Fields =
      !clientIsPreV081 &&
      (!hubIsV082Plus ||
        clientVer === null ||
        (compareSemver(clientVer, "0.8.2") ?? -1) >= 0 ||
        pulse.syncCoverage !== undefined ||
        pulse.confirmedPolicyRevision !== undefined);

    const wireBucketBudgets: MyBucketBudgetView[] = clientIsPreV081
      ? myBucketBudgets.map(
          ({
            tailBurstMaxPpm: _tb,
            tailPoolFloorPpm: _tp,
            tailWindowMinutes: _tw,
            tailReleaseActive: _tr,
            effectiveCeilingPpm: _ec,
            allocationMode: _am,
            provisionalUsage: _pu,
            deferredPersonalLock: _dl,
            verificationState: _vs,
            verifiedThroughAtMs: _vt,
            pendingAllocatedPpm: _pa,
            pendingEffectiveAfterResetMs: _pe,
            limitStatus: _ls,
            ...legacyView
          }) => legacyView,
        )
      : !clientSupportsV082Fields
        ? myBucketBudgets.map(
            ({
              allocationMode: _am,
              provisionalUsage: _pu,
              deferredPersonalLock: _dl,
              verificationState: _vs,
              verifiedThroughAtMs: _vt,
              pendingAllocatedPpm: _pa,
              pendingEffectiveAfterResetMs: _pe,
              limitStatus: _ls,
              ...v081View
            }) => v081View,
          )
        : myBucketBudgets;

    const wireReconciliation: ReconciliationBucketStatus[] =
      clientSupportsV082Fields
        ? reconOutcome.statuses
        : reconOutcome.statuses.map(
            ({
              officialSampleAtMs: _os,
              lastUploadAtMs: _lu,
              verifiedThroughAtMs: _vt,
              coveredDeviceCount: _cd,
              expectedDeviceCount: _ed,
              verificationState: _vs,
              calibrationMode: _cm,
              ...legacyRecon
            }) => legacyRecon,
          );

    const pendingRefreshJob: PendingRefreshJobHint | null =
      clientSupportsV082Fields
        ? await getPendingRefreshJobForDevice(this.env.DB, {
            familyId: envelope.familyId,
            deviceId: envelope.deviceId,
            nowMs,
          })
        : null;

    return {
      status: 200,
      body: {
        serverTimeMs: nowMs,
        accountMatched: true,
        accessPolicy: activeMember.accessPolicy,
        policyRevision: policySnap.policyRevision,
        ack,
        ...(droppedRestricted.length > 0 ? { droppedRestricted } : {}),
        myBucketBudgets: wireBucketBudgets,
        peerActiveLeases,
        adminPublicKeySpkiB64: policySnap.adminPublicKeySpkiB64,
        reconciliation: wireReconciliation,
        pendingGrants: activePendingGrants,
        ...(shouldDeliverPriceCatalog
          ? {
              priceCatalogVersion: policySnap.priceCatalogVersion,
              priceCatalog: policySnap.wirePriceCatalog,
            }
          : {}),
        ...(activeSlotQueue.length > 0 ? { slotQueue: activeSlotQueue } : {}),
        nextAttestNonce,
        rosterRevision: policySnap.policyRevision,
        unmonitoredAnalysis: reconOutcome.unmonitoredAnalysis,
        recentViolations: policySnap.recentViolations,
        ...(lockedBuckets.length > 0 ? { lockedBuckets } : {}),
        ...(clientSupportsV082Fields && pendingRefreshJob
          ? { pendingRefreshJob }
          : {}),
        ...(clientSupportsV082Fields && poolVerif.summaries.length > 0
          ? { poolVerification: poolVerif.summaries }
          : {}),
      },
    };
  }

  /** Run before the normal per-member sample upsert, inside the pulse transaction. Returns true when a same-reset refill is confirmed. */
  private observePoolSample(
    bucket: string, reset: number, rem: number, sampled: number, now: number,
    policy: CachedFamilyPolicySnapshot, deviceId = "",
  ): boolean {
    if (reset <= now || sampled > now + 60_000 || now - sampled > SELF_BOOST_MAX_SAMPLE_AGE_MS) return false;
    const sql = this.ctx.storage.sql;
    const rows = sql.exec<LedgerUsage & Record<string, SqlStorageValue>>(
      "SELECT * FROM window_ledger_live WHERE bucket_id=?", bucket,
    ).toArray();
    if (!rows.length) return false;
    const previous = reconcileWindowUsage(rows, 0, bucket);
    if (previous.sampledAt >= sampled) return false;
    const latestSampleRow = rows
      .filter(
        (r) =>
          isSameQuotaWindow(r.window_reset_at_ms, previous.reset, bucket) &&
          r.official_rem_ppm !== null,
      )
      .sort(
        (a, b) =>
          b.official_sampled_at_ms - a.official_sampled_at_ms ||
          b.official_rem_ppm! - a.official_rem_ppm!,
      )[0];
    const previousDeviceId = String(latestSampleRow?.official_device_id ?? "");

    // Q44: only correct an earlier reset when the displaced 5h row was already
    // impossible at its original sample. Never roll back a plausible newer window.
    const displaced = rows.filter(r => isNewQuotaWindow(r.window_reset_at_ms, reset, bucket));
    if (displaced.length) {
      if (!bucket.endsWith("-5h")) return false;
      const sampledDisplaced = displaced.filter(r => r.official_sampled_at_ms > 0);
      const hasPlausibleSampled = sampledDisplaced.some(
        r => r.window_reset_at_ms <= r.official_sampled_at_ms + MAX_5H_SPAN_MS,
      );
      if (hasPlausibleSampled) return false;
      if (
        sampledDisplaced.length === 0 &&
        displaced.some(r => r.window_reset_at_ms <= (r.updated_at_ms || now) + MAX_5H_SPAN_MS)
      ) {
        return false;
      }
      const cutoff = this.refillCutoff(bucket, reset);
      for (const r of displaced) {
        const cost = this.sumWindowCost(bucket, reset, r.account_blind_id, cutoff);
        sql.exec(`UPDATE window_ledger_live SET window_reset_at_ms=?, used_cost_micro_usd=?,
          used_estimated_ppm=?, official_rem_ppm=NULL, official_sampled_at_ms=0, official_device_id='', updated_at_ms=?
          WHERE bucket_id=? AND account_blind_id=?`,
          reset, cost, this.estimatePpm(cost, bucket, policy), now, bucket, r.account_blind_id);
      }
      this.clearPoolObservations(bucket);
      return false;
    }
    if (!isSameQuotaWindow(previous.reset, reset, bucket) || previous.remaining === null) return false;

    // Q43: require a fresh later minute sustaining the jump. Supports idle gaps > 10m,
    // immediate post-refill consumption (>2% drop from 100%), transient spike rejection
    // (without poisoning calibration watermarks), and brief peer-cache skew.
    const tol = quotaWindowHysteresisMs(bucket);
    const state = sql.exec<{
      candidate_ms: number;
      cutoff_ms: number;
      pre_rem_ppm: number;
      first_high_ms: number;
      pre_device_id: string;
    }>(
      `SELECT candidate_ms, cutoff_ms, COALESCE(pre_rem_ppm, -1) AS pre_rem_ppm,
              COALESCE(first_high_ms, 0) AS first_high_ms,
              COALESCE(pre_device_id, '') AS pre_device_id
       FROM pool_refills WHERE bucket_id=? AND ABS(reset_ms-?)<=?`,
      bucket, reset, tol,
    ).toArray()[0];
    const candidate = state?.candidate_ms ?? 0;
    const preRem = state?.pre_rem_ppm ?? -1;
    const firstHigh = state?.first_high_ms ?? 0;
    const preDeviceId = state?.pre_device_id ?? "";
    if (candidate) {
      if (Math.floor(sampled / 60_000) <= Math.floor(candidate / 60_000)) return false;
      // For small (<15%) ceiling refills back to 100%, require strict sustained ceiling
      // (`rem >= 995_000`) AND same-device confirmation or >= REFILL_PEER_SKEW_MS (5m)
      // sustained duration so a waking/idle peer's stale LS cache never wipes active spend.
      const isSmallTopUpCandidate =
        preRem >= 0 && 1_000_000 - preRem < 150_000;
      const sustainedHigh = isSmallTopUpCandidate
        ? rem >= 995_000 && rem > preRem
        : rem >= 980_000 ||
          (rem >= 900_000 && preRem >= 0 && rem - preRem >= 100_000);
      if (sustainedHigh) {
        if (
          isSmallTopUpCandidate &&
          preDeviceId &&
          deviceId &&
          deviceId !== preDeviceId &&
          sampled - candidate < REFILL_PEER_SKEW_MS
        ) {
          return false;
        }
        // Retain events from the first full minute (preserving across brief peer cache skew).
        const anchor =
          firstHigh > 0 && candidate - firstHigh <= REFILL_PEER_SKEW_MS
            ? firstHigh
            : candidate;
        const cutoff = Math.floor(anchor / 60_000) * 60_000;
        sql.exec(
          "UPDATE pool_refills SET cutoff_ms=?, candidate_ms=0, pre_rem_ppm=-1, first_high_ms=0, pre_device_id='' WHERE bucket_id=?",
          cutoff, bucket,
        );
        for (const r of rows) {
          if (!isSameQuotaWindow(r.window_reset_at_ms, reset, bucket)) continue;
          const cost = this.sumWindowCost(bucket, reset, r.account_blind_id, cutoff);
          sql.exec(`UPDATE window_ledger_live SET used_cost_micro_usd=?, used_estimated_ppm=?, updated_at_ms=?
            WHERE bucket_id=? AND account_blind_id=?`,
            cost, this.estimatePpm(cost, bucket, policy), now, bucket, r.account_blind_id);
        }
        this.clearPoolObservations(bucket);
        return true;
      }
      // Dropped back low: cancel candidate, clear any spike-tainted watermark, and keep
      // first_high_ms briefly in case a peer's stale cache caused a single interleaved dip.
      const keepFirstHigh =
        firstHigh > 0 && sampled - firstHigh <= REFILL_PEER_SKEW_MS ? firstHigh : 0;
      sql.exec(
        "INSERT OR REPLACE INTO pool_refills(bucket_id,reset_ms,cutoff_ms,candidate_ms,pre_rem_ppm,first_high_ms,pre_device_id) VALUES(?,?,?,0,-1,?,'')",
        bucket, reset, state?.cutoff_ms ?? 0, keepFirstHigh,
      );
      sql.exec("DELETE FROM pool_coverage_watermarks WHERE bucket_id=?", bucket);
      return false;
    }
    const isLargeRefill = rem >= 980_000 && rem - previous.remaining >= 150_000;
    const isSmallCeilingRefill =
      rem >= 999_000 &&
      previous.remaining > 850_000 &&
      rem - previous.remaining >= 20_000;
    if (isLargeRefill || isSmallCeilingRefill) {
      const nextFirstHigh =
        firstHigh > 0 && sampled - firstHigh <= REFILL_PEER_SKEW_MS ? firstHigh : sampled;
      sql.exec(
        "INSERT OR REPLACE INTO pool_refills(bucket_id,reset_ms,cutoff_ms,candidate_ms,pre_rem_ppm,first_high_ms,pre_device_id) VALUES(?,?,?,?,?,?,?)",
        bucket, reset, state?.cutoff_ms ?? 0, sampled, previous.remaining, nextFirstHigh, previousDeviceId,
      );
    }
    return false;
  }

  private clearPoolObservations(bucket: string): void {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM window_member_positions WHERE bucket_id=?", bucket);
    sql.exec("DELETE FROM pool_coverage_watermarks WHERE bucket_id=?", bucket);
    sql.exec("DELETE FROM pool_reconciliation_state WHERE bucket_id=?", bucket);
  }

  private refillCutoff(bucket: string, reset: number): number {
    return this.ctx.storage.sql.exec<{cutoff_ms:number}>(
      "SELECT cutoff_ms FROM pool_refills WHERE bucket_id=? AND ABS(reset_ms-?)<=?",
      bucket, reset, quotaWindowHysteresisMs(bucket),
    ).toArray()[0]?.cutoff_ms ?? 0;
  }

  private sumWindowCost(bucket: string, reset: number, account: string, cutoff: number): number {
    const tol = quotaWindowHysteresisMs(bucket);
    return this.ctx.storage.sql.exec<{cost:number}>(
      `SELECT COALESCE(SUM(cost_micro_usd),0) AS cost FROM ingested_events
       WHERE bucket_id=? AND window_reset_at_ms BETWEEN ? AND ?
         AND account_blind_id=? AND occurred_minute_ms>=?`,
      bucket, reset - tol, reset + tol,
      account, cutoff,
    ).toArray()[0]?.cost ?? 0;
  }

  private applyLiveWindowDeltaSync(
    accountBlindId: string,
    bucketId: string,
    windowResetAtMs: number,
    deltaCostMicroUsd: number,
    occurredMinuteMs: number,
    nowMs: number,
    policySnap: CachedFamilyPolicySnapshot,
  ): void {
    const sql = this.ctx.storage.sql;
    const normResetMs = normalizeWindowResetAtMs(windowResetAtMs);
    if (impossibleWeeklyReset(bucketId, normResetMs, Math.min(occurredMinuteMs, nowMs))) return;
    const exceeds5hSpan = bucketId.endsWith("-5h") && normResetMs > nowMs + MAX_5H_SPAN_MS;
    if (exceeds5hSpan && deltaCostMicroUsd > 0) return;
    if (occurredMinuteMs < this.refillCutoff(bucketId, normResetMs)) return;
    const live = sql
      .exec<{
        window_reset_at_ms: number;
        used_cost_micro_usd: number;
      }>(
        `SELECT window_reset_at_ms, used_cost_micro_usd
         FROM window_ledger_live
         WHERE account_blind_id = ? AND bucket_id = ?`,
        accountBlindId,
        bucketId,
      )
      .toArray()[0];

    if (!live) {
      if (exceeds5hSpan) return;
      const clampedCost = Math.max(0, deltaCostMicroUsd);
      const estPpm = this.estimatePpm(clampedCost, bucketId, policySnap);
      sql.exec(
        `INSERT INTO window_ledger_live (
           account_blind_id, bucket_id, window_reset_at_ms,
           used_cost_micro_usd, used_estimated_ppm, official_rem_ppm,
           official_sampled_at_ms, updated_at_ms
         ) VALUES (?, ?, ?, ?, ?, NULL, 0, ?)`,
        accountBlindId,
        bucketId,
        normResetMs,
        clampedCost,
        estPpm,
        nowMs,
      );
      return;
    }

    if (isNewQuotaWindow(normResetMs, live.window_reset_at_ms, bucketId)) {
      if (exceeds5hSpan) return;
      const clampedCost = Math.max(0, deltaCostMicroUsd);
      const estPpm = this.estimatePpm(clampedCost, bucketId, policySnap);
      sql.exec(
        `UPDATE window_ledger_live
         SET window_reset_at_ms = ?,
             used_cost_micro_usd = ?,
             used_estimated_ppm = ?,
             official_rem_ppm = NULL,
             official_sampled_at_ms = 0,
             official_device_id = '',
             updated_at_ms = ?
         WHERE account_blind_id = ? AND bucket_id = ?`,
        normResetMs,
        clampedCost,
        estPpm,
        nowMs,
        accountBlindId,
        bucketId,
      );
      return;
    }

    if (isSameQuotaWindow(normResetMs, live.window_reset_at_ms, bucketId)) {
      const updatedCost = Math.max(
        0,
        live.used_cost_micro_usd + deltaCostMicroUsd,
      );
      const estPpm = this.estimatePpm(updatedCost, bucketId, policySnap);
      sql.exec(
        `UPDATE window_ledger_live
         SET used_cost_micro_usd = ?,
             used_estimated_ppm = ?,
             updated_at_ms = ?
         WHERE account_blind_id = ? AND bucket_id = ?`,
        updatedCost,
        estPpm,
        nowMs,
        accountBlindId,
        bucketId,
      );
    }
  }

  private computeMyBucketBudgets(
    accountBlindId: string,
    accessPolicy: "authorized" | "restricted",
    policySnap: CachedFamilyPolicySnapshot,
    ledger?: Array<LedgerUsage & {bucket_id: string}>,
    pulse?: {
      seedPositions?: boolean;
      nowMs: number;
      prevLockSinceByBucket: ReadonlyMap<string, number>;
      poolVerifByBucket?: ReadonlyMap<string, PoolVerificationSummary>;
      unverifiedAccountsByBucket?: ReadonlyMap<string, ReadonlySet<string>>;
    },
  ): MyBucketBudgetView[] {
    const sql = this.ctx.storage.sql;
    const allLiveRows = ledger ?? sql
      .exec<{
        account_blind_id: string;
        bucket_id: string;
        window_reset_at_ms: number;
        used_cost_micro_usd: number;
        used_estimated_ppm: number;
        official_rem_ppm: number | null;
        official_sampled_at_ms: number;
        updated_at_ms: number;
      }>(
        `SELECT account_blind_id, bucket_id, window_reset_at_ms, used_cost_micro_usd,
                used_estimated_ppm, official_rem_ppm, official_sampled_at_ms, updated_at_ms
         FROM window_ledger_live`,
      )
      .toArray();

    const bucketIds = new Set<string>();
    for (const r of allLiveRows) {
      if (!r.bucket_id.toLowerCase().includes("flow")) {
        bucketIds.add(r.bucket_id);
      }
    }
    for (const key of policySnap.policies.keys()) {
      const [memberId, bId] = key.split("|");
      if (
        memberId === accountBlindId &&
        bId &&
        !bId.toLowerCase().includes("flow")
      ) {
        bucketIds.add(bId);
      }
    }

    const effectiveNowMs = pulse?.nowMs ?? getNowMs(this.env);
    const activeAuthorizedIds = Array.from(policySnap.members.values())
      .filter((m) => m.status === "active" && m.accessPolicy === "authorized")
      .map((m) => m.accountBlindId);
    const out: MyBucketBudgetView[] = [];
    for (const bucketId of Array.from(bucketIds).sort()) {
      const bucketRows = allLiveRows
        .filter((r) => r.bucket_id === bucketId)
        .map((r) => ({
          ...r,
          used_estimated_ppm: this.resolveLiveRowEstimatedPpm(r, policySnap),
        }));
      const windowProbe = reconcileWindowUsage(bucketRows, 0, bucketId);
      const unattributedBaselinePpm = this.getStoredUnattributedBaselinePpm(
        bucketId,
        windowProbe.reset,
      );
      const {
        reset: currentWindowResetAtMs,
        remaining: poolOfficialRemainingPpm,
        used,
        sampledAt,
      } = this.memberUsage(bucketRows, unattributedBaselinePpm, bucketId, policySnap,
        pulse?.seedPositions ? "seed" : "read");
      const myUsedPpm = used.get(accountBlindId) ?? 0;
      const pv = pulse?.poolVerifByBucket?.get(bucketId);

      if (accessPolicy === "restricted") {
        out.push({
          bucketId,
          windowResetAtMs: currentWindowResetAtMs,
          allocatedPpm: 0,
          allocationMode: "excluded",
          burstMaxPpm: 0,
          elasticFreezeFloorPpm: 1_000_000,
          tailBurstMaxPpm: 0,
          tailPoolFloorPpm: DEFAULT_TAIL_POOL_FLOOR_PPM,
          tailWindowMinutes: defaultTailWindowMinutes(bucketId),
          tailReleaseActive: false,
          effectiveCeilingPpm: 0,
          approvedExtraPpm: 0,
          myUsedPpm,
          poolOfficialRemainingPpm,
          elasticFrozen: true,
          hardBlockEnabled: true,
          provisionalUsage: false,
          deferredPersonalLock: false,
          ...(pv
            ? {
                verificationState: pv.state,
                verifiedThroughAtMs: pv.verifiedThroughAtMs,
              }
            : {}),
          limitStatus: "restricted",
        });
        continue;
      }

      const configuredByAcct = new Map<
        string,
        { allocatedPpm: number; allocationMode?: SeatAllocationMode }
      >();
      for (const acctId of activeAuthorizedIds) {
        const p = policySnap.policies.get(`${acctId}|${bucketId}`);
        if (p) {
          configuredByAcct.set(acctId, {
            allocatedPpm: p.allocatedPpm,
            allocationMode: p.allocationMode,
          });
        }
      }

      const rawConfigured = policySnap.policies.get(
        `${accountBlindId}|${bucketId}`,
      );
      const shouldAutoRebalanceUnconfiguredPool =
        activeAuthorizedIds.length > 4 &&
        configuredByAcct.size < activeAuthorizedIds.length &&
        (!rawConfigured || rawConfigured.allocationMode === "auto");
      const defaultAllocPpm =
        rawConfigured && !shouldAutoRebalanceUnconfiguredPool
          ? rawConfigured.allocatedPpm
          : resolveDefaultUnconfiguredAllocatedPpm({
              bucketId,
              accountBlindId,
              activeAuthorizedBlindIds: activeAuthorizedIds,
              configuredPolicies: configuredByAcct,
            });

      // Section 3: Promote `next_window` staged policy automatically once the bucket rolls over!
      let activeAllocatedPpm = defaultAllocPpm;
      let activeBurstMaxPpm = rawConfigured
        ? rawConfigured.burstMaxPpm
        : Math.max(defaultAllocPpm, DEFAULT_burstMaxPpm);
      let activeAllocationMode: SeatAllocationMode = rawConfigured
        ? rawConfigured.allocationMode
        : inferSeatAllocationMode(defaultAllocPpm);
      let pendingAllocatedPpm = rawConfigured?.pendingAllocatedPpm ?? null;
      let pendingEffectiveAfterResetMs =
        rawConfigured?.pendingEffectiveAfterResetMs ?? null;

      if (
        rawConfigured &&
        rawConfigured.pendingAllocatedPpm !== null &&
        rawConfigured.pendingEffectiveAfterResetMs !== null &&
        currentWindowResetAtMs > 0 &&
        isNewQuotaWindow(
          currentWindowResetAtMs,
          rawConfigured.pendingEffectiveAfterResetMs,
          bucketId,
        )
      ) {
        activeAllocatedPpm = rawConfigured.pendingAllocatedPpm;
        activeBurstMaxPpm =
          rawConfigured.pendingBurstMaxPpm !== null
            ? Math.max(activeAllocatedPpm, rawConfigured.pendingBurstMaxPpm)
            : Math.max(activeAllocatedPpm, rawConfigured.burstMaxPpm);
        activeAllocationMode =
          rawConfigured.pendingAllocationMode ??
          inferSeatAllocationMode(activeAllocatedPpm);
        pendingAllocatedPpm = null;
        pendingEffectiveAfterResetMs = null;
      }

      const configuredPolicy = {
        allocatedPpm: activeAllocatedPpm,
        allocationMode: activeAllocationMode,
        burstMaxPpm: activeBurstMaxPpm,
        elasticFreezeFloorPpm:
          rawConfigured?.elasticFreezeFloorPpm ?? DEFAULT_elasticFreezeFloorPpm,
        tailBurstMaxPpm:
          rawConfigured?.tailBurstMaxPpm ??
          Math.max(activeBurstMaxPpm, DEFAULT_TAIL_BURST_MAX_PPM),
        tailPoolFloorPpm:
          rawConfigured?.tailPoolFloorPpm ?? DEFAULT_TAIL_POOL_FLOOR_PPM,
        tailWindowMinutes:
          rawConfigured?.tailWindowMinutes ?? defaultTailWindowMinutes(bucketId),
        hardBlockEnabled: rawConfigured?.hardBlockEnabled ?? true,
      };

      let approvedExtraPpm = 0;
      for (const g of policySnap.approvedGrants) {
        if (
          g.accountBlindId === accountBlindId &&
          g.bucketId === bucketId &&
          currentWindowResetAtMs > 0 &&
          isSameQuotaWindow(g.windowResetAtMs, currentWindowResetAtMs, bucketId)
        ) {
          approvedExtraPpm += g.extraPpm;
        }
      }
      approvedExtraPpm = Math.min(1_000_000, approvedExtraPpm);

      const dynBase = computeDynamicBucketBurstPpm({
        bucketId,
        allocatedPpm: configuredPolicy.allocatedPpm,
        burstMaxPpm: configuredPolicy.burstMaxPpm,
        elasticFreezeFloorPpm: configuredPolicy.elasticFreezeFloorPpm,
        tailBurstMaxPpm: configuredPolicy.tailBurstMaxPpm,
        tailPoolFloorPpm: configuredPolicy.tailPoolFloorPpm,
        tailWindowMinutes: configuredPolicy.tailWindowMinutes,
        poolOfficialRemainingPpm,
        windowResetAtMs: currentWindowResetAtMs,
        nowMs: effectiveNowMs,
        approvedExtraPpm,
        accessPolicy,
      });

      if (bucketId.endsWith("-5h") && configuredPolicy.allocatedPpm > 0) {
        const boost = sql
          .exec<{ window_reset_at_ms: number }>(
            `SELECT window_reset_at_ms FROM member_self_boost WHERE account_blind_id=? AND bucket_id=?`,
            accountBlindId,
            bucketId,
          )
          .toArray()[0];
        if (
          boost &&
          isSameQuotaWindow(boost.window_reset_at_ms, currentWindowResetAtMs, bucketId)
        ) {
          const baseBeforeExtra = dynBase.elasticFrozen
            ? dynBase.allocatedPpm
            : dynBase.burstMaxPpm;
          approvedExtraPpm = Math.max(
            approvedExtraPpm,
            Math.max(0, 500_000 - baseBeforeExtra),
          );
        }
      }

      const activeBaseCeiling = dynBase.elasticFrozen
        ? dynBase.allocatedPpm
        : dynBase.burstMaxPpm;
      const effectiveCeilingPpm = Math.min(
        1_000_000,
        activeBaseCeiling + approvedExtraPpm,
      );

      // Section 4: Unverified-peer deferred provisional personal lock!
      // Trigger ONLY when another peer in THIS pool has pending sync coverage, AND
      // NEVER relax: (a) already-confirmed personal lock, (b) official pool <= 1% / 0%,
      // (c) 0%-excluded seats, (d) restricted access!
      const unverifiedSet = pulse?.unverifiedAccountsByBucket?.get(bucketId);
      const hasUnverifiedOtherPeer = Boolean(
        pv?.state === "pending_peer_sync" &&
          unverifiedSet &&
          Array.from(unverifiedSet).some((id) => id !== accountBlindId),
      );
      const prevLockSince = pulse?.prevLockSinceByBucket.get(bucketId);
      const windowDurationMs = bucketId.endsWith("-5h")
        ? 5 * 3_600_000
        : 7 * 86_400_000;
      const alreadyConfirmedLockedInWindow = Boolean(
        prevLockSince != null &&
          currentWindowResetAtMs > 0 &&
          prevLockSince >= currentWindowResetAtMs - windowDurationMs - 150_000 &&
          prevLockSince < currentWindowResetAtMs,
      );
      const officialPoolHardFloor =
        poolOfficialRemainingPpm !== null && poolOfficialRemainingPpm <= 10_000;
      const provisionalUsage = hasUnverifiedOtherPeer;
      const deferredPersonalLock = Boolean(
        hasUnverifiedOtherPeer &&
          configuredPolicy.allocatedPpm > 0 &&
          !alreadyConfirmedLockedInWindow &&
          !officialPoolHardFloor &&
          myUsedPpm >= effectiveCeilingPpm,
      );

      const limitStatus = classifyHubBucketLimitStatus({
        accessPolicy,
        myUsedPpm,
        effectiveCeilingPpm,
        elasticFrozen: dynBase.elasticFrozen,
        poolOfficialRemainingPpm,
        deferredPersonalLock,
      });

      out.push({
        bucketId,
        windowResetAtMs: currentWindowResetAtMs,
        allocatedPpm: dynBase.allocatedPpm,
        allocationMode: configuredPolicy.allocationMode,
        burstMaxPpm: dynBase.burstMaxPpm,
        elasticFreezeFloorPpm: dynBase.elasticFreezeFloorPpm,
        tailBurstMaxPpm: dynBase.tailBurstMaxPpm,
        tailPoolFloorPpm: dynBase.tailPoolFloorPpm,
        tailWindowMinutes: dynBase.tailWindowMinutes,
        tailReleaseActive: dynBase.tailReleaseActive,
        effectiveCeilingPpm,
        approvedExtraPpm,
        myUsedPpm,
        poolOfficialRemainingPpm,
        elasticFrozen: dynBase.elasticFrozen,
        hardBlockEnabled:
          configuredPolicy.hardBlockEnabled &&
          (!pulse ||
            (configuredPolicy.allocatedPpm === 0 && approvedExtraPpm === 0) ||
            canEnforceMemberEstimate(
              bucketId,
              currentWindowResetAtMs,
              sampledAt,
              pulse.nowMs,
              pulse.prevLockSinceByBucket.get(bucketId),
            )),
        provisionalUsage,
        deferredPersonalLock,
        ...(pv
          ? {
              verificationState: pv.state,
              verifiedThroughAtMs: pv.verifiedThroughAtMs,
            }
          : {}),
        ...(pendingAllocatedPpm !== null
          ? {
              pendingAllocatedPpm,
              pendingEffectiveAfterResetMs,
            }
          : {}),
        limitStatus,
      });
    }

    return out;
  }

  /**
   * Complete atomic cryptographic device erasure inside `FamilyHubDO` SQLite + WebSocket teardown (`B-19`).
   */
  public async eraseDevice(
    deviceId: string,
    nonce?: string,
    nowMs = getNowMs(this.env),
  ): Promise<
    | {
        ok: true;
        erasedLeases: number;
        erasedPendingEvents: number;
        erasedIngestedEvents: number;
      }
    | {
        ok: false;
        status: 409;
        errorCode: "replay_detected";
      }
  > {
    this.ensureSchema();
    if (nonce) {
      const fresh = this.checkAndRecordNonceSync(deviceId, nonce, nowMs);
      if (!fresh) {
        return { ok: false, status: 409, errorCode: "replay_detected" };
      }
    }

    const familyId = await this.resolveFamilyId();
    const policySnap = familyId
      ? await this.loadPolicySnapshot(familyId, false).catch(() => null)
      : null;

    const sql = this.ctx.storage.sql;
    let erasedLeases = 0;
    let erasedPendingEvents = 0;
    let erasedIngestedEvents = 0;

    this.ctx.storage.transactionSync(() => {
      erasedLeases =
        sql
          .exec<{ cnt: number }>(
            `SELECT COUNT(*) AS cnt FROM active_leases WHERE device_id = ?`,
            deviceId,
          )
          .toArray()[0]?.cnt ?? 0;
      erasedPendingEvents =
        sql
          .exec<{ cnt: number }>(
            `SELECT COUNT(*) AS cnt FROM pending_d1_flush WHERE device_id = ?`,
            deviceId,
          )
          .toArray()[0]?.cnt ?? 0;

      // Subtract device's active-window cost from `window_ledger_live` before deleting `ingested_events`
      const ingestedRows = sql
        .exec<{
          account_blind_id: string;
          bucket_id: string;
          window_reset_at_ms: number;
          cost_micro_usd: number;
          occurred_minute_ms: number;
        }>(
          `SELECT account_blind_id, bucket_id, window_reset_at_ms, cost_micro_usd, occurred_minute_ms
           FROM ingested_events
           WHERE device_id = ?`,
          deviceId,
        )
        .toArray();
      erasedIngestedEvents = ingestedRows.length;

      if (policySnap) {
        const touchedErasedBuckets = new Set<string>();
        for (const row of ingestedRows) {
          touchedErasedBuckets.add(row.bucket_id);
          this.applyLiveWindowDeltaSync(
            row.account_blind_id,
            row.bucket_id,
            row.window_reset_at_ms,
            -row.cost_micro_usd,
            row.occurred_minute_ms,
            nowMs,
            policySnap,
          );
        }
        for (const bucketId of touchedErasedBuckets) {
          sql.exec(`DELETE FROM pool_coverage_watermarks WHERE bucket_id = ?`, bucketId);
          const rows = sql.exec<{ [K in keyof LedgerUsage]: LedgerUsage[K] } & { bucket_id: string }>(
            `SELECT * FROM window_ledger_live WHERE bucket_id=?`, bucketId,
          ).toArray().map(r => ({ ...r, used_estimated_ppm: this.resolveLiveRowEstimatedPpm(r, policySnap) }));
          const reset = reconcileWindowUsage(rows, 0, bucketId).reset;
          if (reset) this.memberUsage(rows, this.getStoredUnattributedBaselinePpm(bucketId, reset),
            bucketId, policySnap, "settle");
        }
      }

      sql.exec(`DELETE FROM active_leases WHERE device_id = ?`, deviceId);
      sql.exec(`DELETE FROM pending_d1_flush WHERE device_id = ?`, deviceId);
      sql.exec(`DELETE FROM superseded_payloads WHERE device_id=?`, deviceId);
      sql.exec(`DELETE FROM ingested_events WHERE device_id = ?`, deviceId);
      sql.exec(
        `DELETE FROM member_device_activity_live WHERE device_id = ?`,
        deviceId,
      );
      sql.exec(
        `DELETE FROM member_activity_live WHERE device_id = ?`,
        deviceId,
      );
      sql.exec(
        `DELETE FROM calibration_samples_buffer WHERE device_id = ?`,
        deviceId,
      );
      sql.exec(`DELETE FROM slot_queue WHERE device_id = ?`, deviceId);
      sql.exec(
        `DELETE FROM device_integrity_state WHERE device_id = ?`,
        deviceId,
      );
    });

    this.expireAndPromoteSlotQueueSync(nowMs);
    await this.ctx.storage.delete(`dev_touch:${deviceId}`);

    for (const ws of this.ctx.getWebSockets(`device:${deviceId}`)) {
      try {
        ws.close(1000, "device_erased");
      } catch {
        // Ignore already-closed socket
      }
    }

    if (erasedLeases > 0) {
      this.broadcastLeaseUpdated(nowMs);
    }

    return {
      ok: true,
      erasedLeases,
      erasedPendingEvents,
      erasedIngestedEvents,
    };
  }

  /**
   * 5-minute atomic per-chunk D1 flush, slot queue expiry, and low-frequency D1 TTL pruning (`alarm()`).
   * Registers a follow-up alarm ONLY when pending work or active leases/slots remain.
   */
  private flushInFlight?: Promise<void>;
  public alarm(): Promise<void> {
    return this.flushInFlight ??= this.flushOnce().finally(() => { this.flushInFlight = undefined; });
  }

  private async flushOnce(): Promise<void> {
    this.ensureSchema();
    const nowMs = getNowMs(this.env);
    const sql = this.ctx.storage.sql;

    // 1. Purge expired active_leases, seen_nonces, and >90d ingested_events
    let expiredLeasesRemoved = false;
    this.ctx.storage.transactionSync(() => {
      const hasExpiredLeases =
        sql
          .exec(`SELECT 1 FROM active_leases WHERE expires_at_ms <= ? LIMIT 1`, nowMs)
          .toArray().length > 0;
      if (hasExpiredLeases) {
        sql.exec(`DELETE FROM active_leases WHERE expires_at_ms <= ?`, nowMs);
        expiredLeasesRemoved = true;
      }
      sql.exec(`DELETE FROM seen_nonces WHERE expires_at_ms <= ?`, nowMs);
      sql.exec(`DELETE FROM superseded_payloads WHERE superseded_at_ms<=?`, nowMs-INGESTED_RETENTION_MS);
      sql.exec(
        `DELETE FROM ingested_events WHERE ingested_at_ms <= ?`,
        nowMs - INGESTED_RETENTION_MS,
      );
    });
    this.lastNonceCleanupAtMs = nowMs;

    if (expiredLeasesRemoved) {
      this.broadcastLeaseUpdated(nowMs);
    }

    // 2. Expire stale slot queue reservations & promote waiting members (`B-35`)
    const familyId = await this.resolveFamilyId();
    const slotExpiry = this.expireAndPromoteSlotQueueSync(nowMs);
    if (slotExpiry.changed) {
      this.broadcastGenericFrame(
        {
          type: "SLOT_QUEUE_UPDATED",
          serverTimeMs: nowMs,
          slotQueue: this.listActiveSlotQueue(nowMs, null),
        },
        { kind: "authorized_or_admin" },
      );
      if (familyId) {
        for (const p of slotExpiry.promotedBuckets) {
          this.triggerWebhookAsync({
            eventType: "slot_queue_ready",
            severity: "info",
            familyId,
            bucketId: p.bucketId,
            queueDepth: p.queueDepth,
            occurredAtMs: nowMs,
          });
        }
      }
    }

    // 3. Atomic per-chunk D1 flush (`B-26`): delete each chunk from `pending_d1_flush`
    //    IMMEDIATELY after its self-contained `DB.batch()` commits so partial failures
    //    NEVER replay relative rollup increments!
    let hitEventLimit = false;
    if (familyId) {
      const pendingRows = sql
        .exec<{
          device_id: string;
          event_id: string;
          account_blind_id: string;
          bucket_id: string;
          day_key: string;
          occurred_minute_ms: number;
          window_reset_at_ms: number;
          latest_total_tokens: number;
          latest_cost_micro_usd: number;
          latest_pricing_status: "priced" | "provisional_priced";
          e2ee_detail_blob: string | null;
          payload_hash: string;
          delta_steps_count: number;
          delta_total_tokens: number;
          delta_cost_micro_usd: number;
          delta_provisional: number;
        }>(`SELECT * FROM pending_d1_flush ORDER BY rowid LIMIT ${FLUSH_EVENTS_PER_ALARM}`)
        .toArray();
      hitEventLimit = pendingRows.length === FLUSH_EVENTS_PER_ALARM;

      const pendingBreakdowns = sql
        .exec<{
          rollup_key: string;
          day_key: string;
          account_blind_id: string;
          bucket_id: string;
          e2ee_model_breakdown: string;
        }>(
          `SELECT rollup_key, day_key, account_blind_id, bucket_id, e2ee_model_breakdown
           FROM pending_rollup_breakdowns`,
        )
        .toArray();
      const breakdownMap = new Map(
        pendingBreakdowns.map((b) => [b.rollup_key, b]),
      );
      const touchedDevices = new Set<string>();

      const hourlyEnabled = pendingRows.length > 0 && await this.env.DB.prepare(
        "SELECT 1 FROM usage_rollups_hourly LIMIT 1").first().then(() => true, err => {
          if (!isMissingSchemaError(err)) throw err;
          return false;
        });
      const EVENT_CHUNK_SIZE = 16;
      for (let i = 0; i < pendingRows.length; i += EVENT_CHUNK_SIZE) {
        const chunk = pendingRows.slice(i, i + EVENT_CHUNK_SIZE);
        const statements: D1PreparedStatement[] = [];
        const consumedBreakdownKeys: string[] = [];
        const rollupAgg = new Map<
          string,
          {
            dayKey: string;
            accountBlindId: string;
            bucketId: string;
            deltaSteps: number;
            deltaTokens: number;
            deltaCost: number;
            deltaProv: number;
            e2eeBreakdown: string | null;
          }
        >();

        for (const row of chunk) {
          touchedDevices.add(row.device_id);
          // Debit the stored revision first. Replaying a committed batch (lost ACK) nets zero,
          // even when an amendment moved the event to a different account, hour or pool.
          for (const hourly of hourlyEnabled ? [false, true] : [false]) {
            const table = hourly ? "usage_rollups_hourly" : "usage_rollups_daily";
            const timeKey = hourly ? "r.hour_ms=(e.occurred_minute_ms/3600000)*3600000"
              : "r.day_key=date(e.occurred_minute_ms/1000,'unixepoch')";
            statements.push(this.env.DB.prepare(`UPDATE ${table} AS r SET
              steps_count=MAX(0,r.steps_count-1), total_tokens=MAX(0,r.total_tokens-e.total_tokens),
              cost_micro_usd=MAX(0,r.cost_micro_usd-e.cost_micro_usd), updated_at_ms=?
              ${hourly ? '' : ", provisional_count=MAX(0,r.provisional_count-(e.pricing_status='provisional_priced'))"}
              FROM usage_events AS e WHERE e.device_id=? AND e.event_id=? AND e.family_id=?
              AND r.family_id=e.family_id AND r.account_blind_id=e.account_blind_id
              AND r.bucket_id=e.bucket_id AND ${timeKey}`).bind(nowMs, row.device_id, row.event_id, familyId));
          }
          statements.push(
            this.env.DB.prepare(
              `INSERT INTO usage_events (
                 family_id, device_id, event_id, account_blind_id, bucket_id,
                 occurred_minute_ms, window_reset_at_ms, total_tokens, cost_micro_usd,
                 pricing_status, e2ee_detail_blob, payload_hash
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(device_id, event_id) DO UPDATE SET
                 account_blind_id = excluded.account_blind_id,
                 bucket_id = excluded.bucket_id,
                 occurred_minute_ms = excluded.occurred_minute_ms,
                 window_reset_at_ms = excluded.window_reset_at_ms,
                 total_tokens = excluded.total_tokens,
                 cost_micro_usd = excluded.cost_micro_usd,
                 pricing_status = excluded.pricing_status,
                 e2ee_detail_blob = COALESCE(excluded.e2ee_detail_blob, usage_events.e2ee_detail_blob),
                 payload_hash = excluded.payload_hash`,
            ).bind(
              familyId,
              row.device_id,
              row.event_id,
              row.account_blind_id,
              row.bucket_id,
              row.occurred_minute_ms,
              row.window_reset_at_ms,
              row.latest_total_tokens,
              row.latest_cost_micro_usd,
              row.latest_pricing_status,
              row.e2ee_detail_blob,
              row.payload_hash,
            ),
          );

          const rKey = `${row.day_key}|${row.account_blind_id}|${row.bucket_id}`;
          const bd = breakdownMap.get(rKey);
          const cur = rollupAgg.get(rKey) ?? {
            dayKey: row.day_key,
            accountBlindId: row.account_blind_id,
            bucketId: row.bucket_id,
            deltaSteps: 0,
            deltaTokens: 0,
            deltaCost: 0,
            deltaProv: 0,
            e2eeBreakdown: bd?.e2ee_model_breakdown ?? null,
          };
          cur.deltaSteps++;
          cur.deltaTokens += row.latest_total_tokens;
          cur.deltaCost += row.latest_cost_micro_usd;
          if (row.latest_pricing_status === "provisional_priced") cur.deltaProv++;
          rollupAgg.set(rKey, cur);
          if (bd) {
            consumedBreakdownKeys.push(rKey);
            breakdownMap.delete(rKey);
          }
        }

        for (const agg of rollupAgg.values()) {
          if (
            agg.deltaSteps === 0 &&
            agg.deltaTokens === 0 &&
            agg.deltaCost === 0 &&
            agg.deltaProv === 0 &&
            agg.e2eeBreakdown === null
          ) {
            continue;
          }
          statements.push(
            this.env.DB.prepare(
              `INSERT INTO usage_rollups_daily (
                 family_id, day_key, account_blind_id, bucket_id,
                 steps_count, total_tokens, cost_micro_usd, provisional_count,
                 e2ee_model_breakdown, updated_at_ms
               ) VALUES (?, ?, ?, ?, MAX(0, ?), MAX(0, ?), MAX(0, ?), MAX(0, ?), ?, ?)
               ON CONFLICT(family_id, day_key, account_blind_id, bucket_id) DO UPDATE SET
                 steps_count = MAX(0, usage_rollups_daily.steps_count + ?),
                 total_tokens = MAX(0, usage_rollups_daily.total_tokens + ?),
                 cost_micro_usd = MAX(0, usage_rollups_daily.cost_micro_usd + ?),
                 provisional_count = MAX(0, usage_rollups_daily.provisional_count + ?),
                 e2ee_model_breakdown = COALESCE(excluded.e2ee_model_breakdown, usage_rollups_daily.e2ee_model_breakdown),
                 updated_at_ms = excluded.updated_at_ms`,
            ).bind(
              familyId,
              agg.dayKey,
              agg.accountBlindId,
              agg.bucketId,
              agg.deltaSteps,
              agg.deltaTokens,
              agg.deltaCost,
              agg.deltaProv,
              agg.e2eeBreakdown,
              nowMs,
              agg.deltaSteps,
              agg.deltaTokens,
              agg.deltaCost,
              agg.deltaProv,
            ),
          );
        }

        // Commit events and both rollups together, before acknowledging any buffered rows.
        const hourlyAgg = new Map<
          string,
          {
            hourMs: number;
            accountBlindId: string;
            bucketId: string;
            deltaSteps: number;
            deltaTokens: number;
            deltaCost: number;
          }
        >();
        for (const row of chunk) {
          const hourMs = Math.floor(row.occurred_minute_ms / 3_600_000) * 3_600_000;
          const hk = `${hourMs}|${row.account_blind_id}|${row.bucket_id}`;
          const cur = hourlyAgg.get(hk) ?? {
            hourMs,
            accountBlindId: row.account_blind_id,
            bucketId: row.bucket_id,
            deltaSteps: 0,
            deltaTokens: 0,
            deltaCost: 0,
          };
          cur.deltaSteps++;
          cur.deltaTokens += row.latest_total_tokens;
          cur.deltaCost += row.latest_cost_micro_usd;
          hourlyAgg.set(hk, cur);
        }
        if (hourlyEnabled && hourlyAgg.size > 0) {
          const hourlyStmts = Array.from(hourlyAgg.values()).map((h) =>
            this.env.DB.prepare(
              `INSERT INTO usage_rollups_hourly (
                 family_id, hour_ms, account_blind_id, bucket_id,
                 steps_count, total_tokens, cost_micro_usd, updated_at_ms
               ) VALUES (?, ?, ?, ?, MAX(0, ?), MAX(0, ?), MAX(0, ?), ?)
               ON CONFLICT(family_id, hour_ms, account_blind_id, bucket_id) DO UPDATE SET
                 steps_count = MAX(0, usage_rollups_hourly.steps_count + ?),
                 total_tokens = MAX(0, usage_rollups_hourly.total_tokens + ?),
                 cost_micro_usd = MAX(0, usage_rollups_hourly.cost_micro_usd + ?),
                 updated_at_ms = excluded.updated_at_ms`,
            ).bind(
              familyId,
              h.hourMs,
              h.accountBlindId,
              h.bucketId,
              h.deltaSteps,
              h.deltaTokens,
              h.deltaCost,
              nowMs,
              h.deltaSteps,
              h.deltaTokens,
              h.deltaCost,
            ),
          );
          statements.push(...hourlyStmts);
        }
        await this.env.DB.batch(statements);
        this.ctx.storage.transactionSync(() => {
          for (const row of chunk) {
            sql.exec(
              `DELETE FROM pending_d1_flush WHERE device_id = ? AND event_id = ? AND payload_hash = ?`,
              row.device_id, row.event_id, row.payload_hash,
            );
          }
          for (const bk of consumedBreakdownKeys) {
            sql.exec(
              `DELETE FROM pending_rollup_breakdowns WHERE rollup_key = ?`,
              bk,
            );
          }
        });
        // Node SQLite runs synchronously. Give other requests a turn during a backlog.
        if (i + EVENT_CHUNK_SIZE < pendingRows.length) {
          const yieldTurn = (globalThis as {setImmediate?: (fn: () => void) => void}).setImmediate;
          if (yieldTurn) await new Promise<void>(resolve => yieldTurn(resolve));
        }
      }

      // Flush any remaining breakdown-only rows (not attached to an event chunk)
      if (breakdownMap.size > 0) {
        const remainingEntries = Array.from(breakdownMap.values());
        for (let i = 0; i < remainingEntries.length; i += 32) {
          const slice = remainingEntries.slice(i, i + 32);
          const stmts = slice.map((b) =>
            this.env.DB.prepare(
              `INSERT INTO usage_rollups_daily (
                 family_id, day_key, account_blind_id, bucket_id,
                 steps_count, total_tokens, cost_micro_usd, provisional_count,
                 e2ee_model_breakdown, updated_at_ms
               ) VALUES (?, ?, ?, ?, 0, 0, 0, 0, ?, ?)
               ON CONFLICT(family_id, day_key, account_blind_id, bucket_id) DO UPDATE SET
                 e2ee_model_breakdown = COALESCE(excluded.e2ee_model_breakdown, usage_rollups_daily.e2ee_model_breakdown),
                 updated_at_ms = excluded.updated_at_ms`,
            ).bind(
              familyId,
              b.day_key,
              b.account_blind_id,
              b.bucket_id,
              b.e2ee_model_breakdown,
              nowMs,
            ),
          );
          await this.env.DB.batch(stmts);
          this.ctx.storage.transactionSync(() => {
            for (const b of slice) {
              sql.exec(
                `DELETE FROM pending_rollup_breakdowns WHERE rollup_key = ?`,
                b.rollup_key,
              );
            }
          });
        }
      }

      // Flush any Case-3 old-key rollup negative adjustments atomically
      const pendingAdj = sql
        .exec<{
          adj_id: string;
          day_key: string;
          account_blind_id: string;
          bucket_id: string;
          delta_steps: number;
          delta_tokens: number;
          delta_cost: number;
          delta_prov: number;
        }>(`SELECT * FROM pending_d1_rollup_adjustments`)
        .toArray();

      for (let i = 0; i < pendingAdj.length; i += 32) {
        const slice = pendingAdj.slice(i, i + 32);
        const stmts = slice.map((a) =>
          this.env.DB.prepare(
            `UPDATE usage_rollups_daily
             SET steps_count = MAX(0, steps_count + ?),
                 total_tokens = MAX(0, total_tokens + ?),
                 cost_micro_usd = MAX(0, cost_micro_usd + ?),
                 provisional_count = MAX(0, provisional_count + ?),
                 updated_at_ms = ?
             WHERE family_id = ? AND day_key = ? AND account_blind_id = ? AND bucket_id = ?`,
          ).bind(
            a.delta_steps,
            a.delta_tokens,
            a.delta_cost,
            a.delta_prov,
            nowMs,
            familyId,
            a.day_key,
            a.account_blind_id,
            a.bucket_id,
          ),
        );
        await this.env.DB.batch(stmts);
        this.ctx.storage.transactionSync(() => {
          for (const a of slice) {
            sql.exec(
              `DELETE FROM pending_d1_rollup_adjustments WHERE adj_id = ?`,
              a.adj_id,
            );
          }
        });
      }

      // Low-frequency (>= 15m) touch on `devices.last_flushed_at_ms`
      const touchStmts: D1PreparedStatement[] = [];
      for (const devId of touchedDevices) {
        const lastKnownTouch =
          (await this.ctx.storage.get<number>(`dev_touch:${devId}`)) ?? 0;
        if (nowMs - lastKnownTouch >= DEVICE_FLUSH_TOUCH_INTERVAL_MS) {
          touchStmts.push(
            this.env.DB.prepare(
              `UPDATE devices
               SET last_flushed_at_ms = ?
               WHERE device_id = ? AND family_id = ? AND last_flushed_at_ms < ?`,
            ).bind(
              nowMs,
              devId,
              familyId,
              nowMs - DEVICE_FLUSH_TOUCH_INTERVAL_MS,
            ),
          );
          await this.ctx.storage.put(`dev_touch:${devId}`, nowMs);
        }
      }
      if (touchStmts.length > 0) {
        await this.env.DB.batch(touchStmts);
      }

      // 4. Low-frequency D1 TTL pruning (at most once every 24h when alarm already runs)
      const lastD1Prune =
        (await this.ctx.storage.get<number>("meta:last_d1_prune_ms")) ?? 0;
      if (lastD1Prune === 0) {
        // Initialize marker on first alarm without doing extra work during initial flush
        await this.ctx.storage.put("meta:last_d1_prune_ms", nowMs);
      } else if (nowMs - lastD1Prune >= D1_PRUNE_INTERVAL_MS) {
        await pruneExpiredD1Records(this.env.DB, familyId, nowMs);
        await this.ctx.storage.put("meta:last_d1_prune_ms", nowMs);
      }
    }

    // 5. Re-register alarm ONLY when pending rows or active leases/slots remain
    await this.scheduleNextAlarmIfNeeded(nowMs, hitEventLimit);
  }


  public async fetch(request: Request): Promise<Response> {
    this.ensureSchema();
    const url = new URL(request.url);
    const nowMs = getNowMs(this.env);

    if (request.method === "POST" && url.pathname === "/internal/view-access") {
      const {action,digest,expiresAtMs} = await request.json() as {action:string;digest:string|null;expiresAtMs:number};
      const key = "usage-view-v1";
      if (action === "check") {
        const grant = await this.ctx.storage.get<{digest:string;expiresAtMs:number}>(key);
        const valid = grant && digest && grant.expiresAtMs > nowMs && grant.digest === digest;
        return Response.json({valid:Boolean(valid)}, {status:valid?200:403});
      }
      if (action === "revoke") await this.ctx.storage.put(key,{digest:null,expiresAtMs:0});
      else if (action === "issue" && digest && expiresAtMs > nowMs && expiresAtMs <= nowMs+900000) {
        await this.ctx.storage.put(key,{digest,expiresAtMs});
      } else return Response.json({error:"invalid_grant"},{status:400});
      return Response.json({ok:true});
    }

    if (request.method === "POST" && url.pathname === "/internal/request-refresh") {
      const { familyId, deviceId, bound, requestId } = await request.json() as {
        familyId: string; deviceId: string; bound: string[]; requestId?: string;
      };
      const key = `refresh:${deviceId}`;
      // A single durable record per device survives hibernation. Readback never
      // discloses the connected account or a previous device owner's receipts.
      const last = await this.ctx.storage.get<DeviceRefreshReceipt>(key);
      if (requestId) {
        if (!last || last.requestId !== requestId || last.familyId !== familyId || !bound.includes(last.accountId)) {
          return Response.json({ error: "refresh_not_found" }, { status: 404 });
        }
        const expired = last.status === "pending" && nowMs >= last.sentAtMs + 60_000;
        return Response.json({ requestId, status: expired ? "expired" : last.status,
          completedAtMs: last.completedAtMs ?? null, serverTimeMs: nowMs });
      }
      if (last && nowMs < last.sentAtMs + 60_000) {
        return Response.json({ delivered: false, reason: "cooldown", serverTimeMs: nowMs });
      }
      for (const socket of this.liveSockets()) {
        const tags = this.ctx.getTags(socket);
        const accountId = bound.find(id => tags.includes(`acct:${id}`));
        if (!accountId || !tags.includes(`family:${familyId}`) || !tags.includes(`agent:${deviceId}`) ||
            !tags.includes("policy:authorized")) continue;
        const receipt: DeviceRefreshReceipt = {
          requestId: crypto.randomUUID(), familyId, accountId, sentAtMs: nowMs, status: "pending",
        };
        try {
          socket.send(JSON.stringify({ type: "REFRESH_REQUESTED", requestId: receipt.requestId, serverTimeMs: nowMs }));
        } catch { continue; }
        await this.ctx.storage.put(key, receipt);
        return Response.json({ delivered: true, requestId: receipt.requestId, serverTimeMs: nowMs });
      }
      return Response.json({ delivered: false, reason: "offline", serverTimeMs: nowMs });
    }

    if (request.method === "POST" && url.pathname === "/internal/self-boost") {
      const { familyId, accountBlindId, bucketId, windowResetAtMs, grantId } =
        (await request.json()) as {
          familyId: string;
          accountBlindId: string;
          bucketId: string;
          windowResetAtMs: number;
          grantId?: string;
        };
      if (!/^(gemini|3p|argon)-5h$/.test(bucketId)) {
        return Response.json({ error: "five_hour_only" }, { status: 400 });
      }
      const policy = await this.loadPolicySnapshot(familyId, true);
      const member = policy.members.get(accountBlindId);
      if (
        member?.accessPolicy !== "authorized" ||
        member.status !== "active" ||
        (member.expiresAtMs !== null && member.expiresAtMs <= nowMs)
      ) {
        return Response.json({ error: "account_not_authorized" }, { status: 403 });
      }
      const outcome = this.ctx.storage.transactionSync(():
        | { ok: false; error: string; sampleAgeMs?: number }
        | { ok: true; receipt: SelfBoostReceipt } => {
        const budgetsBefore = this.computeMyBucketBudgets(
          accountBlindId,
          "authorized",
          policy,
        );
        const budget = budgetsBefore.find((b) => b.bucketId === bucketId);
        if (
          !budget ||
          budget.poolOfficialRemainingPpm === null ||
          budget.windowResetAtMs <= nowMs ||
          !isSameQuotaWindow(budget.windowResetAtMs, windowResetAtMs, bucketId)
        ) {
          return { ok: false, error: "window_changed" };
        }
        if (budget.poolOfficialRemainingPpm === 0) {
          return { ok: false, error: "boost_unavailable" };
        }
        const sample = this.ctx.storage.sql
          .exec<{ ts: number }>(
            `SELECT MAX(official_sampled_at_ms) AS ts
             FROM window_ledger_live
             WHERE bucket_id = ? AND official_rem_ppm IS NOT NULL AND ABS(window_reset_at_ms - ?) <= ?`,
            bucketId,
            budget.windowResetAtMs,
            quotaWindowHysteresisMs(bucketId),
          )
          .toArray()[0];
        const sampleAgeMs = sample?.ts
          ? Math.max(0, nowMs - sample.ts)
          : SELF_BOOST_MAX_SAMPLE_AGE_MS + 1;
        if (!sample?.ts || sampleAgeMs > SELF_BOOST_MAX_SAMPLE_AGE_MS) {
          // Section 1: Distinct `sample_stale` error — one-shot boost opportunity is NOT consumed!
          return { ok: false, error: "sample_stale", sampleAgeMs };
        }
        const previousCeilingPpm = memberCeilingPpm(budget);
        if (budget.allocatedPpm <= 0 || previousCeilingPpm >= 500_000) {
          return { ok: false, error: "boost_unavailable" };
        }
        const sql = this.ctx.storage.sql;
        const prior = sql
          .exec<{ window_reset_at_ms: number }>(
            `SELECT window_reset_at_ms FROM member_self_boost WHERE account_blind_id = ? AND bucket_id = ?`,
            accountBlindId,
            bucketId,
          )
          .toArray()[0];
        if (prior && !isNewQuotaWindow(budget.windowResetAtMs, prior.window_reset_at_ms, bucketId)) {
          return { ok: false, error: "boost_unavailable" };
        }
        sql.exec(
          `INSERT OR REPLACE INTO member_self_boost(account_blind_id, bucket_id, window_reset_at_ms) VALUES(?, ?, ?)`,
          accountBlindId,
          bucketId,
          budget.windowResetAtMs,
        );

        const budgetsAfter = this.computeMyBucketBudgets(
          accountBlindId,
          "authorized",
          policy,
        );
        const boosted5h = budgetsAfter.find((b) => b.bucketId === bucketId) ?? budget;
        const effectiveCeilingPpm = memberCeilingPpm(boosted5h);
        const pairedWeeklyBucketId = bucketId.replace(/-5h$/, "-weekly");
        const pairedWeekly = budgetsAfter.find(
          (b) => b.bucketId === pairedWeeklyBucketId,
        );
        const pairedWeeklyCeilingPpm = pairedWeekly
          ? memberCeilingPpm(pairedWeekly)
          : null;
        const pairedWeeklyUsedPpm = pairedWeekly ? pairedWeekly.myUsedPpm : null;

        let blockingReason: SelfBoostBlockingReason = "none";
        if (boosted5h.poolOfficialRemainingPpm === 0) {
          blockingReason = "pool_exhausted";
        } else if (pairedWeekly) {
          if (pairedWeekly.poolOfficialRemainingPpm === 0) {
            blockingReason = "pool_exhausted";
          } else if (
            pairedWeekly.hardBlockEnabled &&
            !pairedWeekly.deferredPersonalLock &&
            pairedWeeklyCeilingPpm !== null &&
            pairedWeekly.myUsedPpm >= pairedWeeklyCeilingPpm
          ) {
            blockingReason = "weekly_exhausted";
          }
        }

        return {
          ok: true,
          receipt: {
            ok: true,
            grantId: grantId ?? crypto.randomUUID(),
            selfBoosted: true,
            accountBlindId,
            bucketId,
            windowResetAtMs: boosted5h.windowResetAtMs,
            previousCeilingPpm,
            effectiveCeilingPpm,
            approvedExtraPpm: boosted5h.approvedExtraPpm,
            usableNow: blockingReason === "none",
            blockingReason,
            pairedWeeklyBucketId,
            pairedWeeklyUsedPpm,
            pairedWeeklyCeilingPpm,
            serverTimeMs: nowMs,
          },
        };
      });

      if (!outcome.ok) {
        if (outcome.error === "sample_stale") {
          return Response.json(
            {
              error: "sample_stale",
              sampleAgeMs: outcome.sampleAgeMs ?? SELF_BOOST_MAX_SAMPLE_AGE_MS + 1,
              boostConsumed: false,
              maxSampleAgeMs: SELF_BOOST_MAX_SAMPLE_AGE_MS,
              serverTimeMs: nowMs,
            },
            { status: 409 },
          );
        }
        return Response.json({ error: outcome.error }, { status: 409 });
      }
      return Response.json({
        ...outcome.receipt,
        ceilingPpm: outcome.receipt.effectiveCeilingPpm,
      });
    }

    if (request.method === "POST" && url.pathname === "/internal/retire-device") {
      const { familyId, deviceId } = (await request.json()) as {
        familyId: string;
        deviceId: string;
      };
      if (!familyId || !deviceId) {
        return Response.json({ error: "invalid_retire_request" }, { status: 400 });
      }
      this.ctx.storage.sql.exec(
        `UPDATE member_device_activity_live SET retired_at_ms = ? WHERE device_id = ?`,
        nowMs,
        deviceId,
      );
      await this.loadPolicySnapshot(familyId, true);
      return Response.json({ ok: true, deviceId, retiredAtMs: nowMs, serverTimeMs: nowMs });
    }

    if (request.method === "POST" && url.pathname === "/internal/pulse") {
      const envelope = (await request.json()) as InternalPulseEnvelope;
      const result = await this.handlePulse(envelope, nowMs);
      return Response.json(result.body, { status: result.status });
    }

    if (request.method === "POST" && url.pathname === "/internal/check-nonce") {
      const body = (await request.json()) as {
        familyId: string;
        deviceId: string;
        nonce: string;
      };
      await this.rememberFamilyId(body.familyId);
      const fresh = this.checkAndRecordNonceSync(
        body.deviceId,
        body.nonce,
        nowMs,
      );
      if (!fresh) {
        return Response.json(
          { error: "replay_detected", serverTimeMs: nowMs },
          { status: 409 },
        );
      }
      return Response.json({ ok: true, serverTimeMs: nowMs }, { status: 200 });
    }

    if (request.method === "GET" && url.pathname === "/internal/online-members") {
      const windowMs = 15 * 60_000;
      const rows = this.ctx.storage.sql
        .exec<{ account_blind_id: string }>(
          `SELECT DISTINCT account_blind_id FROM member_device_activity_live WHERE last_pulse_at_ms >= ?
           UNION
           SELECT DISTINCT account_blind_id FROM member_activity_live WHERE last_pulse_at_ms >= ?`,
          nowMs - windowMs,
          nowMs - windowMs,
        )
        .toArray();
      return Response.json({
        serverTimeMs: nowMs,
        onlineAccountBlindIds: rows.map((r) => r.account_blind_id),
      });
    }

    if (request.method === "GET" && url.pathname === "/internal/slot-queue") {
      const viewer = url.searchParams.get("viewerAccountBlindId") ?? null;
      this.expireAndPromoteSlotQueueSync(nowMs);
      return Response.json({
        serverTimeMs: nowMs,
        slotQueue: this.listActiveSlotQueue(nowMs, viewer),
      });
    }

    if (request.method === "POST" && url.pathname === "/internal/slot-queue") {
      const body = (await request.json()) as InternalSlotQueueRequest;
      const res = await this.handleSlotQueueMutation(body, nowMs);
      return Response.json(res.body, { status: res.status });
    }

    if (request.method === "GET" && url.pathname === "/internal/ws") {
      const familyId = request.headers.get("X-Internal-Family-Id") ?? "";
      const deviceId = request.headers.get("X-Internal-Device-Id") ?? "";
      const nonce = request.headers.get("X-Internal-Nonce") ?? "";
      const accountBlindId =
        request.headers.get("X-Internal-Account-Blind-Id")?.trim() ?? "";
      const accessPolicy =
        request.headers.get("X-Internal-Access-Policy")?.trim() === "restricted"
          ? "restricted"
          : "authorized";
      const wsSubprotocol =
        request.headers.get("X-Internal-Ws-Subprotocol")?.trim() ?? "";
      if (!familyId || !deviceId || !nonce) {
        return Response.json(
          { error: "missing_internal_headers", serverTimeMs: nowMs },
          { status: 400 },
        );
      }

      await this.rememberFamilyId(familyId);
      const fresh = this.checkAndRecordNonceSync(deviceId, nonce, nowMs);
      if (!fresh) {
        return Response.json(
          { error: "replay_detected", serverTimeMs: nowMs },
          { status: 409 },
        );
      }

      if (typeof WebSocketPair === "undefined") {
        return Response.json(
          { error: "websocket_runtime_unavailable", serverTimeMs: nowMs },
          { status: 501 },
        );
      }

      const pair = new WebSocketPair();
      const clientWs = pair[0];
      const serverWs = pair[1];
      const validUntilHeader = Number(
        request.headers.get("X-Internal-Valid-Until") ?? "",
      );
      const agentValidUntilMs =
        Number.isFinite(validUntilHeader) && validUntilHeader > nowMs
          ? validUntilHeader
          : nowMs + 12 * 3_600_000;
      const tags = [
        `agent:${deviceId}`,
        `family:${familyId}`,
        `device:${deviceId}`,
        `policy:${accessPolicy}`,
        `expires:${agentValidUntilMs}`,
        ...(accountBlindId ? [`acct:${accountBlindId}`] : []),
      ];
      this.ctx.acceptWebSocket(serverWs, tags);

      serverWs.send(
        JSON.stringify({
          type: "CONNECTED",
          serverTimeMs: nowMs,
          peerActiveLeases: this.listPeerLeasesForDevice(
            deviceId,
            nowMs,
            accountBlindId || null,
          ),
        }),
      );

      const wsHeaders = new Headers();
      if (wsSubprotocol === "agy-fc-ws-v1") {
        wsHeaders.set("Sec-WebSocket-Protocol", "agy-fc-ws-v1");
      }

      try {
        return new Response(null, {
          status: 101,
          headers: wsHeaders,
          webSocket: clientWs,
        });
      } catch {
        wsHeaders.set("X-Agy-Ws-Upgraded", "101");
        const carrier = new Response(null, {
          status: 200,
          headers: wsHeaders,
        });
        Object.defineProperty(carrier, "webSocket", {
          value: clientWs,
          enumerable: true,
        });
        return carrier;
      }
    }

    if (
      request.method === "POST" &&
      url.pathname === "/internal/erase-device"
    ) {
      const body = (await request.json()) as InternalEraseDeviceRequest;
      await this.rememberFamilyId(body.familyId);
      const res = await this.eraseDevice(body.deviceId, body.nonce, nowMs);
      if (!res.ok) {
        return Response.json(
          { error: res.errorCode, serverTimeMs: nowMs },
          { status: res.status },
        );
      }
      return Response.json({ ...res, serverTimeMs: nowMs }, { status: 200 });
    }

    if (
      request.method === "POST" &&
      url.pathname === "/internal/notify-policy-updated"
    ) {
      const payload = (await request.json()) as InternalPolicyNotifyRequest;
      await this.rememberFamilyId(payload.familyId);
      const refreshedSnap = await this.loadPolicySnapshot(payload.familyId, true);
      if (payload.reason === "v2_keys_updated") {
        this.closeDashboardSockets();
        this.closeAgentSockets();
      }
      if (payload.reason === "member_updated" && payload.accountBlindId) {
        this.closeDashboardSockets(payload.accountBlindId);
        // P1-4: Revoke hibernating Agent WSs whenever a member is restricted, paused, expired, or removed!
        const updatedMember = refreshedSnap.members.get(payload.accountBlindId);
        if (
          !updatedMember ||
          updatedMember.status !== "active" ||
          updatedMember.accessPolicy !== "authorized"
        ) {
          this.closeAgentSockets({ accountId: payload.accountBlindId });
        }
      }
      this.broadcastPolicyUpdated(nowMs, payload);
      return Response.json({ ok: true, serverTimeMs: nowMs }, { status: 200 });
    }

    if (request.method === "POST" && url.pathname === "/internal/disconnect-dashboard") {
      const { accountId } = await request.json<{ accountId?: string }>();
      this.closeDashboardSockets(accountId);
      return Response.json({ ok: true });
    }

    if (request.method === "POST" && url.pathname === "/internal/broadcast") {
      const payload = (await request.json()) as InternalBroadcastRequest;
      await this.rememberFamilyId(payload.familyId);
      if (payload.reloadPolicy) {
        await this.loadPolicySnapshot(payload.familyId, true);
      }
      this.broadcastGenericFrame(
        {
          serverTimeMs: nowMs,
          ...payload.frame,
        },
        payload.audience,
      );
      return Response.json({ ok: true, serverTimeMs: nowMs }, { status: 200 });
    }

    if (request.method === "GET" && url.pathname === "/internal/dashboard-ws") {
      const familyId = request.headers.get("X-Internal-Family-Id") ?? "";
      const role = request.headers.get("X-Internal-Viewer-Role") ?? "member";
      const accountBlindId =
        request.headers.get("X-Internal-Account-Blind-Id")?.trim() ?? "";
      const accessPolicy =
        request.headers.get("X-Internal-Access-Policy")?.trim() === "authorized"
          ? "authorized"
          : "restricted";
      const wsSubprotocol =
        request.headers.get("X-Internal-Ws-Subprotocol")?.trim() ?? "";
      if (!familyId) {
        return Response.json(
          { error: "missing_internal_headers", serverTimeMs: nowMs },
          { status: 400 },
        );
      }
      await this.rememberFamilyId(familyId);
      if (typeof WebSocketPair === "undefined") {
        return Response.json(
          { error: "websocket_runtime_unavailable", serverTimeMs: nowMs },
          { status: 501 },
        );
      }
      const pair = new WebSocketPair();
      const clientWs = pair[0];
      const serverWs = pair[1];
      const tags = [
        `family:${familyId}`,
        `dashboard:${role}`,
        "expires:" + (request.headers.get("X-Internal-Valid-Until") || nowMs),
        `policy:${accessPolicy}`,
        ...(accountBlindId ? [`acct:${accountBlindId}`] : []),
      ];
      this.ctx.acceptWebSocket(serverWs, tags);
      serverWs.send(
        JSON.stringify({
          type: "CONNECTED",
          serverTimeMs: nowMs,
          peerActiveLeases: this.listPeerLeasesForDevice(
            null,
            nowMs,
            accountBlindId || null,
          ),
        }),
      );

      // B-07 RFC 6455 fix: echo `Sec-WebSocket-Protocol: agy-fc-dash-v2`!
      const wsHeaders = new Headers();
      if (wsSubprotocol === "agy-fc-dash-v2") {
        wsHeaders.set("Sec-WebSocket-Protocol", "agy-fc-dash-v2");
      }

      try {
        return new Response(null, {
          status: 101,
          headers: wsHeaders,
          webSocket: clientWs,
        });
      } catch {
        wsHeaders.set("X-Agy-Ws-Upgraded", "101");
        const carrier = new Response(null, {
          status: 200,
          headers: wsHeaders,
        });
        Object.defineProperty(carrier, "webSocket", {
          value: clientWs,
          enumerable: true,
        });
        return carrier;
      }
    }

    if (
      request.method === "POST" &&
      url.pathname === "/internal/record-device-integrity"
    ) {
      const body = (await request.json()) as {
        familyId: string;
        deviceId: string;
        accountBlindId: string;
        integrityStatus: IntegrityStatus;
      };
      await this.rememberFamilyId(body.familyId);
      this.ctx.storage.sql.exec(
        `INSERT INTO device_integrity_state (
           device_id, account_blind_id, integrity_status, updated_at_ms
         ) VALUES (?, ?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET
           account_blind_id = excluded.account_blind_id,
           integrity_status = excluded.integrity_status,
           updated_at_ms = excluded.updated_at_ms`,
        body.deviceId,
        body.accountBlindId,
        body.integrityStatus,
        nowMs,
      );
      await this.loadPolicySnapshot(body.familyId, true);
      return Response.json({ ok: true, serverTimeMs: nowMs }, { status: 200 });
    }

    if (
      request.method === "POST" &&
      url.pathname === "/internal/calibrate-pool"
    ) {
      const body = (await request.json()) as InternalCalibratePoolRequest;
      const bucketId = (body.bucketId ?? "").trim();
      if (
        !body.familyId ||
        !bucketId ||
        bucketId.toLowerCase().includes("flow") ||
        (body.op !== "set" && body.op !== "reset")
      ) {
        return Response.json(
          { error: "invalid_calibration_request", serverTimeMs: nowMs },
          { status: 400 },
        );
      }
      await this.rememberFamilyId(body.familyId);
      const defMicroUsd = defaultFullPoolMicroUsd(bucketId);
      let effectiveMicroUsd = defMicroUsd;
      let sampleCount = 0;
      let calibratedAfterOp = body.op === "set";

      if (body.op === "set") {
        if (
          typeof body.fullPoolMicroUsd !== "number" ||
          !Number.isFinite(body.fullPoolMicroUsd) ||
          body.fullPoolMicroUsd < 500_000 ||
          body.fullPoolMicroUsd > 50_000_000_000
        ) {
          return Response.json(
            { error: "invalid_full_pool_micro_usd", serverTimeMs: nowMs },
            { status: 400 },
          );
        }
        effectiveMicroUsd = Math.round(body.fullPoolMicroUsd);
        const bufCnt =
          this.ctx.storage.sql
            .exec<{ cnt: number }>(
              `SELECT COUNT(*) AS cnt FROM calibration_samples_buffer WHERE bucket_id = ?`,
              bucketId,
            )
            .toArray()[0]?.cnt ?? 0;
        sampleCount = bufCnt;
        await upsertPoolCalibration(this.env.DB, {
          familyId: body.familyId,
          bucketId,
          medianFullPoolMicroUsd: effectiveMicroUsd,
          sampleCount: bufCnt,
          manualOverride: true,
          calibrationMode: "manual_override",
          nowMs,
        });
        this.healLiveWindowEstimatedPpmForBucketSync(bucketId, effectiveMicroUsd);
      } else if (body.preserveSamples === true) {
        this.ctx.storage.sql.exec("DELETE FROM deferred_calibrations WHERE bucket_id=?", bucketId);
        await clearPoolCalibrationOverride(this.env.DB, {
          familyId: body.familyId,
          bucketId,
          nowMs,
        });
        const snapAfterClear = await this.loadPolicySnapshot(body.familyId, true);
        let promoteRes = await this.recomputePoolCalibrationFromBuffer(
          body.familyId,
          bucketId,
          snapAfterClear,
          "full_coverage_verified",
          nowMs,
          0,
          true,
        );
        if (!promoteRes.promoted) {
          promoteRes = await this.recomputePoolCalibrationFromBuffer(
            body.familyId,
            bucketId,
            snapAfterClear,
            "solo_verified",
            nowMs,
            0,
            true,
          );
        }
        calibratedAfterOp = promoteRes.promoted;
        effectiveMicroUsd =
          snapAfterClear.poolFullMicroUsd.get(bucketId) ?? defMicroUsd;
        if (promoteRes.promoted) {
          sampleCount = promoteRes.sampleCount;
        } else {
          const catalogVer = snapAfterClear.priceCatalogVersion ?? 1;
          const minSampledAtMs = nowMs - CALIBRATION_SAMPLE_MAX_AGE_MS;
          sampleCount =
            this.ctx.storage.sql
              .exec<{ cnt: number }>(
                `SELECT COUNT(*) AS cnt
                 FROM calibration_samples_buffer
                 WHERE bucket_id = ?
                   AND sample_source IN ('full_coverage_verified', 'solo_verified')
                   AND (price_catalog_version = 0 OR price_catalog_version = ?)
                   AND sampled_at_ms >= ?`,
                bucketId,
                catalogVer,
                minSampledAtMs,
              )
              .toArray()[0]?.cnt ?? 0;
        }
        this.healLiveWindowEstimatedPpmForBucketSync(bucketId, effectiveMicroUsd);
      } else {
        this.ctx.storage.sql.exec(
          `DELETE FROM calibration_samples_buffer WHERE bucket_id = ?`,
          bucketId,
        );
        this.ctx.storage.sql.exec(
          `DELETE FROM pool_coverage_watermarks WHERE bucket_id = ?`,
          bucketId,
        );
        await clearPoolCalibrationOverride(this.env.DB, {
          familyId: body.familyId,
          bucketId,
          nowMs,
        });
        this.healLiveWindowEstimatedPpmForBucketSync(bucketId, defMicroUsd);
      }

      await this.env.DB.prepare(
        `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
      )
        .bind(body.familyId)
        .run()
        .catch(() => {});

      this.ctx.storage.sql.exec("DELETE FROM deferred_calibrations WHERE bucket_id=?", bucketId);
      const refreshedSnap = await this.loadPolicySnapshot(body.familyId, true);
      await recordAdminAuditEvent(this.env.DB, {
        familyId: body.familyId,
        actorBlindId: body.actorBlindId ?? null,
        actionEnum:
          body.op === "set"
            ? "pool_calibration_override"
            : "pool_calibration_reset",
        targetId: bucketId,
        policyRevision: refreshedSnap.policyRevision,
        occurredAtMs: nowMs,
      });

      this.broadcastPolicyUpdated(nowMs, {
        familyId: body.familyId,
        policyRevision: refreshedSnap.policyRevision,
        reason: "policy_updated",
        bucketId,
      });

      return Response.json(
        {
          ok: true,
          bucketId,
          medianFullPoolMicroUsd:
            refreshedSnap.poolFullMicroUsd.get(bucketId) ?? defMicroUsd,
          defaultFullPoolMicroUsd: defMicroUsd,
          manualOverride: body.op === "set",
          calibrated: calibratedAfterOp,
          sampleCount,
          policyRevision: refreshedSnap.policyRevision,
          serverTimeMs: nowMs,
        },
        { status: 200 },
      );
    }

    if (request.method === "GET" && url.pathname === "/internal/usage-preview") {
      const sql = this.ctx.storage.sql;
      const familyId = await this.resolveFamilyId();
      const policySnap = familyId
        ? await this.loadPolicySnapshot(familyId, false).catch(() => null)
        : null;
      const online =
        sql
          .exec<{ n: number }>(
            `SELECT COUNT(DISTINCT account_blind_id) AS n
             FROM member_device_activity_live WHERE last_conversation_ms>?`,
            nowMs - MEMBER_ONLINE_WINDOW_MS,
          )
          .toArray()[0]?.n ?? 0;
      const rows = sql
        .exec<{ [K in keyof LedgerUsage]: LedgerUsage[K] } & { bucket_id: string }>(
          `SELECT account_blind_id, bucket_id, window_reset_at_ms, used_cost_micro_usd,
                  used_estimated_ppm, official_rem_ppm, official_sampled_at_ms, updated_at_ms
           FROM window_ledger_live WHERE window_reset_at_ms>?`,
          nowMs,
        )
        .toArray()
        .map((r) => ({
          ...r,
          used_estimated_ppm: this.resolveLiveRowEstimatedPpm(r, policySnap),
        }));
      const buckets = [];
      for (const bucketId of new Set(rows.map((row) => row.bucket_id))) {
        const bRows = rows.filter((row) => row.bucket_id === bucketId);
        const probe = reconcileWindowUsage(bRows, 0, bucketId);
        const unattrib = this.getStoredUnattributedBaselinePpm(
          bucketId,
          probe.reset,
        );
        const meter = reconcileWindowUsage(bRows, unattrib, bucketId);
        if (meter.remaining !== null && meter.sampledAt > 0) {
          buckets.push({
            bucketId,
            updatedAtMs: meter.sampledAt,
            remainingPpm: meter.remaining,
            resetAtMs: meter.reset,
          });
        }
      }
      return Response.json({ online, buckets });
    }
    if (request.method === "GET" && url.pathname === "/internal/live-state") {
      const sql = this.ctx.storage.sql;
      sql.exec(`DELETE FROM active_leases WHERE expires_at_ms <= ?`, nowMs);
      this.expireAndPromoteSlotQueueSync(nowMs);

      const liveLedger = sql
        .exec<{
          account_blind_id: string;
          bucket_id: string;
          window_reset_at_ms: number;
          used_cost_micro_usd: number;
          used_estimated_ppm: number;
          official_rem_ppm: number | null;
          official_sampled_at_ms: number;
          updated_at_ms: number;
        }>(`SELECT * FROM window_ledger_live`)
        .toArray();
      const activeLeases = this.listPeerLeasesForDevice(null, nowMs);
      const pendingFlushCount =
        sql
          .exec<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM pending_d1_flush`)
          .toArray()[0]?.cnt ?? 0;
      const memberActivityLive = sql
        .exec<{ account_blind_id: string; last_pulse_at_ms: number; last_conversation_ms: number }>(
          `SELECT account_blind_id, MAX(last_pulse_at_ms) AS last_pulse_at_ms,
                  MAX(last_conversation_ms) AS last_conversation_ms
           FROM (
             SELECT account_blind_id, last_pulse_at_ms, last_conversation_ms FROM member_device_activity_live
             UNION ALL
             SELECT account_blind_id, last_pulse_at_ms, 0 FROM member_activity_live
           )
           GROUP BY account_blind_id`,
        )
        .toArray();
      const memberLastSeenMs: Record<string, number> = {};
      for (const m of memberActivityLive) {
        memberLastSeenMs[m.account_blind_id] = m.last_pulse_at_ms;
      }

      const onlineWsSet = this.getOnlineAgentAccountBlindIds();

      const devIntRows = sql
        .exec<{
          device_id: string;
          account_blind_id: string;
          integrity_status: IntegrityStatus;
          client_version: string | null;
          last_manifest_hash: string | null;
          last_hook_seq: number;
          updated_at_ms: number;
        }>(
          `SELECT device_id, account_blind_id, integrity_status, client_version,
                  last_manifest_hash, last_hook_seq, updated_at_ms
           FROM device_integrity_state`,
        )
        .toArray();
      const deviceIntegrityByDeviceId: Record<
        string,
        {
          accountBlindId: string;
          integrityStatus: IntegrityStatus;
          clientVersion: string | null;
          lastManifestHash: string | null;
          lastHookSeq: number;
          updatedAtMs: number;
        }
      > = {};
      for (const d of devIntRows) {
        deviceIntegrityByDeviceId[d.device_id] = {
          accountBlindId: d.account_blind_id,
          integrityStatus: d.integrity_status,
          clientVersion: d.client_version,
          lastManifestHash: d.last_manifest_hash,
          lastHookSeq: d.last_hook_seq,
          updatedAtMs: d.updated_at_ms,
        };
      }

      const familyId = await this.resolveFamilyId();
      const policySnap = familyId
        ? await this.loadPolicySnapshot(familyId, false).catch(() => null)
        : null;
      const reconOutcome = this.computeReconciliationStatuses(
        nowMs,
        policySnap,
        false,
      );
      const poolVerif = this.computePoolVerificationSummaries(
        nowMs,
        policySnap,
        liveLedger,
      );
      const enrichedRecon = reconOutcome.statuses.map((st) => {
        const pv = poolVerif.byBucket.get(st.bucketId);
        return pv
          ? {
              ...st,
              officialSampleAtMs: pv.officialSampleAtMs,
              lastUploadAtMs: pv.lastUploadAtMs,
              verifiedThroughAtMs: pv.verifiedThroughAtMs,
              coveredDeviceCount: pv.coveredDeviceCount,
              expectedDeviceCount: pv.expectedDeviceCount,
              verificationState: pv.state,
              calibrationMode: pv.calibrationMode,
            }
          : st;
      });
      const slotQueue = this.listActiveSlotQueue(nowMs, null);
      const budgets = new Map<string, MyBucketBudgetView>();
      if (policySnap) {
        for (const id of new Set(liveLedger.map(r => r.account_blind_id))) {
          const access = policySnap.members.get(id)?.accessPolicy ?? "restricted";
          for (const budget of this.computeMyBucketBudgets(id, access, policySnap, liveLedger, {
            nowMs,
            prevLockSinceByBucket: new Map(),
            poolVerifByBucket: poolVerif.byBucket,
            unverifiedAccountsByBucket: poolVerif.unverifiedAccountsByBucket,
          })) {
            budgets.set(`${id}|${budget.bucketId}`, budget);
          }
        }
      }
      const deferredCalibrations = sql
        .exec<{
          bucket_id: string;
          reset_ms: number;
          full_micro_usd: number;
          sample_count: number;
          catalog_version: number;
        }>(
          `SELECT bucket_id, reset_ms, full_micro_usd, sample_count, catalog_version
           FROM deferred_calibrations`,
        )
        .toArray()
        .map((d) => ({
          bucketId: d.bucket_id,
          windowResetAtMs: d.reset_ms,
          fullPoolMicroUsd: d.full_micro_usd,
          sampleCount: d.sample_count,
          priceCatalogVersion: d.catalog_version,
          isFromProvisionalDefault: !policySnap?.poolFullMicroUsd.has(d.bucket_id),
        }));
      return Response.json(
        {
          serverTimeMs: nowMs,
          liveLedger: liveLedger.flatMap(r => {
            const b = budgets.get(`${r.account_blind_id}|${r.bucket_id}`);
            if (!b) return [];
            const isUntouchedFull =
              b.windowResetAtMs === 0 &&
              r.window_reset_at_ms === 0 &&
              b.poolOfficialRemainingPpm === 1_000_000 &&
              r.official_sampled_at_ms > 0;
            if (
              !isUntouchedFull &&
              (b.windowResetAtMs <= nowMs || !isSameQuotaWindow(r.window_reset_at_ms, b.windowResetAtMs, r.bucket_id))
            ) {
              return [];
            }
            return [{
              accountBlindId: r.account_blind_id,
              bucketId: r.bucket_id,
              windowResetAtMs: b.windowResetAtMs,
              usedCostMicroUsd: r.used_cost_micro_usd,
              usedEstimatedPpm: b.myUsedPpm,
              effectiveCeilingPpm: memberCeilingPpm(b),
              approvedExtraPpm: b.approvedExtraPpm,
              officialRemPpm: b.poolOfficialRemainingPpm,
              officialSampledAtMs: r.official_sampled_at_ms,
              updatedAtMs: r.updated_at_ms,
              ...(isUntouchedFull ? { untouched: true } : {}),
            }];
          }),
          activeLeases,
          reconciliation: enrichedRecon,
          poolVerification: poolVerif.summaries,
          ...(deferredCalibrations.length > 0 ? { deferredCalibrations } : {}),
          unmonitoredAnalysis: reconOutcome.unmonitoredAnalysis,
          slotQueue,
          installedMemberBlindIds: memberActivityLive.map(
            (m) => m.account_blind_id,
          ),
          memberLastSeenMs,
          recentConversationIds: memberActivityLive
            .filter(m => m.last_conversation_ms > 0 && m.last_conversation_ms > nowMs - MEMBER_ONLINE_WINDOW_MS)
            .map(m => m.account_blind_id),
          onlineWsAccountBlindIds: Array.from(onlineWsSet),
          deviceIntegrityByDeviceId,
          recentViolations: policySnap?.recentViolations ?? [],
          pendingFlushCount,
          connectedSocketsCount: this.ctx.getWebSockets().length,
        },
        { status: 200 },
      );
    }

    return Response.json({ error: "not_found" }, { status: 404 });
  }

  public async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const text =
      typeof message === "string"
        ? message
        : new TextDecoder().decode(message);
    const tags = this.ctx.getTags(ws);
    const expiresTag = tags.find((tag) => tag.startsWith("expires:"));
    if (
      expiresTag &&
      !(Number(expiresTag.slice(8)) > getNowMs(this.env))
    ) {
      ws.close(1008, "session_expired");
      return;
    }
    if (text === "ping") {
      ws.send("pong");
      return;
    }
    const agent = tags.find(tag => tag.startsWith("agent:"));
    if (!agent || !tags.includes("policy:authorized") || text.length > 256) return;
    let ack: { type?: string; requestId?: string; status?: string };
    try { ack = JSON.parse(text); } catch { return; }
    if (ack?.type !== "REFRESH_RESULT" || (ack.status !== "completed" && ack.status !== "failed")) return;
    const key = `refresh:${agent.slice(6)}`;
    const current = await this.ctx.storage.get<DeviceRefreshReceipt>(key);
    const nowMs = getNowMs(this.env);
    if (!current || current.requestId !== ack.requestId || current.status !== "pending" ||
        current.sentAtMs + 60_000 <= nowMs || !tags.includes(`family:${current.familyId}`) ||
        !tags.includes(`acct:${current.accountId}`)) return;
    await this.ctx.storage.put(key, { ...current, status: ack.status, completedAtMs: nowMs });
  }

  public async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    try {
      ws.close(code, reason.slice(0, 64));
    } catch {
      // Already closed
    }
  }

  public async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    try {
      ws.close(1011, "ws_error");
    } catch {
      // Already closed
    }
  }
}
