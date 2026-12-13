import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  collectLocalSessionTelemetry,
  deriveLocalProfileKey,
  describeBucket,
  encodeGenMetadataBlob,
  evaluateTurnGuardrail,
  FamilyControlRuntime,
  formatBucketTitle,
  formatDualResetTime,
  formatExactResetTime,
  InMemoryVaultProvider,
  isFlowBucket,
  LocalConfigSchema,
  priceTokenUsage,
  QuotaStateSnapshotSchema,
  readLocalAccountProfiles,
  removeLocalAccountProfile,
  resolveEffectiveBucketSlot,
  safeRemoveRecursiveSync,
  setLocalAccountAlias,
  SyncPulseRequestSchema,
  upsertLocalAccountProfile,
} from "../src/index.ts";

function createTestConversationDb(dbPath: string, model: string, mtimeSec: number): void {
  const db = new DatabaseSync(dbPath, { open: true });
  try {
    db.exec(`
      CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER);
      CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);
    `);
    const blob = encodeGenMetadataBlob({
      baseModel: model,
      tieredModel: model,
    });
    db.prepare("INSERT INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)").run(
      1,
      blob,
      blob.byteLength,
    );
    db.prepare("INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)").run(1, 1, null);
  } finally {
    db.close();
  }
  fs.utimesSync(dbPath, mtimeSec, mtimeSec);
}

describe("v0.3.0 Slate Instrument — core contracts", () => {
  it("describes known and dynamic quota buckets clearly and formats dual reset times", () => {
    assert.equal(isFlowBucket("flow-credits-monthly"), true);
    assert.equal(isFlowBucket("FLOW_5H"), true);
    assert.equal(isFlowBucket("gemini-5h"), false);
    assert.equal(isFlowBucket("3p-weekly"), false);

    assert.equal(formatBucketTitle("gemini-5h", "zh-CN"), "Gemini 模型 · 5小时限额");
    assert.equal(formatBucketTitle("gemini-5h", "zh-CN", "short"), "Gemini 5小时");
    assert.equal(formatBucketTitle("gemini-5h", "en"), "Gemini · 5-Hour Limit");
    assert.equal(formatBucketTitle("gemini-5h", "en", "short"), "Gemini 5h");
    assert.equal(
      describeBucket("gemini-5h").modelsZh,
      "Gemini 4 Neon、Gemini Pro、Flash 等 Google 模型",
    );
    assert.equal(
      describeBucket("gemini-5h").modelsEn,
      "Gemini 4 Neon, Gemini Pro, Flash & Google models",
    );

    assert.equal(formatBucketTitle("gemini-weekly", "zh-CN"), "Gemini 模型 · 周限额（7天滚动）");
    assert.equal(formatBucketTitle("gemini-weekly", "zh-CN", "short"), "Gemini 周限额");
    assert.equal(formatBucketTitle("gemini-weekly", "en"), "Gemini · Weekly Limit (7d Rolling)");
    assert.equal(formatBucketTitle("gemini-weekly", "en", "short"), "Gemini Weekly");

    assert.equal(formatBucketTitle("3p-5h", "zh-CN"), "Claude / GPT 第三方模型 · 5小时限额");
    assert.equal(formatBucketTitle("3p-5h", "zh-CN", "short"), "Claude/GPT 5小时");
    assert.equal(formatBucketTitle("3p-5h", "en"), "Claude / GPT · 5-Hour Limit");
    assert.equal(formatBucketTitle("3p-5h", "en", "short"), "Claude/GPT 5h");
    assert.equal(describeBucket("3p-5h").modelsZh, "Claude Opus / Sonnet、GPT 等第三方模型");
    assert.equal(describeBucket("3p-5h").modelsEn, "Claude Opus / Sonnet, GPT & third-party models");

    assert.equal(
      formatBucketTitle("3p-weekly", "zh-CN"),
      "Claude / GPT 第三方模型 · 周限额（7天滚动）",
    );
    assert.equal(formatBucketTitle("3p-weekly", "zh-CN", "short"), "Claude/GPT 周限额");
    assert.equal(formatBucketTitle("3p-weekly", "en"), "Claude / GPT · Weekly Limit (7d Rolling)");
    assert.equal(formatBucketTitle("3p-weekly", "en", "short"), "Claude/GPT Weekly");

    assert.equal(formatBucketTitle("argon-5h", "zh-CN"), "前沿实验模型 · 5小时限额");
    assert.equal(formatBucketTitle("argon-weekly", "zh-CN"), "前沿实验模型 · 周限额（7天滚动）");

    // Unknown dynamic bucket strips cryptic `3p` prefix cleanly
    const dynamic3p = describeBucket("3p-opus-5h");
    assert.equal(dynamic3p.group, "3p");
    assert.equal(dynamic3p.windowKind, "5h");
    assert.equal(dynamic3p.titleZh.toLowerCase().includes("3p"), false);
    assert.equal(dynamic3p.titleEn.toLowerCase().includes("3p"), false);

    const dynamicOther = describeBucket("carbon-weekly");
    assert.equal(dynamicOther.group, "other");
    assert.equal(dynamicOther.windowKind, "weekly");
    assert.equal(dynamicOther.shortEn, "Carbon Weekly");

    // Exact & dual reset times (UTC pinned for deterministic output)
    const baseNow = Date.parse("2026-12-09T21:50:00Z");
    const sameDay = Date.parse("2026-12-09T22:25:00Z"); // +35m
    const tomorrow = Date.parse("2026-12-10T02:35:00Z"); // +4h 45m
    const later = Date.parse("2026-12-13T12:00:00Z"); // +3d 14h 10m
    const past = Date.parse("2026-12-09T20:00:00Z");

    assert.equal(formatExactResetTime(null, baseNow, "zh-CN", "UTC"), "");
    assert.equal(formatExactResetTime(sameDay, baseNow, "zh-CN", "UTC"), "今日 22:25");
    assert.equal(formatExactResetTime(sameDay, baseNow, "en", "UTC"), "Today 22:25");
    assert.equal(formatExactResetTime(tomorrow, baseNow, "zh-CN", "UTC"), "次日 02:35");
    assert.equal(formatExactResetTime(tomorrow, baseNow, "en", "UTC"), "Tomorrow 02:35");
    assert.equal(formatExactResetTime(later, baseNow, "zh-CN", "UTC"), "12月13日 12:00");
    assert.equal(formatExactResetTime(later, baseNow, "en", "UTC"), "Dec 13 12:00");

    const untouchedZh = formatDualResetTime(null, baseNow, "zh-CN", "UTC");
    assert.deepEqual(untouchedZh, {
      countdown: "满额未使用",
      exact: "",
      combined: "满额未使用",
      elapsed: false,
      untouched: true,
    });
    assert.equal(formatDualResetTime(null, baseNow, "en", "UTC").combined, "Untouched (full)");

    const dueZh = formatDualResetTime(past, baseNow, "zh-CN", "UTC");
    assert.equal(dueZh.elapsed, true);
    assert.equal(dueZh.untouched, false);
    assert.equal(dueZh.countdown, "已到重置点");
    assert.equal(formatDualResetTime(past, baseNow, "en", "UTC").countdown, "Reset due");

    assert.equal(
      formatDualResetTime(sameDay, baseNow, "zh-CN", "UTC").combined,
      "35分钟后重置（今日 22:25）",
    );
    assert.equal(
      formatDualResetTime(tomorrow, baseNow, "zh-CN", "UTC").combined,
      "4小时 45分后重置（次日 02:35）",
    );
    assert.equal(
      formatDualResetTime(tomorrow, baseNow, "en", "UTC").combined,
      "Resets in 4h 45m (Tomorrow 02:35)",
    );
    assert.equal(
      formatDualResetTime(later, baseNow, "zh-CN", "UTC").combined,
      "3天 14小时后重置（12月13日 12:00）",
    );
    assert.equal(
      formatDualResetTime(later, baseNow, "en", "UTC").combined,
      "Resets in 3d 14h (Dec 13 12:00)",
    );
  });

  it("prices gemini-4-* and gpt-5* entries with expected bucketGroup", () => {
    const cases: Array<{ model: string; expectedPattern: string; expectedGroup: "gemini" | "3p" }> = [
      { model: "gemini-4-neon", expectedPattern: "gemini-4-neon", expectedGroup: "gemini" },
      { model: "gemini-4-neon-high", expectedPattern: "gemini-4-neon", expectedGroup: "gemini" },
      { model: "gemini-4-pro", expectedPattern: "gemini-4-pro", expectedGroup: "gemini" },
      { model: "gemini-4-flash", expectedPattern: "gemini-4-flash", expectedGroup: "gemini" },
      { model: "gpt-5", expectedPattern: "gpt-5", expectedGroup: "3p" },
      { model: "gpt-5-mini", expectedPattern: "gpt-5-mini", expectedGroup: "3p" },
      { model: "gpt-5-mini-20260601", expectedPattern: "gpt-5-mini", expectedGroup: "3p" },
    ];
    for (const c of cases) {
      const res = priceTokenUsage({
        model: c.model,
        usage: { inputTokens: 1_000_000, outputTokens: 100_000 },
      });
      assert.equal(res.pricingStatus, "priced", `Expected ${c.model} to be priced`);
      assert.equal(res.matchedPattern, c.expectedPattern);
      assert.equal(res.bucketGroup, c.expectedGroup);
      assert.ok(res.costMicroUsd > 0);
    }
  });

  it("manages strictly local account-profiles.json with Flow stripping, alias preservation, 16-profile cap, and active delete guard", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-profiles-"));
    const profilesPath = path.join(tmpDir, "account-profiles.json");
    const nowMs = 1_765_272_000_000;

    try {
      const key1 = deriveLocalProfileKey("  Alice@Example.COM ");
      const key2 = deriveLocalProfileKey("alice@example.com");
      assert.equal(key1, key2);
      assert.match(key1, /^[0-9a-f]{16}$/);

      assert.deepEqual(readLocalAccountProfiles(profilesPath), {
        version: 1,
        activeProfileKey: null,
        updatedAtMs: 0,
        profiles: [],
      });

      const s1 = upsertLocalAccountProfile(
        profilesPath,
        {
          email: "Alice@Example.com",
          displayName: "Alice",
          planTier: "Pro",
          alias: "Main Family",
          isFamilyAccount: true,
          mode: "authorized_family",
          buckets: [
            { bucketId: "3p-5h", window: "5h", remainingPpm: 620_000, resetAtMs: nowMs + 60_000 },
            { bucketId: "flow-monthly", window: "other", remainingPpm: 900_000, resetAtMs: null },
          ],
        },
        nowMs,
      );
      assert.equal(s1.activeProfileKey, key1);
      assert.equal(s1.profiles[0]?.buckets.length, 1);
      assert.equal(s1.profiles[0]?.buckets[0]?.bucketId, "3p-5h");

      // Re-upsert without alias preserves existing user alias
      const s2 = upsertLocalAccountProfile(
        profilesPath,
        {
          email: "alice@example.com",
          buckets: [
            { bucketId: "gemini-weekly", window: "7d", remainingPpm: 800_000, resetAtMs: nowMs - 1000 },
          ],
        },
        nowMs + 1_000,
      );
      assert.equal(s2.profiles[0]?.alias, "Main Family");
      assert.equal(s2.profiles[0]?.buckets[0]?.window, "weekly");

      // resolveEffectiveBucketSlot keeps the observed value when elapsed without mutating stored value
      assert.deepEqual(resolveEffectiveBucketSlot(s2.profiles[0]!.buckets[0]!, nowMs), {
        remainingPpm: 800_000,
        estimatedReset: true,
      });
      assert.deepEqual(resolveEffectiveBucketSlot(s1.profiles[0]!.buckets[0]!, nowMs), {
        remainingPpm: 620_000,
        estimatedReset: false,
      });

      // Alias trim & 32-char cap
      const longAlias = `   ${"A".repeat(45)}   `;
      const s3 = setLocalAccountAlias(profilesPath, key1, longAlias, nowMs + 2_000);
      assert.equal(s3.profiles[0]?.alias.length, 32);

      // Refuses removing active profile unless force: true
      assert.throws(() => removeLocalAccountProfile(profilesPath, key1));
      const sForced = removeLocalAccountProfile(profilesPath, key1, { force: true });
      assert.equal(sForced.profiles.length, 0);
      assert.equal(sForced.activeProfileKey, null);

      // Caps stored profiles at 16 most-recently synced
      let latestKey = "";
      for (let i = 0; i < 18; i++) {
        const email = `user${String(i).padStart(2, "0")}@example.org`;
        latestKey = deriveLocalProfileKey(email);
        upsertLocalAccountProfile(
          profilesPath,
          { email, buckets: [] },
          nowMs + i * 1_000,
        );
      }
      const capped = readLocalAccountProfiles(profilesPath);
      assert.equal(capped.profiles.length, 16);
      assert.equal(capped.activeProfileKey, latestKey);
      assert.equal(
        capped.profiles.some((p) => p.email === "user00@example.org"),
        false,
      );

      // Deleting inactive profile works without force
      const inactiveKey = deriveLocalProfileKey("user05@example.org");
      const afterRemove = removeLocalAccountProfile(profilesPath, inactiveKey);
      assert.equal(afterRemove.profiles.length, 15);
      assert.equal(afterRemove.activeProfileKey, latestKey);
    } finally {
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("emits byConversation covering up to 12 most recent conversation DBs without nested cycles", () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-telemetry-"));
    const convDir = path.join(tmpHome, ".gemini", "antigravity", "conversations");
    fs.mkdirSync(convDir, { recursive: true });
    const baseSec = 1_765_272_000;

    try {
      const ids: string[] = [];
      for (let i = 0; i < 14; i++) {
        const id = `11111111-2222-4333-8444-${String(i).padStart(12, "0")}`;
        ids.push(id);
        createTestConversationDb(
          path.join(convDir, `${id}.db`),
          i % 2 === 0 ? "gemini-4-neon" : "claude-sonnet-4-6",
          baseSec + i * 10,
        );
      }

      const snap = collectLocalSessionTelemetry({
        userHomeDir: tmpHome,
        nowMs: (baseSec + 200) * 1000,
      });
      assert.ok(snap);
      assert.equal(snap.localOnly, true);
      assert.equal(snap.conversationId, ids[13]);
      assert.ok(snap.byConversation);

      const keys = Object.keys(snap.byConversation);
      assert.equal(keys.length, 12);
      assert.equal(snap.byConversation[ids[13]!]?.actualModel, "claude-sonnet-4-6");
      assert.equal(snap.byConversation[ids[12]!]?.actualModel, "gemini-4-neon");
      assert.equal(snap.byConversation[ids[0]!], undefined);
      assert.equal(snap.byConversation[ids[1]!], undefined);
      assert.equal("byConversation" in (snap.byConversation[ids[13]!] as object), false);

      // Requesting an older preferred conversation promotes it to top-level while keeping cap at 12
      const targeted = collectLocalSessionTelemetry({
        conversationId: ids[0],
        userHomeDir: tmpHome,
        nowMs: (baseSec + 200) * 1000,
      });
      assert.ok(targeted);
      assert.equal(targeted.conversationId, ids[0]);
      assert.equal(Object.keys(targeted.byConversation ?? {}).length, 12);
      assert.ok(targeted.byConversation?.[ids[0]!]);
    } finally {
      safeRemoveRecursiveSync(tmpHome);
    }
  });

  it("defaults new local UI flags to true, keeps outbound schema strict, and formats guardrail bucket labels", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-ui-flags-"));
    const pluginDataDir = path.join(tmpRoot, "plugin_data");
    const deviceId = randomUUID();

    try {
      const cfg = LocalConfigSchema.parse({ schemaVersion: 2, deviceId });
      assert.equal(cfg.composerCoexistCompact, true);
      assert.equal(cfg.sidebarAccountSwitcherEnabled, true);

      const runtime = new FamilyControlRuntime({
        pluginDataDir,
        localAppDataDir: path.join(tmpRoot, "localappdata"),
        userHomeDir: path.join(tmpRoot, "home"),
        appDataDir: path.join(tmpRoot, "appdata"),
        vaultProvider: new InMemoryVaultProvider(),
        fetchImpl: async () => new Response("not found", { status: 404 }),
      });
      try {
        const updated = await runtime.updateLocalPolicy({
          composerCoexistCompact: false,
          sidebarAccountSwitcherEnabled: false,
        });
        assert.equal(updated.composerCoexistCompact, false);
        assert.equal(updated.sidebarAccountSwitcherEnabled, false);
      } finally {
        runtime.close();
      }

      // Wire schema stays strictly closed
      assert.throws(() =>
        SyncPulseRequestSchema.parse({
          schemaVersion: 2,
          composerCoexistCompact: true,
          familyId: "00000000-0000-4000-8000-000000000001",
          activeAccountBlindId: "a".repeat(64),
          knownPolicyRevision: 0,
          quotaSample: null,
          leaseAction: { op: "none" },
          eventsBatch: [],
        }),
      );

      const state = QuotaStateSnapshotSchema.parse({
        schemaVersion: 2,
        updatedAtMs: 1_765_272_000_000,
        lsVersion: "2.39.0",
        mode: "authorized_family",
        activeAccountBlindId: "a".repeat(64),
        confirmedAccountFingerprint: "a".repeat(64),
        pendingSwitch: false,
        zeroCreditBurnEnabled: true,
        swarmPreflightMinRemainingPpm: 200_000,
        softWarn80Ppm: 800_000,
        sprintWarn95Ppm: 950_000,
        hardBlock100Ppm: 1_000_000,
        runawayLoopHardCapPpm: 1_050_000,
        credits: null,
        buckets: [
          {
            bucketId: "3p-5h",
            displayName: "3p-5h",
            groupName: "3p",
            window: "5h",
            remainingFraction: 0.12,
            remainingPpm: 120_000,
            resetTimeIso: "2026-12-09T18:00:00.000Z",
            resetAtMs: 1_765_275_600_000,
            untouched: false,
            likelyReset: false,
          },
        ],
        myBucketBudgets: [],
        peerActiveLeases: [],
      });
      const warn = evaluateTurnGuardrail({
        state,
        invocationNum: 0,
        modelName: "claude-opus-4-6",
        nowMs: 1_765_272_000_000,
      });
      assert.ok(warn.userMessage?.includes("Claude / GPT 第三方模型 · 5小时限额"));
      assert.equal(warn.userMessage?.includes("3p-5h"), false);
    } finally {
      safeRemoveRecursiveSync(tmpRoot);
    }
  });
});
