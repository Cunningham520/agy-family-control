/**
 * Zero-PII Server-Side Anti-Tamper Forensics Engine (v0.7.0).
 *
 * Strictly Zero-PII: operates exclusively on opaque `accountBlindId` (HMAC-SHA256),
 * `K_blind`-salted `sessionDigest` (SHA-256), `deviceId`, `bucketId`, semver strings,
 * and numeric token / micro-USD / percentage deltas.
 */

import { isMissingSchemaError } from "./db-adapter.ts";
import { HUB_VERSION, compareSemver, parseSemverTuple } from "./security.ts";
import {
  DEFAULT_BURST_MAX_PPM,
  DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
  DEFAULT_TAIL_BURST_MAX_PPM,
  DEFAULT_TAIL_POOL_FLOOR_PPM,
  DEFAULT_TAIL_WINDOW_MINUTES_5H,
  DEFAULT_TAIL_WINDOW_MINUTES_WEEKLY,
  quotaWindowHysteresisMs,
  type BucketLimitStatus,
  type MyBucketBudgetView,
  type OutboundUsageEvent,
} from "./types.ts";

export type ForensicsEventKind =
  | "bucket.rollback"
  | "session.wipe"
  | "payload.anomaly"
  | "lock.bypassed"
  | "version.downgrade"
  | "solo.underreport"
  | "drop.suspect"
  | "attest.nonce_mismatch"
  | "hooks.hash_mismatch"
  | "integrity.omitted";

export type ForensicsSeverity = "info" | "warn" | "high" | "critical";

export interface ForensicsEventView {
  eventId: string;
  accountBlindId: string;
  deviceId: string | null;
  kind: ForensicsEventKind;
  severity: ForensicsSeverity;
  bucketId: string | null;
  detailCode: string | null;
  metricNum: number | null;
  occurredAtMs: number;
}

export interface SoloRateMemberEvaluation {
  pool: "gemini" | "3p" | "argon";
  accountBlindId: string;
  samples: number;
  dropPctTotal: number;
  usdPerPct: number;
  tokensPerPct: number;
  peerSamples: number;
  peerMembers: number;
  peerUsdPerPct: number | null;
  peerTokensPerPct: number | null;
  ratio: number | null;
  tokensRatio: number | null;
  flagged: boolean;
  severity: "warn" | "high" | null;
  latestAtMs: number;
}

export interface DropCorrelationMemberScore {
  accountBlindId: string;
  hits: number;
  total: number;
  overlapPct: number;
  ghost: number;
  offline: number;
  restricted: number;
  reported: number;
}

export interface ForensicsSummaryView {
  totalAlerts7d: number;
  byKind: Record<string, number>;
  flaggedSoloMembers: number;
  dropSnapshots14d: number;
  versionBlockedDevices: number;
  recentEvents: ForensicsEventView[];
}

export const SOLO_RATE_WINDOW_DAYS = 30;
export const DROP_INTERSECTION_WINDOW_DAYS = 14;
export const SOLO_MIN_DROP_PCT = 3;
export const SOLO_MAX_DROP_PCT = 80;
export const SOLO_OVERLAP_INVALIDATE_MS = 5 * 60_000;
export const SOLO_MIN_SAMPLES_FOR_FLAG = 3;
export const SOLO_MIN_TOTAL_DROP_PCT = 12;
export const SOLO_MIN_PEER_SAMPLES = 3;
export const SOLO_MIN_PEER_USD_PER_PCT = 0.15;
export const SOLO_USD_RATIO_WARN = 0.68;
export const SOLO_TOKENS_RATIO_WARN = 0.75;
export const SOLO_USD_RATIO_SEVERE = 0.5;
export const SOLO_USD_RATIO_HIGH = 0.55;
export const LOCK_BYPASS_GRACE_MS = 3 * 60_000;
export const LOCK_BYPASS_MIN_MICRO_USD = 50_000; // $0.05
export const LOCK_BYPASS_MIN_TOKENS = 2_000;

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}
function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function round3(n: number): number {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

export function medianNumber(values: number[]): number {
  const nums = values
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (nums.length === 0) return 0;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1
    ? nums[mid]!
    : (nums[mid - 1]! + nums[mid]!) / 2;
}

export function classifyBucketPoolGroup(bucketId: string): "gemini" | "3p" | "argon" {
  const lower = bucketId.toLowerCase();
  if (lower.includes("argon")) return "argon";
  if (lower.includes("gemini")) return "gemini";
  return "3p";
}

// ============================================================================
// Pure Signal Evaluators (Test-Friendly, Zero DB Dependency)
// ============================================================================

/**
 * `payload.anomaly`: detects zeroing or extreme scaling mods in a batch of usage events.
 * Flags batches with >=5 steps and 0 total tokens, OR >=10 steps averaging <150 tokens/step.
 */
export function detectPayloadAnomaly(
  events: ReadonlyArray<Pick<OutboundUsageEvent, "totalTokens" | "bucketId">>,
): { flagged: boolean; detailCode: string | null; avgTokens: number; stepCount: number } {
  const stepCount = events.length;
  if (stepCount < 5) {
    return { flagged: false, detailCode: null, avgTokens: 0, stepCount };
  }
  const totalTokens = events.reduce((acc, ev) => acc + Math.max(0, ev.totalTokens), 0);
  const avgTokens = Math.round(totalTokens / stepCount);
  if (stepCount >= 5 && totalTokens === 0) {
    return {
      flagged: true,
      detailCode: `zero_tokens_${stepCount}_steps`,
      avgTokens: 0,
      stepCount,
    };
  }
  if (stepCount >= 10 && avgTokens < 150) {
    return {
      flagged: true,
      detailCode: `low_avg_tokens_${avgTokens}_over_${stepCount}`,
      avgTokens,
      stepCount,
    };
  }
  return { flagged: false, detailCode: null, avgTokens, stepCount };
}

export function isWeeklyOr7dBucket(bucketId: string): boolean {
  const lower = bucketId.toLowerCase();
  return lower.includes("weekly") || lower.endsWith("-7d");
}

export function defaultFullPoolMicroUsd(bucketId: string): number {
  return isWeeklyOr7dBucket(bucketId) ? 800_000_000 : 200_000_000;
}

export function defaultTailWindowMinutes(bucketId: string): number {
  return isWeeklyOr7dBucket(bucketId)
    ? DEFAULT_TAIL_WINDOW_MINUTES_WEEKLY
    : DEFAULT_TAIL_WINDOW_MINUTES_5H;
}

export interface DynamicBucketBurstParams {
  bucketId: string;
  allocatedPpm: number;
  burstMaxPpm?: number | null;
  elasticFreezeFloorPpm?: number | null;
  tailBurstMaxPpm?: number | null;
  tailPoolFloorPpm?: number | null;
  tailWindowMinutes?: number | null;
  poolOfficialRemainingPpm: number | null;
  windowResetAtMs: number;
  nowMs: number;
  approvedExtraPpm?: number;
  accessPolicy?: "authorized" | "restricted";
}

export interface DynamicBucketBurstResult {
  allocatedPpm: number;
  configuredBurstMaxPpm: number;
  burstMaxPpm: number;
  elasticFreezeFloorPpm: number;
  tailBurstMaxPpm: number;
  tailPoolFloorPpm: number;
  tailWindowMinutes: number;
  tailReleaseActive: boolean;
  elasticFrozen: boolean;
  effectiveCeilingPpm: number;
}

export function computeDynamicBucketBurstPpm(
  params: DynamicBucketBurstParams,
): DynamicBucketBurstResult {
  const isRestricted = params.accessPolicy === "restricted";
  const approvedExtra = isRestricted
    ? 0
    : Math.max(0, Math.floor(params.approvedExtraPpm ?? 0));
  if (isRestricted || params.allocatedPpm <= 0) {
    const allocatedPpm = isRestricted
      ? 0
      : Math.max(0, Math.floor(params.allocatedPpm));
    const elasticFreezeFloorPpm = isRestricted
      ? 1_000_000
      : Math.min(
          1_000_000,
          Math.max(
            0,
            Math.floor(
              params.elasticFreezeFloorPpm ?? DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
            ),
          ),
        );
    const tailPoolFloorPpm = Math.min(
      1_000_000,
      Math.max(
        0,
        Math.floor(params.tailPoolFloorPpm ?? DEFAULT_TAIL_POOL_FLOOR_PPM),
      ),
    );
    const tailWindowMinutes = Math.min(
      10_080,
      Math.max(
        0,
        Math.floor(
          params.tailWindowMinutes ?? defaultTailWindowMinutes(params.bucketId),
        ),
      ),
    );
    return {
      allocatedPpm,
      configuredBurstMaxPpm: 0,
      burstMaxPpm: 0,
      elasticFreezeFloorPpm,
      tailBurstMaxPpm: 0,
      tailPoolFloorPpm,
      tailWindowMinutes,
      tailReleaseActive: false,
      elasticFrozen: true,
      effectiveCeilingPpm: Math.min(1_000_000, allocatedPpm + approvedExtra),
    };
  }

  const allocatedPpm = Math.min(
    1_000_000,
    Math.max(0, Math.floor(params.allocatedPpm)),
  );
  const configuredBurstMaxPpm = Math.min(
    1_000_000,
    Math.max(
      allocatedPpm,
      Math.floor(params.burstMaxPpm ?? DEFAULT_BURST_MAX_PPM),
    ),
  );
  const elasticFreezeFloorPpm = Math.min(
    1_000_000,
    Math.max(
      0,
      Math.floor(
        params.elasticFreezeFloorPpm ?? DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
      ),
    ),
  );
  const tailBurstMaxPpm = Math.min(
    1_000_000,
    Math.max(
      allocatedPpm,
      params.tailBurstMaxPpm !== null && params.tailBurstMaxPpm !== undefined
        ? Math.floor(params.tailBurstMaxPpm)
        : Math.max(configuredBurstMaxPpm, DEFAULT_TAIL_BURST_MAX_PPM),
    ),
  );
  const tailPoolFloorPpm = Math.min(
    1_000_000,
    Math.max(
      0,
      Math.floor(params.tailPoolFloorPpm ?? DEFAULT_TAIL_POOL_FLOOR_PPM),
    ),
  );
  const tailWindowMinutes = Math.min(
    10_080,
    Math.max(
      0,
      Math.floor(
        params.tailWindowMinutes ?? defaultTailWindowMinutes(params.bucketId),
      ),
    ),
  );

  const inTailWindow =
    tailWindowMinutes > 0 &&
    params.windowResetAtMs > params.nowMs &&
    params.windowResetAtMs - params.nowMs <= tailWindowMinutes * 60_000;

  const candidateTailBurstPpm = Math.max(
    configuredBurstMaxPpm,
    tailBurstMaxPpm,
  );
  const tailReleaseActive =
    inTailWindow &&
    candidateTailBurstPpm > allocatedPpm &&
    params.poolOfficialRemainingPpm !== null &&
    params.poolOfficialRemainingPpm > tailPoolFloorPpm;

  const elasticFrozen = tailReleaseActive
    ? false
    : params.poolOfficialRemainingPpm !== null &&
      params.poolOfficialRemainingPpm < elasticFreezeFloorPpm;

  const burstMaxPpm = tailReleaseActive
    ? candidateTailBurstPpm
    : configuredBurstMaxPpm;

  const baseCeiling = elasticFrozen ? allocatedPpm : burstMaxPpm;
  const effectiveCeilingPpm = Math.min(1_000_000, baseCeiling + approvedExtra);

  return {
    allocatedPpm,
    configuredBurstMaxPpm,
    burstMaxPpm,
    elasticFreezeFloorPpm,
    tailBurstMaxPpm,
    tailPoolFloorPpm,
    tailWindowMinutes,
    tailReleaseActive,
    elasticFrozen,
    effectiveCeilingPpm,
  };
}

export function memberCeilingPpm(b: MyBucketBudgetView): number {
  if (
    typeof b.effectiveCeilingPpm === "number" &&
    Number.isFinite(b.effectiveCeilingPpm)
  ) {
    return Math.min(1_000_000, Math.max(0, Math.floor(b.effectiveCeilingPpm)));
  }
  const base =
    b.allocatedPpm <= 0 || b.elasticFrozen
      ? b.allocatedPpm
      : Math.max(b.allocatedPpm, b.burstMaxPpm);
  return Math.min(1_000_000, base + b.approvedExtraPpm);
}

export function classifyHubBucketLimitStatus(params: {
  accessPolicy: "authorized" | "restricted";
  myUsedPpm: number;
  effectiveCeilingPpm: number;
  elasticFrozen: boolean;
  poolOfficialRemainingPpm: number | null;
  deferredPersonalLock?: boolean;
}): BucketLimitStatus {
  if (params.accessPolicy === "restricted") return "restricted";
  if (params.poolOfficialRemainingPpm === 0) return "pool_exhausted";
  if (params.deferredPersonalLock) return "usable";
  const cap = Math.max(0, Math.floor(params.effectiveCeilingPpm));
  const used = Math.max(0, Math.floor(params.myUsedPpm));
  if (cap === 0) return "at_exact_limit";
  if (used > cap) {
    return params.elasticFrozen ? "elastic_frozen" : "exceeded";
  }
  if (used === cap) {
    return params.elasticFrozen ? "elastic_frozen" : "at_exact_limit";
  }
  const pct = (used * 100) / cap;
  if (pct >= 99.5) return "near_limit";
  return "usable";
}

/**
 * Computes per-pool `lockedBuckets` for a member based on their accessPolicy and
 * live bucket budgets (`myUsedPpm >= effectiveCap` with `hardBlockEnabled`).
 * Respects `deferredPersonalLock` ONLY for provisional personal-share limits while
 * ALWAYS preserving restricted-member locks and explicit 0%-remaining official pool locks.
 */
export function computeMemberLockedBuckets(
  accessPolicy: "authorized" | "restricted",
  budgets: ReadonlyArray<MyBucketBudgetView>,
  nowMs = Date.now(),
): string[] {
  const locked = new Set<string>();
  for (const b of budgets) {
    if (accessPolicy === "restricted") {
      locked.add(b.bucketId);
      continue;
    }
    if (!b.hardBlockEnabled) continue;
    // Pool officially exhausted is NEVER deferred by peer sync coverage!
    if (b.poolOfficialRemainingPpm === 0) {
      locked.add(b.bucketId);
      continue;
    }
    if (b.deferredPersonalLock) continue;
    const effectiveCap = memberCeilingPpm(b);
    if (effectiveCap > 0 && (b.windowResetAtMs <= nowMs || b.poolOfficialRemainingPpm === null)) continue;
    if (b.myUsedPpm >= effectiveCap) {
      locked.add(b.bucketId);
    }
  }
  return Array.from(locked).sort();
}

/**
 * Distinguishes routine single-small-chat sidebar deletion (1 deleted chat with 0 residual tokens
 * and < ~120 steps / 500k tokens, without shrinkage or dummy padding) from suspicious multi-chat
 * wipes or in-place token shrinkage tampering.
 */
export const ROUTINE_SINGLE_CHAT_DELETE_MAX_TOKENS = 500_000;

export function classifySessionWipeSeverity(
  wipes: ReadonlyArray<{ priorTokens: number; incomingTokens: number }>,
  wipe: { priorTokens: number; incomingTokens: number },
): ForensicsSeverity {
  if (
    wipes.length === 1 &&
    wipe.incomingTokens === 0 &&
    wipe.priorTokens < ROUTINE_SINGLE_CHAT_DELETE_MAX_TOKENS
  ) {
    return "info";
  }
  return "high";
}

/**
 * `lock.bypassed`: detects a member reporting >= 1 step AND (>=$0.05 OR >=2000 tokens)
 * into a bucket that has been locked for longer than `LOCK_BYPASS_GRACE_MS` (3 minutes).
 */
export function detectLockBypass(params: {
  lockedBuckets: ReadonlyArray<string>;
  lockSinceByBucketMs: ReadonlyMap<string, number>;
  events: ReadonlyArray<Pick<OutboundUsageEvent, "bucketId" | "totalTokens" | "costMicroUsd">>;
  nowMs: number;
}): Array<{ bucketId: string; totalTokens: number; costMicroUsd: number; steps: number }> {
  if (params.lockedBuckets.length === 0 || params.events.length === 0) {
    return [];
  }
  const lockedSet = new Set(params.lockedBuckets);
  const byBucket = new Map<string, { tokens: number; cost: number; steps: number }>();
  for (const ev of params.events) {
    if (!lockedSet.has(ev.bucketId)) continue;
    const lockedSince = params.lockSinceByBucketMs.get(ev.bucketId);
    if (lockedSince === undefined || params.nowMs - lockedSince < LOCK_BYPASS_GRACE_MS) {
      continue;
    }
    const cur = byBucket.get(ev.bucketId) ?? { tokens: 0, cost: 0, steps: 0 };
    cur.tokens += Math.max(0, ev.totalTokens);
    cur.cost += Math.max(0, ev.costMicroUsd);
    cur.steps += 1;
    byBucket.set(ev.bucketId, cur);
  }
  const hits: Array<{ bucketId: string; totalTokens: number; costMicroUsd: number; steps: number }> = [];
  for (const [bucketId, stats] of byBucket.entries()) {
    if (
      stats.steps >= 1 &&
      (stats.cost >= LOCK_BYPASS_MIN_MICRO_USD || stats.tokens >= LOCK_BYPASS_MIN_TOKENS)
    ) {
      hits.push({
        bucketId,
        totalTokens: stats.tokens,
        costMicroUsd: stats.cost,
        steps: stats.steps,
      });
    }
  }
  return hits;
}

/**
 * Pure 30-day solo-active-window `$/1%` & `tokens/1%` peer calibration evaluator (Zero-PII).
 */
export function evaluateZeroPiiSoloRateSamples(
  rows: ReadonlyArray<{
    pool_group: "gemini" | "3p" | "argon";
    account_blind_id: string;
    drop_pct: number;
    usd_per_pct: number;
    tokens_per_pct: number;
    detected_at_ms: number;
    invalidated?: number;
  }>,
  windowDays = SOLO_RATE_WINDOW_DAYS,
): {
  windowDays: number;
  totalSamples: number;
  flaggedCount: number;
  pools: Record<string, { samples: number; medianUsdPerPct: number; medianTokensPerPct: number }>;
  byMemberId: Map<string, SoloRateMemberEvaluation>;
} {
  const safeRows = rows.filter(
    (r) =>
      r &&
      r.invalidated !== 1 &&
      (r.pool_group === "gemini" || r.pool_group === "3p" || r.pool_group === "argon") &&
      Boolean(r.account_blind_id) &&
      Number(r.drop_pct) > 0 &&
      Number(r.usd_per_pct) > 0,
  );

  const byPool: Record<"gemini" | "3p" | "argon", typeof safeRows> = {
    gemini: [],
    "3p": [],
    argon: [],
  };
  for (const r of safeRows) {
    byPool[r.pool_group].push(r);
  }

  const pools: Record<
    string,
    { samples: number; medianUsdPerPct: number; medianTokensPerPct: number }
  > = {};
  const memberCandidates = new Map<string, SoloRateMemberEvaluation[]>();

  for (const poolKey of ["gemini", "3p", "argon"] as const) {
    const poolRows = byPool[poolKey];
    if (poolRows.length === 0) continue;

    pools[poolKey] = {
      samples: poolRows.length,
      medianUsdPerPct: round3(medianNumber(poolRows.map((r) => r.usd_per_pct))),
      medianTokensPerPct: Math.round(
        medianNumber(poolRows.map((r) => r.tokens_per_pct)),
      ),
    };

    const grouped = new Map<string, typeof poolRows>();
    for (const r of poolRows) {
      const list = grouped.get(r.account_blind_id) ?? [];
      list.push(r);
      grouped.set(r.account_blind_id, list);
    }

    for (const [accountBlindId, list] of grouped.entries()) {
      const samples = list.length;
      const dropPctTotal = round1(
        list.reduce((acc, r) => acc + (Number(r.drop_pct) || 0), 0),
      );
      const usdPerPct = round3(medianNumber(list.map((r) => r.usd_per_pct)));
      const tokensPerPct = Math.round(
        medianNumber(list.map((r) => r.tokens_per_pct)),
      );
      const latestAtMs = list.reduce(
        (mx, r) => Math.max(mx, Number(r.detected_at_ms) || 0),
        0,
      );

      const peerRows = poolRows.filter((r) => r.account_blind_id !== accountBlindId);
      const peerMemberIds = new Set(peerRows.map((r) => r.account_blind_id));

      let peerUsdPerPct: number | null = null;
      let peerTokensPerPct: number | null = null;
      let ratio: number | null = null;
      let tokensRatio: number | null = null;
      let flagged = false;
      let severity: "warn" | "high" | null = null;

      if (peerRows.length >= SOLO_MIN_PEER_SAMPLES && peerMemberIds.size >= 1) {
        peerUsdPerPct = round3(medianNumber(peerRows.map((r) => r.usd_per_pct)));
        peerTokensPerPct = Math.round(
          medianNumber(peerRows.map((r) => r.tokens_per_pct)),
        );
        if (peerUsdPerPct > 0) {
          ratio = round2(usdPerPct / peerUsdPerPct);
        }
        tokensRatio =
          peerTokensPerPct > 0 ? round2(tokensPerPct / peerTokensPerPct) : ratio;

        const enoughEvidence =
          samples >= SOLO_MIN_SAMPLES_FOR_FLAG &&
          dropPctTotal >= SOLO_MIN_TOTAL_DROP_PCT &&
          peerUsdPerPct >= SOLO_MIN_PEER_USD_PER_PCT;
        const bothLow =
          ratio !== null &&
          ratio <= SOLO_USD_RATIO_WARN &&
          (tokensRatio === null || tokensRatio <= SOLO_TOKENS_RATIO_WARN);
        const severeUsdLow = ratio !== null && ratio <= SOLO_USD_RATIO_SEVERE;

        flagged = Boolean(enoughEvidence && (bothLow || severeUsdLow));
        if (flagged && ratio !== null) {
          severity = ratio <= SOLO_USD_RATIO_HIGH && samples >= 4 ? "high" : "warn";
        }
      }

      const rec: SoloRateMemberEvaluation = {
        pool: poolKey,
        accountBlindId,
        samples,
        dropPctTotal,
        usdPerPct,
        tokensPerPct,
        peerSamples: peerRows.length,
        peerMembers: peerMemberIds.size,
        peerUsdPerPct,
        peerTokensPerPct,
        ratio,
        tokensRatio,
        flagged,
        severity,
        latestAtMs,
      };
      const arr = memberCandidates.get(accountBlindId) ?? [];
      arr.push(rec);
      memberCandidates.set(accountBlindId, arr);
    }
  }

  const byMemberId = new Map<string, SoloRateMemberEvaluation>();
  let flaggedCount = 0;
  for (const [accountBlindId, list] of memberCandidates.entries()) {
    list.sort((a, b) => {
      if (a.flagged !== b.flagged) return a.flagged ? -1 : 1;
      if (a.flagged && b.flagged) return (a.ratio ?? 99) - (b.ratio ?? 99);
      return b.samples - a.samples || b.dropPctTotal - a.dropPctTotal;
    });
    const best = list[0]!;
    byMemberId.set(accountBlindId, best);
    if (best.flagged) flaggedCount += 1;
  }

  return {
    windowDays,
    totalSamples: safeRows.length,
    flaggedCount,
    pools,
    byMemberId,
  };
}

/**
 * Pure 14-day multi-drop intersection suspect scorer (Zero-PII).
 */
export function evaluateDropIntersectionScores(
  snapshots: ReadonlyArray<{ member_states_json: string }>,
): Map<string, DropCorrelationMemberScore> {
  const byMember = new Map<string, DropCorrelationMemberScore>();
  for (const snap of snapshots) {
    let states: Array<{ accountBlindId?: string; state?: string }> = [];
    try {
      const parsed = JSON.parse(snap.member_states_json || "[]");
      if (Array.isArray(parsed)) states = parsed;
    } catch {
      states = [];
    }
    for (const item of states) {
      const id = typeof item?.accountBlindId === "string" ? item.accountBlindId : "";
      if (!id) continue;
      const cur = byMember.get(id) ?? {
        accountBlindId: id,
        hits: 0,
        total: 0,
        overlapPct: 0,
        ghost: 0,
        offline: 0,
        restricted: 0,
        reported: 0,
      };
      cur.total += 1;
      if (item.state === "ghost") {
        cur.hits += 1;
        cur.ghost += 1;
      } else if (item.state === "offline") {
        cur.hits += 1;
        cur.offline += 1;
      } else if (item.state === "restricted") {
        cur.hits += 1;
        cur.restricted += 1;
      } else {
        cur.reported += 1;
      }
      cur.overlapPct = cur.total > 0 ? Math.round((cur.hits / cur.total) * 100) : 0;
      byMember.set(id, cur);
    }
  }
  return byMember;
}

// ============================================================================
// D1 Persistence & Query Helpers (Strictly Guarded Against Pre-0006 Only!)
// ============================================================================

export async function recordForensicsEvent(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    deviceId?: string | null;
    kind: ForensicsEventKind;
    severity?: ForensicsSeverity;
    bucketId?: string | null;
    detailCode?: string | null;
    metricNum?: number | null;
    occurredAtMs: number;
  },
): Promise<ForensicsEventView | null> {
  const eventId = crypto.randomUUID().toLowerCase();
  const severity: ForensicsSeverity = params.severity ?? "warn";
  try {
    await db
      .prepare(
        `INSERT INTO forensics_events (
           event_id, family_id, account_blind_id, device_id, kind,
           severity, bucket_id, detail_code, metric_num, occurred_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        eventId,
        params.familyId,
        params.accountBlindId,
        params.deviceId ?? null,
        params.kind,
        severity,
        params.bucketId ?? null,
        params.detailCode ?? null,
        params.metricNum ?? null,
        params.occurredAtMs,
      )
      .run();
    return {
      eventId,
      accountBlindId: params.accountBlindId,
      deviceId: params.deviceId ?? null,
      kind: params.kind,
      severity,
      bucketId: params.bucketId ?? null,
      detailCode: params.detailCode ?? null,
      metricNum: params.metricNum ?? null,
      occurredAtMs: params.occurredAtMs,
    };
  } catch (err) {
    if (isMissingSchemaError(err)) return null;
    throw err;
  }
}

const fallbackSessionLastSeenByDb = new WeakMap<object, Map<string, number>>();
const fallbackBucketLastSeenByDb = new WeakMap<
  object,
  Map<string, { tokens: number; cost: number }>
>();
const schemaSupportByDb = new WeakMap<
  object,
  {
    bucketLastSeen?: { supported: boolean; checkedAtMs: number };
    sessionLastSeen?: { supported: boolean; checkedAtMs: number };
  }
>();
const SCHEMA_NEGATIVE_CACHE_TTL_MS = 60_000;

function getCachedSchemaSupport(
  db: D1Database,
  key: "bucketLastSeen" | "sessionLastSeen",
  nowMs: number,
): boolean | null {
  const rec = schemaSupportByDb.get(db as unknown as object)?.[key];
  if (!rec) return null;
  if (rec.supported) return true;
  if (nowMs - rec.checkedAtMs <= SCHEMA_NEGATIVE_CACHE_TTL_MS) return false;
  return null;
}

function setCachedSchemaSupport(
  db: D1Database,
  key: "bucketLastSeen" | "sessionLastSeen",
  supported: boolean,
  nowMs: number,
): void {
  const keyObj = db as unknown as object;
  let rec = schemaSupportByDb.get(keyObj);
  if (!rec) {
    rec = {};
    schemaSupportByDb.set(keyObj, rec);
  }
  rec[key] = { supported, checkedAtMs: nowMs };
}

function getBoundedFallbackMap<V>(
  store: WeakMap<object, Map<string, V>>,
  db: D1Database,
): Map<string, V> {
  const keyObj = db as unknown as object;
  let map = store.get(keyObj);
  if (!map) {
    map = new Map<string, V>();
    store.set(keyObj, map);
  }
  if (map.size > 4096) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) {
      map.delete(firstKey);
    }
  }
  return map;
}

async function inferPriorBucketLastSeenFromForensics(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    bucketId: string;
    windowResetAtMs: number;
    hysteresisMs: number;
    nowMs: number;
    maxTotalTokens: number;
    maxCostMicroUsd: number;
  },
): Promise<{
  lastSeenTokens: number;
  lastSeenCost: number;
  hasPriorTokenBreach: boolean;
  hasPriorCostBreach: boolean;
}> {
  let lastSeenTokens = params.maxTotalTokens;
  let lastSeenCost = params.maxCostMicroUsd;
  let hasPriorTokenBreach = false;
  let hasPriorCostBreach = false;
  const windowDurationMs = isWeeklyOr7dBucket(params.bucketId)
    ? 7 * 86_400_000
    : 5 * 3_600_000;
  const windowStartMs =
    params.windowResetAtMs > 0
      ? Math.max(0, params.windowResetAtMs - windowDurationMs - params.hysteresisMs)
      : Math.max(0, params.nowMs - windowDurationMs);
  const windowEndMs =
    params.windowResetAtMs > 0
      ? params.windowResetAtMs + params.hysteresisMs
      : params.nowMs + params.hysteresisMs;

  try {
    const tokenRow = await db
      .prepare(
        `SELECT metric_num
         FROM forensics_events
         WHERE family_id = ?
           AND account_blind_id = ?
           AND kind = 'bucket.rollback'
           AND bucket_id = ?
           AND detail_code IN ('monotonic_floor_breach', 'provisional_bucket_reclassified')
           AND occurred_at_ms >= ?
           AND occurred_at_ms <= ?
         ORDER BY occurred_at_ms DESC
         LIMIT 1`,
      )
      .bind(
        params.familyId,
        params.accountBlindId,
        params.bucketId,
        windowStartMs,
        windowEndMs,
      )
      .first<{ metric_num: number | null }>();
    if (
      tokenRow &&
      typeof tokenRow.metric_num === "number" &&
      Number.isFinite(tokenRow.metric_num) &&
      tokenRow.metric_num > 0
    ) {
      hasPriorTokenBreach = true;
      lastSeenTokens = Math.max(
        0,
        params.maxTotalTokens - Math.floor(tokenRow.metric_num),
      );
    }

    const costRow = await db
      .prepare(
        `SELECT metric_num
         FROM forensics_events
         WHERE family_id = ?
           AND account_blind_id = ?
           AND kind = 'bucket.rollback'
           AND bucket_id = ?
           AND detail_code = 'cost_floor_breach'
           AND occurred_at_ms >= ?
           AND occurred_at_ms <= ?
         ORDER BY occurred_at_ms DESC
         LIMIT 1`,
      )
      .bind(
        params.familyId,
        params.accountBlindId,
        params.bucketId,
        windowStartMs,
        windowEndMs,
      )
      .first<{ metric_num: number | null }>();
    if (
      costRow &&
      typeof costRow.metric_num === "number" &&
      Number.isFinite(costRow.metric_num) &&
      costRow.metric_num > 0
    ) {
      hasPriorCostBreach = true;
      lastSeenCost = Math.max(
        0,
        params.maxCostMicroUsd - Math.floor(costRow.metric_num),
      );
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }
  return {
    lastSeenTokens,
    lastSeenCost,
    hasPriorTokenBreach,
    hasPriorCostBreach,
  };
}

async function inferPriorSessionLastSeenFromForensics(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    sessionDigest: string;
    maxTotalTokens: number;
    lastSeenAtMs: number;
  },
): Promise<number> {
  try {
    const detailCode = `digest:${params.sessionDigest.slice(0, 12)}`;
    // Ignore wipes older than the most recent peak growth (`last_seen_at_ms` is pinned during
    // unchanged/recovering below-peak pulses on unmigrated DBs, and advances on new peak growth).
    const minOccurredMs = Math.max(0, params.lastSeenAtMs - 1_000);
    const latestWipe = await db
      .prepare(
        `SELECT metric_num
         FROM forensics_events
         WHERE family_id = ?
           AND account_blind_id = ?
           AND kind = 'session.wipe'
           AND detail_code = ?
           AND occurred_at_ms >= ?
         ORDER BY occurred_at_ms DESC
         LIMIT 1`,
      )
      .bind(
        params.familyId,
        params.accountBlindId,
        detailCode,
        minOccurredMs,
      )
      .first<{ metric_num: number | null }>();
    if (
      latestWipe &&
      typeof latestWipe.metric_num === "number" &&
      Number.isFinite(latestWipe.metric_num) &&
      latestWipe.metric_num > 0
    ) {
      return Math.max(
        0,
        params.maxTotalTokens - Math.floor(latestWipe.metric_num),
      );
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }
  return params.maxTotalTokens;
}

/**
 * Enforces monotonic `MAX()` bucket high-water marks in `usage_bucket_high_water`.
 * Returns separate deduplicated `tokenRolledBack` and `costRolledBack` flags so:
 * - Unchanged or partially recovering totals below the high-water mark do not spam alerts.
 * - Cost-only dips never emit `monotonic_floor_breach` with `metric_num = 0`.
 */
export async function upsertBucketHighWaterMonotonic(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    bucketId: string;
    windowResetAtMs: number;
    totalTokens: number;
    costMicroUsd: number;
    stepsCount: number;
    nowMs: number;
  },
): Promise<{
  rolledBack: boolean;
  tokenRolledBack: boolean;
  costRolledBack: boolean;
  priorTokens: number;
  priorCost: number;
}> {
  const incomingTokens = Math.max(0, Math.floor(params.totalTokens));
  const incomingCost = Math.max(0, Math.floor(params.costMicroUsd));
  const incomingSteps = Math.max(0, Math.floor(params.stepsCount));
  const hysteresisMs = quotaWindowHysteresisMs(params.bucketId);

  try {
    // Match within RESET_ROLLOVER_HYSTERESIS_MS (±150s) / weekly ±60m so provider reset jitter
    // reuses the canonical window key instead of splitting into duplicate rows (#10 Anomaly #5b).
    const cachedSupport = getCachedSchemaSupport(db, "bucketLastSeen", params.nowMs);
    let hasLastSeenCols = cachedSupport !== false;
    let existing: {
      window_reset_at_ms: number;
      max_total_tokens: number;
      max_cost_micro_usd: number;
      max_steps_count: number;
      last_seen_tokens?: number | null;
      last_seen_cost_micro_usd?: number | null;
    } | null = null;

    if (hasLastSeenCols) {
      try {
        existing = await db
          .prepare(
            `SELECT window_reset_at_ms, max_total_tokens, max_cost_micro_usd, max_steps_count,
                    last_seen_tokens, last_seen_cost_micro_usd
             FROM usage_bucket_high_water
             WHERE family_id = ? AND account_blind_id = ? AND bucket_id = ?
               AND ABS(window_reset_at_ms - ?) <= ?
             ORDER BY updated_at_ms DESC
             LIMIT 1`,
          )
          .bind(
            params.familyId,
            params.accountBlindId,
            params.bucketId,
            params.windowResetAtMs,
            hysteresisMs,
          )
          .first();
        setCachedSchemaSupport(db, "bucketLastSeen", true, params.nowMs);
      } catch (colErr) {
        if (!isMissingSchemaError(colErr)) throw colErr;
        hasLastSeenCols = false;
        setCachedSchemaSupport(db, "bucketLastSeen", false, params.nowMs);
      }
    }
    if (!hasLastSeenCols) {
      existing = await db
        .prepare(
          `SELECT window_reset_at_ms, max_total_tokens, max_cost_micro_usd, max_steps_count
           FROM usage_bucket_high_water
           WHERE family_id = ? AND account_blind_id = ? AND bucket_id = ?
             AND ABS(window_reset_at_ms - ?) <= ?
           ORDER BY updated_at_ms DESC
           LIMIT 1`,
        )
        .bind(
          params.familyId,
          params.accountBlindId,
          params.bucketId,
          params.windowResetAtMs,
          hysteresisMs,
        )
        .first();
    }

    const canonicalResetAtMs = existing
      ? existing.window_reset_at_ms
      : params.windowResetAtMs;
    const cacheKey = `${params.familyId}:${params.accountBlindId}:${params.bucketId}:${canonicalResetAtMs}`;

    let prevSeenTokens = existing?.max_total_tokens ?? 0;
    let prevSeenCost = existing?.max_cost_micro_usd ?? 0;
    let suppressMaskedDualDropCost = false;
    if (existing) {
      if (
        hasLastSeenCols &&
        typeof existing.last_seen_tokens === "number" &&
        Number.isFinite(existing.last_seen_tokens) &&
        typeof existing.last_seen_cost_micro_usd === "number" &&
        Number.isFinite(existing.last_seen_cost_micro_usd)
      ) {
        prevSeenTokens = existing.last_seen_tokens;
        prevSeenCost = existing.last_seen_cost_micro_usd;
      } else {
        const fallbackMap = getBoundedFallbackMap(fallbackBucketLastSeenByDb, db);
        const cached = fallbackMap.get(cacheKey);
        if (cached) {
          prevSeenTokens = cached.tokens;
          prevSeenCost = cached.cost;
        } else {
          const inferred = await inferPriorBucketLastSeenFromForensics(db, {
            familyId: params.familyId,
            accountBlindId: params.accountBlindId,
            bucketId: params.bucketId,
            windowResetAtMs: canonicalResetAtMs,
            hysteresisMs,
            nowMs: params.nowMs,
            maxTotalTokens: existing.max_total_tokens,
            maxCostMicroUsd: existing.max_cost_micro_usd,
          });
          if (
            hasLastSeenCols &&
            typeof existing.last_seen_tokens === "number" &&
            Number.isFinite(existing.last_seen_tokens)
          ) {
            prevSeenTokens = existing.last_seen_tokens;
          } else {
            prevSeenTokens = inferred.lastSeenTokens;
          }
          if (
            hasLastSeenCols &&
            typeof existing.last_seen_cost_micro_usd === "number" &&
            Number.isFinite(existing.last_seen_cost_micro_usd)
          ) {
            prevSeenCost = existing.last_seen_cost_micro_usd;
          } else {
            prevSeenCost = inferred.lastSeenCost;
            // On an unmigrated cold isolate restart after a dual token+cost rollback where only
            // `monotonic_floor_breach` was recorded, do not emit a spurious `cost_floor_breach`
            // on unchanged/recovering pulses below peak; seed the fallback map for further drops.
            if (
              inferred.hasPriorTokenBreach &&
              !inferred.hasPriorCostBreach &&
              incomingTokens < existing.max_total_tokens &&
              incomingTokens >= prevSeenTokens
            ) {
              suppressMaskedDualDropCost = true;
            }
          }
        }
      }
    }

    const tokenRolledBack = Boolean(
      existing &&
        incomingTokens < existing.max_total_tokens &&
        incomingTokens < prevSeenTokens,
    );
    const costRolledBack = Boolean(
      existing &&
        !suppressMaskedDualDropCost &&
        incomingCost < existing.max_cost_micro_usd &&
        incomingCost < prevSeenCost,
    );
    const rolledBack = tokenRolledBack || costRolledBack;

    if (hasLastSeenCols) {
      await db
        .prepare(
          `INSERT INTO usage_bucket_high_water (
             family_id, account_blind_id, bucket_id, window_reset_at_ms,
             max_total_tokens, max_cost_micro_usd, max_steps_count,
             last_seen_tokens, last_seen_cost_micro_usd, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(family_id, account_blind_id, bucket_id, window_reset_at_ms) DO UPDATE SET
             max_total_tokens = MAX(usage_bucket_high_water.max_total_tokens, excluded.max_total_tokens),
             max_cost_micro_usd = MAX(usage_bucket_high_water.max_cost_micro_usd, excluded.max_cost_micro_usd),
             max_steps_count = MAX(usage_bucket_high_water.max_steps_count, excluded.max_steps_count),
             last_seen_tokens = excluded.last_seen_tokens,
             last_seen_cost_micro_usd = excluded.last_seen_cost_micro_usd,
             updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(
          params.familyId,
          params.accountBlindId,
          params.bucketId,
          canonicalResetAtMs,
          incomingTokens,
          incomingCost,
          incomingSteps,
          incomingTokens,
          incomingCost,
          params.nowMs,
        )
        .run();
    } else {
      getBoundedFallbackMap(fallbackBucketLastSeenByDb, db).set(cacheKey, {
        tokens: incomingTokens,
        cost: incomingCost,
      });
      await db
        .prepare(
          `INSERT INTO usage_bucket_high_water (
             family_id, account_blind_id, bucket_id, window_reset_at_ms,
             max_total_tokens, max_cost_micro_usd, max_steps_count, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(family_id, account_blind_id, bucket_id, window_reset_at_ms) DO UPDATE SET
             max_total_tokens = MAX(usage_bucket_high_water.max_total_tokens, excluded.max_total_tokens),
             max_cost_micro_usd = MAX(usage_bucket_high_water.max_cost_micro_usd, excluded.max_cost_micro_usd),
             max_steps_count = MAX(usage_bucket_high_water.max_steps_count, excluded.max_steps_count),
             updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(
          params.familyId,
          params.accountBlindId,
          params.bucketId,
          canonicalResetAtMs,
          incomingTokens,
          incomingCost,
          incomingSteps,
          params.nowMs,
        )
        .run();
    }

    return {
      rolledBack,
      tokenRolledBack,
      costRolledBack,
      priorTokens: existing?.max_total_tokens ?? 0,
      priorCost: existing?.max_cost_micro_usd ?? 0,
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return {
        rolledBack: false,
        tokenRolledBack: false,
        costRolledBack: false,
        priorTokens: 0,
        priorCost: 0,
      };
    }
    throw err;
  }
}

/**
 * Checks anonymous `K_blind`-salted `session_watermarks` for `session.wipe` shrinkage,
 * deduplicating repeated unchanged or recovering pulses via `last_seen_tokens` (with
 * graceful fallback to `forensics_events` + per-DB memory cache on unmigrated D1 DBs).
 */
export async function checkAndUpdateSessionWatermarks(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    deviceId: string;
    watermarks: ReadonlyArray<{ sessionDigest: string; totalTokens: number }>;
    nowMs: number;
  },
): Promise<Array<{ sessionDigest: string; priorTokens: number; incomingTokens: number }>> {
  if (params.watermarks.length === 0) return [];
  const wipes: Array<{
    sessionDigest: string;
    priorTokens: number;
    incomingTokens: number;
  }> = [];

  try {
    const cachedSupport = getCachedSchemaSupport(db, "sessionLastSeen", params.nowMs);
    let hasLastSeenCol = cachedSupport !== false;
    for (const wm of params.watermarks.slice(0, 32)) {
      const digest = wm.sessionDigest.toLowerCase();
      const incomingTokens = Math.max(0, Math.floor(wm.totalTokens));
      let existing: {
        max_total_tokens: number;
        last_seen_tokens?: number | null;
        last_seen_at_ms?: number | null;
      } | null = null;

      if (hasLastSeenCol) {
        try {
          existing = await db
            .prepare(
              `SELECT max_total_tokens, last_seen_tokens, last_seen_at_ms
               FROM session_watermarks
               WHERE family_id = ? AND account_blind_id = ? AND session_digest = ?`,
            )
            .bind(params.familyId, params.accountBlindId, digest)
            .first();
          setCachedSchemaSupport(db, "sessionLastSeen", true, params.nowMs);
        } catch (colErr) {
          if (!isMissingSchemaError(colErr)) throw colErr;
          hasLastSeenCol = false;
          setCachedSchemaSupport(db, "sessionLastSeen", false, params.nowMs);
        }
      }
      if (!hasLastSeenCol) {
        existing = await db
          .prepare(
            `SELECT max_total_tokens, last_seen_at_ms
             FROM session_watermarks
             WHERE family_id = ? AND account_blind_id = ? AND session_digest = ?`,
          )
          .bind(params.familyId, params.accountBlindId, digest)
          .first<{ max_total_tokens: number; last_seen_at_ms: number }>();
      }

      const cacheKey = `${params.familyId}:${params.accountBlindId}:${digest}`;
      let prevSeenTokens = existing?.max_total_tokens ?? 0;
      if (existing) {
        if (
          hasLastSeenCol &&
          typeof existing.last_seen_tokens === "number" &&
          Number.isFinite(existing.last_seen_tokens)
        ) {
          prevSeenTokens = existing.last_seen_tokens;
        } else {
          const fallbackMap = getBoundedFallbackMap(fallbackSessionLastSeenByDb, db);
          const cached = fallbackMap.get(cacheKey);
          if (cached !== undefined) {
            prevSeenTokens = cached;
          } else {
            prevSeenTokens = await inferPriorSessionLastSeenFromForensics(db, {
              familyId: params.familyId,
              accountBlindId: params.accountBlindId,
              sessionDigest: digest,
              maxTotalTokens: existing.max_total_tokens,
              lastSeenAtMs: Number(existing.last_seen_at_ms ?? 0),
            });
          }
        }
      }

      const isNewWipe = Boolean(
        existing &&
          incomingTokens < existing.max_total_tokens &&
          incomingTokens < prevSeenTokens,
      );
      if (isNewWipe && existing) {
        wipes.push({
          sessionDigest: digest,
          priorTokens: existing.max_total_tokens,
          incomingTokens,
        });
      }

      if (hasLastSeenCol) {
        await db
          .prepare(
            `INSERT INTO session_watermarks (
               family_id, account_blind_id, session_digest,
               max_total_tokens, last_seen_tokens, last_seen_at_ms
             ) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(family_id, account_blind_id, session_digest) DO UPDATE SET
               max_total_tokens = MAX(session_watermarks.max_total_tokens, excluded.max_total_tokens),
               last_seen_tokens = excluded.last_seen_tokens,
               last_seen_at_ms = excluded.last_seen_at_ms`,
          )
          .bind(
            params.familyId,
            params.accountBlindId,
            digest,
            incomingTokens,
            incomingTokens,
            params.nowMs,
          )
          .run();
      } else {
        getBoundedFallbackMap(fallbackSessionLastSeenByDb, db).set(
          cacheKey,
          incomingTokens,
        );
        // On unmigrated DBs without `last_seen_tokens`, keep `last_seen_at_ms` pinned during
        // unchanged/recovering below-peak pulses (and advance it on recovery to/past peak or new wipe)
        // so cold-restart fallback neither loses dedup nor stays blinded after a peak recovery!
        const nextLastSeenAtMs =
          !existing || isNewWipe || incomingTokens >= existing.max_total_tokens
            ? params.nowMs
            : Number(existing.last_seen_at_ms ?? params.nowMs);
        await db
          .prepare(
            `INSERT INTO session_watermarks (
               family_id, account_blind_id, session_digest, max_total_tokens, last_seen_at_ms
             ) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(family_id, account_blind_id, session_digest) DO UPDATE SET
               max_total_tokens = MAX(session_watermarks.max_total_tokens, excluded.max_total_tokens),
               last_seen_at_ms = excluded.last_seen_at_ms`,
          )
          .bind(
            params.familyId,
            params.accountBlindId,
            digest,
            incomingTokens,
            nextLastSeenAtMs,
          )
          .run();
      }
    }
    return wipes;
  } catch (err) {
    if (isMissingSchemaError(err)) return [];
    throw err;
  }
}

export async function recordSoloWindowSample(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    bucketId: string;
    dropPct: number;
    deltaMicroUsd: number;
    deltaTokens: number;
    nowMs: number;
  },
): Promise<void> {
  if (
    params.dropPct < SOLO_MIN_DROP_PCT ||
    params.dropPct > SOLO_MAX_DROP_PCT ||
    params.deltaMicroUsd <= 0
  ) {
    return;
  }
  const poolGroup = classifyBucketPoolGroup(params.bucketId);
  const deltaUsd = params.deltaMicroUsd / 1_000_000;
  const usdPerPct = round3(deltaUsd / params.dropPct);
  const tokensPerPct = Math.round(params.deltaTokens / params.dropPct);
  try {
    await db
      .prepare(
        `INSERT INTO forensics_solo_samples (
           sample_id, family_id, account_blind_id, pool_group, bucket_id,
           drop_pct, delta_micro_usd, delta_tokens, usd_per_pct, tokens_per_pct,
           invalidated, detected_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .bind(
        crypto.randomUUID().toLowerCase(),
        params.familyId,
        params.accountBlindId,
        poolGroup,
        params.bucketId,
        round2(params.dropPct),
        Math.round(params.deltaMicroUsd),
        Math.round(params.deltaTokens),
        usdPerPct,
        tokensPerPct,
        params.nowMs,
      )
      .run();
  } catch (err) {
    if (isMissingSchemaError(err)) return;
    throw err;
  }
}

export async function invalidateOverlappingSoloSamples(
  db: D1Database,
  params: {
    familyId: string;
    activeAccountBlindId: string;
    bucketId: string;
    nowMs: number;
  },
): Promise<void> {
  const poolGroup = classifyBucketPoolGroup(params.bucketId);
  const cutoffMs = params.nowMs - SOLO_OVERLAP_INVALIDATE_MS;
  try {
    await db
      .prepare(
        `UPDATE forensics_solo_samples
         SET invalidated = 1
         WHERE family_id = ?
           AND pool_group = ?
           AND account_blind_id != ?
           AND invalidated = 0
           AND detected_at_ms >= ?`,
      )
      .bind(params.familyId, poolGroup, params.activeAccountBlindId, cutoffMs)
      .run();
  } catch (err) {
    if (isMissingSchemaError(err)) return;
    throw err;
  }
}

export async function recordDropSnapshot(
  db: D1Database,
  params: {
    familyId: string;
    bucketId: string;
    dropPct: number;
    remainingPct: number;
    unattributedPct: number;
    memberStates: Array<{
      accountBlindId: string;
      state: "reported" | "ghost" | "offline" | "restricted";
    }>;
    nowMs: number;
  },
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO forensics_drop_snapshots (
           snapshot_id, family_id, bucket_id, drop_pct, remaining_pct,
           unattributed_pct, member_states_json, detected_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID().toLowerCase(),
        params.familyId,
        params.bucketId,
        round2(params.dropPct),
        round2(params.remainingPct),
        round2(params.unattributedPct),
        JSON.stringify(params.memberStates),
        params.nowMs,
      )
      .run();
  } catch (err) {
    if (isMissingSchemaError(err)) return;
    throw err;
  }
}

// ============================================================================
// `minClientVersion` HTTP 426 Gate + Per-Device Recovery Tracking
// ============================================================================

export function resolveEffectiveMinClientVersion(
  configured: string | null | undefined,
): string | null {
  const raw = (configured ?? "").trim();
  if (!raw) return null;
  if (raw.toLowerCase() === "latest") return HUB_VERSION;
  return parseSemverTuple(raw) ? raw.replace(/^v/i, "") : null;
}

export function isClientVersionBlocked(
  clientVersion: string | null | undefined,
  configuredMinVersion: string | null | undefined,
): { blocked: boolean; requiredVersion: string | null } {
  const required = resolveEffectiveMinClientVersion(configuredMinVersion);
  if (!required) return { blocked: false, requiredVersion: null };
  if (!clientVersion || !parseSemverTuple(clientVersion)) {
    return { blocked: true, requiredVersion: required };
  }
  const cmp = compareSemver(clientVersion, required);
  return { blocked: cmp === null || cmp < 0, requiredVersion: required };
}

export async function getFamilyMinClientVersion(
  db: D1Database,
  familyId: string,
): Promise<string | null> {
  try {
    const row = await db
      .prepare(`SELECT min_client_version FROM families WHERE family_id = ?`)
      .bind(familyId)
      .first<{ min_client_version: string | null }>();
    return row?.min_client_version ?? null;
  } catch (err) {
    if (isMissingSchemaError(err)) return null;
    throw err;
  }
}

export async function setFamilyMinClientVersion(
  db: D1Database,
  familyId: string,
  minClientVersion: string | null,
): Promise<
  | { ok: true; minClientVersion: string | null; policyRevision: number }
  | { ok: false; errorCode: string }
> {
  const clean = minClientVersion ? minClientVersion.trim() : null;
  if (
    clean &&
    clean.toLowerCase() !== "latest" &&
    !parseSemverTuple(clean)
  ) {
    return { ok: false, errorCode: "invalid_min_client_version" };
  }
  const stored = clean
    ? clean.toLowerCase() === "latest"
      ? "latest"
      : clean.replace(/^v/i, "")
    : null;
  try {
    await db
      .prepare(
        `UPDATE families
         SET min_client_version = ?, policy_revision = policy_revision + 1
         WHERE family_id = ?`,
      )
      .bind(stored, familyId)
      .run();
    const row = await db
      .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
      .bind(familyId)
      .first<{ policy_revision: number }>();
    return {
      ok: true,
      minClientVersion: stored,
      policyRevision: row?.policy_revision ?? 1,
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { ok: false, errorCode: "migration_0006_required" };
    }
    throw err;
  }
}

export async function getFamilyExpectedHooksHashes(
  db: D1Database,
  familyId: string,
): Promise<string[]> {
  try {
    const row = await db
      .prepare(`SELECT expected_hooks_hashes_json FROM families WHERE family_id = ?`)
      .bind(familyId)
      .first<{ expected_hooks_hashes_json: string | null }>();
    if (!row?.expected_hooks_hashes_json) return [];
    const parsed = JSON.parse(row.expected_hooks_hashes_json);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === "string" && /^[0-9a-f]{64}$/i.test(x))
      .map((x) => x.toLowerCase());
  } catch (err) {
    if (isMissingSchemaError(err)) return [];
    throw err;
  }
}

export async function recordDeviceVersionBlocked(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    accountBlindId: string;
    clientVersion: string | null;
    requiredVersion: string;
    nowMs: number;
  },
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO device_version_recovery (
           family_id, device_id, account_blind_id, last_client_version,
           required_version, blocked_count, first_blocked_at_ms,
           last_blocked_at_ms, recovered_at_ms
         ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, NULL)
         ON CONFLICT(family_id, device_id) DO UPDATE SET
           account_blind_id = excluded.account_blind_id,
           last_client_version = excluded.last_client_version,
           required_version = excluded.required_version,
           blocked_count = device_version_recovery.blocked_count + 1,
           last_blocked_at_ms = excluded.last_blocked_at_ms,
           recovered_at_ms = NULL`,
      )
      .bind(
        params.familyId,
        params.deviceId,
        params.accountBlindId,
        params.clientVersion,
        params.requiredVersion,
        params.nowMs,
        params.nowMs,
      )
      .run();
  } catch (err) {
    if (isMissingSchemaError(err)) return;
    throw err;
  }
}

export async function markDeviceVersionRecovered(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    clientVersion: string;
    nowMs: number;
  },
): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE device_version_recovery
         SET last_client_version = ?, recovered_at_ms = ?
         WHERE family_id = ? AND device_id = ? AND recovered_at_ms IS NULL`,
      )
      .bind(params.clientVersion, params.nowMs, params.familyId, params.deviceId)
      .run();
  } catch (err) {
    if (isMissingSchemaError(err)) return;
    throw err;
  }
}

export async function queryForensicsSummary(
  db: D1Database,
  familyId: string,
  nowMs: number,
): Promise<ForensicsSummaryView> {
  const cutoff7d = nowMs - 7 * 86_400_000;
  const cutoff14d = nowMs - DROP_INTERSECTION_WINDOW_DAYS * 86_400_000;
  const cutoff30d = nowMs - SOLO_RATE_WINDOW_DAYS * 86_400_000;

  let recentEvents: ForensicsEventView[] = [];
  const byKind: Record<string, number> = {};
  let totalAlerts7d = 0;
  try {
    const evRes = await db
      .prepare(
        `SELECT event_id, account_blind_id, device_id, kind, severity,
                bucket_id, detail_code, metric_num, occurred_at_ms
         FROM forensics_events
         WHERE family_id = ? AND occurred_at_ms >= ?
         ORDER BY occurred_at_ms DESC
         LIMIT 50`,
      )
      .bind(familyId, cutoff7d)
      .all<{
        event_id: string;
        account_blind_id: string;
        device_id: string | null;
        kind: ForensicsEventKind;
        severity: ForensicsSeverity;
        bucket_id: string | null;
        detail_code: string | null;
        metric_num: number | null;
        occurred_at_ms: number;
      }>();
    recentEvents = (evRes.results ?? []).map((r) => ({
      eventId: r.event_id,
      accountBlindId: r.account_blind_id,
      deviceId: r.device_id,
      kind: r.kind,
      severity: r.severity,
      bucketId: r.bucket_id,
      detailCode: r.detail_code,
      metricNum: r.metric_num,
      occurredAtMs: r.occurred_at_ms,
    }));
    totalAlerts7d = recentEvents.length;
    for (const ev of recentEvents) {
      byKind[ev.kind] = (byKind[ev.kind] ?? 0) + 1;
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  let flaggedSoloMembers = 0;
  try {
    const soloRes = await db
      .prepare(
        `SELECT pool_group, account_blind_id, drop_pct, usd_per_pct, tokens_per_pct, invalidated, detected_at_ms
         FROM forensics_solo_samples
         WHERE family_id = ? AND detected_at_ms >= ?
         ORDER BY detected_at_ms DESC
         LIMIT 200`,
      )
      .bind(familyId, cutoff30d)
      .all<{
        pool_group: "gemini" | "3p" | "argon";
        account_blind_id: string;
        drop_pct: number;
        usd_per_pct: number;
        tokens_per_pct: number;
        invalidated: number;
        detected_at_ms: number;
      }>();
    const evalSolo = evaluateZeroPiiSoloRateSamples(soloRes.results ?? []);
    flaggedSoloMembers = evalSolo.flaggedCount;
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  let dropSnapshots14d = 0;
  try {
    const dropRow = await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM forensics_drop_snapshots WHERE family_id = ? AND detected_at_ms >= ?`,
      )
      .bind(familyId, cutoff14d)
      .first<{ cnt: number }>();
    dropSnapshots14d = Number(dropRow?.cnt ?? 0);
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  let versionBlockedDevices = 0;
  try {
    const verRow = await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM device_version_recovery WHERE family_id = ? AND recovered_at_ms IS NULL`,
      )
      .bind(familyId)
      .first<{ cnt: number }>();
    versionBlockedDevices = Number(verRow?.cnt ?? 0);
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  return {
    totalAlerts7d,
    byKind,
    flaggedSoloMembers,
    dropSnapshots14d,
    versionBlockedDevices,
    recentEvents: recentEvents.slice(0, 20),
  };
}

export async function queryMemberForensicsDetail(
  db: D1Database,
  familyId: string,
  accountBlindId: string,
  nowMs: number,
): Promise<{
  events: ForensicsEventView[];
  soloRate: SoloRateMemberEvaluation | null;
  dropCorrelation: DropCorrelationMemberScore | null;
  versionRecoveryByDeviceId: Record<
    string,
    {
      requiredVersion: string;
      lastClientVersion: string | null;
      blockedCount: number;
      firstBlockedAtMs: number;
      lastBlockedAtMs: number;
      recoveredAtMs: number | null;
    }
  >;
}> {
  const cutoff14d = nowMs - DROP_INTERSECTION_WINDOW_DAYS * 86_400_000;
  const cutoff30d = nowMs - SOLO_RATE_WINDOW_DAYS * 86_400_000;

  let events: ForensicsEventView[] = [];
  try {
    const evRes = await db
      .prepare(
        `SELECT event_id, account_blind_id, device_id, kind, severity,
                bucket_id, detail_code, metric_num, occurred_at_ms
         FROM forensics_events
         WHERE family_id = ? AND account_blind_id = ?
         ORDER BY occurred_at_ms DESC
         LIMIT 30`,
      )
      .bind(familyId, accountBlindId)
      .all<{
        event_id: string;
        account_blind_id: string;
        device_id: string | null;
        kind: ForensicsEventKind;
        severity: ForensicsSeverity;
        bucket_id: string | null;
        detail_code: string | null;
        metric_num: number | null;
        occurred_at_ms: number;
      }>();
    events = (evRes.results ?? []).map((r) => ({
      eventId: r.event_id,
      accountBlindId: r.account_blind_id,
      deviceId: r.device_id,
      kind: r.kind,
      severity: r.severity,
      bucketId: r.bucket_id,
      detailCode: r.detail_code,
      metricNum: r.metric_num,
      occurredAtMs: r.occurred_at_ms,
    }));
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  let soloRate: SoloRateMemberEvaluation | null = null;
  try {
    const soloRes = await db
      .prepare(
        `SELECT pool_group, account_blind_id, drop_pct, usd_per_pct, tokens_per_pct, invalidated, detected_at_ms
         FROM forensics_solo_samples
         WHERE family_id = ? AND detected_at_ms >= ?
         ORDER BY detected_at_ms DESC
         LIMIT 200`,
      )
      .bind(familyId, cutoff30d)
      .all<{
        pool_group: "gemini" | "3p" | "argon";
        account_blind_id: string;
        drop_pct: number;
        usd_per_pct: number;
        tokens_per_pct: number;
        invalidated: number;
        detected_at_ms: number;
      }>();
    soloRate =
      evaluateZeroPiiSoloRateSamples(soloRes.results ?? []).byMemberId.get(
        accountBlindId,
      ) ?? null;
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  let dropCorrelation: DropCorrelationMemberScore | null = null;
  try {
    const dropRes = await db
      .prepare(
        `SELECT member_states_json
         FROM forensics_drop_snapshots
         WHERE family_id = ? AND detected_at_ms >= ?
         ORDER BY detected_at_ms DESC
         LIMIT 30`,
      )
      .bind(familyId, cutoff14d)
      .all<{ member_states_json: string }>();
    dropCorrelation =
      evaluateDropIntersectionScores(dropRes.results ?? []).get(accountBlindId) ??
      null;
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  const versionRecoveryByDeviceId: Record<
    string,
    {
      requiredVersion: string;
      lastClientVersion: string | null;
      blockedCount: number;
      firstBlockedAtMs: number;
      lastBlockedAtMs: number;
      recoveredAtMs: number | null;
    }
  > = {};
  try {
    const verRes = await db
      .prepare(
        `SELECT device_id, required_version, last_client_version, blocked_count,
                first_blocked_at_ms, last_blocked_at_ms, recovered_at_ms
         FROM device_version_recovery
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(familyId, accountBlindId)
      .all<{
        device_id: string;
        required_version: string;
        last_client_version: string | null;
        blocked_count: number;
        first_blocked_at_ms: number;
        last_blocked_at_ms: number;
        recovered_at_ms: number | null;
      }>();
    for (const r of verRes.results ?? []) {
      versionRecoveryByDeviceId[r.device_id] = {
        requiredVersion: r.required_version,
        lastClientVersion: r.last_client_version,
        blockedCount: r.blocked_count,
        firstBlockedAtMs: r.first_blocked_at_ms,
        lastBlockedAtMs: r.last_blocked_at_ms,
        recoveredAtMs: r.recovered_at_ms,
      };
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  return { events, soloRate, dropCorrelation, versionRecoveryByDeviceId };
}
