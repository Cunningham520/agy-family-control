import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DASHBOARD_CSS, DASHBOARD_HTML, DASHBOARD_JS } from "../src/web-assets.ts";
import { resolveSeatAllocationsPpm } from "../src/seat-allocation.ts";
import { compareSemver, HUB_VERSION, parseSemverTuple } from "../src/security.ts";

async function importSpaModule() {
  const appModuleUrl = `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`;
  return (await import(appModuleUrl)) as {
    POOL_TOTAL_PPM: number;
    I18N: Record<"zh-CN" | "en", Record<string, string>>;
    localizeErrorCode: (code: string, lang?: string, extra?: Record<string, unknown>) => string;
    solveSeatAllocationsPpm: (
      seats: Array<{
        accountBlindId: string;
        mode: "auto" | "fixed" | "excluded";
        requestedAllocatedPpm?: number;
        isActiveEligible?: boolean;
      }>,
      poolTotalPpm?: number,
    ) => {
      items: Array<{
        accountBlindId: string;
        mode: "auto" | "fixed" | "excluded";
        allocatedPpm: number;
        autoRemainderBonus: number;
      }>;
      byAccount: Map<
        string,
        {
          accountBlindId: string;
          mode: "auto" | "fixed" | "excluded";
          allocatedPpm: number;
          autoRemainderBonus: number;
        }
      >;
      totalAllocatedPpm: number;
      fixedSumPpm: number;
      autoCount: number;
      fixedExceedsPool: boolean;
      noAutoHeadroom: boolean;
    };
    formatSeatSharePct: (ppm: number) => string;
    formatPolicySyncReceipt: (
      receipt: { syncedDevices?: number; totalActiveDevices?: number; policyRevision?: number } | null,
      lang?: string,
    ) => string;
    formatVerificationStateBadge: (
      state: string,
      lang?: string,
    ) => { state: string; text: string; pillCls: string; dotCls: string };
    formatCalibrationModeBadge: (
      mode: string,
      lang?: string,
    ) => { mode: string; text: string; pillCls: string };
    formatPricingSourceBadge: (
      sourceOrEntry: string | Record<string, unknown>,
      lang?: string,
    ) => { source: string; text: string; pillCls: string };
    localizeRefreshFailureReason: (reason: string, lang?: string) => string;
    compareSemverBasic: (a: unknown, b: unknown) => -1 | 0 | 1 | null;
    isSemverLessThan: (a: unknown, b: unknown) => boolean;
    isOlderClientVersion: (clientVersion: string, refVersion?: string | null) => boolean;
    formatDeviceRefreshState: (
      status: string,
      failureReason?: string | null,
      sampleObservedAtMs?: number | null,
      lang?: string,
    ) => { status: string; label: string; terminal: boolean; disabled: boolean; pillCls: string };
    formatViolationKindLabel: (
      kind: string,
      detail?: string,
    ) => { text: string; cls: string };
    formatViolationDetailExplain: (detail?: string, lang?: string) => string;
    aggregateCadenceSeries: (
      rows: Array<{ dayKey?: string; hourKey?: string; hourMs?: number; bucketId?: string; totalTokens?: number; stepsCount?: number; costMicroUsd?: number }>,
      mode?: string,
    ) => Array<{ dayKey?: string; hourKey?: string; totalTokens: number; stepsCount: number; costMicroUsd: number }>;
  };
}

describe("v0.8.2 Web Dashboard UI — Seat Solver, Policy Rollout, Verification, Node Refresh & Adjustments", () => {
  it("1. solves 5-6 seat exact integer ppm allocations identically to backend seat-allocation.ts (Q38)", async () => {
    const spa = await importSpaModule();
    assert.equal(spa.POOL_TOTAL_PPM, 1_000_000);

    // 5 equal auto seats -> 5 × 200,000 = 1,000,000 ppm
    const seats5 = ["s1", "s2", "s3", "s4", "s5"].map((id) => ({
      accountBlindId: id,
      mode: "auto" as const,
      isActiveEligible: true,
    }));
    const web5 = spa.solveSeatAllocationsPpm(seats5);
    const srv5 = resolveSeatAllocationsPpm({ bucketId: "3p-5h", seats: seats5 });
    assert.equal(web5.totalAllocatedPpm, 1_000_000);
    assert.deepEqual(
      web5.items.map((x) => x.allocatedPpm),
      srv5.items.map((x) => x.allocatedPpm),
    );
    assert.deepEqual(
      web5.items.map((x) => x.allocatedPpm),
      [200_000, 200_000, 200_000, 200_000, 200_000],
    );
    assert.equal(spa.formatSeatSharePct(200_000), "20%");

    // 6 equal auto seats -> 4 × 166,667 + 2 × 166,666 = exact 1,000,000 ppm (never +2 ppm over!)
    const seats6 = ["s1", "s2", "s3", "s4", "s5", "s6"].map((id) => ({
      accountBlindId: id,
      mode: "auto" as const,
      isActiveEligible: true,
    }));
    const web6 = spa.solveSeatAllocationsPpm(seats6);
    const srv6 = resolveSeatAllocationsPpm({ bucketId: "3p-5h", seats: seats6 });
    assert.equal(web6.totalAllocatedPpm, 1_000_000);
    assert.equal(web6.fixedExceedsPool, false);
    assert.deepEqual(
      web6.items.map((x) => x.allocatedPpm),
      srv6.items.map((x) => x.allocatedPpm),
    );
    assert.deepEqual(
      web6.items.map((x) => x.allocatedPpm),
      [166_667, 166_667, 166_667, 166_667, 166_666, 166_666],
    );
    assert.equal(spa.formatSeatSharePct(166_667), "~16.67%");
    assert.equal(spa.formatSeatSharePct(166_666), "~16.67%");

    // 5 seats: 1 fixed 30% + 1 excluded 0% + 3 auto -> [300000, 0, 233334, 233333, 233333]
    const mixed5 = [
      { accountBlindId: "a-fixed", mode: "fixed" as const, requestedAllocatedPpm: 300_000, isActiveEligible: true },
      { accountBlindId: "b-excl", mode: "excluded" as const, requestedAllocatedPpm: 0, isActiveEligible: true },
      { accountBlindId: "c-auto1", mode: "auto" as const, isActiveEligible: true },
      { accountBlindId: "d-auto2", mode: "auto" as const, isActiveEligible: true },
      { accountBlindId: "e-auto3", mode: "auto" as const, isActiveEligible: true },
    ];
    const webMixed = spa.solveSeatAllocationsPpm(mixed5);
    const srvMixed = resolveSeatAllocationsPpm({ bucketId: "gemini-weekly", seats: mixed5 });
    assert.equal(webMixed.totalAllocatedPpm, 1_000_000);
    assert.deepEqual(
      webMixed.items.map((x) => x.allocatedPpm),
      srvMixed.items.map((x) => x.allocatedPpm),
    );
    assert.deepEqual(
      webMixed.items.map((x) => x.allocatedPpm),
      [300_000, 0, 233_334, 233_333, 233_333],
    );
    assert.equal(spa.formatSeatSharePct(300_000), "30%");
    assert.equal(spa.formatSeatSharePct(0), "0%");
    assert.equal(spa.formatSeatSharePct(233_334), "~23.33%");

    // Fixed seats exceeding 100% must flag fixedExceedsPool & noAutoHeadroom without silently reducing fixed shares
    const overFixed = spa.solveSeatAllocationsPpm([
      { accountBlindId: "f1", mode: "fixed", requestedAllocatedPpm: 600_000, isActiveEligible: true },
      { accountBlindId: "f2", mode: "fixed", requestedAllocatedPpm: 500_000, isActiveEligible: true },
      { accountBlindId: "a1", mode: "auto", isActiveEligible: true },
      { accountBlindId: "r1", mode: "fixed", requestedAllocatedPpm: 200_000, isActiveEligible: false },
    ]);
    assert.equal(overFixed.fixedExceedsPool, true);
    assert.equal(overFixed.noAutoHeadroom, true);
    assert.equal(overFixed.byAccount.get("f1")?.allocatedPpm, 600_000);
    assert.equal(overFixed.byAccount.get("f2")?.allocatedPpm, 500_000);
    assert.equal(overFixed.byAccount.get("a1")?.allocatedPpm, 0);
    assert.equal(overFixed.byAccount.get("r1")?.allocatedPpm, 0);
    assert.equal(overFixed.byAccount.get("r1")?.mode, "excluded");
  });

  it("2. formats policy rollout sync receipts (devices counted separately from members) & wires preview/effectiveMode", async () => {
    const spa = await importSpaModule();

    assert.equal(
      spa.formatPolicySyncReceipt({ syncedDevices: 3, totalActiveDevices: 4, policyRevision: 7 }, "zh-CN"),
      "策略已保存，已同步 3/4 台设备",
    );
    assert.equal(
      spa.formatPolicySyncReceipt({ syncedDevices: 3, totalActiveDevices: 4, policyRevision: 7 }, "en"),
      "Policy saved · synced to 3/4 devices",
    );
    assert.equal(
      spa.formatPolicySyncReceipt({ syncedDevices: 0, totalActiveDevices: 0 }, "zh-CN"),
      "策略已保存，已同步 0/0 台设备",
    );

    // Policy preview & next_window vs immediate wiring
    assert.ok(DASHBOARD_JS.includes("/api/v1/dashboard/policies/preview"));
    assert.ok(DASHBOARD_JS.includes("member-policy-effective-mode"));
    assert.ok(DASHBOARD_JS.includes("next_window"));
    assert.ok(DASHBOARD_JS.includes("wouldImmediatelyRestrict"));
    assert.ok(DASHBOARD_JS.includes("fixed_share_reduced"));
    assert.ok(DASHBOARD_JS.includes("policy-sync-receipt-pill"));
    assert.ok(DASHBOARD_JS.includes("enroll-seat-allocation-hint"));
    assert.ok(DASHBOARD_JS.includes("pendingAllocatedPpm"));
  });

  it("3. formats per-pool verification states, calibration modes, owner pricing sources, and avoids public gap shaming", async () => {
    const spa = await importSpaModule();

    // Per-pool verification states (zh-CN & en)
    assert.equal(spa.formatVerificationStateBadge("verified", "zh-CN").text, "已核实");
    assert.equal(spa.formatVerificationStateBadge("verified", "en").text, "Verified");
    assert.equal(spa.formatVerificationStateBadge("pending_peer_sync", "zh-CN").text, "部分设备待同步");
    assert.equal(spa.formatVerificationStateBadge("pending_peer_sync", "en").text, "Peer sync pending");
    assert.equal(spa.formatVerificationStateBadge("stale_official", "zh-CN").text, "官方样本过旧");
    assert.equal(spa.formatVerificationStateBadge("stale_official", "en").text, "Official sample stale");

    // Calibration modes (all 5 modes)
    for (const [mode, zhExpected, enExpected] of [
      ["solo_verified", "单人实测校准", "Solo verified"],
      ["full_coverage_verified", "全员覆盖校准", "Full-coverage verified"],
      ["prior_cycle_baseline", "上轮基线延续", "Prior-cycle baseline"],
      ["manual_override", "手动锁定基准", "Manual override"],
      ["provisional_default", "默认暂估基准", "Provisional default"],
    ] as const) {
      assert.equal(spa.formatCalibrationModeBadge(mode, "zh-CN").text, zhExpected);
      assert.equal(spa.formatCalibrationModeBadge(mode, "en").text, enExpected);
    }

    // Owner-only pricing source badges (string & entry forms)
    assert.equal(spa.formatPricingSourceBadge("official_table", "zh-CN").text, "官方价目表");
    assert.equal(spa.formatPricingSourceBadge("official_table", "en").text, "Official table");
    assert.equal(spa.formatPricingSourceBadge("hub_catalog", "zh-CN").text, "家庭自定义价目");
    assert.equal(spa.formatPricingSourceBadge("hub_catalog", "en").text, "Hub catalog");
    assert.equal(spa.formatPricingSourceBadge("provisional_fallback", "zh-CN").text, "暂估兜底单价");
    assert.equal(spa.formatPricingSourceBadge("provisional_fallback", "en").text, "Provisional fallback");
    assert.equal(
      spa.formatPricingSourceBadge({ isFlagshipFallback: true }, "en").source,
      "provisional_fallback",
    );
    assert.equal(
      spa.formatPricingSourceBadge({ pricingSource: "official_table" }, "zh-CN").source,
      "official_table",
    );

    // Per-pool timestamps, owner retire action, and non-shaming member gap copy wired in DASHBOARD_JS
    assert.ok(DASHBOARD_JS.includes("officialSampleAtMs"));
    assert.ok(DASHBOARD_JS.includes("lastUploadAtMs"));
    assert.ok(DASHBOARD_JS.includes("verifiedThroughAtMs"));
    assert.ok(DASHBOARD_JS.includes("coveredDeviceCount"));
    assert.ok(DASHBOARD_JS.includes("expectedDeviceCount"));
    assert.ok(DASHBOARD_JS.includes('handleDeviceAction(d.deviceId, "retire")'));
    assert.ok(DASHBOARD_JS.includes("pricing-valuation-owner-note"));
    assert.ok(DASHBOARD_JS.includes("verifPendingSelfNotice"));
    assert.ok(DASHBOARD_JS.includes("verifPendingNeutralNote"));
  });

  it("4. removes Node realtimeAvailable dead-end and renders all 5 durable remote-refresh lifecycle states & failure reasons", async () => {
    const spa = await importSpaModule();

    // Dead-end banners for realtimeAvailable === false must be completely removed
    assert.equal(DASHBOARD_JS.includes("此服务使用手动刷新"), false);
    assert.equal(DASHBOARD_JS.includes("Manual refresh only"), false);
    assert.equal(DASHBOARD_JS.includes("realtimeAvailable !== false"), false);

    // All 5 durable states (zh-CN & en)
    const qZh = spa.formatDeviceRefreshState("queued", null, null, "zh-CN");
    assert.equal(qZh.label, "等待领取");
    assert.equal(qZh.disabled, true);
    assert.equal(qZh.terminal, false);
    assert.equal(spa.formatDeviceRefreshState("queued", null, null, "en").label, "Queued");

    const rZh = spa.formatDeviceRefreshState("running", null, null, "zh-CN");
    assert.equal(rZh.label, "执行中");
    assert.equal(rZh.disabled, true);
    assert.equal(rZh.terminal, false);
    assert.equal(spa.formatDeviceRefreshState("running", null, null, "en").label, "Running");

    const sampleTs = Date.UTC(2026, 11, 18, 12, 34, 0);
    const cZh = spa.formatDeviceRefreshState("completed", null, sampleTs, "zh-CN");
    assert.match(cZh.label, /^已完成 · \d{2}:\d{2}$/);
    assert.equal(cZh.disabled, false);
    assert.equal(cZh.terminal, true);
    assert.match(spa.formatDeviceRefreshState("completed", null, sampleTs, "en").label, /^Completed · \d{2}:\d{2}$/);

    const eZh = spa.formatDeviceRefreshState("expired", null, null, "zh-CN");
    assert.equal(eZh.label, "已超时");
    assert.equal(eZh.disabled, false);
    assert.equal(eZh.terminal, true);
    assert.equal(spa.formatDeviceRefreshState("expired", null, null, "en").label, "Expired");

    // All 8 failure reasons localized in both zh-CN & en
    for (const [reason, zhPart, enPart] of [
      ["account_switched", "账号已切换", "Account switched"],
      ["device_revoked", "设备已吊销", "Device revoked"],
      ["ls_unavailable", "本地语言服务不可用", "Local LS unavailable"],
      ["quota_unavailable", "官方配额不可读取", "Official quota unavailable"],
      ["sync_failed", "同步上报失败", "Sync upload failed"],
      ["stale_sample", "未获取到新官方样本", "Fresh sample not obtained"],
      ["lease_expired", "任务租约已过期", "Job lease expired"],
      ["unknown", "未知原因", "Unknown error"],
    ] as const) {
      const fZh = spa.formatDeviceRefreshState("failed", reason, null, "zh-CN");
      assert.equal(fZh.label, `失败：${zhPart}`);
      assert.equal(fZh.disabled, false);
      assert.equal(fZh.terminal, true);
      const fEn = spa.formatDeviceRefreshState("failed", reason, null, "en");
      assert.equal(fEn.label, `Failed: ${enPart}`);
    }
  });

  it("5. wires owner-only historical adjustment preview & idempotent apply modal and preserves strict CSP/CSS/i18n hygiene", async () => {
    const spa = await importSpaModule();

    // Historical adjustment endpoints & idempotency invariants
    assert.ok(DASHBOARD_JS.includes("/api/v1/dashboard/adjustments/preview"));
    assert.ok(DASHBOARD_JS.includes("/api/v1/dashboard/adjustments/apply"));
    assert.ok(DASHBOARD_JS.includes("adjustmentBatchId"));
    assert.ok(DASHBOARD_JS.includes("previewHash"));
    assert.ok(DASHBOARD_JS.includes("forkDedupDeltaMicroUsd"));
    assert.ok(DASHBOARD_JS.includes("pricingRevaluationDeltaMicroUsd"));
    assert.ok(DASHBOARD_JS.includes("res.alreadyApplied"));
    assert.ok(DASHBOARD_JS.includes("btn-open-historical-adjustment"));

    // New error codes localized cleanly
    for (const code of [
      "preview_hash_mismatch",
      "adjustment_already_applied",
      "sample_stale",
      "device_retired",
      "policy_fixed_exceeds_pool",
    ]) {
      assert.notEqual(spa.localizeErrorCode(code, "zh-CN"), code);
      assert.notEqual(spa.localizeErrorCode(code, "en"), code);
    }

    // Strict CSP & version freeze invariants
    assert.equal(/\binnerHTML\b/.test(DASHBOARD_JS), false);
    assert.equal(/\.style\./.test(DASHBOARD_JS), false);
    assert.ok(DASHBOARD_HTML.includes(`agy-family-control v${HUB_VERSION}`));

    // Verify all newly introduced CSS classes exist in DASHBOARD_CSS with zero undefined vars
    for (const cls of [
      ".policy-v082-bar",
      ".enroll-seat-hint",
      ".pool-verif-meta",
      ".pricing-valuation-note",
      ".device-chip--retired",
      ".adj-summary-grid",
    ]) {
      assert.ok(DASHBOARD_CSS.includes(cls), `Missing CSS class ${cls}`);
    }
  });

  it("5. guards compareSemverBasic / isOlderClientVersion / parseSemverTuple against invalid non-semver strings (PR #736)", async () => {
    const spa = await importSpaModule();

    // Valid semver ordering
    assert.equal(spa.compareSemverBasic("0.8.2", "0.8.3"), -1);
    assert.equal(spa.compareSemverBasic("0.8.3", "0.8.2"), 1);
    assert.equal(spa.compareSemverBasic("v0.8.3", "0.8.3"), 0);
    assert.equal(spa.compareSemverBasic("0.10.0", "0.9.9"), 1);

    // Invalid / non-semver / leading-zero strings must return null (NEVER coerce to [0,0,0])
    for (const bad of ["dev", "unknown", "", "01.2.3", "0.08.3", "1.2", null, undefined]) {
      assert.equal(spa.compareSemverBasic(bad, "0.8.3"), null, `compareSemverBasic(${String(bad)}, 0.8.3) must be null`);
      assert.equal(spa.compareSemverBasic("0.8.3", bad), null, `compareSemverBasic(0.8.3, ${String(bad)}) must be null`);
      assert.equal(spa.isSemverLessThan(bad, "0.8.3"), false, `isSemverLessThan(${String(bad)}, 0.8.3) must be false`);
      assert.equal(spa.isSemverLessThan("0.8.3", bad), false, `isSemverLessThan(0.8.3, ${String(bad)}) must be false`);
    }

    assert.equal(spa.isOlderClientVersion("dev", "0.8.3"), false);
    assert.equal(spa.isOlderClientVersion("invalid", "0.8.3"), false);
    assert.equal(spa.isOlderClientVersion("0.8.2", "0.8.3"), true);
    assert.equal(spa.isOlderClientVersion("0.8.3", "0.8.3"), false);
    // Footer fallback regex inside DASHBOARD_JS must extract the current HUB_VERSION cleanly
    assert.equal(spa.isOlderClientVersion("0.8.0"), true);
    assert.equal(spa.isOlderClientVersion(HUB_VERSION), false);

    // Backend security.ts semver parser also rejects leading zeros & invalid strings
    assert.equal(parseSemverTuple("01.2.3"), null);
    assert.equal(parseSemverTuple("dev"), null);
    assert.equal(compareSemver("dev", "0.8.3"), null);
    assert.equal(compareSemver("0.8.2", "0.8.3"), -1);
  });

  it("6. explains violation detail codes, deduplicates cadence twins, renders untouched 100% windows & keeps strict CSP", async () => {
    const spa = await importSpaModule();

    // Violation explanation copy (zh-CN & en)
    for (const code of [
      "events_without_hook_advance",
      "hook_seq_stagnant_on_drop",
      "hook_seq_rollback",
      "manifest_hash_mismatch",
      "attest_nonce_mismatch",
      "monotonic_floor_breach",
      "cost_floor_breach",
      "event_tokens_shrunk",
      "event_cost_shrunk",
    ]) {
      assert.ok(spa.formatViolationDetailExplain(code, "zh-CN").length > 8, `Missing zh-CN explain for ${code}`);
      assert.ok(spa.formatViolationDetailExplain(code, "en").length > 8, `Missing en explain for ${code}`);
    }
    assert.equal(spa.formatViolationDetailExplain("", "zh-CN"), "");

    // Issue #5 Q3: attest_nonce_mismatch renders as warning (NOT file-modified danger!)
    const nonceLabel = spa.formatViolationKindLabel("integrity_mismatch", "attest_nonce_mismatch");
    const tamperLabel = spa.formatViolationKindLabel("integrity_mismatch", "manifest_hash_mismatch");
    assert.equal(nonceLabel.cls, "pill--warn");
    assert.equal(tamperLabel.cls, "pill--danger");
    assert.notEqual(nonceLabel.text, tamperLabel.text);
    assert.equal(spa.formatViolationKindLabel("attest.nonce_mismatch").cls, "pill--warn");

    // Cadence series twin bucket deduplication (5h + weekly -> 1x, NOT 2x)
    const series = spa.aggregateCadenceSeries(
      [
        { dayKey: "2026-12-19", bucketId: "gemini-5h", totalTokens: 100_000_000, stepsCount: 50, costMicroUsd: 25_000_000 },
        { dayKey: "2026-12-19", bucketId: "gemini-weekly", totalTokens: 100_000_000, stepsCount: 50, costMicroUsd: 25_000_000 },
        { dayKey: "2026-12-19", bucketId: "3p-5h", totalTokens: 15_000_000, stepsCount: 8, costMicroUsd: 6_000_000 },
        { dayKey: "2026-12-19", bucketId: "3p-weekly", totalTokens: 15_000_000, stepsCount: 8, costMicroUsd: 6_000_000 },
      ],
      "7d",
    );
    assert.equal(series.length, 1);
    assert.equal(series[0]?.totalTokens, 115_000_000);
    assert.equal(series[0]?.stepsCount, 58);

    // Untouched 100%-full window displays cleanly as untouched instead of unknown/blank
    const compMod = (await import(new URL("../web/comparison.mjs", import.meta.url).href)) as {
      compareWindow: (
        id: string,
        row: Record<string, unknown>,
        rec: Record<string, unknown> | null,
        nowMs: number,
      ) => { untouched?: boolean; rem: number | null; used: number | null };
    };
    const cmpUntouched = compMod.compareWindow(
      "3p-weekly",
      {
        bucketId: "3p-weekly",
        windowResetAtMs: 0,
        officialRemPpm: 1_000_000,
        untouched: true,
        officialSampledAtMs: Date.now(),
      },
      null,
      Date.now(),
    );
    assert.equal(cmpUntouched.untouched, true);
    assert.equal(cmpUntouched.rem, 100);
    assert.equal(cmpUntouched.used, 0);

    // New clarity CSS classes exist and strict CSP remains intact
    for (const cls of [".qc-pool-summary", ".qc-share-stack", ".qc-excluded-tag", ".th-entry--recon"]) {
      assert.ok(DASHBOARD_CSS.includes(cls), `Missing clarity CSS class ${cls}`);
    }
    assert.equal(/\binnerHTML\b/.test(DASHBOARD_JS), false);
    assert.equal(/\.style\./.test(DASHBOARD_JS), false);
  });
});
