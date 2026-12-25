import { formatBucketTitle, isFlowBucket } from "./bucket-labels.ts";
import {
  classifyModelBucketGroup,
  defaultFiveHourBucketForGroup,
  defaultWeeklyBucketForGroup,
  resolveEffectiveContextWindow,
  type ModelBucketGroup,
} from "./pricing-catalog.ts";
import type {
  ActiveLease,
  BucketBurnRateSummary,
  BucketLimitStatus,
  GeminiFallbackHint,
  LocalQuotaBucketState,
  MemberBucketBudgetView,
  QuietHoursConfig,
  QuotaAlertTierId,
  QuotaStateSnapshot,
  SpikeAlertState,
  UiLocale,
} from "./schemas.ts";

export const PPM_SCALE = 1_000_000;
export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const HARD_LOCK_CLOCK_GRACE_MS = 5 * 60 * 1000; // 5m grace so fast local clocks never unlock hard locks before fresh RPC
export const RESET_ROLLOVER_HYSTERESIS_MS = 150_000; // ±2.5m provider jitter tolerance without modulo-5m boundary splits (Q12)
export const WEEKLY_RESET_ROLLOVER_HYSTERESIS_MS = 60 * 60_000; // ±60m weekly/7d cross-device reset drift tolerance (Q45)

export function quotaWindowHysteresisMs(bucketId?: string): number {
  return bucketId && /(?:^|[-_])(weekly|7d)$/i.test(bucketId)
    ? WEEKLY_RESET_ROLLOVER_HYSTERESIS_MS
    : RESET_ROLLOVER_HYSTERESIS_MS;
}

/**
 * Normalizes a quota window reset timestamp without arbitrary modulo-5m rounding (Q12).
 * Matches `packages/cf-hub/src/types.ts`.
 */
export function normalizeWindowResetAtMs(
  rawMs: number | null | undefined,
): number {
  if (
    rawMs === null ||
    rawMs === undefined ||
    !Number.isFinite(rawMs) ||
    rawMs <= 0
  ) {
    return 0;
  }
  return Math.round(rawMs);
}

/**
 * Returns `true` only when `candidateMs` advances past `existingMs` by more than
 * `RESET_ROLLOVER_HYSTERESIS_MS` (`150_000` ms), preventing provider clock jitter across
 * 5-minute boundaries from falsely splitting a single quota window (Q12).
 */
export function isNewQuotaWindow(
  candidateMs: number | null | undefined,
  existingMs: number | null | undefined,
  bucketId?: string,
): boolean {
  const normCandidate = normalizeWindowResetAtMs(candidateMs);
  const normExisting = normalizeWindowResetAtMs(existingMs);
  if (normCandidate <= 0) return false;
  if (normExisting <= 0) return true;
  return normCandidate > normExisting + quotaWindowHysteresisMs(bucketId);
}

/**
 * Returns `true` when two reset timestamps represent the same quota window within
 * bucket-appropriate hysteresis (`±150s` for 5h, `±60m` for weekly/7d), matching `packages/cf-hub/src/types.ts`.
 */
export function isSameQuotaWindow(
  aMs: number | null | undefined,
  bMs: number | null | undefined,
  bucketId?: string,
): boolean {
  const normA = normalizeWindowResetAtMs(aMs);
  const normB = normalizeWindowResetAtMs(bMs);
  if (normA === 0 || normB === 0) return normA === normB;
  return Math.abs(normA - normB) <= quotaWindowHysteresisMs(bucketId);
}

// ============================================================================
// 0. Unified 6-Tier Quota Alert Single Source of Truth (v0.4.0)
// Thresholds (usedPct): L1 <50, L2 50-69, L3 70-84, L4 85-94, L5 95-99, L6 >=100
// ============================================================================

export const QUOTA_TIER_THRESHOLDS = Object.freeze({
  L1_MAX_EXCLUSIVE: 50,
  L2_MIN: 50,
  L3_MIN: 70,
  L4_MIN: 85,
  L5_MIN: 95,
  L6_MIN: 100,
} as const);

export interface QuotaAlertTierInfo {
  readonly tier: QuotaAlertTierId;
  readonly levelNum: 1 | 2 | 3 | 4 | 5 | 6;
  readonly minUsedPct: number;
  readonly maxUsedPct: number | null;
  readonly colorHex: string;
  readonly bgTint: string;
  readonly emoji: string;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly shortHintZh: string;
  readonly shortHintEn: string;
  /** True when official remaining <= 1% (10,000 PPM) or unexpected Prompt Credits drop occurred. */
  readonly creditHardLockActive?: boolean;
}

export const QUOTA_ALERT_TIERS: Readonly<Record<QuotaAlertTierId, QuotaAlertTierInfo>> = {
  L1_ABUNDANT: {
    tier: "L1_ABUNDANT",
    levelNum: 1,
    minUsedPct: 0,
    maxUsedPct: 49,
    colorHex: "#10B981",
    bgTint: "rgba(16, 185, 129, 0.14)",
    emoji: "🟢",
    labelZh: "充裕",
    labelEn: "Plenty",
    shortHintZh: "额度充裕，放心使用",
    shortHintEn: "Plenty of quota available",
  },
  L2_STEADY: {
    tier: "L2_STEADY",
    levelNum: 2,
    minUsedPct: 50,
    maxUsedPct: 69,
    colorHex: "#0EA5E9",
    bgTint: "rgba(14, 165, 233, 0.14)",
    emoji: "🔵",
    labelZh: "正常",
    labelEn: "Normal",
    shortHintZh: "节奏正常，平稳推进",
    shortHintEn: "Normal healthy pace",
  },
  L3_NOTICE: {
    tier: "L3_NOTICE",
    levelNum: 3,
    minUsedPct: 70,
    maxUsedPct: 84,
    colorHex: "#EAB308",
    bgTint: "rgba(234, 179, 8, 0.16)",
    emoji: "🟡",
    labelZh: "注意",
    labelEn: "Notice",
    shortHintZh: "已用过七成，注意长任务与并发",
    shortHintEn: "Over 70% used; watch concurrency",
  },
  L4_WARNING: {
    tier: "L4_WARNING",
    levelNum: 4,
    minUsedPct: 85,
    maxUsedPct: 94,
    colorHex: "#F97316",
    bgTint: "rgba(249, 115, 22, 0.16)",
    emoji: "🟠",
    labelZh: "预警",
    labelEn: "Warning",
    shortHintZh: "进入预警区，建议错峰或精简调用",
    shortHintEn: "Approaching limit; pace carefully",
  },
  L5_CRITICAL: {
    tier: "L5_CRITICAL",
    levelNum: 5,
    minUsedPct: 95,
    maxUsedPct: 99,
    colorHex: "#EF4444",
    bgTint: "rgba(239, 68, 68, 0.18)",
    emoji: "🔴",
    labelZh: "危急",
    labelEn: "Critical",
    shortHintZh: "即将触顶！可提前发起临时提额审批",
    shortHintEn: "Critically low! Request temporary override if needed",
  },
  L6_LOCKED: {
    tier: "L6_LOCKED",
    levelNum: 6,
    minUsedPct: 100,
    maxUsedPct: null,
    colorHex: "#BE123C",
    bgTint: "rgba(190, 18, 60, 0.22)",
    emoji: "🟣",
    labelZh: "已锁定",
    labelEn: "Locked",
    shortHintZh: "已达限额，可申请家庭投票临时提额",
    shortHintEn: "Limit reached; request family override vote",
  },
};

/**
 * Single Source of Truth spec exported for all downstream surfaces (`hooks`, `mcp-app`, `sidecars`, `web`).
 */
export const QUOTA_TIER_SPEC = Object.freeze({
  version: "0.4.0",
  thresholds: QUOTA_TIER_THRESHOLDS,
  creditHardLockRemainingPpm: 10_000,
  orderedTiers: Object.freeze([
    QUOTA_ALERT_TIERS.L1_ABUNDANT,
    QUOTA_ALERT_TIERS.L2_STEADY,
    QUOTA_ALERT_TIERS.L3_NOTICE,
    QUOTA_ALERT_TIERS.L4_WARNING,
    QUOTA_ALERT_TIERS.L5_CRITICAL,
    QUOTA_ALERT_TIERS.L6_LOCKED,
  ] as const),
  byId: QUOTA_ALERT_TIERS,
});

export function formatQuotaTierLabel(
  tierId: QuotaAlertTierId,
  locale: UiLocale = "zh-CN",
): string {
  const info = QUOTA_ALERT_TIERS[tierId];
  return locale === "en" ? info.labelEn : info.labelZh;
}

/**
 * Classifies Antigravity quota usage into the unified 6-tier alert scale (`50/70/85/95/100%`):
 * - `remainingPpm <= 10_000` (1%) stays `L5_CRITICAL` unless `hardLocked === true` or `effectiveUsedPct >= 100`,
 *   and always exposes `creditHardLockActive: boolean` so UIs can show the Zero-Credit-Burn protection badge.
 */
export function classifyQuotaAlertTier(params: {
  utilizationPpm?: number | null;
  officialRemainingPpm?: number | null;
  hardLocked?: boolean;
  promptCreditsUnexpectedDrop?: boolean;
}): QuotaAlertTierInfo & { readonly creditHardLockActive: boolean } {
  const memberUsedPct =
    typeof params.utilizationPpm === "number" && Number.isFinite(params.utilizationPpm)
      ? Math.max(0, params.utilizationPpm / 10_000)
      : 0;
  const poolUsedPct =
    typeof params.officialRemainingPpm === "number" &&
    Number.isFinite(params.officialRemainingPpm)
      ? Math.max(0, (PPM_SCALE - params.officialRemainingPpm) / 10_000)
      : 0;
  const effectiveUsedPct = Math.max(memberUsedPct, poolUsedPct);
  const creditHardLockActive =
    Boolean(params.promptCreditsUnexpectedDrop) ||
    (typeof params.officialRemainingPpm === "number" &&
      Number.isFinite(params.officialRemainingPpm) &&
      params.officialRemainingPpm <= 10_000);

  let base: QuotaAlertTierInfo;
  if (params.hardLocked || effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L6_MIN) {
    base = QUOTA_ALERT_TIERS.L6_LOCKED;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L5_MIN) {
    base = QUOTA_ALERT_TIERS.L5_CRITICAL;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L4_MIN) {
    base = QUOTA_ALERT_TIERS.L4_WARNING;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L3_MIN) {
    base = QUOTA_ALERT_TIERS.L3_NOTICE;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L2_MIN) {
    base = QUOTA_ALERT_TIERS.L2_STEADY;
  } else {
    base = QUOTA_ALERT_TIERS.L1_ABUNDANT;
  }

  return {
    ...base,
    creditHardLockActive,
  };
}

// ============================================================================
// 1. Dynamic Multi-Bucket Normalization & `likelyReset` Immutable Snapshot Rule
// ============================================================================

export interface RawLsQuotaSummaryLike {
  response?: {
    groups?: Array<{
      groupName?: string;
      buckets?: Array<{
        bucketId?: string;
        displayName?: string;
        window?: string;
        remainingFraction?: number;
        resetTime?: string;
      }>;
    }>;
  };
  command?: {
    data?: {
      groups?: Array<{
        group_name?: string;
        groupName?: string;
        buckets?: Array<{
          id?: string;
          name?: string;
          bucket_id?: string;
          bucketId?: string;
          display_name?: string;
          displayName?: string;
          window?: string;
          remaining_fraction?: number;
          remainingFraction?: number;
          reset_time?: string;
          resetTime?: string;
        }>;
      }>;
    };
  };
}

function sanitizeBucketId(rawId: string): string {
  return rawId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "-")
    .slice(0, 48);
}

/**
 * Dynamically normalizes either local LS Connect `RetrieveUserQuotaSummary` JSON or
 * `agy.exe usage --json` CLI output without locking to 4 hardcoded buckets (`docs/02` §2.3(1)).
 * Preserves immutable `remainingFraction` when `resetAtMs <= nowMs`, marking only that bucket `likelyReset: true`.
 */
export function normalizeOfficialQuotaBuckets(
  raw: RawLsQuotaSummaryLike,
  nowMs: number = Date.now(),
): LocalQuotaBucketState[] {
  const groups = raw.response?.groups ?? raw.command?.data?.groups ?? [];
  const results: LocalQuotaBucketState[] = [];

  for (const grp of groups) {
    const groupName =
      (grp as { groupName?: string; group_name?: string }).groupName ??
      (grp as { group_name?: string }).group_name ??
      "Models";
    const buckets = grp.buckets ?? [];

    for (const b of buckets) {
      const rawId =
        (b as { bucketId?: string; bucket_id?: string }).bucketId ??
        (b as { bucket_id?: string }).bucket_id ??
        (b as { id?: string }).id ??
        "";
      if (typeof rawId !== "string") continue;
      const bucketId = sanitizeBucketId(rawId);
      // Strictly tracks Antigravity model quota pools only — ignore any Flow credit buckets
      if (bucketId.length < 2 || isFlowBucket(bucketId)) {
        continue;
      }

      const rawFrac =
        (b as { remainingFraction?: number; remaining_fraction?: number })
          .remainingFraction ??
        (b as { remaining_fraction?: number }).remaining_fraction;
      if (typeof rawFrac !== "number" || !Number.isFinite(rawFrac)) continue;
      const remainingFraction = Math.min(1, Math.max(0, rawFrac));
      const remainingPpm = Math.round(remainingFraction * PPM_SCALE);

      const rawReset =
        (b as { resetTime?: string; reset_time?: string }).resetTime ??
        (b as { reset_time?: string }).reset_time ??
        null;
      const parsedMs =
        typeof rawReset === "string" && rawReset.trim().length > 0
          ? Date.parse(rawReset)
          : Number.NaN;
      const resetAtMs = Number.isFinite(parsedMs) ? parsedMs : null;
      const resetTimeIso = resetAtMs !== null ? new Date(resetAtMs).toISOString() : null;

      const untouched = remainingPpm === PPM_SCALE && resetAtMs === null;
      // Immutable snapshot rule (`likelyReset`): never overwrite remainingFraction to 1.0 before RPC confirms new window
      const likelyReset = resetAtMs !== null && resetAtMs <= nowMs;

      const displayName =
        (b as { displayName?: string; display_name?: string }).displayName ??
        (b as { display_name?: string }).display_name ??
        (b as { name?: string }).name ??
        bucketId;
      const windowStr =
        b.window ?? (/-(weekly|7d)$/i.test(bucketId) ? "7d" : "5h");

      // Prefer a current reading, then the lower balance on duplicate provider rows.
      const prior = results.findIndex(row => row.bucketId === bucketId);
      if (prior !== -1) {
        const prev = results[prior];
        if (prev.likelyReset !== likelyReset ? likelyReset : prev.remainingPpm < remainingPpm ||
          (prev.remainingPpm === remainingPpm && (prev.resetAtMs ?? 0) >= (resetAtMs ?? 0))) continue;
        results.splice(prior, 1);
      }
      results.push({
        bucketId,
        displayName,
        groupName,
        window: windowStr,
        remainingFraction,
        remainingPpm,
        resetTimeIso,
        resetAtMs,
        untouched,
        likelyReset,
      });
    }
  }

  return results;
}

// ============================================================================
// 2. Account Transition Guard (`canRecordQuota`) & Remote Gap Isolation (`hasRemoteGap`)
// ============================================================================

/**
 * Prevents Chimera / mid-switch quota misattribution (`audit/02` §1.2(2)5):
 * quota samples can only be recorded when `pendingSwitch === false` and LS identity matches confirmed storage identity.
 */
export function canRecordQuota(params: {
  pendingSwitch: boolean;
  lsAccountBlindId: string | null;
  confirmedStorageAccountBlindId: string | null;
}): boolean {
  if (params.pendingSwitch) {
    return false;
  }
  if (!params.lsAccountBlindId || !params.confirmedStorageAccountBlindId) {
    return false;
  }
  return (
    params.lsAccountBlindId.toLowerCase() ===
    params.confirmedStorageAccountBlindId.toLowerCase()
  );
}

export const MIN_WEEKLY_CALIBRATION_DELTA_PPM = 5_000; // >= 0.5% weekly drop
export const MIN_FIVE_HOUR_CALIBRATION_DELTA_PPM = 15_000; // >= 1.5% 5h drop
export const REMOTE_GAP_DETECTION_DELTA_PPM = 10_000; // >= 1.0% drop with 0 local steps
export const MIN_CALIBRATION_FULL_POOL_MICRO_USD = 500_000; // $0.50 sanity floor
export const MAX_CALIBRATION_FULL_POOL_MICRO_USD = 5_000_000_000; // $5,000 ceiling (supports Google AI Ultra 20x $1,500-$2,100 weekly pools)

export interface QuotaSegmentAnalysis {
  readonly deltaPpm: number;
  readonly windowResetJump: boolean;
  /** True when shared pool dropped `>= 1%` (`10,000 PPM`) while local machine recorded `0` steps (consumed by another family member!). */
  readonly hasRemoteGap: boolean;
  /** True when concurrent peer activity or unverified solo state blocks local single-device calibration (Q37). */
  readonly soloGateBlocked: boolean;
  readonly eligibleForLocalCalibration: boolean;
  readonly estimatedFullPoolMicroUsd: number | null;
}

/**
 * Analyzes two consecutive quota checkpoints for a bucket (`audit/02` §1.2(2)2, Q12 hysteresis & Q37 solo gating):
 * - Uses `isNewQuotaWindow` (`RESET_ROLLOVER_HYSTERESIS_MS = 150_000` ms) so minor provider jitter across
 *   5-minute boundaries never falsely splits a calibration segment (Q12).
 * - Supports explicit solo-active gating flags (`otherActiveAuthorizedCount`, `hasActivePeerLeases`,
 *   `soloActiveVerified`, `requireVerifiedSolo`) so concurrent multi-device spend never poisons local calibration (Q37).
 * - Weekly/7d buckets qualify at `>= 5,000 PPM` (`0.5%`) drop; 5h/other buckets qualify at `>= 15,000 PPM` (`1.5%`) drop.
 * - Enforces `$0.50 .. $5,000.00` (`500_000 .. 5_000_000_000` micro-USD) `impliedFull` sanity bounds.
 */
export function analyzeQuotaCheckpointSegment(params: {
  bucketId?: string;
  window?: string;
  prevRemainingPpm: number;
  prevResetAtMs: number | null;
  currRemainingPpm: number;
  currResetAtMs: number | null;
  localSegmentStepsCount: number;
  localSegmentCostMicroUsd: number;
  /** Q37 solo-active gate: number of other active authorized members/devices (if > 0, blocks local calibration). */
  otherActiveAuthorizedCount?: number;
  /** Q37 solo-active gate: true when another member's active lease overlaps this pool/window. */
  hasActivePeerLeases?: boolean;
  /** Q37 solo-active gate: explicit solo verification flag (`false` blocks local calibration). */
  soloActiveVerified?: boolean;
  /** Q37 strict gate: when `true`, requires `soloActiveVerified === true` before allowing local calibration. */
  requireVerifiedSolo?: boolean;
}): QuotaSegmentAnalysis {
  const jumpPpm = params.currRemainingPpm - params.prevRemainingPpm;
  const resetAdvanced =
    params.prevResetAtMs !== null &&
    params.currResetAtMs !== null &&
    isNewQuotaWindow(params.currResetAtMs, params.prevResetAtMs, params.bucketId);

  // >= +15% upward jump or hysteresis-confirmed new reset timestamp indicates window reset
  const windowResetJump = jumpPpm >= 150_000 || resetAdvanced;
  if (windowResetJump) {
    return {
      deltaPpm: 0,
      windowResetJump: true,
      hasRemoteGap: false,
      soloGateBlocked: false,
      eligibleForLocalCalibration: false,
      estimatedFullPoolMicroUsd: null,
    };
  }

  const deltaPpm = Math.max(0, params.prevRemainingPpm - params.currRemainingPpm);
  const hasRemoteGap =
    deltaPpm >= REMOTE_GAP_DETECTION_DELTA_PPM &&
    params.localSegmentStepsCount === 0;

  const soloGateBlocked =
    (typeof params.otherActiveAuthorizedCount === "number" &&
      Number.isFinite(params.otherActiveAuthorizedCount) &&
      params.otherActiveAuthorizedCount > 0) ||
    params.hasActivePeerLeases === true ||
    params.soloActiveVerified === false ||
    (params.requireVerifiedSolo === true && params.soloActiveVerified !== true);

  const isWeekly =
    params.window === "7d" ||
    params.window === "weekly" ||
    (typeof params.bucketId === "string" && /-(weekly|7d)$/i.test(params.bucketId));
  const minCalibrationDeltaPpm = isWeekly
    ? MIN_WEEKLY_CALIBRATION_DELTA_PPM
    : MIN_FIVE_HOUR_CALIBRATION_DELTA_PPM;

  const rawEstimatedFullPoolMicroUsd =
    deltaPpm >= minCalibrationDeltaPpm &&
    !hasRemoteGap &&
    !soloGateBlocked &&
    params.localSegmentStepsCount >= 3 &&
    params.localSegmentCostMicroUsd > 0
      ? Math.round((params.localSegmentCostMicroUsd * PPM_SCALE) / deltaPpm)
      : null;

  const withinSanityBounds =
    rawEstimatedFullPoolMicroUsd !== null &&
    rawEstimatedFullPoolMicroUsd >= MIN_CALIBRATION_FULL_POOL_MICRO_USD &&
    rawEstimatedFullPoolMicroUsd <= MAX_CALIBRATION_FULL_POOL_MICRO_USD;

  const eligibleForLocalCalibration = withinSanityBounds;
  const estimatedFullPoolMicroUsd = withinSanityBounds
    ? rawEstimatedFullPoolMicroUsd
    : null;

  return {
    deltaPpm,
    windowResetJump: false,
    hasRemoteGap,
    soloGateBlocked,
    eligibleForLocalCalibration,
    estimatedFullPoolMicroUsd,
  };
}

// ============================================================================
// 3. 7-Day Weekly Pace Autopilot (`weeklyPaceSummary`, docs/02 §3.6)
// ============================================================================

export type WeeklyPaceStatus =
  | "untouched"
  | "early"
  | "steady"
  | "fast"
  | "surplus";

export interface WeeklyPaceSummary {
  readonly status: WeeklyPaceStatus;
  readonly remainingFraction: number;
  readonly usedFraction: number;
  readonly elapsedFraction: number;
  /** Positive means burning faster than linear 7-day schedule; negative means ahead with surplus. */
  readonly paceDeltaFraction: number;
  readonly daysUntilReset: number;
  readonly dailyBudgetFraction: number;
  readonly projectedDaysLeft: number | null;
  readonly willExhaustEarly: boolean;
}

export function weeklyPaceSummary(params: {
  remainingPpm: number;
  resetAtMs: number | null;
  nowMs?: number;
  /** Optional recent 24h burn fraction (`0..1`) for EWMA-smoothed projection (`B-42`). */
  recent24hBurnFraction?: number | null;
  /** Optional weekday/weekend weight multiplier (e.g. 1.2 on workdays, 0.7 on weekends). */
  weekdayWeight?: number | null;
}): WeeklyPaceSummary {
  const nowMs = params.nowMs ?? Date.now();
  const remainingFraction = Math.min(
    1,
    Math.max(0, params.remainingPpm / PPM_SCALE),
  );
  const usedFraction = 1 - remainingFraction;

  if (params.remainingPpm >= PPM_SCALE && params.resetAtMs === null) {
    return {
      status: "untouched",
      remainingFraction: 1,
      usedFraction: 0,
      elapsedFraction: 0,
      paceDeltaFraction: 0,
      daysUntilReset: 7,
      dailyBudgetFraction: 1 / 7,
      projectedDaysLeft: null,
      willExhaustEarly: false,
    };
  }

  const resetAtMs = params.resetAtMs ?? nowMs + SEVEN_DAYS_MS;
  const remainingMs = Math.max(0, resetAtMs - nowMs);
  const daysUntilReset = remainingMs / 86_400_000;
  const cycleStartMs = resetAtMs - SEVEN_DAYS_MS;
  const elapsedFraction = Math.min(
    1,
    Math.max(0, (nowMs - cycleStartMs) / SEVEN_DAYS_MS),
  );
  const paceDeltaFraction = usedFraction - elapsedFraction;
  const weight =
    typeof params.weekdayWeight === "number" &&
    Number.isFinite(params.weekdayWeight) &&
    params.weekdayWeight > 0.2 &&
    params.weekdayWeight < 3
      ? params.weekdayWeight
      : 1;
  const dailyBudgetFraction =
    daysUntilReset > 0.05
      ? Math.min(1, (remainingFraction / daysUntilReset) * weight)
      : remainingFraction;

  const elapsedDays = elapsedFraction * 7;
  const fullCycleAvgDailyBurn = elapsedDays > 0.05 ? usedFraction / elapsedDays : 0;
  const effectiveDailyBurn =
    typeof params.recent24hBurnFraction === "number" &&
    Number.isFinite(params.recent24hBurnFraction) &&
    params.recent24hBurnFraction >= 0
      ? fullCycleAvgDailyBurn * 0.4 + params.recent24hBurnFraction * 0.6
      : fullCycleAvgDailyBurn;
  const projectedDaysLeft =
    effectiveDailyBurn > 0.001 ? remainingFraction / effectiveDailyBurn : null;
  const willExhaustEarly =
    projectedDaysLeft !== null && projectedDaysLeft < daysUntilReset - 0.5;

  let status: WeeklyPaceStatus;
  if (usedFraction <= 0.005) {
    status = "untouched";
  } else if (elapsedFraction < 0.08 && usedFraction < 0.2) {
    status = "early";
  } else if (paceDeltaFraction > 0.12 || willExhaustEarly) {
    status = "fast";
  } else if (paceDeltaFraction < -0.15) {
    status = "surplus";
  } else {
    status = "steady";
  }

  return {
    status,
    remainingFraction,
    usedFraction,
    elapsedFraction,
    paceDeltaFraction,
    daysUntilReset,
    dailyBudgetFraction,
    projectedDaysLeft,
    willExhaustEarly,
  };
}

// ============================================================================
// 3.5 EWMA Burn-Rate / Runway ETA, Binding Bucket, Gemini Fallback & 10m Spike
// ============================================================================

export interface BurnRateSamplePoint {
  readonly sampledAtMs: number;
  readonly remainingPpm: number;
  readonly resetAtMs: number | null;
}

/**
 * Computes continuous-time EWMA burn rate (`estBurnPpmPerMin`) with `alpha = 1 - Math.exp(-dtMin / tauMin)`,
 * idle exponential decay from the last sample to `nowMs`, and `resetAtMs` shift detection (`>60_000 ms`) (`B-42` / `P2-2`).
 */
export function computeBucketBurnRateEwma(params: {
  bucketId: string;
  samples: readonly BurnRateSamplePoint[];
  currentRemainingPpm: number;
  resetAtMs: number | null;
  nowMs?: number;
  tauMin?: number;
}): BucketBurnRateSummary {
  const nowMs = params.nowMs ?? Date.now();
  const tauMin =
    typeof params.tauMin === "number" &&
    Number.isFinite(params.tauMin) &&
    params.tauMin > 0
      ? params.tauMin
      : 10;
  const windowStartMs = nowMs - 60 * 60_000;
  const recent = params.samples
    .filter((s) => s.sampledAtMs >= windowStartMs && s.sampledAtMs <= nowMs)
    .sort((a, b) => a.sampledAtMs - b.sampledAtMs);

  let ewmaPpmPerMin = 0;
  let validIntervals = 0;
  let lastValidSampleAtMs: number | null = null;

  for (let i = 1; i < recent.length; i++) {
    const prev = recent[i - 1]!;
    const curr = recent[i]!;
    const dtMin = (curr.sampledAtMs - prev.sampledAtMs) / 60_000;
    if (dtMin < 0.25) continue;
    // Detect window reset via EITHER >=10% remaining jump OR resetAtMs shift beyond Q12 hysteresis (>150s)!
    const resetShifted =
      prev.resetAtMs !== null &&
      curr.resetAtMs !== null &&
      !isSameQuotaWindow(prev.resetAtMs, curr.resetAtMs, params.bucketId);
    if (curr.remainingPpm - prev.remainingPpm >= 100_000 || resetShifted) {
      ewmaPpmPerMin = 0;
      validIntervals = 0;
      lastValidSampleAtMs = curr.sampledAtMs;
      continue;
    }
    const drop = Math.max(0, prev.remainingPpm - curr.remainingPpm);
    const rate = drop / dtMin;
    // Continuous-time exponential decay normalized by interval duration `dtMin`
    const alpha = 1 - Math.exp(-dtMin / tauMin);
    ewmaPpmPerMin =
      validIntervals === 0 ? rate : alpha * rate + (1 - alpha) * ewmaPpmPerMin;
    validIntervals += 1;
    lastValidSampleAtMs = curr.sampledAtMs;
  }

  // Detect reset shift between last historical sample and live `params.resetAtMs`
  const lastSample = recent.length > 0 ? recent[recent.length - 1]! : null;
  if (
    lastSample &&
    lastSample.resetAtMs !== null &&
    params.resetAtMs !== null &&
    !isSameQuotaWindow(params.resetAtMs, lastSample.resetAtMs, params.bucketId)
  ) {
    ewmaPpmPerMin = 0;
  } else if (lastValidSampleAtMs !== null && nowMs > lastValidSampleAtMs) {
    // Apply continuous-time idle decay from last sample to `nowMs`
    const idleMin = (nowMs - lastValidSampleAtMs) / 60_000;
    if (idleMin > 0) {
      ewmaPpmPerMin *= Math.exp(-idleMin / tauMin);
    }
  }

  const roundedRate = Number(Math.max(0, ewmaPpmPerMin).toFixed(2));
  const minutesToExhaust =
    roundedRate >= 50
      ? Number((Math.max(0, params.currentRemainingPpm) / roundedRate).toFixed(1))
      : null;
  const projectedExhaustAtMs =
    minutesToExhaust !== null
      ? Math.round(nowMs + minutesToExhaust * 60_000)
      : null;
  const willExhaustBeforeReset =
    projectedExhaustAtMs !== null &&
    params.resetAtMs !== null &&
    params.resetAtMs > nowMs &&
    projectedExhaustAtMs < params.resetAtMs;

  return {
    bucketId: params.bucketId,
    estBurnPpmPerMin: roundedRate,
    projectedExhaustAtMs,
    minutesToExhaust,
    willExhaustBeforeReset,
    sampleCount: recent.length,
  };
}

/**
 * 10-minute rolling ΔPPM spike detector (`B-34`): detects runaway loops or prompt-cache collapse snowballs.
 */
export function detectShortWindowSpike(params: {
  bucketId: string;
  samples: readonly BurnRateSamplePoint[];
  nowMs?: number;
  windowMinutes?: number;
  thresholdPpm?: number;
}): SpikeAlertState | null {
  const nowMs = params.nowMs ?? Date.now();
  const windowMinutes = Math.max(1, Math.min(60, params.windowMinutes ?? 10));
  const thresholdPpm = params.thresholdPpm ?? 200_000; // >= 20% drop in 10 minutes
  const cutoffMs = nowMs - windowMinutes * 60_000;
  const inWindow = params.samples
    .filter((s) => s.sampledAtMs >= cutoffMs && s.sampledAtMs <= nowMs)
    .sort((a, b) => a.sampledAtMs - b.sampledAtMs);
  if (inWindow.length < 2) {
    return null;
  }

  let peakPpm = inWindow[0]!.remainingPpm;
  let maxDropPpm = 0;
  for (let i = 1; i < inWindow.length; i++) {
    const curr = inWindow[i]!;
    if (curr.remainingPpm - inWindow[i - 1]!.remainingPpm >= 100_000) {
      // Window reset jump -> reset peak tracking
      peakPpm = curr.remainingPpm;
      continue;
    }
    if (curr.remainingPpm > peakPpm) {
      peakPpm = curr.remainingPpm;
    }
    const drop = Math.max(0, peakPpm - curr.remainingPpm);
    if (drop > maxDropPpm) {
      maxDropPpm = drop;
    }
  }

  if (maxDropPpm < thresholdPpm) {
    return null;
  }
  return {
    active: true,
    bucketId: params.bucketId,
    deltaPpm: Math.min(PPM_SCALE, Math.round(maxDropPpm)),
    windowMinutes,
    detectedAtMs: nowMs,
  };
}

export const FALLBACK_HINT_MAX_SAMPLE_AGE_MS = 15 * 60_000; // 15-minute official sample freshness gate
export const FALLBACK_SOURCE_LOW_PCT = 25;
export const FALLBACK_TARGET_ADVISORY_MIN_PPM = 600_000; // >= 60% target remaining for proactive low-pool advisory
export const FALLBACK_TARGET_SAFETY_FLOOR_PPM = 150_000; // > 15% target remaining when source pool is personally exhausted/locked

export interface FallbackHintOptions {
  /** Member's personal budgets (5h and weekly) used to verify BOTH windows on the alternative pool. */
  readonly myBucketBudgets?: readonly MemberBucketBudgetView[];
  /** Official sample observation timestamp (ms); stale (>15m) or null marks target as `needsRefresh`. */
  readonly quotaUpdatedAtMs?: number | null;
  /** Optional per-pool sample observation timestamps (`{ gemini?: number | null; "3p"?: number | null }`). */
  readonly poolSampleUpdatedAtMs?: Partial<Record<"gemini" | "3p", number | null>>;
  /** Maximum official sample age (ms) considered fresh. Defaults to 15 minutes (`900_000`). */
  readonly maxSampleAgeMs?: number;
  /** Current active model's pool group (`"3p"` or `"gemini"`). If omitted, evaluates whichever pool is strained. */
  readonly sourcePoolGroup?: ModelBucketGroup | null;
  /** Active runtime mode; `"restricted_family"` is account-wide and never suggests switching. */
  readonly mode?: QuotaStateSnapshot["mode"];
  /** Paid Prompt Credits unexpected drop lock (account-wide -> never suggest switching). */
  readonly promptCreditsUnexpectedDrop?: boolean;
  /** Zero-Credit-Burn protection enabled (default `true` -> target must stay above 1% / `10_000` PPM). */
  readonly zeroCreditBurnEnabled?: boolean;
  /** Explicit account/pool Zero-Credit-Burn lock state -> never suggest switching when active. */
  readonly zeroCreditBurnLocked?: boolean;
  /** Explicit server-issued locked buckets (a locked target pool is never suggested). */
  readonly lockedBuckets?: readonly string[];
  /** Optional clock offset (ms) for aligning local `nowMs` with server `windowResetAtMs`. */
  readonly clockOffsetMs?: number;
  /** Optional full snapshot context (used for `currentMemberBudget` freshness bounds when provided). */
  readonly snapshot?: QuotaStateSnapshot;
  /** Optional custom official safety floor in PPM for the alternative pool. */
  readonly targetSafetyFloorPpm?: number;
}

type FallbackPoolKind = "3p" | "gemini";

function pickTightestBucket(
  candidates: readonly LocalQuotaBucketState[],
): LocalQuotaBucketState | undefined {
  if (candidates.length === 0) return undefined;
  return [...candidates].sort((a, b) => {
    if (a.remainingPpm !== b.remainingPpm) {
      return a.remainingPpm - b.remainingPpm;
    }
    const aWeekly = a.window === "7d" || a.bucketId.includes("weekly") ? 0 : 1;
    const bWeekly = b.window === "7d" || b.bucketId.includes("weekly") ? 0 : 1;
    return aWeekly - bWeekly;
  })[0];
}

function getPoolPersonalBudgets(
  pool: FallbackPoolKind,
  allBudgets: readonly MemberBucketBudgetView[] | undefined,
  poolBuckets: readonly LocalQuotaBucketState[],
  evalNowMs: number,
  localNowMs: number,
  snapshot: QuotaStateSnapshot | undefined,
): {
  readonly budgets: MemberBucketBudgetView[];
  readonly anyBlocked: boolean;
  readonly anyRestricted: boolean;
  readonly minHeadroomPpm: number | null;
} {
  if (!allBudgets || allBudgets.length === 0) {
    return {
      budgets: [],
      anyBlocked: false,
      anyRestricted: false,
      minHeadroomPpm: null,
    };
  }
  const prefix = `${pool}-`;
  const matching = allBudgets.filter(
    (b) => b.bucketId === pool || b.bucketId.startsWith(prefix),
  );
  const resolved: MemberBucketBudgetView[] = [];
  let anyBlocked = false;
  let anyRestricted = false;
  let minHeadroomPpm: number | null = null;

  for (const raw of matching) {
    const matchedBucket = poolBuckets.find((b) => b.bucketId === raw.bucketId);
    const effectiveBudget = snapshot
      ? currentMemberBudget(raw, matchedBucket, evalNowMs, snapshot, localNowMs)
      : raw;
    if (!effectiveBudget) {
      continue;
    }
    // Skip clearly expired windows when snapshot wasn't supplied
    if (
      !snapshot &&
      effectiveBudget.windowResetAtMs > 0 &&
      effectiveBudget.windowResetAtMs + HARD_LOCK_CLOCK_GRACE_MS <= evalNowMs
    ) {
      continue;
    }
    resolved.push(effectiveBudget);
    const eff = computeEffectiveMemberBudget({
      ...effectiveBudget,
      nowMs: evalNowMs,
      serverElasticFrozen: effectiveBudget.elasticFrozen,
    });
    const isRestricted =
      effectiveBudget.limitStatus === "restricted" ||
      (effectiveBudget.allocatedPpm <= 0 &&
        (effectiveBudget.approvedExtraPpm ?? 0) <= 0) ||
      eff.effectiveCeilingPpm <= 0;
    if (isRestricted) {
      anyRestricted = true;
      anyBlocked = true;
      minHeadroomPpm = 0;
      continue;
    }
    const isExhausted =
      effectiveBudget.myUsedPpm >= eff.effectiveCeilingPpm ||
      eff.remainingMemberPpm <= 0 ||
      effectiveBudget.limitStatus === "at_exact_limit" ||
      effectiveBudget.limitStatus === "exceeded" ||
      effectiveBudget.limitStatus === "elastic_frozen" ||
      effectiveBudget.limitStatus === "pool_exhausted";
    if (isExhausted && !effectiveBudget.deferredPersonalLock) {
      anyBlocked = true;
      minHeadroomPpm = 0;
    } else {
      minHeadroomPpm =
        minHeadroomPpm === null
          ? eff.remainingMemberPpm
          : Math.min(minHeadroomPpm, eff.remainingMemberPpm);
    }
  }

  return {
    budgets: resolved,
    anyBlocked,
    anyRestricted,
    minHeadroomPpm,
  };
}

function isPoolOfficialSampleFresh(
  pool: FallbackPoolKind,
  poolBuckets: readonly LocalQuotaBucketState[],
  nowMs: number,
  options: FallbackHintOptions | undefined,
): boolean {
  if (poolBuckets.length === 0) {
    return false;
  }
  // Any bucket with elapsed resetAtMs / likelyReset needs a fresh official RPC before promising availability
  for (const b of poolBuckets) {
    if (b.likelyReset || (b.resetAtMs !== null && b.resetAtMs <= nowMs)) {
      return false;
    }
  }
  const maxAgeMs = options?.maxSampleAgeMs ?? FALLBACK_HINT_MAX_SAMPLE_AGE_MS;
  let sampleTs: number | null | undefined;
  if (options?.poolSampleUpdatedAtMs && pool in options.poolSampleUpdatedAtMs) {
    sampleTs = options.poolSampleUpdatedAtMs[pool];
  } else if (options && "quotaUpdatedAtMs" in options) {
    sampleTs = options.quotaUpdatedAtMs;
  } else if (options?.snapshot) {
    sampleTs = options.snapshot.quotaUpdatedAtMs ?? options.snapshot.updatedAtMs;
  } else {
    // Legacy 2-argument call without explicit timestamps assumes freshly observed buckets
    return true;
  }
  if (typeof sampleTs !== "number" || !Number.isFinite(sampleTs) || sampleTs <= 0) {
    return false;
  }
  if (sampleTs > nowMs + RESET_ROLLOVER_HYSTERESIS_MS) {
    return false;
  }
  return nowMs - sampleTs <= maxAgeMs;
}

/**
 * Identifies the true binding bottleneck bucket (5h vs weekly) and produces a safe, bidirectional,
 * purely advisory alternative-pool hint (`3p <-> gemini`):
 * - Evaluates BOTH `3p -> gemini` AND `gemini -> 3p`.
 * - Never promises availability when the target pool's official sample is stale/missing (`>15m` -> `needsRefresh: true`, `targetFresh: false`).
 * - Requires target pool official remaining > safety floor, no paid-credit / zero-credit-burn lock,
 *   no target bucket lock, AND usable personal headroom on BOTH target 5h AND weekly budgets.
 */
export function computeBindingBucketAndFallbackHint(
  buckets: readonly LocalQuotaBucketState[],
  nowMs: number = Date.now(),
  options?: FallbackHintOptions,
): {
  readonly bindingBucketId: string | null;
  readonly geminiFallbackHint: GeminiFallbackHint | null;
} {
  const nonFlow = buckets.filter((b) => !isFlowBucket(b.bucketId));
  const active = nonFlow.filter(
    (b) =>
      !(
        b.resetAtMs !== null &&
        b.resetAtMs + HARD_LOCK_CLOCK_GRACE_MS < nowMs &&
        b.remainingPpm > 10_000
      ),
  );
  if (active.length === 0) {
    return { bindingBucketId: null, geminiFallbackHint: null };
  }

  // Binding bucket = lowest remainingPpm; tie-break weekly before 5h (longer lock pain!)
  const sorted = [...active].sort((a, b) => {
    if (a.remainingPpm !== b.remainingPpm) {
      return a.remainingPpm - b.remainingPpm;
    }
    const aWeekly = a.window === "7d" || a.bucketId.includes("weekly") ? 0 : 1;
    const bWeekly = b.window === "7d" || b.bucketId.includes("weekly") ? 0 : 1;
    return aWeekly - bWeekly;
  });
  const bindingBucketId = sorted[0]?.bucketId ?? null;

  // Account-wide restriction, paid-credit drop lock, or active Zero-Credit-Burn lock -> NEVER suggest switching!
  if (
    options?.mode === "restricted_family" ||
    options?.promptCreditsUnexpectedDrop === true ||
    options?.zeroCreditBurnLocked === true
  ) {
    return { bindingBucketId, geminiFallbackHint: null };
  }

  const evalNowMs =
    nowMs + (options?.clockOffsetMs ?? options?.snapshot?.syncHealth?.clockOffsetMs ?? 0);
  const zeroBurnEnabled = options?.zeroCreditBurnEnabled !== false;
  const zeroBurnFloorPpm = zeroBurnEnabled ? 10_000 : 0;

  const thirdPartyAll = nonFlow.filter((b) => b.bucketId.startsWith("3p"));
  const geminiAll = nonFlow.filter((b) => b.bucketId.startsWith("gemini"));
  const thirdPartyActive = active.filter((b) => b.bucketId.startsWith("3p"));
  const geminiActive = active.filter((b) => b.bucketId.startsWith("gemini"));

  const tightest3p = pickTightestBucket(thirdPartyActive) ?? pickTightestBucket(thirdPartyAll);
  const tightestGemini = pickTightestBucket(geminiActive) ?? pickTightestBucket(geminiAll);

  const personal3p = getPoolPersonalBudgets(
    "3p",
    options?.myBucketBudgets,
    thirdPartyAll,
    evalNowMs,
    nowMs,
    options?.snapshot,
  );
  const personalGemini = getPoolPersonalBudgets(
    "gemini",
    options?.myBucketBudgets,
    geminiAll,
    evalNowMs,
    nowMs,
    options?.snapshot,
  );

  const locked3p =
    doesBucketLockApply(options?.lockedBuckets, ["3p-5h", "3p-weekly"]) !== null;
  const lockedGemini =
    doesBucketLockApply(options?.lockedBuckets, ["gemini-5h", "gemini-weekly"]) !== null;

  const evaluateDirection = (
    sourcePool: FallbackPoolKind,
  ): GeminiFallbackHint | null => {
    const targetPool: FallbackPoolKind = sourcePool === "3p" ? "gemini" : "3p";
    const sourceTightest = sourcePool === "3p" ? tightest3p : tightestGemini;
    const targetTightest = targetPool === "3p" ? tightest3p : tightestGemini;
    const targetBuckets = targetPool === "3p" ? thirdPartyAll : geminiAll;
    const sourcePersonal = sourcePool === "3p" ? personal3p : personalGemini;
    const targetPersonal = targetPool === "3p" ? personal3p : personalGemini;
    const sourceLocked = sourcePool === "3p" ? locked3p : lockedGemini;
    const targetLocked = targetPool === "3p" ? locked3p : lockedGemini;

    const sourceOfficialPct =
      sourceTightest !== undefined
        ? Number((sourceTightest.remainingPpm / 10_000).toFixed(1))
        : 100;
    const sourceOfficialLow =
      sourceTightest !== undefined && sourceOfficialPct < FALLBACK_SOURCE_LOW_PCT;
    const sourcePersonallyConstrained = sourcePersonal.anyBlocked || sourceLocked;

    // Only suggest switching when the source pool is actually strained (low official remaining or personally blocked/locked)
    if (!sourceOfficialLow && !sourcePersonallyConstrained) {
      return null;
    }

    // Never suggest a target pool that is explicitly locked or personally exhausted/restricted (5h OR weekly)
    if (targetLocked || targetPersonal.anyRestricted || targetPersonal.anyBlocked) {
      return null;
    }

    const direction: "3p_to_gemini" | "gemini_to_3p" =
      sourcePool === "3p" ? "3p_to_gemini" : "gemini_to_3p";
    const resolved3pId = tightest3p?.bucketId ?? "3p-5h";
    const resolvedGeminiId = tightestGemini?.bucketId ?? "gemini-5h";
    const targetBucketId =
      targetTightest?.bucketId ?? (targetPool === "gemini" ? "gemini-5h" : "3p-5h");
    const tpPct =
      tightest3p !== undefined
        ? Number((tightest3p.remainingPpm / 10_000).toFixed(1))
        : 0;
    const gemPct =
      tightestGemini !== undefined
        ? Number((tightestGemini.remainingPpm / 10_000).toFixed(1))
        : 0;

    // 1. Freshness gate (<= 15m): stale or missing target official sample -> `needsRefresh: true`, NEVER promise availability!
    const targetFresh = isPoolOfficialSampleFresh(
      targetPool,
      targetBuckets,
      nowMs,
      options,
    );
    if (!targetFresh) {
      // For legacy 2-arg calls where target pool wasn't present in `buckets`, preserve `null`
      if (!options && targetBuckets.length === 0) {
        return null;
      }
      return {
        recommended: false,
        direction,
        targetBucketId,
        thirdPartyBucketId: resolved3pId,
        geminiBucketId: resolvedGeminiId,
        thirdPartyRemainingPct: tpPct,
        geminiRemainingPct: gemPct,
        targetFresh: false,
        needsRefresh: true,
        targetPersonalHeadroomPpm: null,
        reasonZh:
          targetPool === "gemini"
            ? "另一池（Gemini 池）官方状态待刷新，请先刷新配额后再确认是否可手动切换。"
            : "另一池（Claude/GPT 池）官方状态待刷新，请先刷新配额后再确认是否可手动切换。",
        reasonEn:
          targetPool === "gemini"
            ? "Alternative pool (Gemini) status needs refresh; refresh quota first before deciding to switch."
            : "Alternative pool (Claude/GPT) status needs refresh; refresh quota first before deciding to switch.",
      };
    }

    if (!targetTightest) {
      return null;
    }

    // 2. Official target pool safety floor + Zero-Credit-Burn guard
    if (targetTightest.remainingPpm <= zeroBurnFloorPpm) {
      return null;
    }
    if (options?.targetSafetyFloorPpm !== undefined) {
      const explicitFloor = Math.max(zeroBurnFloorPpm, options.targetSafetyFloorPpm);
      if (targetTightest.remainingPpm <= explicitFloor) {
        return null;
      }
    } else if (sourcePersonallyConstrained) {
      const safetyFloor = Math.max(zeroBurnFloorPpm, FALLBACK_TARGET_SAFETY_FLOOR_PPM);
      if (targetTightest.remainingPpm <= safetyFloor) {
        return null;
      }
    } else if (targetTightest.remainingPpm < FALLBACK_TARGET_ADVISORY_MIN_PPM) {
      return null;
    }

    // 3. Target pool personal headroom confirmed on BOTH 5h & weekly (if personal budgets provided)
    const targetPersonalHeadroomPpm = targetPersonal.minHeadroomPpm;
    if (targetPersonalHeadroomPpm !== null && targetPersonalHeadroomPpm <= 0) {
      return null;
    }

    const sourceLabelZh =
      sourcePool === "3p"
        ? `Claude/GPT 池（${resolved3pId}）`
        : `Gemini 池（${resolvedGeminiId}）`;
    const sourceLabelEn =
      sourcePool === "3p"
        ? `Claude/GPT pool (${resolved3pId})`
        : `Gemini pool (${resolvedGeminiId})`;
    const targetPct = targetPool === "gemini" ? gemPct : tpPct;
    const sourceStateZh = sourcePersonallyConstrained
      ? "本轮可用份额已受限"
      : `仅剩 ${sourceOfficialPct}%`;
    const sourceStateEn = sourcePersonallyConstrained
      ? "has reached your current share limit"
      : `is low at ${sourceOfficialPct}%`;

    return {
      recommended: true,
      direction,
      targetBucketId,
      thirdPartyBucketId: resolved3pId,
      geminiBucketId: resolvedGeminiId,
      thirdPartyRemainingPct: tpPct,
      geminiRemainingPct: gemPct,
      targetFresh: true,
      needsRefresh: false,
      targetPersonalHeadroomPpm,
      reasonZh:
        targetPool === "gemini"
          ? `${sourceLabelZh}${sourceStateZh}，Gemini 池当前余量 ${targetPct}% 且个人 5h/周均未见顶，可考虑手动切至 Gemini 模型（绝不自动切换）。`
          : `${sourceLabelZh}${sourceStateZh}，Claude/GPT 池当前余量 ${targetPct}% 且个人 5h/周均未见顶，可考虑手动切至 Claude/GPT 模型（绝不自动切换）。`,
      reasonEn:
        targetPool === "gemini"
          ? `${sourceLabelEn} ${sourceStateEn} while Gemini has ${targetPct}% left with personal headroom—you may consider manually switching to Gemini (never auto-switched).`
          : `${sourceLabelEn} ${sourceStateEn} while Claude/GPT has ${targetPct}% left with personal headroom—you may consider manually switching to Claude/GPT (never auto-switched).`,
    };
  };

  let geminiFallbackHint: GeminiFallbackHint | null = null;
  if (options?.sourcePoolGroup === "3p") {
    geminiFallbackHint = evaluateDirection("3p");
  } else if (options?.sourcePoolGroup === "gemini") {
    geminiFallbackHint = evaluateDirection("gemini");
  } else {
    // Auto-pick whichever pool is tighter / constrained; try the more constrained source first
    const tpRem = tightest3p?.remainingPpm ?? PPM_SCALE;
    const gemRem = tightestGemini?.remainingPpm ?? PPM_SCALE;
    const order: readonly FallbackPoolKind[] =
      personalGemini.anyBlocked && !personal3p.anyBlocked
        ? ["gemini", "3p"]
        : personal3p.anyBlocked && !personalGemini.anyBlocked
          ? ["3p", "gemini"]
          : gemRem < tpRem
            ? ["gemini", "3p"]
            : ["3p", "gemini"];
    for (const src of order) {
      const candidate = evaluateDirection(src);
      if (candidate) {
        geminiFallbackHint = candidate;
        break;
      }
    }
  }

  return { bindingBucketId, geminiFallbackHint };
}

// ============================================================================
// 4. Dynamic 3-Stage Elastic Quota + Tail-Window Release & Freeze Calculator (v0.8.1)
// ============================================================================

export const DEFAULT_ALLOCATED_PPM = 250_000; // 25% guaranteed base share
export const DEFAULT_BURST_MAX_PPM = 350_000; // 35% normal elastic ceiling (when pool >= 60%)
export const DEFAULT_ELASTIC_FREEZE_FLOOR_PPM = 600_000; // <60% tightens back to base share
export const DEFAULT_TAIL_BURST_MAX_PPM = 400_000; // 40% tail-window waste-prevention release
export const DEFAULT_TAIL_POOL_FLOOR_PPM = 500_000; // >50% pool remaining unlocks tail-window release
export const DEFAULT_FIVE_HOUR_TAIL_MINUTES = 45; // Last 45 minutes of 5h window
export const DEFAULT_WEEKLY_TAIL_MINUTES = 1_440; // Last 24 hours of weekly/7d window

export function defaultTailWindowMinutesForBucket(bucketId?: string): number {
  if (typeof bucketId !== "string" || !bucketId.trim()) {
    return 0;
  }
  if (/-(weekly|7d)$/i.test(bucketId)) {
    return DEFAULT_WEEKLY_TAIL_MINUTES;
  }
  if (/-5h$/i.test(bucketId)) {
    return DEFAULT_FIVE_HOUR_TAIL_MINUTES;
  }
  return 0;
}

export interface SafePersonalUsedPctResult {
  readonly pctValue: number;
  readonly pctText: string;
  readonly clampedBelow100: boolean;
}

/**
 * Formats a member's personal budget utilization percentage without rounding a still-usable
 * share (`myUsedPpm < effectiveCeilingPpm`) up to `100%` (`99.9%` for 1 decimal, `99%` for 0 decimals).
 */
export function formatSafePersonalUsedPct(params: {
  myUsedPpm: number;
  effectiveCeilingPpm: number;
  decimals?: 0 | 1;
}): SafePersonalUsedPctResult {
  const decimals = params.decimals ?? 1;
  const used = Number.isFinite(params.myUsedPpm) ? Math.max(0, params.myUsedPpm) : 0;
  const ceiling = Number.isFinite(params.effectiveCeilingPpm)
    ? Math.max(0, params.effectiveCeilingPpm)
    : 0;

  if (ceiling <= 0) {
    const pctValue = used > 0 ? 100 : 0;
    return {
      pctValue,
      pctText: decimals === 0 ? `${pctValue}%` : `${pctValue.toFixed(1)}%`,
      clampedBelow100: false,
    };
  }

  if (used < ceiling) {
    const rawPct = (used / ceiling) * 100;
    if (decimals === 0) {
      const rounded = Math.round(rawPct);
      if (rounded >= 100) {
        return { pctValue: 99, pctText: "99%", clampedBelow100: true };
      }
      return { pctValue: rounded, pctText: `${rounded}%`, clampedBelow100: false };
    }
    const rounded = Number(rawPct.toFixed(1));
    if (rounded >= 100) {
      return { pctValue: 99.9, pctText: "99.9%", clampedBelow100: true };
    }
    return {
      pctValue: rounded,
      pctText: `${rounded.toFixed(1)}%`,
      clampedBelow100: false,
    };
  }

  if (used === ceiling) {
    return {
      pctValue: 100,
      pctText: decimals === 0 ? "100%" : "100.0%",
      clampedBelow100: false,
    };
  }

  const rawPct = (used / ceiling) * 100;
  if (decimals === 0) {
    const rounded = Math.max(100, Math.round(rawPct));
    return { pctValue: rounded, pctText: `${rounded}%`, clampedBelow100: false };
  }
  const rounded = Math.max(100, Number(rawPct.toFixed(1)));
  return {
    pctValue: rounded,
    pctText: `${rounded.toFixed(1)}%`,
    clampedBelow100: false,
  };
}

export interface BucketLimitClassification {
  readonly status: BucketLimitStatus;
  readonly blocked: boolean;
  readonly usable: boolean;
  readonly isExactLimit: boolean;
  readonly isExceeded: boolean;
  readonly clampedBelow100: boolean;
  readonly displayUsedPct: number;
  readonly displayUsedPctText: string;
  readonly displayUsedPctInt: number;
  readonly labelZh: string;
  readonly labelEn: string;
}

/**
 * Classifies a member's bucket budget state while preserving "用完即停" (`myUsedPpm >= effectiveCeilingPpm` blocks):
 * - `"usable"`: `myUsedPpm < effectiveCeilingPpm` and display % does not round to 100%.
 * - `"near_limit"`: `myUsedPpm < effectiveCeilingPpm` (still usable!) but display % would round to 100% -> clamped `< 100%` (`"接近用完"`).
 * - `"at_exact_limit"`: `myUsedPpm === effectiveCeilingPpm` -> blocked, labeled `"本轮份额已用完"` (NEVER `"已超用"`).
 * - `"exceeded"`: `myUsedPpm > effectiveCeilingPpm` -> blocked, labeled `"已超出本轮份额"`.
 * - `"elastic_frozen"`, `"pool_exhausted"`, `"restricted"` when those conditions cause unavailability.
 */
export function classifyBucketLimitStatus(params: {
  myUsedPpm: number;
  effectiveCeilingPpm: number;
  allocatedPpm?: number;
  burstMaxPpm?: number;
  approvedExtraPpm?: number;
  poolOfficialRemainingPpm?: number | null;
  elasticFrozen?: boolean;
  restricted?: boolean;
  zeroCreditBurnEnabled?: boolean;
  promptCreditsUnexpectedDrop?: boolean;
  hardBlockEnabled?: boolean;
  deferredPersonalLock?: boolean;
  decimals?: 0 | 1;
}): BucketLimitClassification {
  const used = Number.isFinite(params.myUsedPpm) ? Math.max(0, params.myUsedPpm) : 0;
  const ceiling = Number.isFinite(params.effectiveCeilingPpm)
    ? Math.max(0, params.effectiveCeilingPpm)
    : 0;
  const safePct = formatSafePersonalUsedPct({
    myUsedPpm: used,
    effectiveCeilingPpm: ceiling,
    decimals: params.decimals ?? 1,
  });
  const safeInt = formatSafePersonalUsedPct({
    myUsedPpm: used,
    effectiveCeilingPpm: ceiling,
    decimals: 0,
  });

  const isZeroPolicy =
    params.allocatedPpm !== undefined &&
    params.allocatedPpm <= 0 &&
    ceiling <= 0;
  if (params.restricted === true || isZeroPolicy) {
    return {
      status: "restricted",
      blocked: true,
      usable: false,
      isExactLimit: false,
      isExceeded: used > ceiling,
      clampedBelow100: false,
      displayUsedPct: safePct.pctValue,
      displayUsedPctText: safePct.pctText,
      displayUsedPctInt: safeInt.pctValue,
      labelZh: "无此池权限",
      labelEn: "Restricted",
    };
  }

  const poolExhaustFloor = params.zeroCreditBurnEnabled === false ? 0 : 10_000;
  const isPoolExhausted =
    Boolean(params.promptCreditsUnexpectedDrop) ||
    (typeof params.poolOfficialRemainingPpm === "number" &&
      Number.isFinite(params.poolOfficialRemainingPpm) &&
      params.poolOfficialRemainingPpm <= poolExhaustFloor);
  if (isPoolExhausted) {
    return {
      status: "pool_exhausted",
      blocked: true,
      usable: false,
      isExactLimit: false,
      isExceeded: used > ceiling,
      clampedBelow100: false,
      displayUsedPct: safePct.pctValue,
      displayUsedPctText: safePct.pctText,
      displayUsedPctInt: safeInt.pctValue,
      labelZh: "共享池已见底",
      labelEn: "Pool exhausted",
    };
  }

  if (used >= ceiling) {
    const hardBlock =
      params.hardBlockEnabled !== false && !params.deferredPersonalLock;
    let elasticFreezeCausedBlock = false;
    if (params.elasticFrozen === true) {
      if (params.burstMaxPpm !== undefined && params.allocatedPpm !== undefined) {
        const preFreezeCeiling = Math.min(
          PPM_SCALE,
          Math.max(params.allocatedPpm, params.burstMaxPpm) +
            Math.max(0, params.approvedExtraPpm ?? 0),
        );
        elasticFreezeCausedBlock =
          preFreezeCeiling > ceiling && used < preFreezeCeiling;
      } else {
        elasticFreezeCausedBlock = true;
      }
    }

    if (elasticFreezeCausedBlock) {
      return {
        status: "elastic_frozen",
        blocked: hardBlock,
        usable: !hardBlock,
        isExactLimit: used === ceiling,
        isExceeded: used > ceiling,
        clampedBelow100: false,
        displayUsedPct: safePct.pctValue,
        displayUsedPctText: safePct.pctText,
        displayUsedPctInt: safeInt.pctValue,
        labelZh: "弹性额度已收回",
        labelEn: "Elastic burst paused",
      };
    }

    if (used === ceiling) {
      return {
        status: "at_exact_limit",
        blocked: hardBlock,
        usable: !hardBlock,
        isExactLimit: true,
        isExceeded: false,
        clampedBelow100: false,
        displayUsedPct: safePct.pctValue,
        displayUsedPctText: safePct.pctText,
        displayUsedPctInt: safeInt.pctValue,
        labelZh: "本轮份额已用完",
        labelEn: "Window share reached",
      };
    }

    return {
      status: "exceeded",
      blocked: hardBlock,
      usable: !hardBlock,
      isExactLimit: false,
      isExceeded: true,
      clampedBelow100: false,
      displayUsedPct: safePct.pctValue,
      displayUsedPctText: safePct.pctText,
      displayUsedPctInt: safeInt.pctValue,
      labelZh: "已超出本轮份额",
      labelEn: "Over window share",
    };
  }

  if (safePct.clampedBelow100) {
    return {
      status: "near_limit",
      blocked: false,
      usable: true,
      isExactLimit: false,
      isExceeded: false,
      clampedBelow100: true,
      displayUsedPct: safePct.pctValue,
      displayUsedPctText: safePct.pctText,
      displayUsedPctInt: safeInt.pctValue,
      labelZh: "接近用完",
      labelEn: "Nearly used up",
    };
  }

  return {
    status: "usable",
    blocked: false,
    usable: true,
    isExactLimit: false,
    isExceeded: false,
    clampedBelow100: false,
    displayUsedPct: safePct.pctValue,
    displayUsedPctText: safePct.pctText,
    displayUsedPctInt: safeInt.pctValue,
    labelZh: "可用",
    labelEn: "Available",
  };
}

export interface EffectiveBudgetCalculation {
  readonly elasticFrozen: boolean;
  readonly tailReleaseActive: boolean;
  readonly effectiveBurstPpm: number;
  readonly effectiveTailBurstPpm: number;
  readonly effectiveFreezeFloorPpm: number;
  readonly tailPoolFloorPpm: number;
  readonly tailWindowMinutes: number;
  readonly effectiveCeilingPpm: number;
  readonly remainingMemberPpm: number;
  /** Member's consumption relative to their effective ceiling (`1_000_000` = `100%` of member budget). */
  readonly utilizationPpm: number;
  readonly limitStatus: BucketLimitStatus;
  readonly displayUsedPct: number;
  readonly displayUsedPctText: string;
  readonly displayUsedPctInt: number;
  readonly limitLabelZh: string;
  readonly limitLabelEn: string;
}

export function computeEffectiveMemberBudget(params: {
  bucketId?: string;
  windowResetAtMs?: number | null;
  nowMs?: number;
  allocatedPpm: number;
  burstMaxPpm: number;
  tailBurstMaxPpm?: number;
  tailPoolFloorPpm?: number;
  tailWindowMinutes?: number;
  tailReleaseActive?: boolean;
  approvedExtraPpm?: number;
  myUsedPpm: number;
  poolOfficialRemainingPpm: number | null;
  elasticFreezeFloorPpm?: number;
  /** Respect server-computed `elasticFrozen` flag alongside local floor threshold (`B-21`). */
  serverElasticFrozen?: boolean;
  restricted?: boolean;
  zeroCreditBurnEnabled?: boolean;
  promptCreditsUnexpectedDrop?: boolean;
  hardBlockEnabled?: boolean;
  deferredPersonalLock?: boolean;
}): EffectiveBudgetCalculation {
  const freezeFloor =
    params.elasticFreezeFloorPpm ?? DEFAULT_ELASTIC_FREEZE_FLOOR_PPM;
  const tailPoolFloor =
    params.tailPoolFloorPpm ?? DEFAULT_TAIL_POOL_FLOOR_PPM;
  const tailWindowMinutes =
    typeof params.tailWindowMinutes === "number" &&
    Number.isFinite(params.tailWindowMinutes)
      ? Math.max(0, Math.min(10_080, Math.round(params.tailWindowMinutes)))
      : defaultTailWindowMinutesForBucket(params.bucketId);
  const approvedExtra = Math.max(0, params.approvedExtraPpm ?? 0);

  const configuredBurst =
    params.allocatedPpm > 0
      ? Math.max(params.allocatedPpm, params.burstMaxPpm)
      : 0;
  const configuredTailBurst =
    params.allocatedPpm > 0
      ? Math.max(
          configuredBurst,
          params.tailBurstMaxPpm ??
            ((tailWindowMinutes > 0 && configuredBurst > params.allocatedPpm) ||
            Boolean(params.tailReleaseActive)
              ? DEFAULT_TAIL_BURST_MAX_PPM
              : configuredBurst),
        )
      : 0;

  const hasValidWindowReset =
    typeof params.windowResetAtMs === "number" &&
    Number.isFinite(params.windowResetAtMs) &&
    params.windowResetAtMs > 0;
  const evalNowMs = params.nowMs ?? Date.now();
  const inLocalTailWindow =
    hasValidWindowReset &&
    tailWindowMinutes > 0 &&
    params.windowResetAtMs! > evalNowMs &&
    params.windowResetAtMs! - evalNowMs <= tailWindowMinutes * 60_000;

  const tailPoolEligible =
    params.poolOfficialRemainingPpm !== null &&
    params.poolOfficialRemainingPpm > tailPoolFloor;

  // Tail-window precedence rule (v0.8.1): inside the tail window when pool > tailPoolFloor (default >50%),
  // tail release overrides `<60%` normal elastic freeze so `50% < pool < 60%` expands cleanly to `tailBurstMaxPpm`!
  const tailReleaseActive =
    params.allocatedPpm > 0 &&
    configuredTailBurst > params.allocatedPpm &&
    (hasValidWindowReset
      ? inLocalTailWindow && tailPoolEligible
      : Boolean(params.tailReleaseActive) &&
        (params.poolOfficialRemainingPpm === null || tailPoolEligible));

  const localFrozen =
    params.poolOfficialRemainingPpm !== null &&
    params.poolOfficialRemainingPpm < freezeFloor;
  const elasticFrozen = tailReleaseActive
    ? false
    : Boolean(params.serverElasticFrozen) || localFrozen;

  let baseCeiling: number;
  if (params.allocatedPpm <= 0) {
    baseCeiling = 0;
  } else if (tailReleaseActive) {
    baseCeiling = configuredTailBurst;
  } else if (elasticFrozen || configuredBurst <= params.allocatedPpm) {
    baseCeiling = params.allocatedPpm;
  } else {
    baseCeiling = configuredBurst;
  }

  const effectiveCeilingPpm = Math.min(PPM_SCALE, baseCeiling + approvedExtra);
  const remainingMemberPpm = Math.max(0, effectiveCeilingPpm - params.myUsedPpm);
  const rawUtilizationPpm =
    effectiveCeilingPpm <= 0
      ? params.myUsedPpm > 0
        ? 2_000_000
        : PPM_SCALE
      : Math.round((params.myUsedPpm * PPM_SCALE) / effectiveCeilingPpm);
  const utilizationPpm =
    effectiveCeilingPpm > 0 && params.myUsedPpm < effectiveCeilingPpm
      ? Math.min(PPM_SCALE - 1, rawUtilizationPpm)
      : rawUtilizationPpm;

  const limitInfo = classifyBucketLimitStatus({
    myUsedPpm: params.myUsedPpm,
    effectiveCeilingPpm,
    allocatedPpm: params.allocatedPpm,
    burstMaxPpm: configuredBurst,
    approvedExtraPpm: approvedExtra,
    poolOfficialRemainingPpm: params.poolOfficialRemainingPpm,
    elasticFrozen,
    restricted: params.restricted,
    zeroCreditBurnEnabled: params.zeroCreditBurnEnabled,
    promptCreditsUnexpectedDrop: params.promptCreditsUnexpectedDrop,
    hardBlockEnabled: params.hardBlockEnabled,
    deferredPersonalLock: params.deferredPersonalLock,
  });

  return {
    elasticFrozen,
    tailReleaseActive,
    effectiveBurstPpm: configuredBurst,
    effectiveTailBurstPpm: configuredTailBurst,
    effectiveFreezeFloorPpm: freezeFloor,
    tailPoolFloorPpm: tailPoolFloor,
    tailWindowMinutes,
    effectiveCeilingPpm,
    remainingMemberPpm,
    utilizationPpm,
    limitStatus: limitInfo.status,
    displayUsedPct: limitInfo.displayUsedPct,
    displayUsedPctText: limitInfo.displayUsedPctText,
    displayUsedPctInt: limitInfo.displayUsedPctInt,
    limitLabelZh: limitInfo.labelZh,
    limitLabelEn: limitInfo.labelEn,
  };
}

// ============================================================================
// 5. Turn-Boundary 3-Stage Soft/Hard Guardrail & `Zero-Credit-Burn` Evaluator
// ============================================================================

export type GuardrailAction =
  | "allow_silent_bypass"
  | "allow"
  | "allow_mid_turn_finish"
  | "warn_l3_notice"
  | "warn_80_advisory"
  | "warn_95_sprint"
  | "block_terminate";

export type GuardrailReasonCode =
  | "OK"
  | "PERSONAL_BYPASS"
  | "RESTRICTED_ZERO_QUOTA_ACCOUNT"
  | "ZERO_CREDIT_BURN_HARD_LOCK"
  | "PROMPT_CREDITS_DROP_LOCK"
  | "POOL_BUCKET_LOCKED"
  | "HEAVY_TASK_LOW_QUOTA_PREFLIGHT"
  | "QUIET_HOURS_CAP_REACHED"
  | "BUDGET_L3_NOTICE"
  | "BUDGET_80_ADVISORY"
  | "BUDGET_95_SPRINT"
  | "BUDGET_100_TURN_START"
  | "RUNAWAY_LOOP_HARD_FUSE";

export interface TurnGuardrailDecision {
  readonly action: GuardrailAction;
  readonly reasonCode: GuardrailReasonCode;
  readonly alertTier: QuotaAlertTierInfo & { readonly creditHardLockActive?: boolean };
  readonly targetBucketId: string;
  /** True bottleneck bucket across 5h and weekly windows (`B-21`). */
  readonly bindingBucketId: string;
  readonly creditHardLockActive: boolean;
  readonly utilizationPpm: number;
  readonly officialRemainingPpm: number | null;
  readonly resetAtMs: number | null;
  readonly peerCollisionLeases: ActiveLease[];
  readonly contextBloatWarning: boolean;
  readonly geminiFallbackHint: GeminiFallbackHint | null;
  /** Always `false` in v2.0+: auto-downgrade is permanently removed; pure multi-tier usage alerts only. */
  readonly shouldInjectEconomySteering: boolean;
  readonly userMessage: string | null;
}

const HEAVY_INTENT_RE = /(?:^|\s)\/(?:swarm|goal)\b/i;

function isWithinQuietHours(
  quietHours: QuietHoursConfig | undefined,
  nowMs: number,
): boolean {
  if (!quietHours?.enabled) return false;
  const hour = new Date(nowMs).getHours();
  if (quietHours.startHour === quietHours.endHour) return true;
  if (quietHours.startHour < quietHours.endHour) {
    return hour >= quietHours.startHour && hour < quietHours.endHour;
  }
  // Overnight wrap (e.g. 23:00 -> 08:00)
  return hour >= quietHours.startHour || hour < quietHours.endHour;
}

function selectTargetBucketsForModel(
  state: QuotaStateSnapshot,
  modelName: string | null | undefined,
): {
  fiveHourBucket: LocalQuotaBucketState | undefined;
  weeklyBucket: LocalQuotaBucketState | undefined;
  fiveHourMemberBudget: MemberBucketBudgetView | undefined;
  weeklyMemberBudget: MemberBucketBudgetView | undefined;
  targetBucketId: string;
  weeklyBucketId: string;
} {
  const group = classifyModelBucketGroup(modelName);
  const preferred5hId = defaultFiveHourBucketForGroup(group);
  const preferredWeeklyId = defaultWeeklyBucketForGroup(group);

  const fiveHourBucket =
    state.buckets.find((b) => b.bucketId === preferred5hId) ??
    state.buckets.find(
      (b) => b.bucketId.startsWith(group) && b.window === "5h",
    ) ??
    (group === "argon"
      ? state.buckets.find((b) => b.bucketId === "3p-5h")
      : undefined);

  const weeklyBucket =
    state.buckets.find((b) => b.bucketId === preferredWeeklyId) ??
    state.buckets.find(
      (b) => b.bucketId.startsWith(group) && (b.window === "7d" || b.bucketId.includes("weekly")),
    ) ??
    (group === "argon"
      ? state.buckets.find((b) => b.bucketId === "3p-weekly")
      : undefined);

  const targetBucketId = fiveHourBucket?.bucketId ?? preferred5hId;
  const weeklyBucketId = weeklyBucket?.bucketId ?? preferredWeeklyId;
  const fiveHourMemberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === targetBucketId,
  );
  const weeklyMemberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === weeklyBucketId,
  );

  return {
    fiveHourBucket,
    weeklyBucket,
    fiveHourMemberBudget,
    weeklyMemberBudget,
    targetBucketId,
    weeklyBucketId,
  };
}

/**
 * Matches a server-issued per-pool `lockedBuckets` list against a model's target bucket IDs.
 * Supports exact bucket IDs (e.g. `"3p-5h"`, `"3p-weekly"`) as well as pool prefixes
 * (e.g. `"3p"` matches `"3p-5h"` and `"3p-weekly"`, `"gemini"` matches `"gemini-*"`, `"*"` / `"all"` matches all).
 * Ensures locking Claude/3P does NOT block Gemini while keeping Paid Prompt Credits hard-lock strictly account-wide.
 */
export function doesBucketLockApply(
  lockedBuckets: readonly string[] | null | undefined,
  targetBucketIds: readonly string[],
): string | null {
  if (!lockedBuckets || lockedBuckets.length === 0) {
    return null;
  }
  const normalizedLocks = lockedBuckets
    .map((b) => b.trim().toLowerCase())
    .filter((b) => b.length > 0);
  if (normalizedLocks.length === 0) {
    return null;
  }
  for (const targetRaw of targetBucketIds) {
    const target = targetRaw.trim().toLowerCase();
    if (!target) continue;
    for (const lock of normalizedLocks) {
      if (
        lock === "*" ||
        lock === "all" ||
        lock === target ||
        target.startsWith(`${lock}-`)
      ) {
        return target;
      }
    }
  }
  return null;
}

export const MEMBER_SAMPLE_MAX_AGE_MS = 15 * 60_000;
const WINDOW_SKEW_MS = RESET_ROLLOVER_HYSTERESIS_MS; // ±2.5m provider jitter / legacy hub tolerance (Q12)

// Old snapshots may contain a raw cost estimate larger than all observed
// family usage. Never carry that estimate (or its derived lock) into a new window.
export function currentMemberBudget(b: MemberBucketBudgetView | undefined,
  bucket: LocalQuotaBucketState | undefined, nowMs: number,
  snapshot?: QuotaStateSnapshot, localNowMs = nowMs,
): MemberBucketBudgetView | undefined {
  if (!b) return undefined;
  if (b.allocatedPpm === 0 && !b.approvedExtraPpm) return b;
  const reset = bucket?.resetAtMs;
  if (bucket?.untouched && bucket.remainingPpm === PPM_SCALE && reset === null) {
    return {...b, myUsedPpm:0, poolOfficialRemainingPpm:PPM_SCALE, approvedExtraPpm:0, windowResetAtMs:0};
  }
  if (b.windowResetAtMs + HARD_LOCK_CLOCK_GRACE_MS <= nowMs ||
      (reset != null && isNewQuotaWindow(reset, b.windowResetAtMs, b.bucketId))) return undefined;
  if (b.poolOfficialRemainingPpm === null) return {...b, myUsedPpm: 0};
  // Without a per-bucket Hub timestamp, use the smaller of both observed
  // consumption bounds. Never borrow a reading from the previous window.
  const sameWindow = bucket?.bucketId === b.bucketId && reset != null &&
    isSameQuotaWindow(reset, b.windowResetAtMs, b.bucketId);
  const rem = sameWindow ? Math.max(b.poolOfficialRemainingPpm, bucket.remainingPpm)
    : b.poolOfficialRemainingPpm;
  let myUsedPpm = Math.min(b.myUsedPpm, PPM_SCALE - rem);
  let hardBlockEnabled = b.hardBlockEnabled;
  if (snapshot) {
    const at = snapshot.quotaUpdatedAtMs ?? snapshot.updatedAtMs;
    if (!at || localNowMs - at > MEMBER_SAMPLE_MAX_AGE_MS || at > localNowMs + WINDOW_SKEW_MS) {
      const last = snapshot.confirmedMemberUsage?.find(row => row.bucketId === b.bucketId &&
        isSameQuotaWindow(row.windowResetAtMs, b.windowResetAtMs, b.bucketId));
      // Keep a previously confirmed exhausted share, but never create a new
      // lock from costs arriving while the official meter is unavailable.
      if (last) myUsedPpm = Math.min(myUsedPpm, last.usedPpm);
      else hardBlockEnabled = false;
    }
  }
  return {...b, myUsedPpm, hardBlockEnabled, poolOfficialRemainingPpm: rem};
}

export function currentBucketLocks(state: QuotaStateSnapshot, nowMs: number) {
  const evalNowMs = nowMs + (state.syncHealth?.clockOffsetMs ?? 0);
  return state.lockedBuckets?.filter(id => {
    // Keep explicit policy locks (including wildcards) and restricted accounts.
    const raw = state.myBucketBudgets.find(b => b.bucketId === id);
    if (!raw || state.mode === "restricted_family") return true;
    const b = currentMemberBudget(raw, state.buckets.find(row => row.bucketId === id), evalNowMs, state, nowMs);
    return !!b && b.hardBlockEnabled && computeEffectiveMemberBudget({...b, nowMs: evalNowMs, serverElasticFrozen:b.elasticFrozen}).remainingMemberPpm === 0;
  });
}

function isBucketStillEnforceable(
  bucket: LocalQuotaBucketState | undefined,
  _snapshotUpdatedAtMs: number,
  nowMs: number,
): boolean {
  if (!bucket) return false;
  if (bucket.resetAtMs === null) return true;
  if (bucket.resetAtMs > nowMs) return true;
  // `P1-C6` / `B-21`: NEVER unlock an exhausted bucket (`remainingPpm <= 10_000`) when a post-reset
  // RPC still reports `<= 10_000` (e.g. delayed provider reset)! Stay fail-closed until a fresh RPC
  // actually reports `remainingPpm > 10_000` or advances `resetAtMs` into the future.
  if (bucket.remainingPpm <= 10_000) {
    return true;
  }
  return false;
}

/**
 * Evaluates `PreInvocation` / `PostInvocation` quota guardrails in `<1ms` purely from local `QuotaStateSnapshot`:
 * - Enforces `PersonalBypass` silent pass-through
 * - Enforces `Restricted` 0-quota gentle 0-Token termination
 * - Enforces `Zero-Credit-Burn` hard lock on <=1% free pool OR unexpected `availablePromptCredits` drop (`B-22`)
 * - Evaluates BOTH 5h AND weekly member budgets (`Math.max`), respecting `elasticFreezeFloorPpm` & server `elasticFrozen` (`B-21`)
 * - Ignores speculative reservations and honors the optional `quietHours` cap (`B-34`)
 * - Exposes explicit `bindingBucketId` and non-intrusive `geminiFallbackHint`
 */
export function evaluateTurnGuardrail(params: {
  state: QuotaStateSnapshot;
  invocationNum: number;
  modelName?: string | null;
  lastUserInput?: string | null;
  nowMs?: number;
  clockOffsetMs?: number;
  lockedBuckets?: readonly string[];
}): TurnGuardrailDecision {
  const { state, invocationNum } = params;
  const nowMs = params.nowMs ?? Date.now();
  const effectiveNowMs =
    nowMs + (params.clockOffsetMs ?? state.syncHealth?.clockOffsetMs ?? 0);
  const snapshotQuotaTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;

  // Strict family-bound enforcement ONLY: unenrolled (`local_only`), `signed_out`, and `personal_bypass`
  // accounts are NEVER throttled, NEVER blocked on `/goal` or `/swarm`, and NEVER shown family vote prompts.
  if (
    state.mode !== "authorized_family" &&
    state.mode !== "restricted_family"
  ) {
    return {
      action: "allow_silent_bypass",
      reasonCode: "PERSONAL_BYPASS",
      alertTier: { ...QUOTA_ALERT_TIERS.L1_ABUNDANT, creditHardLockActive: false },
      targetBucketId: "none",
      bindingBucketId: "none",
      creditHardLockActive: false,
      utilizationPpm: 0,
      officialRemainingPpm: null,
      resetAtMs: null,
      peerCollisionLeases: [],
      contextBloatWarning: false,
      geminiFallbackHint: null,
      shouldInjectEconomySteering: false,
      userMessage: null,
    };
  }

  const {
    fiveHourBucket,
    weeklyBucket,
    fiveHourMemberBudget: rawFiveHourBudget,
    weeklyMemberBudget: rawWeeklyBudget,
    targetBucketId,
    weeklyBucketId,
  } = selectTargetBucketsForModel(state, params.modelName);
  const fiveHourMemberBudget = currentMemberBudget(rawFiveHourBudget, fiveHourBucket, effectiveNowMs, state, nowMs);
  const weeklyMemberBudget = currentMemberBudget(rawWeeklyBudget, weeklyBucket, effectiveNowMs, state, nowMs);
  const locale = state.locale === "en" ? "en" : "zh-CN";
  const isEn = locale === "en";

  const activeFiveHour = isBucketStillEnforceable(
    fiveHourBucket,
    snapshotQuotaTs,
    nowMs,
  )
    ? fiveHourBucket
    : undefined;
  const activeWeekly = isBucketStillEnforceable(
    weeklyBucket,
    snapshotQuotaTs,
    nowMs,
  )
    ? weeklyBucket
    : undefined;

  const { geminiFallbackHint } = computeBindingBucketAndFallbackHint(
    state.buckets,
    nowMs,
    {
      myBucketBudgets: state.myBucketBudgets,
      quotaUpdatedAtMs: state.quotaUpdatedAtMs ?? state.updatedAtMs,
      sourcePoolGroup: classifyModelBucketGroup(params.modelName),
      mode: state.mode,
      promptCreditsUnexpectedDrop: Boolean(state.promptCreditsUnexpectedDrop),
      zeroCreditBurnEnabled: state.zeroCreditBurnEnabled,
      zeroCreditBurnLocked: Boolean(state.zeroCreditBurnLocked),
      lockedBuckets: params.lockedBuckets ?? currentBucketLocks(state, nowMs),
      clockOffsetMs:
        params.clockOffsetMs ?? state.syncHealth?.clockOffsetMs ?? 0,
      snapshot: state,
    },
  );

  // Exclude user's own other device leases (`isOwnOtherDevice`) from peer collision warnings (`B-27`)
  const peerCollisionLeases = state.peerActiveLeases.filter(
    (l) =>
      !l.isOwnOtherDevice &&
      (l.bucketId === targetBucketId || l.bucketId === weeklyBucketId) &&
      l.expiresAtMs > nowMs &&
      (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal"),
  );

  const ctxWindow = resolveEffectiveContextWindow(params.modelName);
  const contextBloatWarning =
    (state.activeLocalContextTokens ?? 0) > ctxWindow.bloatThresholdTokens &&
    (state.activeLocalCacheHitRatio ?? 1) < 0.5;

  // v2.0+ NEVER auto-downgrades models or forces steering prompts — pure usage alerts only
  const shouldInjectEconomySteering = false;

  // 1. Restricted 0-quota family account -> immediate 0-Token block
  if (state.mode === "restricted_family") {
    return {
      action: "block_terminate",
      reasonCode: "RESTRICTED_ZERO_QUOTA_ACCOUNT",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: false },
      targetBucketId,
      bindingBucketId: targetBucketId,
      creditHardLockActive: false,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm: activeFiveHour?.remainingPpm ?? null,
      resetAtMs: activeFiveHour?.resetAtMs ?? fiveHourMemberBudget?.windowResetAtMs ?? null,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? "🟣 [Family Quota Guard · 0-Token Block] This shared family account does not have Antigravity access enabled (0 PPM). Use the compliant switch guide in the side panel to switch to your personal account (instant zero-network bypass), or ask your family owner to enable access."
        : "🟣 [家庭配额护栏 · 0-Token 安全拦截] 当前登录的家庭组账号未开通 Antigravity 共享使用权限（0 PPM）。请在右侧「家庭配额」面板使用合规切号向导切换至您的个人非家庭账号（切换后 0 秒进入物理断连直通模式），或联系家庭主号开通权限。",
    };
  }

  // 2a. Paid Prompt Credits Unexpected Drop Hard Lock (`B-22`)
  if (state.zeroCreditBurnEnabled && state.promptCreditsUnexpectedDrop) {
    const label = formatBucketTitle(targetBucketId, locale, "full");
    return {
      action: "block_terminate",
      reasonCode: "ZERO_CREDIT_BURN_HARD_LOCK",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: true },
      targetBucketId,
      bindingBucketId: targetBucketId,
      creditHardLockActive: true,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm: activeFiveHour?.remainingPpm ?? null,
      resetAtMs: activeFiveHour?.resetAtMs ?? activeWeekly?.resetAtMs ?? null,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟣 [Paid Prompt Credits Drop Lock · 0-Token Block] Detected an unexpected drop in shared Prompt Credits while using ${label}. Protection hard lock engaged immediately—verify AI Credit Overages is set to 'Never' before resuming.`
        : `🟣 [付费 AI Credits 非预期扣减硬锁 · 0-Token 拦截] 检测到共享 Prompt Credits 余额发生非预期下跌（${label}）！已立即触发最高优硬锁防止继续扣费，请检查 Antigravity 的 AI Credit Overages 是否设为 Never 后再恢复。`,
    };
  }

  // 2b. Zero-Credit-Burn Antigravity Free Pool Anti-Deduction Hard Lock (`remainingFraction <= 0.01` = `<= 10,000 PPM`)
  const fiveHourExhausted =
    activeFiveHour !== undefined && activeFiveHour.remainingPpm <= 10_000;
  const weeklyExhausted =
    activeWeekly !== undefined && activeWeekly.remainingPpm <= 10_000;

  if (state.zeroCreditBurnEnabled && (fiveHourExhausted || weeklyExhausted)) {
    const exhaustedBucket = weeklyExhausted ? activeWeekly! : activeFiveHour!;
    const exhaustedId = exhaustedBucket.bucketId;
    const exhaustedLabel = formatBucketTitle(exhaustedId, locale, "full");
    return {
      action: "block_terminate",
      reasonCode: "ZERO_CREDIT_BURN_HARD_LOCK",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: true },
      targetBucketId: exhaustedId,
      bindingBucketId: exhaustedId,
      creditHardLockActive: true,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm: exhaustedBucket.remainingPpm,
      resetAtMs: exhaustedBucket.resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟣 [Antigravity Free-Pool Guard · 0-Token Block] ${exhaustedLabel} has less than 1% remaining. Protection lock is engaged to prevent unintended extra credit burn. Wait for automatic reset or request a temporary override vote in the side panel.`
        : `🟣 [Antigravity 免费池见底保护 · 0-Token 拦截] 检测到 Antigravity 配额池（${exhaustedLabel}）剩余不足 1%，已触发保护锁防止产生额外超额扣费！请等待窗口自动重置，或在右侧面板发起本周期临时提额投票。`,
    };
  }

  // 2c. Per-Pool Server-Issued Lock (`lockedBuckets`: e.g., Claude/3P locked while Gemini stays open!)
  const matchedLockedBucket = doesBucketLockApply(
    params.lockedBuckets ?? currentBucketLocks(state, nowMs),
    [targetBucketId, weeklyBucketId],
  );
  if (matchedLockedBucket) {
    const lockedLabel = formatBucketTitle(matchedLockedBucket, locale, "full");
    return {
      action: "block_terminate",
      reasonCode: "POOL_BUCKET_LOCKED",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: false },
      targetBucketId: matchedLockedBucket,
      bindingBucketId: matchedLockedBucket,
      creditHardLockActive: false,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm:
        matchedLockedBucket === weeklyBucketId
          ? (activeWeekly?.remainingPpm ?? null)
          : (activeFiveHour?.remainingPpm ?? null),
      resetAtMs:
        matchedLockedBucket === weeklyBucketId
          ? (activeWeekly?.resetAtMs ?? weeklyMemberBudget?.windowResetAtMs ?? null)
          : (activeFiveHour?.resetAtMs ?? fiveHourMemberBudget?.windowResetAtMs ?? null),
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟣 [Pool Quota Locked · 0-Token Block] ${lockedLabel} is currently locked by family policy. Other unlocked model pools remain available, or wait for reset / request an override vote.`
        : `🟣 [指定模型池已锁定 · 0-Token 拦截] 当前 ${lockedLabel} 已被家庭策略锁定。您仍可切换至其他未锁定的模型池继续工作，或等待窗口重置 / 发起临时提额投票。`,
    };
  }

  // Only measured member usage can exhaust a member budget. A reservation is
  // not consumption. Free-pool credit protection is checked independently above.
  const utilization = (b: MemberBucketBudgetView | undefined, pool: LocalQuotaBucketState | undefined) =>
    b ? computeEffectiveMemberBudget({...b, nowMs: effectiveNowMs, serverElasticFrozen:b.elasticFrozen}).utilizationPpm
      : pool ? PPM_SCALE - pool.remainingPpm : 0;
  const fiveHourUtil = utilization(fiveHourMemberBudget, activeFiveHour);
  const weeklyUtil = utilization(weeklyMemberBudget, activeWeekly);
  const fiveHourHardBlock = fiveHourMemberBudget?.hardBlockEnabled ?? true;
  const weeklyHardBlock = weeklyMemberBudget?.hardBlockEnabled ?? true;
  const fiveHourBlocked = fiveHourHardBlock && fiveHourUtil >= PPM_SCALE;
  const weeklyBlocked = weeklyHardBlock && weeklyUtil >= PPM_SCALE;
  const weeklyIsBinding = weeklyBlocked !== fiveHourBlocked ? weeklyBlocked : weeklyUtil > fiveHourUtil;
  const bindingBucketId = weeklyIsBinding ? weeklyBucketId : targetBucketId;
  const bindingLabel = formatBucketTitle(bindingBucketId, locale, "full");
  const officialRemainingPpm = weeklyIsBinding
    ? (activeWeekly?.remainingPpm ?? activeFiveHour?.remainingPpm ?? null)
    : (activeFiveHour?.remainingPpm ?? activeWeekly?.remainingPpm ?? null);
  const resetAtMs = weeklyIsBinding
    ? (activeWeekly?.resetAtMs ?? weeklyMemberBudget?.windowResetAtMs ?? activeFiveHour?.resetAtMs ?? null)
    : (activeFiveHour?.resetAtMs ?? fiveHourMemberBudget?.windowResetAtMs ?? activeWeekly?.resetAtMs ?? null);

  const utilizationPpm = Math.min(
    2_000_000,
    weeklyIsBinding ? weeklyUtil : fiveHourUtil,
  );
  const hardBlockEnabled = weeklyIsBinding ? weeklyHardBlock : fiveHourHardBlock;

  const alertTier = classifyQuotaAlertTier({
    utilizationPpm,
    officialRemainingPpm,
    hardLocked: hardBlockEnabled && utilizationPpm >= PPM_SCALE,
    promptCreditsUnexpectedDrop: state.promptCreditsUnexpectedDrop,
  });

  // 3a. Quiet-Hours Soft Budget Cap (`B-34`)
  if (
    invocationNum === 0 &&
    isWithinQuietHours(state.quietHours, nowMs) &&
    state.quietHours &&
    utilizationPpm >= state.quietHours.maxUtilizationPpm
  ) {
    const capPct = (state.quietHours.maxUtilizationPpm / 10_000).toFixed(0);
    return {
      action: "block_terminate",
      reasonCode: "QUIET_HOURS_CAP_REACHED",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟣 [Quiet-Hours Budget Cap · 0-Token Block] ${bindingLabel} reached the configured quiet-hours limit (${capPct}%). Adjust quiet hours in settings or resume during normal hours.`
        : `🟣 [夜间静默配额帽 · 0-Token 拦截] 当前 ${bindingLabel} 已触达已配置的夜间静默预算上限（${capPct}%），避免无人值守任务耗尽共享池。可在面板调整夜间配额帽或等待白天恢复。`,
    };
  }

  // 3b. `/goal` & `/swarm` Preflight Check on Turn Start (`invocationNum === 0`)
  const isHeavyIntent =
    invocationNum === 0 &&
    typeof params.lastUserInput === "string" &&
    HEAVY_INTENT_RE.test(params.lastUserInput);

  const effectiveRemainingPpm = Math.max(0, PPM_SCALE - utilizationPpm);
  if (
    isHeavyIntent &&
    effectiveRemainingPpm < state.swarmPreflightMinRemainingPpm
  ) {
    const pctLeft = (effectiveRemainingPpm / 10_000).toFixed(1);
    return {
      action: "block_terminate",
      reasonCode: "HEAVY_TASK_LOW_QUOTA_PREFLIGHT",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟣 [Heavy-Task Preflight Alert · 0-Token Block] ${bindingLabel} has only ${pctLeft}% remaining (below the ${(state.swarmPreflightMinRemainingPpm / 10_000).toFixed(0)}% safety floor for /swarm or /goal). Request a temporary family override vote or wait for the window reset.`
        : `🟣 [长任务启动前配额警醒 · 0-Token 拦截] 当前 ${bindingLabel} 可用限额仅剩 ${pctLeft}%（低于长任务安全水位 ${(state.swarmPreflightMinRemainingPpm / 10_000).toFixed(0)}%），此时启动 /swarm 或 /goal 极易中途超额。请发起家庭投票申请本周期临时提额，或等待窗口重置。`,
    };
  }

  // 4. L6 100% Soft/Hard Dual-Gate Circuit Breaker ("用完即停": >= effectiveCeilingPpm blocks next turn)
  const bindingMemberBudget = weeklyIsBinding
    ? weeklyMemberBudget
    : fiveHourMemberBudget;
  const bindingEff = bindingMemberBudget
    ? computeEffectiveMemberBudget({
        ...bindingMemberBudget,
        nowMs: effectiveNowMs,
        serverElasticFrozen: bindingMemberBudget.elasticFrozen,
        zeroCreditBurnEnabled: state.zeroCreditBurnEnabled,
        promptCreditsUnexpectedDrop: state.promptCreditsUnexpectedDrop,
      })
    : null;
  if (hardBlockEnabled && utilizationPpm >= PPM_SCALE) {
    if (invocationNum === 0) {
      const limitPhraseZh =
        bindingEff?.limitStatus === "elastic_frozen"
          ? "弹性额度已收回"
          : bindingEff?.limitStatus === "exceeded"
            ? "已超出本轮份额"
            : "本轮份额已用完";
      const limitPhraseEn =
        bindingEff?.limitStatus === "elastic_frozen"
          ? "elastic burst is currently paused"
          : bindingEff?.limitStatus === "exceeded"
            ? "exceeded your allocation for this window"
            : "reached your allocation for this window";
      return {
        action: "block_terminate",
        reasonCode: "BUDGET_100_TURN_START",
        alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
        targetBucketId: bindingBucketId,
        bindingBucketId,
        creditHardLockActive: alertTier.creditHardLockActive,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        geminiFallbackHint,
        shouldInjectEconomySteering: false,
        userMessage: isEn
          ? `🟣 [Family Quota Locked · 0-Token Block] ${bindingLabel} has ${limitPhraseEn}. Options to continue: (1) request a single-window temporary override vote (>50% approval unlocks immediately); (2) switch cleanly to a personal non-family account (instant bypass); (3) wait for the window to reset.`
          : `🟣 [家庭配额已锁定 · 0-Token 拦截] 当前 ${bindingLabel} ${limitPhraseZh}。您可通过以下出路立即恢复：① 一键发起「单窗口临时提额申请」（超过半数有权限家庭成员同意即秒级开放限额）；② 合规切换至个人非家庭账号（0 秒直通）；③ 等待本窗口自动重置。`,
      };
    }

    // Mid-turn (`invocationNum > 0`): allow clean tool-chain completion unless runaway loop penetrated 105% hard fuse!
    if (utilizationPpm >= state.runawayLoopHardCapPpm) {
      return {
        action: "block_terminate",
        reasonCode: "RUNAWAY_LOOP_HARD_FUSE",
        alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
        targetBucketId: bindingBucketId,
        bindingBucketId,
        creditHardLockActive: alertTier.creditHardLockActive,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        geminiFallbackHint,
        shouldInjectEconomySteering: false,
        userMessage: isEn
          ? `🟣 [Runaway Loop Hard Fuse Triggered] The unattended loop exceeded the hard buffer cap for ${bindingLabel} (${(utilizationPpm / 10_000).toFixed(1)}%). Stopped safely to protect the shared pool; code and conversation progress are preserved.`
          : `🟣 [长循环硬缓冲保险丝触发] 当前无人值守循环已超出 ${bindingLabel} 硬缓冲上限 (${(utilizationPpm / 10_000).toFixed(1)}%)，已安全停机保护家庭共享池。当前代码与会话进度已完整保存。`,
      };
    }

    return {
      action: "allow_mid_turn_finish",
      reasonCode: "BUDGET_100_TURN_START",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: null,
    };
  }

  // 5. L5 Critical Alert (>= 95% used or >= sprintWarn95Ppm)
  if (alertTier.tier === "L5_CRITICAL" || utilizationPpm >= state.sprintWarn95Ppm) {
    const safeUsed = bindingEff
      ? bindingEff.displayUsedPctText.replace(/%$/, "")
      : formatSafePersonalUsedPct({
          myUsedPpm: utilizationPpm,
          effectiveCeilingPpm: PPM_SCALE,
          decimals: 1,
        }).pctText.replace(/%$/, "");
    const fallbackNote =
      geminiFallbackHint &&
      (geminiFallbackHint.recommended || geminiFallbackHint.needsRefresh)
        ? isEn
          ? ` ${geminiFallbackHint.reasonEn}`
          : ` ${geminiFallbackHint.reasonZh}`
        : "";
    return {
      action: "warn_95_sprint",
      reasonCode: "BUDGET_95_SPRINT",
      alertTier: { ...QUOTA_ALERT_TIERS.L5_CRITICAL, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🔴 **[L5 Critical · ${bindingLabel} ${safeUsed}% used]**: Antigravity quota for this window is nearly exhausted. Request a temporary override vote in the panel or coordinate in family chat before launching heavy work.${fallbackNote}`
        : `🔴 **[L5 危急警醒 · ${bindingLabel} 已用 ${safeUsed}%]**：Antigravity 本窗口限额接近用完！如需继续大任务，建议提前在家庭配额面板发起「临时提额投票」或在家庭群聊协商错峰。${fallbackNote}`,
    };
  }

  // 6. L4 Warning Alert (>= 85% used or >= softWarn80Ppm)
  if (alertTier.tier === "L4_WARNING" || utilizationPpm >= state.softWarn80Ppm) {
    const usedPct = (utilizationPpm / 10_000).toFixed(1);
    const bloatTip = contextBloatWarning
      ? isEn
        ? ` (Local telemetry detected >${Math.round(ctxWindow.bloatThresholdTokens / 1000)}k step context with low cache hit ratio; consider \`/compact\`.)`
        : `（本地检测到当前会话单步上下文超过 ${Math.round(ctxWindow.bloatThresholdTokens / 1000)}k 且缓存命中偏低，可考虑 \`/compact\`）`
      : "";
    const fallbackNote =
      geminiFallbackHint &&
      (geminiFallbackHint.recommended || geminiFallbackHint.needsRefresh)
        ? isEn
          ? ` ${geminiFallbackHint.reasonEn}`
          : ` ${geminiFallbackHint.reasonZh}`
        : "";
    return {
      action: "warn_80_advisory",
      reasonCode: "BUDGET_80_ADVISORY",
      alertTier: { ...QUOTA_ALERT_TIERS.L4_WARNING, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟠 **[L4 Warning · ${bindingLabel} ${usedPct}% used]**: Entering Antigravity warning band; pace concurrency and long loops carefully.${bloatTip}${fallbackNote}`
        : `🟠 **[L4 预警提醒 · ${bindingLabel} 已用 ${usedPct}%]**：已进入 Antigravity 配额预警区间，请注意控制并发与长循环节奏。${bloatTip}${fallbackNote}`,
    };
  }

  // 7. L3 Notice Alert (70% ~ 84% used)
  if (alertTier.tier === "L3_NOTICE") {
    const usedPct = (utilizationPpm / 10_000).toFixed(1);
    return {
      action: "warn_l3_notice",
      reasonCode: "BUDGET_L3_NOTICE",
      alertTier: { ...QUOTA_ALERT_TIERS.L3_NOTICE, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟡 **[L3 Notice · ${bindingLabel} ${usedPct}% used]**: Over 70% used for this Antigravity window. Watch live status indicators in the composer.`
        : `🟡 **[L3 注意提醒 · ${bindingLabel} 已用 ${usedPct}%]**：Antigravity 本窗口配额已用过七成，可随时在输入框查看实时色标水位。`,
    };
  }

  return {
    action: "allow",
    reasonCode: "OK",
    alertTier,
    targetBucketId: bindingBucketId,
    bindingBucketId,
    creditHardLockActive: alertTier.creditHardLockActive,
    utilizationPpm,
    officialRemainingPpm,
    resetAtMs,
    peerCollisionLeases,
    contextBloatWarning,
    geminiFallbackHint,
    shouldInjectEconomySteering: false,
    userMessage: null,
  };
}
