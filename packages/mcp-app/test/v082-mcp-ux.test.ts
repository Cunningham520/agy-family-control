/**
 * v0.8.2 MCP App UX Suite (W5):
 * - Section 1: 4-state single-CTA self-boost UX + pre-click weekly guard
 * - Section 5: `ui_explain_usage_change` zero-PII scrubbing + member USD hiding
 * - Section 2 & 4: `at_exact_limit` vs `near_limit` copy + deferred peer-sync neutral banner
 * - Section 2: Account-switch purge, blocked->usable recovery cleanup, bidirectional fallback banner
 * - PR #2: `buildModelSafePanelView` LAN HTTP & private metadata stripping + i18n parity
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  assertZeroForbiddenOutboundData,
  InMemoryVaultProvider,
  safeRemoveRecursiveSync,
} from "@agy-family-control/core";

import {
  computeWeeklyPaceAndMemberBars,
  FallbackLocalRuntimeAdapter,
} from "../src/runtime-adapter.ts";
import {
  buildModelSafePanelView,
  createFamilyControlMcpServer,
  UI_ONLY_TOOL_NAMES,
} from "../src/server.ts";
import {
  APP_VERSION,
  MCP_PLUGIN_TOOL_PREFIX,
  type QuotaStateSnapshot,
  type RequestQuotaOverrideResult,
  type RuntimeAdapter,
  type UiAppViewState,
  type UiBudgetFloorBarView,
  type UsageChangeExplanation,
} from "../src/types.ts";
import {
  computeAccountAndRecoveryTransition,
  formatMemberCacheTokensDisplay,
  formatMemberFloorBarStatus,
  isPairedWeeklyExhausted,
  resolveFallbackBannerPresentation,
  resolveSelfBoostCardPresentation,
  scrubUsageChangeExplanationText,
  shouldShowDeferredPeerSyncBanner,
} from "../src/ui/app.ts";
import { I18N_DICTIONARIES, t } from "../src/ui/i18n.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const DIST_APP_HTML = path.join(REPO_ROOT, "dist", "mcp-app", "app.html");

const NOW_MS = Date.now();
const RESET_5H = NOW_MS + 3 * 3_600_000;
const RESET_7D = NOW_MS + 5 * 86_400_000;
const ACCOUNT_A = "a".repeat(64);
const ACCOUNT_B = "b".repeat(64);

function makeSnapshot(overrides: Partial<QuotaStateSnapshot> = {}): QuotaStateSnapshot {
  return {
    schemaVersion: 2,
    locale: "zh-CN",
    updatedAtMs: NOW_MS,
    quotaUpdatedAtMs: NOW_MS,
    lsVersion: "2.41.0",
    mode: "authorized_family",
    activeAccountBlindId: ACCOUNT_A,
    confirmedAccountFingerprint: ACCOUNT_A,
    pendingSwitch: false,
    identityGeneration: 1,
    zeroCreditBurnEnabled: true,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: 150_000,
    economyTargetModel: "gemini-2.5-pro",
    swarmPreflightMinRemainingPpm: 200_000,
    softWarn80Ppm: 800_000,
    sprintWarn95Ppm: 950_000,
    hardBlock100Ppm: 1_000_000,
    runawayLoopHardCapPpm: 1_050_000,
    composerHudEnabled: true,
    composerLocalStatsEnabled: true,
    composerCoexistCompact: true,
    sidebarAccountSwitcherEnabled: true,
    votePopupEnabled: true,
    credits: null,
    buckets: [
      {
        bucketId: "3p-5h",
        displayName: "Claude 5h",
        groupName: "Claude",
        window: "5h",
        remainingFraction: 0.65,
        remainingPpm: 650_000,
        resetTimeIso: new Date(RESET_5H).toISOString(),
        resetAtMs: RESET_5H,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "3p-weekly",
        displayName: "Claude Weekly",
        groupName: "Claude",
        window: "7d",
        remainingFraction: 0.72,
        remainingPpm: 720_000,
        resetTimeIso: new Date(RESET_7D).toISOString(),
        resetAtMs: RESET_7D,
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [],
    peerActiveLeases: [],
    ...overrides,
  };
}

test("Section 1: 4-state single-CTA boost UX & pre-click weekly guard (zh-CN & en)", () => {
  const receiptBase = {
    ok: true as const,
    grantId: "11111111-2222-4333-8444-555555555555",
    selfBoosted: true as const,
    accountBlindId: ACCOUNT_A,
    bucketId: "3p-5h",
    windowResetAtMs: RESET_5H,
    previousCeilingPpm: 350_000,
    effectiveCeilingPpm: 500_000,
    approvedExtraPpm: 150_000,
    usableNow: true,
    blockingReason: "none" as const,
  };

  // 1. usable_now -> CTA: 返回对话
  const usable = resolveSelfBoostCardPresentation(
    "3p-5h",
    {
      requested: true,
      grantId: receiptBase.grantId,
      boostStatus: "usable_now",
      usableNow: true,
      blockingReason: "none",
      boostConsumed: true,
      receipt: receiptBase,
      message: "ok",
    },
    "zh-CN",
  );
  assert.ok(usable);
  assert.equal(usable.state, "usable_now");
  assert.equal(usable.title, "可以继续");
  assert.equal(usable.body, "上限已从 35% 提至 50%。本轮机会已用。");
  assert.equal(usable.ctaLabel, "返回对话");
  assert.equal(usable.ctaAction, "boost-return-chat");
  assert.equal(usable.boostConsumed, true);

  // 2. weekly_exhausted -> CTA: 申请周提额
  const weekly = resolveSelfBoostCardPresentation(
    "3p-5h",
    {
      requested: true,
      grantId: receiptBase.grantId,
      boostStatus: "weekly_exhausted",
      usableNow: false,
      blockingReason: "weekly_exhausted",
      boostConsumed: true,
      receipt: { ...receiptBase, usableNow: false, blockingReason: "weekly_exhausted" },
      message: "weekly exhausted",
    },
    "zh-CN",
  );
  assert.ok(weekly);
  assert.equal(weekly.state, "weekly_exhausted");
  assert.equal(weekly.title, "周额度也耗尽");
  assert.equal(weekly.body, "短窗已提额，周份额仍已用完。可申请周提额或等重置。");
  assert.equal(weekly.ctaLabel, "申请周提额");
  assert.equal(weekly.ctaAction, "boost-request-weekly");
  assert.equal(weekly.weeklyBucketId, "3p-weekly");

  // 3. pending_readback -> CTA: 重新核对
  const pending = resolveSelfBoostCardPresentation(
    "3p-5h",
    {
      requested: false,
      grantId: receiptBase.grantId,
      boostStatus: "pending_readback",
      usableNow: false,
      boostConsumed: true,
      message: "pending",
    },
    "zh-CN",
  );
  assert.ok(pending);
  assert.equal(pending.state, "pending_readback");
  assert.equal(pending.title, "已接受，待回读");
  assert.equal(pending.body, "申请已接受，正在核对。无需重复申请。");
  assert.equal(pending.ctaLabel, "重新核对");
  assert.equal(pending.ctaAction, "boost-recheck");

  // 4. sample_stale -> CTA: 刷新配额, boostConsumed: false
  const stale = resolveSelfBoostCardPresentation(
    "3p-5h",
    {
      requested: false,
      boostStatus: "sample_stale",
      usableNow: false,
      sampleStale: true,
      boostConsumed: false,
      sampleAgeMs: 960_000,
      message: "stale",
    },
    "zh-CN",
  );
  assert.ok(stale);
  assert.equal(stale.state, "sample_stale");
  assert.equal(stale.title, "样本过旧");
  assert.equal(stale.body, "需要先刷新本池余额，本轮机会尚未使用。");
  assert.equal(stale.ctaLabel, "刷新配额");
  assert.equal(stale.ctaAction, "boost-refresh");
  assert.equal(stale.boostConsumed, false);

  // English parity check
  const staleEn = resolveSelfBoostCardPresentation(
    "gemini-5h",
    { requested: false, boostStatus: "sample_stale", sampleStale: true, boostConsumed: false, message: "stale" },
    "en",
  );
  assert.equal(staleEn?.ctaLabel, "Refresh Quota");

  // Pre-click weekly guard: blocks 5h self-boost CTA when paired weekly is exhausted
  const bar5h: UiBudgetFloorBarView = {
    bucketId: "3p-5h",
    allocatedPct: 25,
    burstMaxPct: 35,
    approvedExtraPct: 0,
    effectiveCeilingPct: 35,
    myUsedOfPoolPct: 35,
    utilizationOfCeilingPct: 100,
    poolOfficialRemainingPct: 60,
    elasticFrozen: false,
    hardBlockEnabled: true,
    windowResetAtMs: RESET_5H,
    myUsedPpm: 350_000,
    effectiveCeilingPpm: 350_000,
    limitStatus: "at_exact_limit",
  };
  const bar7dExhausted: UiBudgetFloorBarView = {
    ...bar5h,
    bucketId: "3p-weekly",
    windowResetAtMs: RESET_7D,
    limitStatus: "at_exact_limit",
  };
  const bar7dHealthy: UiBudgetFloorBarView = {
    ...bar7dExhausted,
    myUsedPpm: 120_000,
    utilizationOfCeilingPct: 34.2,
    limitStatus: "usable",
  };
  assert.equal(isPairedWeeklyExhausted(bar5h, [bar5h, bar7dExhausted], NOW_MS), true);
  assert.equal(isPairedWeeklyExhausted(bar5h, [bar5h, bar7dHealthy], NOW_MS), false);
  assert.equal(
    isPairedWeeklyExhausted(bar5h, [bar5h, { ...bar7dExhausted, deferredPersonalLock: true }], NOW_MS),
    false,
  );
});

test("Section 2 & 4: at_exact_limit vs near_limit (<100%) copy and neutral deferred peer-sync banner", () => {
  const snap = makeSnapshot({
    buckets: [
      {
        bucketId: "3p-5h",
        displayName: "Claude 5h",
        groupName: "Claude",
        window: "5h",
        remainingFraction: 0.7,
        remainingPpm: 700_000,
        resetTimeIso: new Date(RESET_5H).toISOString(),
        resetAtMs: RESET_5H,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "gemini-5h",
        displayName: "Gemini 5h",
        groupName: "Gemini",
        window: "5h",
        remainingFraction: 0.7,
        remainingPpm: 700_000,
        resetTimeIso: new Date(RESET_5H).toISOString(),
        resetAtMs: RESET_5H,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "3p-weekly",
        displayName: "Claude Weekly",
        groupName: "Claude",
        window: "7d",
        remainingFraction: 0.6,
        remainingPpm: 600_000,
        resetTimeIso: new Date(RESET_7D).toISOString(),
        resetAtMs: RESET_7D,
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [
      // Exact limit: 250,000 / 250,000 -> at_exact_limit ("本轮份额已用完", NEVER "已超用")
      {
        bucketId: "3p-5h",
        windowResetAtMs: RESET_5H,
        allocatedPpm: 250_000,
        burstMaxPpm: 250_000,
        approvedExtraPpm: 0,
        myUsedPpm: 250_000,
        poolOfficialRemainingPpm: 700_000,
        elasticFrozen: false,
        hardBlockEnabled: true,
      },
      // Near limit: 249,950 / 250,000 (99.98%) -> near_limit ("99.9%", "接近用完", usable!)
      {
        bucketId: "gemini-5h",
        windowResetAtMs: RESET_5H,
        allocatedPpm: 250_000,
        burstMaxPpm: 250_000,
        approvedExtraPpm: 0,
        myUsedPpm: 249_950,
        poolOfficialRemainingPpm: 700_000,
        elasticFrozen: false,
        hardBlockEnabled: true,
      },
      // Exceeded: 260,000 / 250,000 -> exceeded ("已超出本轮份额")
      {
        bucketId: "3p-weekly",
        windowResetAtMs: RESET_7D,
        allocatedPpm: 250_000,
        burstMaxPpm: 250_000,
        approvedExtraPpm: 0,
        myUsedPpm: 260_000,
        poolOfficialRemainingPpm: 600_000,
        elasticFrozen: false,
        hardBlockEnabled: true,
      },
    ],
  });

  const { memberBars } = computeWeeklyPaceAndMemberBars({
    snapshot: snap,
    locale: "zh-CN",
    nowMs: NOW_MS,
  });

  const exactBar = memberBars.find((b) => b.bucketId === "3p-5h")!;
  const nearBar = memberBars.find((b) => b.bucketId === "gemini-5h")!;
  const exceededBar = memberBars.find((b) => b.bucketId === "3p-weekly")!;

  assert.equal(exactBar.limitStatus, "at_exact_limit");
  const exactDisplay = formatMemberFloorBarStatus(exactBar, "zh-CN");
  assert.equal(exactDisplay.statusBadgeText, "本轮份额已用完");
  assert.equal(exactDisplay.statusBadgeText?.includes("已超用"), false);
  assert.equal(exactDisplay.isBlocked, true);

  assert.equal(nearBar.limitStatus, "near_limit");
  const nearDisplay = formatMemberFloorBarStatus(nearBar, "zh-CN");
  assert.equal(nearDisplay.pctText, "99.9%");
  assert.notEqual(nearDisplay.pctText, "100%");
  assert.notEqual(nearDisplay.pctText, "100.0%");
  assert.equal(nearDisplay.statusBadgeText, "接近用完");
  assert.equal(nearDisplay.isBlocked, false);

  assert.equal(exceededBar.limitStatus, "exceeded");
  const exceededDisplay = formatMemberFloorBarStatus(exceededBar, "zh-CN");
  assert.equal(exceededDisplay.statusBadgeText, "已超出本轮份额");
  assert.equal(exceededDisplay.isBlocked, true);

  // Deferred peer-sync banner: neutral wording when deferredPersonalLock && no hard lock
  const deferredBar: UiBudgetFloorBarView = {
    ...exactBar,
    deferredPersonalLock: true,
    provisionalUsage: true,
    verificationState: "pending_peer_sync",
  };
  assert.equal(shouldShowDeferredPeerSyncBanner(snap, [deferredBar], NOW_MS), true);
  const bannerText = t("zh-CN", "deferred_peer_sync_banner");
  assert.equal(bannerText, "部分设备待同步，当前用量为暂估，可以继续使用");
  assert.equal(bannerText.includes("违规") || bannerText.includes("偷跑"), false);

  // Suppressed whenever a hard lock applies (pool exhausted, credit drop, lockedBuckets, restricted)
  assert.equal(
    shouldShowDeferredPeerSyncBanner(
      makeSnapshot({ promptCreditsUnexpectedDrop: true }),
      [deferredBar],
      NOW_MS,
    ),
    false,
  );
  assert.equal(
    shouldShowDeferredPeerSyncBanner(
      makeSnapshot({ lockedBuckets: ["3p-5h"] }),
      [deferredBar],
      NOW_MS,
    ),
    false,
  );
  assert.equal(
    shouldShowDeferredPeerSyncBanner(
      makeSnapshot({ mode: "restricted_family" }),
      [deferredBar],
      NOW_MS,
    ),
    false,
  );
});

test("Section 2: Account-switch purge, blocked->usable recovery cleanup, and bidirectional safe fallback banner", () => {
  const prevSnap = makeSnapshot({ activeAccountBlindId: ACCOUNT_A, identityGeneration: 1 });
  const nextSameSnap = makeSnapshot({ activeAccountBlindId: ACCOUNT_A, identityGeneration: 1 });
  const switchedSnap = makeSnapshot({ activeAccountBlindId: ACCOUNT_B, identityGeneration: 2 });
  const personalSnap = makeSnapshot({
    mode: "personal_bypass",
    activeAccountBlindId: null,
    identityGeneration: 3,
  });

  const usableBar: UiBudgetFloorBarView = {
    bucketId: "3p-5h",
    allocatedPct: 25,
    burstMaxPct: 35,
    approvedExtraPct: 15,
    effectiveCeilingPct: 50,
    myUsedOfPoolPct: 35,
    utilizationOfCeilingPct: 70,
    poolOfficialRemainingPct: 60,
    elasticFrozen: false,
    hardBlockEnabled: true,
    windowResetAtMs: RESET_5H,
    myUsedPpm: 350_000,
    effectiveCeilingPpm: 500_000,
    limitStatus: "usable",
  };

  // 1. Account switch A -> B purges ALL transient UI state
  const switchTransition = computeAccountAndRecoveryTransition({
    prevSnapshot: prevSnap,
    nextSnapshot: switchedSnap,
    prevAirGapped: false,
    nextAirGapped: false,
    prevBlockedBuckets: new Set(["3p-5h"]),
    nextMemberBars: [usableBar],
    activeBoostBucketId: "3p-5h",
  });
  assert.equal(switchTransition.accountChanged, true);
  assert.equal(switchTransition.clearTransientUi, true);
  assert.equal(switchTransition.clearBlockingToast, true);
  assert.equal(switchTransition.clearStaleBoostBucket, true);

  // 2. Family -> personal_bypass also purges everything
  const bypassTransition = computeAccountAndRecoveryTransition({
    prevSnapshot: prevSnap,
    nextSnapshot: personalSnap,
    prevAirGapped: false,
    nextAirGapped: true,
    prevBlockedBuckets: new Set(["3p-5h"]),
    nextMemberBars: [],
    activeBoostBucketId: "3p-5h",
  });
  assert.equal(bypassTransition.accountChanged, true);
  assert.equal(bypassTransition.clearTransientUi, true);

  // 3. Recovery (blocked 3p-5h -> usable 3p-5h on same account) clears expired red warning & stale boost state
  const recoveryTransition = computeAccountAndRecoveryTransition({
    prevSnapshot: prevSnap,
    nextSnapshot: nextSameSnap,
    prevAirGapped: false,
    nextAirGapped: false,
    prevBlockedBuckets: new Set(["3p-5h"]),
    nextMemberBars: [usableBar],
    activeBoostBucketId: "3p-5h",
  });
  assert.equal(recoveryTransition.accountChanged, false);
  assert.deepEqual(recoveryTransition.recoveredBuckets, ["3p-5h"]);
  assert.equal(recoveryTransition.clearBlockingToast, true);
  assert.equal(recoveryTransition.clearStaleBoostBucket, true);

  // 4. Bidirectional fallback banner + needsRefresh gate
  const needsRefreshBanner = resolveFallbackBannerPresentation(
    {
      recommended: false,
      thirdPartyBucketId: "3p-5h",
      geminiBucketId: "gemini-5h",
      targetBucketId: "gemini-5h",
      direction: "3p_to_gemini",
      thirdPartyRemainingPct: 10,
      geminiRemainingPct: 80,
      targetFresh: false,
      needsRefresh: true,
      reasonZh: "另一模型池状态待刷新，请先刷新后再确认。",
      reasonEn: "Other pool sample is stale; refresh first.",
    },
    "zh-CN",
  );
  assert.equal(needsRefreshBanner?.kind, "needs_refresh");
  assert.equal(needsRefreshBanner?.title, "另一模型池状态待刷新");

  const reverseBanner = resolveFallbackBannerPresentation(
    {
      recommended: true,
      thirdPartyBucketId: "3p-5h",
      geminiBucketId: "gemini-5h",
      direction: "gemini_to_3p",
      targetBucketId: "3p-5h",
      thirdPartyRemainingPct: 82,
      geminiRemainingPct: 12,
      targetFresh: true,
      needsRefresh: false,
      reasonZh: "当前 Gemini 池较紧张，Claude / GPT 池余量充裕，可按需手动切换。",
      reasonEn: "Gemini pool is tight; Claude / GPT pool has healthy headroom.",
    },
    "zh-CN",
  );
  assert.equal(reverseBanner?.kind, "recommended");
  assert.equal(reverseBanner?.badgeBucketId, "3p-5h");

  // Never promise availability when targetFresh === false
  const unsafeStaleBanner = resolveFallbackBannerPresentation(
    {
      recommended: true,
      thirdPartyBucketId: "3p-5h",
      geminiBucketId: "gemini-5h",
      thirdPartyRemainingPct: 10,
      geminiRemainingPct: 90,
      targetFresh: false,
      needsRefresh: false,
      reasonZh: "stale",
      reasonEn: "stale",
    },
    "zh-CN",
  );
  assert.equal(unsafeStaleBanner, null);
});

test("Section 5 & MCP Server roundtrip: ui_explain_usage_change zero-PII, ui_request_grant selfBoost, member USD hiding & PR #2 LAN stripping", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-v082-mcp-"));
  const pluginDataDir = path.join(tempRoot, "plugin_data");
  const localAppDataDir = path.join(tempRoot, "local_appdata");
  fs.mkdirSync(pluginDataDir, { recursive: true });
  fs.mkdirSync(localAppDataDir, { recursive: true });
  t.after(() => safeRemoveRecursiveSync(tempRoot));

  // Verify tool name length cap (<= 64 chars)
  assert.ok(UI_ONLY_TOOL_NAMES.includes("ui_explain_usage_change"));
  assert.ok(`${MCP_PLUGIN_TOOL_PREFIX}ui_explain_usage_change`.length <= 64);

  // Verify 100% zh-CN / en dictionary parity and zero forbidden emoji chrome
  const zhKeys = Object.keys(I18N_DICTIONARIES["zh-CN"]).sort();
  const enKeys = Object.keys(I18N_DICTIONARIES.en).sort();
  assert.deepEqual(zhKeys, enKeys);
  const allI18nText = [...Object.values(I18N_DICTIONARIES["zh-CN"]), ...Object.values(I18N_DICTIONARIES.en)].join("\n");
  for (const emoji of ["✅", "❌", "📊", "🟢", "⚠"]) {
    assert.equal(allI18nText.includes(emoji), false, `i18n must not contain raw emoji ${emoji}`);
  }

  // Verify member home cards hide USD/CNY billing estimates
  const cacheDisplay = formatMemberCacheTokensDisplay(
    {
      usd: 4.25,
      cny: 30.8,
      cnyRate: 7.25,
      usdText: "$4.25",
      cnyText: "¥30.80",
      combined: "$4.25 / ¥30.80",
      cacheReadTokens: 186_000,
    },
    "zh-CN",
  );
  assert.equal(cacheDisplay, "186.0k tokens");
  assert.equal(cacheDisplay.includes("$"), false);
  assert.equal(cacheDisplay.includes("¥"), false);

  // Defense-in-depth scrubbing on explain text (synthetic path built dynamically for OSS hygiene)
  const syntheticWinDir = ["C:", "Users", "secret"].join("\\");
  const syntheticWinFile = `${syntheticWinDir}\\a.txt`;
  const dirtyExp: UsageChangeExplanation = {
    ok: true,
    bucketId: "3p-5h",
    breakdown: null,
    allBreakdowns: [],
    factors: [
      {
        kind: "new_steps",
        deltaPpm: 50_000,
        labelZh: `本地新扫描步骤：+5.0% (leak@example.com ${syntheticWinFile} 11111111-2222-4333-8444-555555555555)`,
        labelEn: "Newly scanned local steps: +5.0%",
      },
    ],
    summaryZh: "本地新扫描步骤：+5.0%",
    summaryEn: "Newly scanned local steps: +5.0%",
  };
  const scrubbed = scrubUsageChangeExplanationText(dirtyExp, "zh-CN");
  assert.equal(scrubbed.includes("leak@example.com"), false);
  assert.equal(scrubbed.includes(syntheticWinDir), false);
  assert.equal(scrubbed.includes("11111111-2222-4333-8444-555555555555"), false);

  // Full MCP InMemoryTransport test for ui_explain_usage_change and ui_request_grant(selfBoost)
  const baseAdapter = new FallbackLocalRuntimeAdapter({
    pluginDataDir,
    localAppDataDir,
    vaultProvider: new InMemoryVaultProvider(),
  });
  const stubSnapshot = makeSnapshot({
    usageChangeBreakdowns: [
      {
        bucketId: "3p-5h",
        windowResetAtMs: RESET_5H,
        updatedAtMs: NOW_MS,
        newScannedStepsPpm: 40_000,
        lateBackfillPpm: 15_000,
        pricingOrValuationDeltaPpm: -5_000,
        ceilingChangeDeltaPpm: 150_000,
        pricingSource: "official_table",
      },
    ],
  });
  const boostReply: RequestQuotaOverrideResult = {
    requested: false,
    boostStatus: "sample_stale",
    usableNow: false,
    sampleStale: true,
    boostConsumed: false,
    sampleAgeMs: 950_000,
    message: "需要先刷新本池余额，本轮机会尚未使用。",
  };
  const runtimeStub: RuntimeAdapter = {
    ...baseAdapter,
    getSnapshot: async () => stubSnapshot,
    refreshNow: async () => stubSnapshot,
    updateLocalPolicy: (patch) => baseAdapter.updateLocalPolicy(patch),
    enrollFamilyHub: (inp) => baseAdapter.enrollFamilyHub(inp),
    checkSwitchSafety: (opts) => baseAdapter.checkSwitchSafety(opts),
    requestQuotaOverride: async (inp) => {
      assert.equal(inp.selfBoost, true);
      assert.equal(inp.extraPpm, 500_000);
      return boostReply;
    },
    explainUsageChange: (bid, loc) => baseAdapter.explainUsageChange(bid, loc),
    readOutboundAuditLog: (l) => baseAdapter.readOutboundAuditLog(l),
    selfEraseAndLeaveFamily: (o) => baseAdapter.selfEraseAndLeaveFamily(o),
    getLocalSessionTelemetry: () => null,
    listGrantsDecrypted: () => baseAdapter.listGrantsDecrypted(),
    voteOnGrant: (inp) => baseAdapter.voteOnGrant(inp),
    withdrawGrant: (id) => baseAdapter.withdrawGrant(id),
    getSlotQueue: () => baseAdapter.getSlotQueue(),
    slotQueueAction: (inp) => baseAdapter.slotQueueAction(inp),
    getSwarmTreeRollups: () => [],
    getFamilyRoster: () => baseAdapter.getFamilyRoster(),
    listChatRoomsDecrypted: () => baseAdapter.listChatRoomsDecrypted(),
    createChatRoomEncrypted: (inp) => baseAdapter.createChatRoomEncrypted(inp),
    listChatMessagesDecrypted: () => baseAdapter.listChatMessagesDecrypted(),
    sendChatMessageEncrypted: (inp) => baseAdapter.sendChatMessageEncrypted(inp),
    issueWebHandoffLink: () => baseAdapter.issueWebHandoffLink(),
  };

  // Persist snapshot so FallbackLocalRuntimeAdapter.explainUsageChange reads it cleanly
  fs.writeFileSync(
    path.join(pluginDataDir, "quota-state.json"),
    JSON.stringify(stubSnapshot),
    "utf8",
  );

  const { server } = await createFamilyControlMcpServer({
    runtime: runtimeStub,
    pluginDataDir,
    localAppDataDir,
    appHtmlPath: DIST_APP_HTML,
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "v082-test-host", version: APP_VERSION });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  t.after(async () => {
    await client.close().catch(() => {});
    await server.close().catch(() => {});
  });

  // 1. ui_explain_usage_change tool call
  const expCall = await client.callTool({
    name: "ui_explain_usage_change",
    arguments: { bucketId: "3p-5h", locale: "zh-CN" },
  });
  assert.equal(expCall.isError, undefined);
  const expStructured = expCall.structuredContent as {
    ok: boolean;
    explanation: UsageChangeExplanation;
    copyableText: string;
  };
  assert.equal(expStructured.ok, true);
  assert.equal(expStructured.explanation.factors.length, 4);
  assert.ok(expStructured.copyableText.includes("脱敏用量核对"));
  assert.doesNotThrow(() => assertZeroForbiddenOutboundData(expStructured));

  // 2. ui_request_grant selfBoost without explicit extraPpm returns structured sample_stale fields
  const boostCall = await client.callTool({
    name: "ui_request_grant",
    arguments: { bucketId: "3p-5h", selfBoost: true },
  });
  assert.equal(boostCall.isError, undefined);
  const boostStructured = boostCall.structuredContent as {
    grantResult: RequestQuotaOverrideResult;
  };
  assert.equal(boostStructured.grantResult.boostStatus, "sample_stale");
  assert.equal(boostStructured.grantResult.sampleStale, true);
  assert.equal(boostStructured.grantResult.boostConsumed, false);
  assert.equal(boostStructured.grantResult.sampleAgeMs, 950_000);

  // 3. PR #2 buildModelSafePanelView strips LAN HTTP origins and private local fields
  const fakeView = {
    appVersion: APP_VERSION,
    serverTimeMs: NOW_MS,
    locale: "zh-CN",
    activeTab: "quota",
    snapshot: stubSnapshot,
    accountProfiles: {
      version: 1,
      activeProfileKey: "abcd1234",
      updatedAtMs: NOW_MS,
      profiles: [{ email: "private@example.com" }],
    },
    switchIntent: { target: "abcd1234", from: null, startedAtMs: NOW_MS },
    localTelemetry: { usedTokens: 1000 },
    auditFileUri: `file:///${["C:", "Users", "secret", "audit.jsonl"].join("/")}`,
    hub: {
      lanHttpOrigin: "http://192.168.1.50:8787",
      enrolled: true,
      airGapped: false,
      privacyMode: "e2ee_strict",
      endpointOrigin: "http://192.168.1.50:8787",
      dashboardOrigin: "http://192.168.1.50:8787",
      familyIdMasked: "1111...5555",
      deviceIdMasked: "aaaa...eeee",
      accountBlindShort: "aaaa...aaaa",
      realtimeWsConnected: false,
    },
  } as unknown as UiAppViewState;
  const safeView = buildModelSafePanelView(fakeView);
  assert.equal("accountProfiles" in safeView, false);
  assert.equal("switchIntent" in safeView, false);
  assert.equal("localTelemetry" in safeView, false);
  assert.equal("auditFileUri" in safeView, false);
  const safeHub = safeView.hub as Record<string, unknown>;
  assert.equal("lanHttpOrigin" in safeHub, false);
  assert.equal(safeHub.endpointOrigin, null);
  assert.equal(safeHub.dashboardOrigin, null);
});
