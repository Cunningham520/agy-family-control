import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  analyzeQuotaCheckpointSegment,
  classifyBucketLimitStatus,
  classifyModelBucketGroup,
  computeBindingBucketAndFallbackHint,
  computeEffectiveMemberBudget,
  convertWirePriceCatalogItems,
  evaluateTurnGuardrail,
  formatSafePersonalUsedPct,
  GeminiFallbackHintSchema,
  isNewQuotaWindow,
  isSameQuotaWindow,
  mergeLiveSyncedPriceCatalog,
  mergePriceCatalog,
  normalizeModelIdentifier,
  normalizeWindowResetAtMs,
  priceTokenUsage,
  QuotaStateSnapshotSchema,
  quotaWindowHysteresisMs,
  RESET_ROLLOVER_HYSTERESIS_MS,
  WEEKLY_RESET_ROLLOVER_HYSTERESIS_MS,
  resolveCanonicalPricingPattern,
  resolvePriceCatalogEntry,
  type LocalQuotaBucketState,
  type MemberBucketBudgetView,
  type QuotaStateSnapshot,
} from "../src/index.ts";

function makeBucket(
  bucketId: string,
  remainingPpm: number,
  resetAtMs: number | null,
  overrides?: Partial<LocalQuotaBucketState>,
): LocalQuotaBucketState {
  const isWeekly = bucketId.includes("weekly");
  return {
    bucketId,
    displayName: bucketId,
    groupName: bucketId.startsWith("gemini") ? "Gemini" : "Claude & GPT",
    window: isWeekly ? "7d" : "5h",
    remainingFraction: remainingPpm / 1_000_000,
    remainingPpm,
    resetTimeIso: resetAtMs !== null ? new Date(resetAtMs).toISOString() : null,
    resetAtMs,
    untouched: false,
    likelyReset: false,
    ...overrides,
  };
}

function makeBudget(
  bucketId: string,
  myUsedPpm: number,
  windowResetAtMs: number,
  overrides?: Partial<MemberBucketBudgetView>,
): MemberBucketBudgetView {
  return {
    bucketId,
    windowResetAtMs,
    allocatedPpm: 250_000,
    burstMaxPpm: 350_000,
    approvedExtraPpm: 0,
    myUsedPpm,
    poolOfficialRemainingPpm: 800_000,
    elasticFrozen: false,
    hardBlockEnabled: true,
    ...overrides,
  };
}

function makeSnapshot(
  nowMs: number,
  overrides?: Partial<QuotaStateSnapshot>,
): QuotaStateSnapshot {
  const idA = "a".repeat(64);
  return QuotaStateSnapshotSchema.parse({
    schemaVersion: 2,
    locale: "zh-CN",
    updatedAtMs: nowMs,
    quotaUpdatedAtMs: nowMs,
    lsVersion: "2.41.0",
    mode: "authorized_family",
    activeAccountBlindId: idA,
    confirmedAccountFingerprint: idA,
    pendingSwitch: false,
    zeroCreditBurnEnabled: true,
    zeroCreditBurnLocked: false,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: 150_000,
    economyTargetModel: "gemini-2.5-pro",
    swarmPreflightMinRemainingPpm: 200_000,
    softWarn80Ppm: 800_000,
    sprintWarn95Ppm: 950_000,
    hardBlock100Ppm: 1_000_000,
    runawayLoopHardCapPpm: 1_050_000,
    credits: {
      userTierId: "ultra",
      userTierName: "Google AI Ultra",
      availablePromptCredits: 1000,
      availableFlowCredits: 1000,
      monthlyPromptCredits: 1000,
      monthlyFlowCredits: 1000,
    },
    buckets: [],
    myBucketBudgets: [],
    peerActiveLeases: [],
    ...overrides,
  });
}

describe("v0.8.2 W1 — Pricing Catalog, Normalization & Valuation Source (Q39 + Live LS)", () => {
  it("resolves all Gemini 3.1 Pro spellings to exact priced official_table ($2/$12/$0.20), never provisional_priced", () => {
    const variants = [
      "Gemini 3.1 Pro",
      "gemini-3.1-pro",
      "gemini-3-1-pro",
      "gemini-3.1-pro-preview",
      "gemini-3-1-pro-preview",
      "GEMINI-3.1-PRO",
      "Gemini 3.1 Pro (High)",
      "Gemini 3.1 Pro (Low)",
      "gemini-3.1-pro-high",
      "gemini-3.1-pro-low",
      "gemini-3-1-pro-high",
      "google/gemini-3.1-pro",
    ];

    for (const model of variants) {
      const resolved = resolvePriceCatalogEntry(model, Date.now());
      assert.equal(
        resolved.pricingStatus,
        "priced",
        `Expected exact priced status for ${model}`,
      );
      assert.equal(
        resolved.pricingSource,
        "official_table",
        `Expected official_table source for ${model}`,
      );
      assert.equal(resolved.entry.bucketGroup, "gemini");
      assert.equal(resolved.entry.isFlagshipFallback, false);
      assert.equal(resolved.entry.inMicroPer1M, 2_000_000);
      assert.equal(resolved.entry.outMicroPer1M, 12_000_000);
      assert.equal(resolved.entry.cacheReadMicroPer1M, 200_000);
      assert.equal(resolved.entry.cacheWriteMicroPer1M, 2_000_000);

      const priced = priceTokenUsage({
        model,
        usage: {
          inputTokens: 1_000_000,
          outputTokens: 1_000_000,
          cacheReadTokens: 1_000_000,
          cacheWriteTokens: 1_000_000,
        },
      });
      assert.equal(priced.pricingStatus, "priced");
      assert.equal(priced.pricingSource, "official_table");
      assert.equal(priced.costMicroUsd, 16_200_000); // $2 + $12 + $0.20 + $2 = $16.20
    }
  });

  it("drops high-cache gemini-3-pro session cost cleanly from legacy $0.248 to official $0.188", () => {
    // 14k input ($0.028) + 10k output ($0.120) + 200k cacheRead:
    // Legacy cacheRead $0.50/1M -> $0.028 + $0.120 + $0.100 = $0.248 (248,000 micro-USD)
    // Official cacheRead $0.20/1M -> $0.028 + $0.120 + $0.040 = $0.188 (188,000 micro-USD)
    const usage = {
      inputTokens: 14_000,
      outputTokens: 10_000,
      cacheReadTokens: 200_000,
    };

    const g3Pro = priceTokenUsage({ model: "gemini-3-pro", usage });
    assert.equal(g3Pro.pricingStatus, "priced");
    assert.equal(g3Pro.pricingSource, "official_table");
    assert.equal(g3Pro.costMicroUsd, 188_000);

    const g31Pro = priceTokenUsage({ model: "Gemini 3.1 Pro", usage });
    assert.equal(g31Pro.pricingStatus, "priced");
    assert.equal(g31Pro.pricingSource, "official_table");
    assert.equal(g31Pro.costMicroUsd, 188_000);
  });

  it("resolves live Antigravity 2.41+ Orchestrator (Neon/Carbon/Argon/Hydrogen) & M537/M667/M668/M669 models cleanly", () => {
    const cases: Array<{
      model: string;
      expectedGroup: "gemini" | "argon";
      expectedIn: number;
      expectedOut: number;
      expectedCr: number;
      expectedCanonical: string;
    }> = [
      {
        model: "Orchestrator (Neon)",
        expectedGroup: "gemini",
        expectedIn: 3_000_000,
        expectedOut: 15_000_000,
        expectedCr: 150_000,
        expectedCanonical: "gemini-4-neon",
      },
      {
        model: "M537",
        expectedGroup: "gemini",
        expectedIn: 3_000_000,
        expectedOut: 15_000_000,
        expectedCr: 150_000,
        expectedCanonical: "gemini-4-neon",
      },
      {
        model: "MODEL_M537",
        expectedGroup: "gemini",
        expectedIn: 3_000_000,
        expectedOut: 15_000_000,
        expectedCr: 150_000,
        expectedCanonical: "gemini-4-neon",
      },
      {
        model: "Orchestrator (Carbon)",
        expectedGroup: "gemini",
        expectedIn: 4_000_000,
        expectedOut: 20_000_000,
        expectedCr: 200_000,
        expectedCanonical: "gemini-4-carbon",
      },
      {
        model: "M667",
        expectedGroup: "gemini",
        expectedIn: 4_000_000,
        expectedOut: 20_000_000,
        expectedCr: 200_000,
        expectedCanonical: "gemini-4-carbon",
      },
      {
        model: "Orchestrator (Argon)",
        expectedGroup: "argon",
        expectedIn: 4_000_000,
        expectedOut: 20_000_000,
        expectedCr: 200_000,
        expectedCanonical: "gemini-4-argon",
      },
      {
        model: "M668",
        expectedGroup: "argon",
        expectedIn: 4_000_000,
        expectedOut: 20_000_000,
        expectedCr: 200_000,
        expectedCanonical: "gemini-4-argon",
      },
      {
        model: "Orchestrator (Hydrogen)",
        expectedGroup: "gemini",
        expectedIn: 1_500_000,
        expectedOut: 7_500_000,
        expectedCr: 75_000,
        expectedCanonical: "gemini-4-hydrogen",
      },
    ];

    for (const c of cases) {
      assert.equal(classifyModelBucketGroup(c.model), c.expectedGroup);
      assert.equal(resolveCanonicalPricingPattern(c.model), c.expectedCanonical);
      const res = resolvePriceCatalogEntry(c.model, Date.now());
      assert.equal(res.pricingStatus, "priced", `Expected priced for ${c.model}`);
      assert.equal(res.pricingSource, "official_table");
      assert.equal(res.entry.bucketGroup, c.expectedGroup);
      assert.equal(res.entry.inMicroPer1M, c.expectedIn);
      assert.equal(res.entry.outMicroPer1M, c.expectedOut);
      assert.equal(res.entry.cacheReadMicroPer1M, c.expectedCr);
    }
  });

  it("aligns official Gemini 2.5/3.x, Claude 4.7..5/Fable, and gpt-oss-120b rates and tags pricingSource accurately", () => {
    const rateChecks: Array<{
      model: string;
      group: "gemini" | "3p";
      inMicro: number;
      outMicro: number;
      crMicro: number;
    }> = [
      { model: "gemini-2.5-pro", group: "gemini", inMicro: 1_250_000, outMicro: 10_000_000, crMicro: 125_000 },
      { model: "gemini-2.5-flash", group: "gemini", inMicro: 300_000, outMicro: 2_500_000, crMicro: 30_000 },
      { model: "gemini-2.5-flash-lite", group: "gemini", inMicro: 100_000, outMicro: 400_000, crMicro: 10_000 },
      { model: "gemini-3-flash", group: "gemini", inMicro: 500_000, outMicro: 3_000_000, crMicro: 50_000 },
      { model: "gemini-3-flash-preview", group: "gemini", inMicro: 500_000, outMicro: 3_000_000, crMicro: 50_000 },
      { model: "gemini-3.1-flash-lite", group: "gemini", inMicro: 250_000, outMicro: 1_500_000, crMicro: 25_000 },
      { model: "gemini-3.1-flash-image", group: "gemini", inMicro: 300_000, outMicro: 2_500_000, crMicro: 30_000 },
      { model: "gemini-3.5-flash", group: "gemini", inMicro: 1_500_000, outMicro: 9_000_000, crMicro: 150_000 },
      { model: "gemini-3.5-flash-lite", group: "gemini", inMicro: 300_000, outMicro: 2_500_000, crMicro: 30_000 },
      { model: "gemini-3.6-flash", group: "gemini", inMicro: 750_000, outMicro: 3_750_000, crMicro: 75_000 },
      { model: "gemini-3.7-flash", group: "gemini", inMicro: 750_000, outMicro: 3_750_000, crMicro: 75_000 },
      { model: "gemini-3.8-flash", group: "gemini", inMicro: 750_000, outMicro: 3_750_000, crMicro: 75_000 },
      { model: "Claude Opus 4.7", group: "3p", inMicro: 5_000_000, outMicro: 25_000_000, crMicro: 500_000 },
      { model: "claude-opus-4-8", group: "3p", inMicro: 5_000_000, outMicro: 25_000_000, crMicro: 500_000 },
      { model: "claude-opus-5", group: "3p", inMicro: 5_000_000, outMicro: 25_000_000, crMicro: 500_000 },
      { model: "claude-sonnet-5", group: "3p", inMicro: 2_000_000, outMicro: 10_000_000, crMicro: 200_000 },
      { model: "Claude Haiku 5.5", group: "3p", inMicro: 100_000, outMicro: 500_000, crMicro: 10_000 },
      { model: "claude-fable-5", group: "3p", inMicro: 10_000_000, outMicro: 50_000_000, crMicro: 1_000_000 },
      { model: "claude-fable-5-1", group: "3p", inMicro: 10_000_000, outMicro: 50_000_000, crMicro: 250_000 },
      { model: "Claude Fable 5.2 (Thinking)", group: "3p", inMicro: 8_000_000, outMicro: 40_000_000, crMicro: 200_000 },
      { model: "gpt-oss-120b", group: "3p", inMicro: 150_000, outMicro: 600_000, crMicro: 15_000 },
    ];

    for (const r of rateChecks) {
      const resolved = resolvePriceCatalogEntry(r.model, 1_765_000_000_000);
      assert.equal(resolved.pricingStatus, "priced", `Expected priced for ${r.model}`);
      assert.equal(resolved.pricingSource, "official_table", `Expected official_table for ${r.model}`);
      assert.equal(resolved.entry.bucketGroup, r.group);
      assert.equal(resolved.entry.inMicroPer1M, r.inMicro);
      assert.equal(resolved.entry.outMicroPer1M, r.outMicro);
      assert.equal(resolved.entry.cacheReadMicroPer1M, r.crMicro);
    }

    // Hub catalog override takes precedence over built-in alias entries and tags `hub_catalog`
    const hubMerged = mergeLiveSyncedPriceCatalog({
      version: 9,
      liveItems: [
        {
          modelPattern: "gemini-4-neon",
          familyBucket: "gemini",
          inputPerM: 3.5,
          outputPerM: 16,
          cacheReadPerM: 0.175,
          cacheWritePerM: 3.5,
          effectiveFromMs: 0,
        },
      ],
    });
    const m537Hub = priceTokenUsage({
      model: "M537",
      catalog: hubMerged.catalog,
      usage: { inputTokens: 1_000_000, outputTokens: 0 },
    });
    assert.equal(m537Hub.pricingStatus, "priced");
    assert.equal(m537Hub.pricingSource, "hub_catalog");
    assert.equal(m537Hub.costMicroUsd, 3_500_000);

    // Wire conversion & mergePriceCatalog also mark hub_catalog
    const wireMerged = mergePriceCatalog(
      convertWirePriceCatalogItems([
        {
          modelPattern: "gemini-3.1-pro",
          familyBucket: "gemini",
          inputPerM: 1.8,
          outputPerM: 10,
          cacheReadPerM: 0.18,
          cacheWritePerM: 1.8,
        },
      ]),
    );
    const hub31 = priceTokenUsage({
      model: "gemini-3-1-pro",
      catalog: wireMerged,
      usage: { inputTokens: 1_000_000, outputTokens: 0 },
    });
    assert.equal(hub31.pricingSource, "hub_catalog");
    assert.equal(hub31.costMicroUsd, 1_800_000);

    // Prefix boundary safety: `o300` and `claude-opus-50` must NOT falsely match `o3` / `claude-opus-5`
    assert.equal(
      resolvePriceCatalogEntry("o300", Date.now()).pricingSource,
      "provisional_fallback",
    );
    assert.equal(
      resolvePriceCatalogEntry("claude-opus-50", Date.now()).pricingStatus,
      "provisional_priced",
    );
    assert.equal(normalizeModelIdentifier("Orchestrator (Neon) (High)"), "orchestrator-neon");
  });
});

describe("v0.8.2 W1 — Exact-Limit Classification, Rounding Guard & Guardrail Copy (Section 2)", () => {
  it("distinguishes near_limit (349,900/350,000 clamped <100%), at_exact_limit (350,000/350,000), and exceeded (360,000/350,000)", () => {
    // 1. 349,900 / 350,000 = 99.971% -> still usable, clamped < 100%, labeled "接近用完"
    const nearPct1 = formatSafePersonalUsedPct({
      myUsedPpm: 349_900,
      effectiveCeilingPpm: 350_000,
      decimals: 1,
    });
    assert.equal(nearPct1.pctValue, 99.9);
    assert.equal(nearPct1.pctText, "99.9%");
    assert.equal(nearPct1.clampedBelow100, true);

    const nearPct0 = formatSafePersonalUsedPct({
      myUsedPpm: 349_900,
      effectiveCeilingPpm: 350_000,
      decimals: 0,
    });
    assert.equal(nearPct0.pctValue, 99);
    assert.equal(nearPct0.pctText, "99%");
    assert.equal(nearPct0.clampedBelow100, true);

    const nearBudget = computeEffectiveMemberBudget({
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 349_900,
      poolOfficialRemainingPpm: 750_000,
    });
    assert.equal(nearBudget.effectiveCeilingPpm, 350_000);
    assert.equal(nearBudget.remainingMemberPpm, 100);
    assert.ok(nearBudget.utilizationPpm < 1_000_000);
    assert.equal(nearBudget.limitStatus, "near_limit");
    assert.equal(nearBudget.displayUsedPct, 99.9);
    assert.equal(nearBudget.displayUsedPctInt, 99);
    assert.equal(nearBudget.limitLabelZh, "接近用完");

    // 2. 350,000 / 350,000 -> exact limit -> blocked ("用完即停"), labeled "本轮份额已用完" (NEVER "已超用"!)
    const exactBudget = computeEffectiveMemberBudget({
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 350_000,
      poolOfficialRemainingPpm: 750_000,
    });
    assert.equal(exactBudget.effectiveCeilingPpm, 350_000);
    assert.equal(exactBudget.remainingMemberPpm, 0);
    assert.equal(exactBudget.utilizationPpm, 1_000_000);
    assert.equal(exactBudget.limitStatus, "at_exact_limit");
    assert.equal(exactBudget.displayUsedPct, 100);
    assert.equal(exactBudget.limitLabelZh, "本轮份额已用完");
    assert.equal(exactBudget.limitLabelZh.includes("超用"), false);

    // 3. 360,000 / 350,000 -> genuinely exceeded -> blocked, labeled "已超出本轮份额"
    const exceededBudget = computeEffectiveMemberBudget({
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 360_000,
      poolOfficialRemainingPpm: 750_000,
    });
    assert.equal(exceededBudget.remainingMemberPpm, 0);
    assert.equal(exceededBudget.limitStatus, "exceeded");
    assert.equal(exceededBudget.displayUsedPct, 102.9);
    assert.equal(exceededBudget.limitLabelZh, "已超出本轮份额");

    // 4. Elastic frozen vs fixed share at exact limit vs pool_exhausted vs restricted
    const elasticFrozen = computeEffectiveMemberBudget({
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 280_000,
      poolOfficialRemainingPpm: 550_000,
    });
    assert.equal(elasticFrozen.limitStatus, "elastic_frozen");
    assert.equal(elasticFrozen.limitLabelZh, "弹性额度已收回");

    // Fixed share (allocated === burst === 250k) hitting 250k when pool < 60% is at_exact_limit, NOT elastic_frozen!
    const fixedExact = computeEffectiveMemberBudget({
      allocatedPpm: 250_000,
      burstMaxPpm: 250_000,
      myUsedPpm: 250_000,
      poolOfficialRemainingPpm: 550_000,
    });
    assert.equal(fixedExact.limitStatus, "at_exact_limit");
    assert.equal(fixedExact.limitLabelZh, "本轮份额已用完");

    const poolExhausted = classifyBucketLimitStatus({
      myUsedPpm: 50_000,
      effectiveCeilingPpm: 350_000,
      poolOfficialRemainingPpm: 5_000,
    });
    assert.equal(poolExhausted.status, "pool_exhausted");
    assert.equal(poolExhausted.blocked, true);

    const restricted = classifyBucketLimitStatus({
      myUsedPpm: 0,
      effectiveCeilingPpm: 0,
      allocatedPpm: 0,
      restricted: true,
    });
    assert.equal(restricted.status, "restricted");
    assert.equal(restricted.blocked, true);

    // 5. Guardrail keeps "用完即停" on 350k/350k, stays usable with clamped 99.9% on 349.9k/350k
    const nowMs = Date.parse("2026-12-18T12:00:00Z");
    const reset5h = nowMs + 3 * 3_600_000;
    const nearSnap = makeSnapshot(nowMs, {
      buckets: [makeBucket("3p-5h", 600_000, reset5h)],
      myBucketBudgets: [
        makeBudget("3p-5h", 349_900, reset5h, { poolOfficialRemainingPpm: 600_000 }),
      ],
    });
    const nearDecision = evaluateTurnGuardrail({
      state: nearSnap,
      invocationNum: 0,
      modelName: "claude-sonnet-4-6",
      nowMs,
    });
    assert.equal(nearDecision.action, "warn_95_sprint");
    assert.ok(nearDecision.userMessage?.includes("99.9%"));
    assert.equal(nearDecision.userMessage?.includes("100.0%"), false);

    const exactSnap = makeSnapshot(nowMs, {
      buckets: [makeBucket("3p-5h", 600_000, reset5h)],
      myBucketBudgets: [
        makeBudget("3p-5h", 350_000, reset5h, { poolOfficialRemainingPpm: 600_000 }),
      ],
    });
    const exactDecision = evaluateTurnGuardrail({
      state: exactSnap,
      invocationNum: 0,
      modelName: "claude-sonnet-4-6",
      nowMs,
    });
    assert.equal(exactDecision.action, "block_terminate");
    assert.equal(exactDecision.reasonCode, "BUDGET_100_TURN_START");
    assert.ok(exactDecision.userMessage?.includes("本轮份额已用完"));
    assert.equal(exactDecision.userMessage?.includes("已超用"), false);
  });
});

describe("v0.8.2 W1 — Bidirectional Safe Alternative-Pool Hint (Section 2)", () => {
  const nowMs = Date.parse("2026-12-18T12:00:00Z");
  const reset5h = nowMs + 3 * 3_600_000;
  const resetWeekly = nowMs + 4 * 86_400_000;

  it("recommends 3p -> gemini when fresh and BOTH target 5h & weekly budgets have headroom", () => {
    const res = computeBindingBucketAndFallbackHint(
      [
        makeBucket("3p-5h", 120_000, reset5h),
        makeBucket("3p-weekly", 600_000, resetWeekly),
        makeBucket("gemini-5h", 850_000, reset5h),
        makeBucket("gemini-weekly", 780_000, resetWeekly),
      ],
      nowMs,
      {
        quotaUpdatedAtMs: nowMs - 2 * 60_000, // 2m old -> fresh
        myBucketBudgets: [
          makeBudget("3p-5h", 200_000, reset5h, { poolOfficialRemainingPpm: 120_000 }),
          makeBudget("gemini-5h", 50_000, reset5h, { poolOfficialRemainingPpm: 850_000 }),
          makeBudget("gemini-weekly", 120_000, resetWeekly, { poolOfficialRemainingPpm: 780_000 }),
        ],
      },
    );
    assert.ok(res.geminiFallbackHint);
    const parsed = GeminiFallbackHintSchema.parse(res.geminiFallbackHint);
    assert.equal(parsed.recommended, true);
    assert.equal(parsed.direction, "3p_to_gemini");
    assert.equal(parsed.targetBucketId, "gemini-weekly");
    assert.equal(parsed.targetFresh, true);
    assert.equal(parsed.needsRefresh, false);
    assert.equal(parsed.targetPersonalHeadroomPpm, 230_000); // min(300k, 230k)
  });

  it("recommends gemini -> 3p bidirectionally when Gemini is low or personally exhausted and 3P is fresh + usable", () => {
    const res = computeBindingBucketAndFallbackHint(
      [
        makeBucket("gemini-5h", 700_000, reset5h),
        makeBucket("gemini-weekly", 750_000, resetWeekly),
        makeBucket("3p-5h", 650_000, reset5h),
        makeBucket("3p-weekly", 520_000, resetWeekly),
      ],
      nowMs,
      {
        quotaUpdatedAtMs: nowMs - 60_000,
        sourcePoolGroup: "gemini",
        myBucketBudgets: [
          makeBudget("gemini-5h", 350_000, reset5h, { poolOfficialRemainingPpm: 700_000 }), // Gemini 5h exhausted!
          makeBudget("gemini-weekly", 100_000, resetWeekly, { poolOfficialRemainingPpm: 750_000 }),
          makeBudget("3p-5h", 40_000, reset5h, { poolOfficialRemainingPpm: 650_000 }), // 310k headroom
          makeBudget("3p-weekly", 100_000, resetWeekly, {
            poolOfficialRemainingPpm: 520_000, // <60% -> frozen to 250k base -> 150k headroom
          }),
        ],
      },
    );
    assert.ok(res.geminiFallbackHint);
    const parsed = GeminiFallbackHintSchema.parse(res.geminiFallbackHint);
    assert.equal(parsed.recommended, true);
    assert.equal(parsed.direction, "gemini_to_3p");
    assert.equal(parsed.targetBucketId, "3p-weekly");
    assert.equal(parsed.targetFresh, true);
    assert.equal(parsed.needsRefresh, false);
    assert.equal(parsed.targetPersonalHeadroomPpm, 150_000);
  });

  it("marks stale or likelyReset target pool as needsRefresh / targetFresh=false and NEVER promises availability", () => {
    const staleRes = computeBindingBucketAndFallbackHint(
      [
        makeBucket("3p-5h", 100_000, reset5h),
        makeBucket("gemini-5h", 900_000, reset5h),
      ],
      nowMs,
      {
        poolSampleUpdatedAtMs: {
          "3p": nowMs - 30_000,
          gemini: nowMs - 16 * 60_000, // 16m > 15m stale!
        },
      },
    );
    assert.ok(staleRes.geminiFallbackHint);
    const parsedStale = GeminiFallbackHintSchema.parse(staleRes.geminiFallbackHint);
    assert.equal(parsedStale.recommended, false);
    assert.equal(parsedStale.targetFresh, false);
    assert.equal(parsedStale.needsRefresh, true);
    assert.equal(parsedStale.direction, "3p_to_gemini");
    assert.ok(parsedStale.reasonZh.includes("待刷新"));

    // Elapsed likelyReset target bucket also requires refresh
    const elapsedTarget = computeBindingBucketAndFallbackHint(
      [
        makeBucket("gemini-5h", 120_000, reset5h),
        makeBucket("3p-5h", 850_000, nowMs - 60_000, { likelyReset: true }),
      ],
      nowMs,
      {
        quotaUpdatedAtMs: nowMs - 30_000,
        sourcePoolGroup: "gemini",
      },
    );
    assert.ok(elapsedTarget.geminiFallbackHint);
    assert.equal(elapsedTarget.geminiFallbackHint.recommended, false);
    assert.equal(elapsedTarget.geminiFallbackHint.needsRefresh, true);
    assert.equal(elapsedTarget.geminiFallbackHint.targetFresh, false);
    assert.equal(elapsedTarget.geminiFallbackHint.direction, "gemini_to_3p");
  });

  it("refuses to suggest when target weekly is exhausted, target is restricted/locked, or zero-burn / paid credit lock is active", () => {
    // 1. Target weekly exhausted (even though target 5h has plenty of headroom!)
    const targetWeeklyExhausted = computeBindingBucketAndFallbackHint(
      [
        makeBucket("3p-5h", 100_000, reset5h),
        makeBucket("gemini-5h", 900_000, reset5h),
        makeBucket("gemini-weekly", 800_000, resetWeekly),
      ],
      nowMs,
      {
        quotaUpdatedAtMs: nowMs - 30_000,
        myBucketBudgets: [
          makeBudget("gemini-5h", 50_000, reset5h, { poolOfficialRemainingPpm: 900_000 }),
          makeBudget("gemini-weekly", 350_000, resetWeekly, { poolOfficialRemainingPpm: 800_000 }),
        ],
      },
    );
    assert.equal(targetWeeklyExhausted.geminiFallbackHint, null);

    // 2. Reverse direction: 3p-weekly exhausted -> do NOT suggest 3p!
    const reverseWeeklyExhausted = computeBindingBucketAndFallbackHint(
      [
        makeBucket("gemini-5h", 100_000, reset5h),
        makeBucket("3p-5h", 900_000, reset5h),
        makeBucket("3p-weekly", 850_000, resetWeekly),
      ],
      nowMs,
      {
        quotaUpdatedAtMs: nowMs - 30_000,
        sourcePoolGroup: "gemini",
        myBucketBudgets: [
          makeBudget("3p-5h", 50_000, reset5h, { poolOfficialRemainingPpm: 900_000 }),
          makeBudget("3p-weekly", 350_000, resetWeekly, { poolOfficialRemainingPpm: 850_000 }),
        ],
      },
    );
    assert.equal(reverseWeeklyExhausted.geminiFallbackHint, null);

    // 3. Zero-Credit-Burn lock active -> do NOT suggest!
    const zeroBurnLock = computeBindingBucketAndFallbackHint(
      [
        makeBucket("3p-5h", 100_000, reset5h),
        makeBucket("gemini-5h", 900_000, reset5h),
      ],
      nowMs,
      {
        quotaUpdatedAtMs: nowMs,
        zeroCreditBurnLocked: true,
      },
    );
    assert.equal(zeroBurnLock.geminiFallbackHint, null);

    // 4. Paid Prompt Credits unexpected drop lock -> do NOT suggest!
    const paidCreditLock = computeBindingBucketAndFallbackHint(
      [
        makeBucket("3p-5h", 100_000, reset5h),
        makeBucket("gemini-5h", 900_000, reset5h),
      ],
      nowMs,
      {
        quotaUpdatedAtMs: nowMs,
        promptCreditsUnexpectedDrop: true,
      },
    );
    assert.equal(paidCreditLock.geminiFallbackHint, null);

    // 5. Target pool restricted (0% seat) or server locked -> do NOT suggest!
    const targetRestricted = computeBindingBucketAndFallbackHint(
      [
        makeBucket("3p-5h", 100_000, reset5h),
        makeBucket("gemini-5h", 900_000, reset5h),
      ],
      nowMs,
      {
        quotaUpdatedAtMs: nowMs,
        myBucketBudgets: [
          makeBudget("gemini-5h", 0, reset5h, { allocatedPpm: 0, burstMaxPpm: 0 }),
        ],
      },
    );
    assert.equal(targetRestricted.geminiFallbackHint, null);

    const targetLocked = computeBindingBucketAndFallbackHint(
      [
        makeBucket("3p-5h", 100_000, reset5h),
        makeBucket("gemini-5h", 900_000, reset5h),
      ],
      nowMs,
      {
        quotaUpdatedAtMs: nowMs,
        lockedBuckets: ["gemini-5h"],
      },
    );
    assert.equal(targetLocked.geminiFallbackHint, null);
  });
});

describe("v0.8.2 W1 — Calibration Solo Precondition (Q37) & Reset Hysteresis (Q12)", () => {
  it("keeps provider reset jitter across 5-minute boundaries inside the same window without modulo-5m splits", () => {
    const tBefore5mBoundary = Date.parse("2026-12-18T12:04:50.000Z");
    const tAfter5mBoundary = Date.parse("2026-12-18T12:05:10.000Z"); // +20s across :05 boundary
    const tJitter120s = tBefore5mBoundary + 120_000; // +120s <= 150s hysteresis
    const tNewWindow = tBefore5mBoundary + 5 * 3_600_000; // +5h

    assert.equal(RESET_ROLLOVER_HYSTERESIS_MS, 150_000);
    assert.equal(normalizeWindowResetAtMs(tBefore5mBoundary), tBefore5mBoundary);
    assert.equal(isSameQuotaWindow(tBefore5mBoundary, tAfter5mBoundary), true);
    assert.equal(isNewQuotaWindow(tAfter5mBoundary, tBefore5mBoundary), false);
    assert.equal(isSameQuotaWindow(tBefore5mBoundary, tJitter120s), true);
    assert.equal(isNewQuotaWindow(tJitter120s, tBefore5mBoundary), false);
    assert.equal(isSameQuotaWindow(tBefore5mBoundary, tNewWindow), false);
    assert.equal(isNewQuotaWindow(tNewWindow, tBefore5mBoundary), true);

    // 120s jitter across 5m boundary MUST NOT falsely trigger windowResetJump in analyzeQuotaCheckpointSegment!
    const sameWindowSeg = analyzeQuotaCheckpointSegment({
      bucketId: "3p-5h",
      window: "5h",
      prevRemainingPpm: 800_000,
      prevResetAtMs: tBefore5mBoundary,
      currRemainingPpm: 750_000,
      currResetAtMs: tJitter120s,
      localSegmentStepsCount: 5,
      localSegmentCostMicroUsd: 500_000,
      soloActiveVerified: true,
      requireVerifiedSolo: true,
      otherActiveAuthorizedCount: 0,
      hasActivePeerLeases: false,
    });
    assert.equal(sameWindowSeg.windowResetJump, false);
    assert.equal(sameWindowSeg.soloGateBlocked, false);
    assert.equal(sameWindowSeg.eligibleForLocalCalibration, true);
    assert.equal(sameWindowSeg.estimatedFullPoolMicroUsd, 10_000_000);
  });

  it("blocks local calibration whenever concurrent peers or unverified solo preconditions apply (Q37)", () => {
    const resetAt = Date.parse("2026-12-18T17:00:00.000Z");
    const base = {
      bucketId: "3p-weekly",
      window: "7d",
      prevRemainingPpm: 900_000,
      prevResetAtMs: resetAt,
      currRemainingPpm: 890_000, // 1% drop
      currResetAtMs: resetAt,
      localSegmentStepsCount: 6,
      localSegmentCostMicroUsd: 4_000_000, // $4
    };

    const concurrentPeers = analyzeQuotaCheckpointSegment({
      ...base,
      otherActiveAuthorizedCount: 1,
    });
    assert.equal(concurrentPeers.soloGateBlocked, true);
    assert.equal(concurrentPeers.eligibleForLocalCalibration, false);
    assert.equal(concurrentPeers.estimatedFullPoolMicroUsd, null);

    const peerLeaseActive = analyzeQuotaCheckpointSegment({
      ...base,
      hasActivePeerLeases: true,
    });
    assert.equal(peerLeaseActive.soloGateBlocked, true);
    assert.equal(peerLeaseActive.eligibleForLocalCalibration, false);

    const unverifiedSolo = analyzeQuotaCheckpointSegment({
      ...base,
      requireVerifiedSolo: true,
    });
    assert.equal(unverifiedSolo.soloGateBlocked, true);
    assert.equal(unverifiedSolo.eligibleForLocalCalibration, false);

    const verifiedSolo = analyzeQuotaCheckpointSegment({
      ...base,
      requireVerifiedSolo: true,
      soloActiveVerified: true,
      otherActiveAuthorizedCount: 0,
      hasActivePeerLeases: false,
    });
    assert.equal(verifiedSolo.soloGateBlocked, false);
    assert.equal(verifiedSolo.eligibleForLocalCalibration, true);
    assert.equal(verifiedSolo.estimatedFullPoolMicroUsd, 400_000_000);
  });

  it("applies ±60m weekly reset drift tolerance while keeping ±150s strict 5h hysteresis (Q45)", () => {
    assert.equal(quotaWindowHysteresisMs("3p-weekly"), WEEKLY_RESET_ROLLOVER_HYSTERESIS_MS);
    assert.equal(quotaWindowHysteresisMs("gemini-7d"), WEEKLY_RESET_ROLLOVER_HYSTERESIS_MS);
    assert.equal(quotaWindowHysteresisMs("gemini-5h"), RESET_ROLLOVER_HYSTERESIS_MS);
    const tWeek = Date.parse("2026-12-29T04:31:25.000Z");
    const tDrift14m41s = Date.parse("2026-12-29T04:16:44.000Z");
    assert.equal(isSameQuotaWindow(tWeek, tDrift14m41s, "3p-weekly"), true);
    assert.equal(isNewQuotaWindow(tWeek, tDrift14m41s, "3p-weekly"), false);
    assert.equal(isNewQuotaWindow(tWeek + 7 * 86_400_000, tWeek, "3p-weekly"), true);
    assert.equal(isSameQuotaWindow(tWeek, tDrift14m41s, "gemini-5h"), false);
    assert.equal(isNewQuotaWindow(tWeek, tDrift14m41s, "gemini-5h"), true);
  });
});
