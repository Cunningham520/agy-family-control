import {
  classifyModelBucketGroup,
  defaultFiveHourBucketForGroup,
} from "./pricing-catalog.ts";
import type {
  ActiveLease,
  LocalQuotaBucketState,
  MemberBucketBudgetView,
  QuotaStateSnapshot,
} from "./schemas.ts";

export const PPM_SCALE = 1_000_000;
export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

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
      if (bucketId.length < 2 || seenIds.has(bucketId)) {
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
  | "warn_80_advisory"
  | "warn_95_sprint"
  | "block_terminate";

export type GuardrailReasonCode =
  | "OK"
  | "PERSONAL_BYPASS"
  | "RESTRICTED_ZERO_QUOTA_ACCOUNT"
  | "ZERO_CREDIT_BURN_HARD_LOCK"
  | "HEAVY_TASK_LOW_QUOTA_PREFLIGHT"
  | "BUDGET_80_ADVISORY"
  | "BUDGET_95_SPRINT"
  | "BUDGET_100_TURN_START"
  | "RUNAWAY_LOOP_HARD_FUSE";

export interface TurnGuardrailDecision {
  readonly action: GuardrailAction;
  readonly reasonCode: GuardrailReasonCode;
  readonly targetBucketId: string;
  readonly utilizationPpm: number;
  readonly officialRemainingPpm: number | null;
  readonly resetAtMs: number | null;
  readonly peerCollisionLeases: ActiveLease[];
  readonly contextBloatWarning: boolean;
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

  const shouldInjectEconomySteering =
    state.economyAutopilotEnabled &&
    officialRemainingPpm !== null &&
    officialRemainingPpm <= state.economyAutoActivateBelowPpm;

  // 1. Restricted 0-quota family account -> immediate 0-Token block
  if (state.mode === "restricted_family") {
    return {
      action: "block_terminate",
      reasonCode: "RESTRICTED_ZERO_QUOTA_ACCOUNT",
      targetBucketId,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage:
        "🛑 [家庭配额护栏 · 0-Token 安全拦截] 当前登录的家庭组账号未开通共享配额权限（0 PPM）。请在右侧「家庭配额」面板使用合规切号向导切换至您的个人非家庭账号（切换后 0 秒进入无限制直通模式），或联系家庭管理员开通授权。",
    };
  }

  // 2. Zero-Credit-Burn Paid AI Credits Anti-Deduction Hard Lock (`remainingFraction <= 0.01` = `<= 10,000 PPM`)
  const fiveHourExhausted =
    activeFiveHour !== undefined && activeFiveHour.remainingPpm <= 10_000;
  const weeklyExhausted =
    activeWeekly !== undefined && activeWeekly.remainingPpm <= 10_000;

  if (state.zeroCreditBurnEnabled && (fiveHourExhausted || weeklyExhausted)) {
    const exhaustedId = fiveHourExhausted
      ? activeFiveHour!.bucketId
      : activeWeekly!.bucketId;
    return {
      action: "block_terminate",
      reasonCode: "ZERO_CREDIT_BURN_HARD_LOCK",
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
      userMessage: `🛑 [付费 AI Credits 防扣硬锁 · 0-Token 保护拦截] 检测到免费配额池 (${exhaustedId}) 剩余不足 1%，已触发「严禁消耗付费积分 (Zero-Credit-Burn)」安全锁，为您守住账户 Prompt/Flow Credits 余额！请改用仍有余量的其他模型池、合规切换备用账号或等待窗口自动重置。`,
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
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: true,
      userMessage: `🛑 [长任务启动前配额预检 · 0-Token 拦截] 当前 ${targetBucketId} 可用预算仅剩 ${pctLeft}%（低于长任务安全水位 ${(state.swarmPreflightMinRemainingPpm / 10_000).toFixed(0)}%），此时启动 /swarm 或 /goal 极易中途触发 429 断流。建议先切换空闲备用号、申请本周期临时加额或等待窗口重置。`,
    };
  }

  // 4. 100% Soft/Hard Dual-Gate Circuit Breaker
  if (hardBlockEnabled && utilizationPpm >= state.hardBlock100Ppm) {
    if (invocationNum === 0) {
      return {
        action: "block_terminate",
        reasonCode: "BUDGET_100_TURN_START",
        targetBucketId,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        shouldInjectEconomySteering: false,
        userMessage: `🛑 [家庭配额护栏 · 0-Token 安全拦截] 当前家庭共享账号在 ${targetBucketId} 窗口的子预算已达 100%。您可通过右侧「家庭配额」面板任选三大出路恢复工作：① 合规切换至个人非家庭账号（0 秒直通）；② 一键向管理员申请本周期临时加额；③ 改用其他充裕模型池或等待自动重置。`,
      };
    }

    // Mid-turn (`invocationNum > 0`): allow clean tool-chain completion unless runaway loop penetrated 105% hard fuse!
    if (utilizationPpm >= state.runawayLoopHardCapPpm) {
      return {
        action: "block_terminate",
        reasonCode: "RUNAWAY_LOOP_HARD_FUSE",
        targetBucketId,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        shouldInjectEconomySteering: false,
        userMessage: `🛑 [长循环硬缓冲保险丝触发] 当前无人值守循环已超出 ${targetBucketId} 硬缓冲上限 (${(utilizationPpm / 10_000).toFixed(1)}%)，已安全停机保护家庭共享池。当前代码与会话进度已完整保存。`,
      };
    }

    return {
      action: "allow_mid_turn_finish",
      reasonCode: "BUDGET_100_TURN_START",
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: true,
      userMessage: null,
    };
  }

  // 5. 95% Sprint Guard
  if (utilizationPpm >= state.sprintWarn95Ppm) {
    const usedPct = (utilizationPpm / 10_000).toFixed(1);
    return {
      action: "warn_95_sprint",
      reasonCode: "BUDGET_95_SPRINT",
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: true,
      userMessage: `⚠️ **家庭配额冲刺提醒（${targetBucketId} 已用 ${usedPct}%）**：本轮收尾工作不受影响，建议开启右侧 [家庭配额面板](sidecar://agy-family-control/monitor/) 的「省流胶囊」或准备切换备用号。`,
    };
  }

  // 6. 80% Gentle Advisory
  if (utilizationPpm >= state.softWarn80Ppm) {
    const usedPct = (utilizationPpm / 10_000).toFixed(1);
    const bloatTip = contextBloatWarning
      ? " 检测到当前会话单步上下文超过 150k Token 且缓存命中率较低，建议执行 `/compact` 或新建会话省流。"
      : "";
    return {
      action: "warn_80_advisory",
      reasonCode: "BUDGET_80_ADVISORY",
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering,
      userMessage: `💡 **家庭配额温和提醒（${targetBucketId} 已用 ${usedPct}%）**：共享子预算已进入后 20% 区间。${bloatTip}`,
    };
  }

  return {
    action: "allow",
    reasonCode: "OK",
    targetBucketId,
    utilizationPpm,
    officialRemainingPpm,
    resetAtMs,
    peerCollisionLeases,
    contextBloatWarning,
    shouldInjectEconomySteering,
    userMessage: null,
  };
}
