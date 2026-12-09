import { formatBucketTitle, isFlowBucket } from "./bucket-labels.ts";
import {
  classifyModelBucketGroup,
  defaultFiveHourBucketForGroup,
} from "./pricing-catalog.ts";
import type {
  ActiveLease,
  LocalQuotaBucketState,
  MemberBucketBudgetView,
  QuotaAlertTierId,
  QuotaStateSnapshot,
} from "./schemas.ts";

export const PPM_SCALE = 1_000_000;
export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// ============================================================================
// 0. 6-Tier Multi-Color Antigravity Quota Alert Scale (Unified Across All UIs)
// ============================================================================

export interface QuotaAlertTierInfo {
  readonly tier: QuotaAlertTierId;
  readonly levelNum: 1 | 2 | 3 | 4 | 5 | 6;
  readonly colorHex: string;
  readonly bgTint: string;
  readonly emoji: string;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly shortHintZh: string;
  readonly shortHintEn: string;
}

export const QUOTA_ALERT_TIERS: Readonly<Record<QuotaAlertTierId, QuotaAlertTierInfo>> = {
  L1_ABUNDANT: {
    tier: "L1_ABUNDANT",
    levelNum: 1,
    colorHex: "#10B981",
    bgTint: "rgba(16, 185, 129, 0.14)",
    emoji: "🟢",
    labelZh: "充裕",
    labelEn: "Abundant",
    shortHintZh: "额度充裕，放心使用",
    shortHintEn: "Plenty of quota available",
  },
  L2_STEADY: {
    tier: "L2_STEADY",
    levelNum: 2,
    colorHex: "#0EA5E9",
    bgTint: "rgba(14, 165, 233, 0.14)",
    emoji: "🔵",
    labelZh: "平稳",
    labelEn: "Steady",
    shortHintZh: "节奏平稳，正常推进",
    shortHintEn: "Steady healthy pace",
  },
  L3_NOTICE: {
    tier: "L3_NOTICE",
    levelNum: 3,
    colorHex: "#EAB308",
    bgTint: "rgba(234, 179, 8, 0.16)",
    emoji: "🟡",
    labelZh: "留意",
    labelEn: "Notice",
    shortHintZh: "已过半程，留意长任务与并发",
    shortHintEn: "Past midpoint; watch concurrency",
  },
  L4_WARNING: {
    tier: "L4_WARNING",
    levelNum: 4,
    colorHex: "#F97316",
    bgTint: "rgba(249, 115, 22, 0.16)",
    emoji: "🟠",
    labelZh: "警戒",
    labelEn: "Warning",
    shortHintZh: "进入警戒区，建议错峰或精简调用",
    shortHintEn: "Approaching limit; pace carefully",
  },
  L5_CRITICAL: {
    tier: "L5_CRITICAL",
    levelNum: 5,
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
    colorHex: "#BE123C",
    bgTint: "rgba(190, 18, 60, 0.22)",
    emoji: "🟣",
    labelZh: "触顶锁定",
    labelEn: "Locked",
    shortHintZh: "已达限额，可申请家庭投票临时提额",
    shortHintEn: "Limit reached; request family override vote",
  },
};

/**
 * Classifies Antigravity quota usage into the 6-tier semantic color alert system.
 * Takes the tighter of `utilizationPpm` (personal limit used) and `1 - officialRemainingPpm` (pool used).
 */
export function classifyQuotaAlertTier(params: {
  utilizationPpm?: number | null;
  officialRemainingPpm?: number | null;
  hardLocked?: boolean;
}): QuotaAlertTierInfo {
  if (params.hardLocked) {
    return QUOTA_ALERT_TIERS.L6_LOCKED;
  }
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

  if (effectiveUsedPct >= 100) return QUOTA_ALERT_TIERS.L6_LOCKED;
  if (effectiveUsedPct >= 81) return QUOTA_ALERT_TIERS.L5_CRITICAL;
  if (effectiveUsedPct >= 66) return QUOTA_ALERT_TIERS.L4_WARNING;
  if (effectiveUsedPct >= 46) return QUOTA_ALERT_TIERS.L3_NOTICE;
  if (effectiveUsedPct >= 21) return QUOTA_ALERT_TIERS.L2_STEADY;
  return QUOTA_ALERT_TIERS.L1_ABUNDANT;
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
  const seenIds = new Set<string>();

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
        "";
      const bucketId = sanitizeBucketId(rawId);
      // Strictly tracks Antigravity model quota pools only — ignore any Flow credit buckets
      if (bucketId.length < 2 || seenIds.has(bucketId) || isFlowBucket(bucketId)) {
        continue;
      }

      const rawFrac =
        (b as { remainingFraction?: number; remaining_fraction?: number })
          .remainingFraction ??
        (b as { remaining_fraction?: number }).remaining_fraction ??
        1;
      const remainingFraction = Math.min(
        1,
        Math.max(0, Number.isFinite(rawFrac) ? rawFrac : 1),
      );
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
        bucketId;
      const windowStr =
        b.window ?? (bucketId.includes("weekly") ? "7d" : "5h");

      seenIds.add(bucketId);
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

export interface QuotaSegmentAnalysis {
  readonly deltaPpm: number;
  readonly windowResetJump: boolean;
  /** True when shared pool dropped `>= 1%` (`10,000 PPM`) while local machine recorded `0` steps (consumed by another family member!). */
  readonly hasRemoteGap: boolean;
  readonly eligibleForLocalCalibration: boolean;
  readonly estimatedFullPoolMicroUsd: number | null;
}

/**
 * Analyzes two consecutive quota checkpoints for a bucket (`audit/02` §1.2(2)2):
 * isolates remote family consumption (`hasRemoteGap`) so another member's usage never inflates local per-request capacity estimates.
 */
export function analyzeQuotaCheckpointSegment(params: {
  prevRemainingPpm: number;
  prevResetAtMs: number | null;
  currRemainingPpm: number;
  currResetAtMs: number | null;
  localSegmentStepsCount: number;
  localSegmentCostMicroUsd: number;
}): QuotaSegmentAnalysis {
  const jumpPpm = params.currRemainingPpm - params.prevRemainingPpm;
  const resetAdvanced =
    params.prevResetAtMs !== null &&
    params.currResetAtMs !== null &&
    params.currResetAtMs > params.prevResetAtMs + 60_000;

  // >= +15% upward jump or new reset timestamp indicates window reset
  const windowResetJump = jumpPpm >= 150_000 || resetAdvanced;
  if (windowResetJump) {
    return {
      deltaPpm: 0,
      windowResetJump: true,
      hasRemoteGap: false,
      eligibleForLocalCalibration: false,
      estimatedFullPoolMicroUsd: null,
    };
  }

  const deltaPpm = Math.max(0, params.prevRemainingPpm - params.currRemainingPpm);
  const significantDrop = deltaPpm >= 10_000; // >= 1.0%
  const hasRemoteGap = significantDrop && params.localSegmentStepsCount === 0;

  const eligibleForLocalCalibration =
    significantDrop &&
    !hasRemoteGap &&
    params.localSegmentStepsCount >= 3 &&
    params.localSegmentCostMicroUsd > 0;

  const estimatedFullPoolMicroUsd = eligibleForLocalCalibration
    ? Math.round((params.localSegmentCostMicroUsd * PPM_SCALE) / deltaPpm)
    : null;

  return {
    deltaPpm,
    windowResetJump: false,
    hasRemoteGap,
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
  const dailyBudgetFraction =
    daysUntilReset > 0.05 ? remainingFraction / daysUntilReset : remainingFraction;

  const elapsedDays = elapsedFraction * 7;
  const avgDailyBurn = elapsedDays > 0.05 ? usedFraction / elapsedDays : 0;
  const projectedDaysLeft =
    avgDailyBurn > 0.001 ? remainingFraction / avgDailyBurn : null;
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
// 4. 6-Choose-N Guaranteed Floor + Elastic Pool & `<20%` Freeze Calculator
// ============================================================================

export interface EffectiveBudgetCalculation {
  readonly elasticFrozen: boolean;
  readonly effectiveCeilingPpm: number;
  readonly remainingMemberPpm: number;
  /** Member's consumption relative to their effective ceiling (`1_000_000` = `100%` of member budget). */
  readonly utilizationPpm: number;
}

export function computeEffectiveMemberBudget(params: {
  allocatedPpm: number;
  burstMaxPpm: number;
  approvedExtraPpm?: number;
  myUsedPpm: number;
  poolOfficialRemainingPpm: number | null;
  elasticFreezeFloorPpm?: number;
}): EffectiveBudgetCalculation {
  const freezeFloor = params.elasticFreezeFloorPpm ?? 200_000; // <20% freezes shared elastic borrowing
  const approvedExtra = Math.max(0, params.approvedExtraPpm ?? 0);
  const elasticFrozen =
    params.poolOfficialRemainingPpm !== null &&
    params.poolOfficialRemainingPpm < freezeFloor;

  let baseCeiling: number;
  if (params.allocatedPpm <= 0) {
    baseCeiling = 0;
  } else if (elasticFrozen || params.burstMaxPpm <= params.allocatedPpm) {
    baseCeiling = params.allocatedPpm;
  } else {
    baseCeiling = params.burstMaxPpm;
  }

  const effectiveCeilingPpm = Math.min(2_000_000, baseCeiling + approvedExtra);
  const remainingMemberPpm = Math.max(0, effectiveCeilingPpm - params.myUsedPpm);
  const utilizationPpm =
    effectiveCeilingPpm <= 0
      ? params.myUsedPpm > 0
        ? 2_000_000
        : PPM_SCALE
      : Math.round((params.myUsedPpm * PPM_SCALE) / effectiveCeilingPpm);

  return {
    elasticFrozen,
    effectiveCeilingPpm,
    remainingMemberPpm,
    utilizationPpm,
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
  | "HEAVY_TASK_LOW_QUOTA_PREFLIGHT"
  | "BUDGET_L3_NOTICE"
  | "BUDGET_80_ADVISORY"
  | "BUDGET_95_SPRINT"
  | "BUDGET_100_TURN_START"
  | "RUNAWAY_LOOP_HARD_FUSE";

export interface TurnGuardrailDecision {
  readonly action: GuardrailAction;
  readonly reasonCode: GuardrailReasonCode;
  readonly alertTier: QuotaAlertTierInfo;
  readonly targetBucketId: string;
  readonly utilizationPpm: number;
  readonly officialRemainingPpm: number | null;
  readonly resetAtMs: number | null;
  readonly peerCollisionLeases: ActiveLease[];
  readonly contextBloatWarning: boolean;
  /** Always `false` in v2.0: auto-downgrade is permanently removed; pure multi-tier usage alerts only. */
  readonly shouldInjectEconomySteering: boolean;
  readonly userMessage: string | null;
}

const HEAVY_INTENT_RE = /(?:^|\s)\/(?:swarm|goal)\b/i;

function selectTargetBucketsForModel(
  state: QuotaStateSnapshot,
  modelName: string | null | undefined,
): {
  fiveHourBucket: LocalQuotaBucketState | undefined;
  weeklyBucket: LocalQuotaBucketState | undefined;
  memberBudget: MemberBucketBudgetView | undefined;
  targetBucketId: string;
} {
  const group = classifyModelBucketGroup(modelName);
  const preferred5hId = defaultFiveHourBucketForGroup(group);
  const preferredWeeklyId =
    group === "gemini" ? "gemini-weekly" : "3p-weekly";

  const fiveHourBucket =
    state.buckets.find((b) => b.bucketId === preferred5hId) ??
    state.buckets.find(
      (b) => b.bucketId.startsWith(group) && b.window === "5h",
    ) ??
    (group === "argon"
      ? state.buckets.find((b) => b.bucketId === "3p-5h")
      : undefined);

  const weeklyBucket = state.buckets.find(
    (b) => b.bucketId === preferredWeeklyId,
  );

  const targetBucketId = fiveHourBucket?.bucketId ?? preferred5hId;
  const memberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === targetBucketId,
  );

  return { fiveHourBucket, weeklyBucket, memberBudget, targetBucketId };
}

/**
 * Evaluates `PreInvocation` / `PostInvocation` quota guardrails in `<1ms` purely from local `QuotaStateSnapshot` (`docs/02` §2.4 & `docs/03` §2.2):
 * - Enforces `PersonalBypass` silent pass-through
 * - Enforces `Restricted` 0-quota gentle 0-Token termination
 * - Enforces `Zero-Credit-Burn` Paid AI Credits anti-deduction hard lock (`remainingFraction <= 0.01`)
 * - Enforces `/goal` & `/swarm` low-quota preflight at `invocationNum === 0`
 * - Enforces 80% / 95% / 100% Turn-start soft gate & 105% runaway-loop fuse without breaking mid-turn file edits!
 */
export function evaluateTurnGuardrail(params: {
  state: QuotaStateSnapshot;
  invocationNum: number;
  modelName?: string | null;
  lastUserInput?: string | null;
  nowMs?: number;
}): TurnGuardrailDecision {
  const { state, invocationNum } = params;
  const nowMs = params.nowMs ?? Date.now();

  if (state.mode === "personal_bypass") {
    return {
      action: "allow_silent_bypass",
      reasonCode: "PERSONAL_BYPASS",
      alertTier: QUOTA_ALERT_TIERS.L1_ABUNDANT,
      targetBucketId: "none",
      utilizationPpm: 0,
      officialRemainingPpm: null,
      resetAtMs: null,
      peerCollisionLeases: [],
      contextBloatWarning: false,
      shouldInjectEconomySteering: false,
      userMessage: null,
    };
  }

  const { fiveHourBucket, weeklyBucket, memberBudget, targetBucketId } =
    selectTargetBucketsForModel(state, params.modelName);
  const locale = state.locale === "en" ? "en" : "zh-CN";
  const isEn = locale === "en";
  const targetLabel = formatBucketTitle(targetBucketId, locale, "full");

  const activeFiveHour =
    fiveHourBucket &&
    !(fiveHourBucket.resetAtMs !== null && fiveHourBucket.resetAtMs <= nowMs)
      ? fiveHourBucket
      : undefined;
  const activeWeekly =
    weeklyBucket &&
    !(weeklyBucket.resetAtMs !== null && weeklyBucket.resetAtMs <= nowMs)
      ? weeklyBucket
      : undefined;

  const officialRemainingPpm = activeFiveHour?.remainingPpm ?? null;
  const resetAtMs = activeFiveHour?.resetAtMs ?? memberBudget?.windowResetAtMs ?? null;

  const peerCollisionLeases = state.peerActiveLeases.filter(
    (l) =>
      l.bucketId === targetBucketId &&
      l.expiresAtMs > nowMs &&
      (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal"),
  );

  const contextBloatWarning =
    (state.activeLocalContextTokens ?? 0) > 150_000 &&
    (state.activeLocalCacheHitRatio ?? 1) < 0.5;

  // v2.0 NEVER auto-downgrades models or forces steering prompts — pure usage alerts only
  const shouldInjectEconomySteering = false;

  // 1. Restricted 0-quota family account -> immediate 0-Token block
  if (state.mode === "restricted_family") {
    return {
      action: "block_terminate",
      reasonCode: "RESTRICTED_ZERO_QUOTA_ACCOUNT",
      alertTier: QUOTA_ALERT_TIERS.L6_LOCKED,
      targetBucketId,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? "🟣 [Family Quota Guard · 0-Token Block] This shared family account does not have Antigravity access enabled (0 PPM). Use the compliant switch guide in the side panel to switch to your personal account (instant zero-network bypass), or ask your family owner to enable access."
        : "🟣 [家庭配额护栏 · 0-Token 安全拦截] 当前登录的家庭组账号未开通 Antigravity 共享使用权限（0 PPM）。请在右侧「家庭配额」面板使用合规切号向导切换至您的个人非家庭账号（切换后 0 秒进入物理断连直通模式），或联系家庭主号开通权限。",
    };
  }

  // 2. Zero-Credit-Burn Antigravity Free Pool Anti-Deduction Hard Lock (`remainingFraction <= 0.01` = `<= 10,000 PPM`)
  const fiveHourExhausted =
    activeFiveHour !== undefined && activeFiveHour.remainingPpm <= 10_000;
  const weeklyExhausted =
    activeWeekly !== undefined && activeWeekly.remainingPpm <= 10_000;

  if (state.zeroCreditBurnEnabled && (fiveHourExhausted || weeklyExhausted)) {
    const exhaustedId = fiveHourExhausted
      ? activeFiveHour!.bucketId
      : activeWeekly!.bucketId;
    const exhaustedLabel = formatBucketTitle(exhaustedId, locale, "full");
    return {
      action: "block_terminate",
      reasonCode: "ZERO_CREDIT_BURN_HARD_LOCK",
      alertTier: QUOTA_ALERT_TIERS.L6_LOCKED,
      targetBucketId: exhaustedId,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm: fiveHourExhausted
        ? activeFiveHour!.remainingPpm
        : activeWeekly!.remainingPpm,
      resetAtMs: fiveHourExhausted
        ? activeFiveHour!.resetAtMs
        : activeWeekly!.resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟣 [Antigravity Free-Pool Guard · 0-Token Block] ${exhaustedLabel} has less than 1% remaining. Protection lock is engaged to prevent unintended extra credit burn. Wait for automatic reset or request a temporary override vote in the side panel.`
        : `🟣 [Antigravity 免费池见底保护 · 0-Token 拦截] 检测到 Antigravity 配额池（${exhaustedLabel}）剩余不足 1%，已触发保护锁防止产生额外超额扣费！请等待窗口自动重置，或在右侧面板发起本周期临时提额投票。`,
    };
  }

  // Compute effective utilization (strictest of member sub-budget vs official pool usage)
  let utilizationPpm =
    officialRemainingPpm !== null ? PPM_SCALE - officialRemainingPpm : 0;
  let hardBlockEnabled = true;

  if (memberBudget && memberBudget.windowResetAtMs > nowMs) {
    const eff = computeEffectiveMemberBudget({
      allocatedPpm: memberBudget.allocatedPpm,
      burstMaxPpm: memberBudget.burstMaxPpm,
      approvedExtraPpm: memberBudget.approvedExtraPpm,
      myUsedPpm: memberBudget.myUsedPpm,
      poolOfficialRemainingPpm:
        memberBudget.poolOfficialRemainingPpm ?? officialRemainingPpm,
    });
    utilizationPpm = Math.max(utilizationPpm, eff.utilizationPpm);
    hardBlockEnabled = memberBudget.hardBlockEnabled;
  }

  const alertTier = classifyQuotaAlertTier({
    utilizationPpm,
    officialRemainingPpm,
    hardLocked: hardBlockEnabled && utilizationPpm >= state.hardBlock100Ppm,
  });

  // 3. `/goal` & `/swarm` Preflight Check on Turn Start (`invocationNum === 0`)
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
      alertTier: QUOTA_ALERT_TIERS.L6_LOCKED,
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟣 [Heavy-Task Preflight Alert · 0-Token Block] ${targetLabel} has only ${pctLeft}% remaining (below the ${(state.swarmPreflightMinRemainingPpm / 10_000).toFixed(0)}% safety floor for /swarm or /goal). Request a temporary family override vote or wait for the window reset.`
        : `🟣 [长任务启动前配额警醒 · 0-Token 拦截] 当前 ${targetLabel} 可用限额仅剩 ${pctLeft}%（低于长任务安全水位 ${(state.swarmPreflightMinRemainingPpm / 10_000).toFixed(0)}%），此时启动 /swarm 或 /goal 极易中途超额。请发起家庭投票申请本周期临时提额，或等待窗口重置。`,
    };
  }

  // 4. L6 100% Soft/Hard Dual-Gate Circuit Breaker
  if (hardBlockEnabled && utilizationPpm >= state.hardBlock100Ppm) {
    if (invocationNum === 0) {
      return {
        action: "block_terminate",
        reasonCode: "BUDGET_100_TURN_START",
        alertTier: QUOTA_ALERT_TIERS.L6_LOCKED,
        targetBucketId,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        shouldInjectEconomySteering: false,
        userMessage: isEn
          ? `🟣 [Family Quota Locked · 0-Token Block] Your allocation for ${targetLabel} has reached 100%. Options to continue: (1) request a single-window temporary override vote (>50% approval unlocks immediately); (2) switch cleanly to a personal non-family account (instant bypass); (3) wait for the window to reset.`
          : `🟣 [家庭配额触顶锁定 · 0-Token 拦截] 当前 ${targetLabel} 的个人限额已达 100%。您可通过以下出路立即恢复：① 一键发起「单窗口临时提额申请」（超过半数有权限家庭成员同意即秒级开放限额）；② 合规切换至个人非家庭账号（0 秒直通）；③ 等待本窗口自动重置。`,
      };
    }

    // Mid-turn (`invocationNum > 0`): allow clean tool-chain completion unless runaway loop penetrated 105% hard fuse!
    if (utilizationPpm >= state.runawayLoopHardCapPpm) {
      return {
        action: "block_terminate",
        reasonCode: "RUNAWAY_LOOP_HARD_FUSE",
        alertTier: QUOTA_ALERT_TIERS.L6_LOCKED,
        targetBucketId,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        shouldInjectEconomySteering: false,
        userMessage: isEn
          ? `🟣 [Runaway Loop Hard Fuse Triggered] The unattended loop exceeded the hard buffer cap for ${targetLabel} (${(utilizationPpm / 10_000).toFixed(1)}%). Stopped safely to protect the shared pool; code and conversation progress are preserved.`
          : `🟣 [长循环硬缓冲保险丝触发] 当前无人值守循环已超出 ${targetLabel} 硬缓冲上限 (${(utilizationPpm / 10_000).toFixed(1)}%)，已安全停机保护家庭共享池。当前代码与会话进度已完整保存。`,
      };
    }

    return {
      action: "allow_mid_turn_finish",
      reasonCode: "BUDGET_100_TURN_START",
      alertTier: QUOTA_ALERT_TIERS.L6_LOCKED,
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage: null,
    };
  }

  // 5. L5 Critical Alert (>= 81% used or >= sprintWarn95Ppm)
  if (alertTier.tier === "L5_CRITICAL" || utilizationPpm >= state.sprintWarn95Ppm) {
    const usedPct = (utilizationPpm / 10_000).toFixed(1);
    return {
      action: "warn_95_sprint",
      reasonCode: "BUDGET_95_SPRINT",
      alertTier: QUOTA_ALERT_TIERS.L5_CRITICAL,
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🔴 **[L5 Critical · ${targetLabel} ${usedPct}% used]**: Antigravity quota for this window is nearly exhausted. Request a temporary override vote in the [Family Quota Panel](sidecar://agy-family-control/monitor/) or coordinate in family chat before launching heavy work.`
        : `🔴 **[L5 危急警醒 · ${targetLabel} 已用 ${usedPct}%]**：Antigravity 本窗口限额即将触顶！如需继续大任务，建议提前在 [家庭配额面板](sidecar://agy-family-control/monitor/) 发起「临时提额投票」或在家庭群聊协商错峰。`,
    };
  }

  // 6. L4 Warning Alert (>= 66% used or >= softWarn80Ppm)
  if (alertTier.tier === "L4_WARNING" || utilizationPpm >= state.softWarn80Ppm) {
    const usedPct = (utilizationPpm / 10_000).toFixed(1);
    const bloatTip = contextBloatWarning
      ? isEn
        ? " (Local telemetry detected >150k step context with low cache hit ratio; consider `/compact`.)"
        : "（本地检测到当前会话单步上下文超过 150k 且缓存命中偏低，可考虑 `/compact`）"
      : "";
    return {
      action: "warn_80_advisory",
      reasonCode: "BUDGET_80_ADVISORY",
      alertTier: QUOTA_ALERT_TIERS.L4_WARNING,
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟠 **[L4 Warning · ${targetLabel} ${usedPct}% used]**: Entering Antigravity warning band; pace concurrency and long loops carefully.${bloatTip}`
        : `🟠 **[L4 警戒提醒 · ${targetLabel} 已用 ${usedPct}%]**：已进入 Antigravity 配额警戒区间，请注意控制并发与长循环节奏。${bloatTip}`,
    };
  }

  // 7. L3 Notice Alert (46% ~ 65% used)
  if (alertTier.tier === "L3_NOTICE") {
    const usedPct = (utilizationPpm / 10_000).toFixed(1);
    return {
      action: "warn_l3_notice",
      reasonCode: "BUDGET_L3_NOTICE",
      alertTier: QUOTA_ALERT_TIERS.L3_NOTICE,
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage: isEn
        ? `🟡 **[L3 Notice · ${targetLabel} ${usedPct}% used]**: Past midpoint for this Antigravity window. Watch live status indicators in the composer.`
        : `🟡 **[L3 留意提醒 · ${targetLabel} 已用 ${usedPct}%]**：Antigravity 本窗口配额已过半程，可随时在输入框查看实时色标水位。`,
    };
  }

  return {
    action: "allow",
    reasonCode: "OK",
    alertTier,
    targetBucketId,
    utilizationPpm,
    officialRemainingPpm,
    resetAtMs,
    peerCollisionLeases,
    contextBloatWarning,
    shouldInjectEconomySteering: false,
    userMessage: null,
  };
}
