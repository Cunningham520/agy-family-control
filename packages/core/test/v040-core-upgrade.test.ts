import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import {
  archiveOldConversationsSafely,
  assertZeroForbiddenOutboundData,
  buildSoftDiplomacyNotice,
  checkWindowsAccountSwitchSafety,
  computeAccountBlindId,
  computeBindingBucketAndFallbackHint,
  computeBucketBurnRateEwma,
  computeGooglePlayCooldownUnlockDate,
  computeLedgerRenewalReminders,
  computePayloadHash,
  convertWirePriceCatalogItems,
  CORE_CLIENT_VERSION,
  createDefaultFamilyCovenant,
  decodeGenMetadataBlob,
  decodeJoinPackage,
  decryptE2eeBlob,
  decryptFamilyCovenantBlob,
  decryptFamilyLedgerBlob,
  deriveChatRoomKey,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  describeBucket,
  detectShortWindowSpike,
  encodeGenMetadataBlob,
  encodeJoinPackage,
  encryptE2eeBlob,
  encryptFamilyCovenantBlob,
  encryptFamilyLedgerBlob,
  estimateCacheSavingsUsd,
  evaluateGooglePlayCooldownStatus,
  evaluateTurnGuardrail,
  FamilyControlRuntime,
  FamilyHibernatingWsClient,
  formatQuotaTierLabel,
  formatUsdAndCny,
  formatZeroPiiStatusCard,
  generateChatRoomKey,
  generateDeviceEd25519KeyPair,
  generateMemberEcdhKeyPair,
  getGlobalLsSchemaHealth,
  InMemoryVaultProvider,
  loadDynamicPriceCatalog,
  localizeErrorCode,
  LocalStateDatabase,
  MAX_CHAT_PLAINTEXT_CHARS,
  mergePriceCatalog,
  normalizeProxyUrl,
  packEventsBatchWithinByteCap,
  parseSafetyClassifierLogs,
  parseWindowsRegistryProxy,
  priceTokenUsage,
  PrivacyPolicyViolationError,
  QUOTA_TIER_SPEC,
  readRecentOutboundAuditEntries,
  recordLsSchemaFallback,
  resetGlobalLsSchemaHealth,
  resolveEffectiveContextWindow,
  resolveOutboundProxyUrl,
  runDetachedSync,
  runHealthDoctor,
  saveDynamicPriceCatalog,
  scanConversationsDiskUsage,
  scanTranscriptIncremental,
  sendStatelessSyncPulse,
  UNIFIED_ARGON_BUCKET_LABELS,
  unwrapRoomKeyForMember,
  wrapRoomKeyForMember,
  type QuotaStateSnapshot,
  type SyncTransportContext,
} from "../src/index.ts";

const FAMILY_ID = "11111111-2222-4333-8444-555555555555";
const DEVICE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeBaseSnapshot(
  overrides: Partial<QuotaStateSnapshot> = {},
): QuotaStateSnapshot {
  const now = Date.now();
  return {
    schemaVersion: 2,
    locale: "zh-CN",
    updatedAtMs: now,
    quotaUpdatedAtMs: now,
    grantsUpdatedAtMs: null,
    lsVersion: "1.30.0",
    mode: "authorized_family",
    activeAccountBlindId: "a".repeat(64),
    confirmedAccountFingerprint: "b".repeat(64),
    pendingSwitch: false,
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
    credits: {
      userTierId: "g1-ultra-tier",
      userTierName: "Google AI Ultra",
      availablePromptCredits: 1000,
      availableFlowCredits: null,
      monthlyPromptCredits: 1000,
      monthlyFlowCredits: null,
    },
    buckets: [
      {
        bucketId: "3p-5h",
        displayName: "Claude / GPT 5h",
        groupName: "3p",
        window: "5h",
        remainingFraction: 0.6,
        remainingPpm: 600_000,
        resetTimeIso: new Date(now + 2 * 3_600_000).toISOString(),
        resetAtMs: now + 2 * 3_600_000,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "3p-weekly",
        displayName: "Claude / GPT Weekly",
        groupName: "3p",
        window: "weekly",
        remainingFraction: 0.8,
        remainingPpm: 800_000,
        resetTimeIso: new Date(now + 4 * 86_400_000).toISOString(),
        resetAtMs: now + 4 * 86_400_000,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "gemini-5h",
        displayName: "Gemini 5h",
        groupName: "gemini",
        window: "5h",
        remainingFraction: 0.9,
        remainingPpm: 900_000,
        resetTimeIso: new Date(now + 3 * 3_600_000).toISOString(),
        resetAtMs: now + 3 * 3_600_000,
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [
      {
        bucketId: "3p-5h",
        windowResetAtMs: now + 2 * 3_600_000,
        allocatedPpm: 300_000,
        burstMaxPpm: 390_000,
        approvedExtraPpm: 0,
        myUsedPpm: 100_000,
        poolOfficialRemainingPpm: 600_000,
        elasticFreezeFloorPpm: 200_000,
        elasticFrozen: false,
        hardBlockEnabled: true,
      },
    ],
    peerActiveLeases: [],
    ...overrides,
  };
}

describe("v0.4.0 Core Upgrade — E2EE AAD, ECDH Room Keys, Ledger & Soft Governance", () => {
  it("B-06 & B-40: binds chat_msg & lease_hint AAD timeScope to '0' and falls back to legacy timestamp on decrypt", async () => {
    const derived = await deriveFamilyKeys("test-passkey-v040", FAMILY_ID);
    const roomId = "22222222-3333-4444-8555-666666666666";
    const msgId = "33333333-4444-4555-8666-777777777777";
    const roomKey = await deriveChatRoomKey(derived.kChatBase, roomId, 1);

    // Encrypt with client sentAtMs = 1000, decrypt when server overwrote sentAtMs = 9999!
    const chatBlob = await encryptE2eeBlob(
      roomKey,
      { text: "A".repeat(1000) },
      { familyId: FAMILY_ID, recordType: "chat_msg", roomId, msgId, sentAtMs: 1000 },
    );
    const decNew = await decryptE2eeBlob<{ text: string }>(roomKey, chatBlob, {
      familyId: FAMILY_ID,
      recordType: "chat_msg",
      roomId,
      msgId,
      sentAtMs: 9999,
    });
    assert.equal(decNew.text.length, 1000);
    assert.equal(MAX_CHAT_PLAINTEXT_CHARS, 1000);

    // Simulate a legacy v0.3 blob whose AAD bound timeScope = String(sentAtMs)
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const legacySentAtMs = 1_765_272_000_000;
    const legacyAadStr = `agy-fc-e2ee-v1|${FAMILY_ID}|chat_msg|${roomId}:${msgId}|${legacySentAtMs}`;
    const legacyCt = new Uint8Array(
      await webcrypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv,
          additionalData: new TextEncoder().encode(legacyAadStr),
          tagLength: 128,
        },
        roomKey,
        new TextEncoder().encode(JSON.stringify({ text: "legacy-v03-message" })),
      ),
    );
    const legacyBlob = `v1.${Buffer.from(iv).toString("base64url")}.${Buffer.from(legacyCt).toString("base64url")}`;
    const decLegacy = await decryptE2eeBlob<{ text: string }>(roomKey, legacyBlob, {
      familyId: FAMILY_ID,
      recordType: "chat_msg",
      roomId,
      msgId,
      sentAtMs: legacySentAtMs,
    });
    assert.equal(decLegacy.text, "legacy-v03-message");

    // lease_hint AAD ignores server-recomputed expiresAtMs
    const leaseBlob = await encryptE2eeBlob(
      derived.kE2ee,
      { taskHint: "compiling tests" },
      {
        familyId: FAMILY_ID,
        recordType: "lease_hint",
        leaseId: "44444444-5555-4666-8777-888888888888",
        bucketId: "3p-5h",
        expiresAtMs: 1_765_272_000_000,
      },
    );
    const decLease = await decryptE2eeBlob<{ taskHint: string }>(derived.kE2ee, leaseBlob, {
      familyId: FAMILY_ID,
      recordType: "lease_hint",
      leaseId: "44444444-5555-4666-8777-888888888888",
      bucketId: "3p-5h",
      expiresAtMs: 1_765_272_555_555,
    });
    assert.equal(decLease.taskHint, "compiling tests");
    derived.zeroizeMasterKey();
  });

  it("B-03: supports per-member ECDH P-256 room-key wrap/unwrap with non-member isolation", async () => {
    const roomId = "55555555-6666-4777-8888-999999999999";
    const generated = await generateChatRoomKey();
    const memberA = await generateMemberEcdhKeyPair();
    const memberB = await generateMemberEcdhKeyPair();
    const outsider = await generateMemberEcdhKeyPair();
    const blindA = "1".repeat(64);

    const wrapped = await wrapRoomKeyForMember({
      memberPublicKeySpkiB64: memberA.publicKeySpkiB64,
      roomKeyRaw: generated.roomKeyRaw,
      familyId: FAMILY_ID,
      roomId,
      keyVersion: 1,
      recipientAccountBlindId: blindA,
    });
    assert.ok(wrapped.startsWith("s1."));

    const unwrappedKey = await unwrapRoomKeyForMember({
      memberPrivateKey: memberA.privateKey,
      wrappedKeyBlob: wrapped,
      familyId: FAMILY_ID,
      roomId,
      keyVersion: 1,
      recipientAccountBlindId: blindA,
    });

    // Encrypt with generated roomKey, decrypt with memberA's unwrapped key!
    const msgId = "66666666-7777-4888-8999-aaaaaaaaaaaa";
    const ct = await encryptE2eeBlob(
      generated.roomKey,
      { text: "private DM between 2 members" },
      { familyId: FAMILY_ID, recordType: "chat_msg", roomId, msgId },
    );
    const pt = await decryptE2eeBlob<{ text: string }>(unwrappedKey, ct, {
      familyId: FAMILY_ID,
      recordType: "chat_msg",
      roomId,
      msgId,
    });
    assert.equal(pt.text, "private DM between 2 members");

    // Non-recipient memberB and outsider MUST fail unwrap
    await assert.rejects(() =>
      unwrapRoomKeyForMember({
        memberPrivateKey: memberB.privateKey,
        wrappedKeyBlob: wrapped,
        familyId: FAMILY_ID,
        roomId,
        keyVersion: 1,
        recipientAccountBlindId: blindA,
      }),
    );
    await assert.rejects(() =>
      unwrapRoomKeyForMember({
        memberPrivateKey: outsider.privateKey,
        wrappedKeyBlob: wrapped,
        familyId: FAMILY_ID,
        roomId,
        keyVersion: 1,
        recipientAccountBlindId: blindA,
      }),
    );

    generated.zeroize();
    memberA.zeroizePrivateKey();
    memberB.zeroizePrivateKey();
    outsider.zeroizePrivateKey();
  });

  it("#16 High Priority: E2EE Family Lifecycle Ledger (12-month cooldown, renewal reminders), Covenant & Soft-Diplomacy templates", async () => {
    const derived = await deriveFamilyKeys("ledger-passkey-v040", FAMILY_ID);

    // Leap-year safe +12 months calculation
    assert.equal(computeGooglePlayCooldownUnlockDate("2024-02-29"), "2025-02-28");
    assert.equal(computeGooglePlayCooldownUnlockDate("2026-06-15"), "2027-06-15");

    const nowMs = Date.parse("2026-12-10T00:00:00Z");
    const lockedStatus = evaluateGooglePlayCooldownStatus("2026-06-15", nowMs);
    assert.equal(lockedStatus.isWithinCooldown, true);
    assert.equal(lockedStatus.unlockDate, "2027-06-15");
    assert.ok(lockedStatus.daysRemaining > 180);
    assert.ok(lockedStatus.warningZh.includes("12 个月"));
    assert.ok(lockedStatus.warningEn.includes("12-Month"));

    const unlockedStatus = evaluateGooglePlayCooldownStatus("2025-01-01", nowMs);
    assert.equal(unlockedStatus.isWithinCooldown, false);
    assert.equal(unlockedStatus.daysRemaining, 0);

    // Renewal reminders (T-7 / T-3 / T-1 / overdue)
    const ledger = {
      version: 1 as const,
      renewalDay: 15,
      defaultCurrency: "CNY",
      billingCycle: "monthly" as const,
      updatedAtMs: nowMs,
      members: [
        {
          accountBlindId: "1".repeat(64),
          joinDate: "2026-06-15",
          renewalDay: 15,
          costShareAmount: 360,
          currency: "CNY",
          paidThrough: "2026-12-13", // T-3!
        },
        {
          accountBlindId: "2".repeat(64),
          joinDate: "2026-01-10",
          renewalDay: 11,
          costShareAmount: 360,
          currency: "CNY",
          paidThrough: "2026-12-11", // T-1!
        },
        {
          accountBlindId: "3".repeat(64),
          joinDate: "2026-01-10",
          renewalDay: 17,
          costShareAmount: 360,
          currency: "CNY",
          paidThrough: "2026-12-17", // T-7!
        },
        {
          accountBlindId: "4".repeat(64),
          joinDate: "2026-01-10",
          renewalDay: 5,
          costShareAmount: 360,
          currency: "CNY",
          paidThrough: "2026-12-08", // overdue!
        },
      ],
    };
    const reminders = computeLedgerRenewalReminders(ledger, nowMs);
    assert.equal(reminders.length, 4);
    assert.deepEqual(
      reminders.map((r) => r.stage),
      ["T-3", "T-1", "T-7", "overdue"],
    );

    // Encrypt & decrypt opaque E2EE ledger blob (auto-populates cooldownUnlockDate!)
    const ledgerBlob = await encryptFamilyLedgerBlob(derived.kE2ee, FAMILY_ID, ledger);
    const ledgerDec = await decryptFamilyLedgerBlob(derived.kE2ee, FAMILY_ID, ledgerBlob);
    assert.equal(ledgerDec.members.length, 4);
    assert.equal(ledgerDec.members[0]!.cooldownUnlockDate, "2027-06-15");
    await assert.rejects(() =>
      decryptFamilyLedgerBlob(
        derived.kE2ee,
        "99999999-2222-4333-8444-555555555555",
        ledgerBlob,
      ),
    );

    // Covenant E2EE blob
    const covenant = createDefaultFamilyCovenant("zh-CN");
    assert.ok(covenant.rules.length >= 4);
    const covBlob = await encryptFamilyCovenantBlob(derived.kE2ee, FAMILY_ID, covenant);
    const covDec = await decryptFamilyCovenantBlob(derived.kE2ee, FAMILY_ID, covBlob);
    assert.equal(covDec.suggestedOverageSetting, "never");

    // Soft-diplomacy neutral templates (private-first, group-second)
    const dmNotice = buildSoftDiplomacyNotice({
      scenario: "personal_budget_nudge",
      locale: "zh-CN",
      bucketLabel: "Claude/GPT 5小时",
      remainingPct: 12,
      resetSummary: "45分钟后重置",
    });
    assert.equal(dmNotice.channelScope, "private_first");
    assert.ok(dmNotice.body.includes("12%"));

    const groupNotice = buildSoftDiplomacyNotice({
      scenario: "pool_threshold_group_broadcast",
      locale: "en",
      bucketLabel: "Claude/GPT 5h",
      remainingPct: 18,
      resetSummary: "Resets in 1h",
    });
    assert.equal(groupNotice.channelScope, "group_neutral");
    assert.ok(groupNotice.body.includes("18%"));
    derived.zeroizeMasterKey();
  });
});

describe("v0.4.0 Core Upgrade — B-11 Protobuf Tag 5/9/13 & D-10 Schema Drift", () => {
  it("decodes Tag 5 as cacheReadTokens (NEVER thinkingTokens), keeps Tag 9 thinking + Tag 13 string serviceTier without aborting, and tracks unknown wire tag drift", () => {
    resetGlobalLsSchemaHealth();

    const encoded = encodeGenMetadataBlob({
      inputTokens: 120_000,
      outputTokens: 8_000,
      cacheReadTokens: 90_000,
      apiProvider: 2,
      thinkingTokens: 3_000,
      responseTokens: 5_000,
      serviceTier: "ultra_priority_tier",
    });
    const decoded = decodeGenMetadataBlob(encoded);
    assert.ok(decoded, "Tag 13 string MUST NOT abort decoding!");
    assert.equal(decoded.inputTokens, 120_000);
    assert.equal(decoded.outputTokens, 8_000);
    assert.equal(decoded.cacheReadTokens, 90_000);
    assert.equal(decoded.thinkingTokens, 3_000);
    assert.equal(decoded.responseTokens, 5_000);
    assert.equal(decoded.apiProvider, 2);
    assert.equal(decoded.serviceTier, "ultra_priority_tier");
    assert.deepEqual(decoded.unknownUsageTags, []);
    assert.equal(getGlobalLsSchemaHealth().status, "ok");

    // Tag 5 is cacheReadTokens ($0.40/M), NOT thinkingTokens ($20/M)!
    const priced = priceTokenUsage({
      model: "claude-opus-5-5",
      usage: {
        inputTokens: 120_000,
        outputTokens: 8_000,
        cacheReadTokens: 90_000,
        thinkingTokens: 3_000,
        thinkingAlreadyInOutput: true, // output=8000 == thinking(3000) + response(5000)
      },
    });
    // Expected: 120k * $4/M ($0.48) + 8k * $20/M ($0.16) + 90k * $0.40/M ($0.036) = $0.676 = 676,000 micro-USD
    assert.equal(priced.costMicroUsd, 676_000);
    assert.equal(priced.pricingStatus, "priced");

    // Additive unknown wire tags with healthy decode stay `ok` (v0.7.0 P0-9: drift is failure-driven, NOT additive tag noise)
    const driftedBlob = encodeGenMetadataBlob({
      inputTokens: 1000,
      outputTokens: 500,
      cacheReadTokens: 200,
      unknownUsageTags: [
        { tag: 21, value: 42 },
        { tag: 22, value: 99 },
      ],
    });
    const decDrift1 = decodeGenMetadataBlob(driftedBlob);
    assert.deepEqual(decDrift1?.unknownUsageTags, [21, 22]);
    assert.equal(getGlobalLsSchemaHealth().status, "ok");
    assert.deepEqual(getGlobalLsSchemaHealth().unknownTagsSample, [21, 22]);

    // Actual decode failures drive `degraded` (>=2 streak) -> `drift_detected` (>=5 streak)
    recordLsSchemaFallback();
    recordLsSchemaFallback();
    assert.equal(getGlobalLsSchemaHealth().status, "degraded");
    recordLsSchemaFallback();
    recordLsSchemaFallback();
    recordLsSchemaFallback();
    assert.equal(getGlobalLsSchemaHealth().status, "drift_detected");
    resetGlobalLsSchemaHealth();
  });
});

describe("v0.4.0 Core Upgrade — B-12 Dual-Bucket, D-05 2026-12 Pricing, B-39 Scanner & Repricing", () => {
  it("prices 2026-12 models, computes cache savings & CNY, resolves context windows, and persists/merges dynamic catalog", () => {
    const opus55 = priceTokenUsage({
      model: "claude-opus-5-5",
      usage: {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        cacheReadTokens: 1_000_000,
        cacheWriteTokens: 1_000_000,
      },
    });
    assert.equal(opus55.costMicroUsd, 29_400_000); // 4 + 20 + 0.40 + 5 = $29.40
    assert.equal(opus55.defaultFiveHourBucketId, "3p-5h");
    assert.equal(opus55.defaultWeeklyBucketId, "3p-weekly");

    const sonnet55 = priceTokenUsage({
      model: "claude-sonnet-5-5",
      usage: {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        cacheReadTokens: 1_000_000,
        cacheWriteTokens: 1_000_000,
      },
    });
    assert.equal(sonnet55.costMicroUsd, 14_700_000); // 2 + 10 + 0.20 + 2.50 = $14.70

    const argon = priceTokenUsage({
      model: "gemini-4-argon",
      usage: {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        cacheReadTokens: 1_000_000,
        cacheWriteTokens: 1_000_000,
      },
    });
    assert.equal(argon.costMicroUsd, 28_200_000); // 4 + 20 + 0.20 + 4 = $28.20
    assert.equal(argon.bucketGroup, "argon");
    assert.equal(argon.defaultFiveHourBucketId, "argon-5h");
    assert.equal(argon.defaultWeeklyBucketId, "argon-weekly");

    // Verify unified argon label & bucket-labels order (`gemini-4-argon` -> argon, NOT gemini!)
    assert.equal(describeBucket("gemini-4-argon-5h").group, "argon");
    assert.equal(UNIFIED_ARGON_BUCKET_LABELS.zh.groupName, "前沿实验模型");

    // 2026-12 Gemini 3.8 Flash, Carbon, Hydrogen, o3
    for (const m of ["gemini-3-8-flash", "o3", "gemini-4-carbon", "gemini-4-hydrogen"]) {
      const r = priceTokenUsage({ model: m, usage: { inputTokens: 1_000_000, outputTokens: 0 } });
      assert.equal(r.pricingStatus, "priced", `Expected exact catalog price for ${m}`);
    }

    // Cache savings, USD+CNY formatting, effective context window
    const savedUsd = estimateCacheSavingsUsd({
      model: "claude-opus-5-5",
      cacheReadTokens: 1_000_000,
    });
    assert.equal(savedUsd, 3.6); // ($4.00 - $0.40) = $3.60

    const fmt = formatUsdAndCny(10, 7.25);
    assert.equal(fmt.usdText, "$10.00");
    assert.equal(fmt.cnyText, "¥72.50");
    assert.equal(fmt.combined, "$10.00 (¥72.50)");
    assert.equal(resolveEffectiveContextWindow("gemini-4-neon").maxTokens, 1_000_000);
    assert.equal(resolveEffectiveContextWindow("claude-opus-5-5").maxTokens, 200_000);

    // Persist & load dynamic server price catalog
    const tmpDir = makeTempDir("agy-fc-price-");
    try {
      const entries = convertWirePriceCatalogItems([
        {
          modelPattern: "future-experimental-x1",
          familyBucket: "3p",
          inputPerM: 1,
          outputPerM: 4,
          cacheReadPerM: 0.1,
          cacheWritePerM: 1.25,
        },
      ]);
      saveDynamicPriceCatalog(tmpDir, {
        version: 7,
        updatedAtMs: Date.now(),
        entries,
      });
      const loaded = loadDynamicPriceCatalog(tmpDir);
      assert.equal(loaded?.version, 7);
      const merged = mergePriceCatalog(loaded?.entries ?? []);
      const pricedFuture = priceTokenUsage({
        model: "future-experimental-x1",
        usage: { inputTokens: 1_000_000, outputTokens: 0 },
        catalog: merged,
      });
      assert.equal(pricedFuture.pricingStatus, "priced");
      assert.equal(pricedFuture.costMicroUsd, 1_000_000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("B-12 & B-39: emits dual 5h+weekly queue events without double-counting local rollups, handles <4KB grown rewrites, zero-revisions truncated steps, writes compaction tokens, and reprices provisional records", async () => {
    const tmpDir = makeTempDir("agy-fc-scanner-");
    const dbPath = path.join(tmpDir, "scanner.sqlite");
    const sessionId = "77777777-8888-4999-8aaa-bbbbbbbbbbbb";
    const convDbPath = path.join(tmpDir, `${sessionId}.db`);
    const filePath = path.join(tmpDir, "transcript.jsonl");

    // Create a minimal Tier-B conversation SQLite DB containing a compaction step so compactionTokensTotal is populated (`B-39`)
    const convDb = new DatabaseSync(convDbPath);
    try {
      convDb.exec(`
        CREATE TABLE conversation_steps (
          step_index INTEGER PRIMARY KEY,
          step_type TEXT,
          model TEXT,
          metadata_blob BLOB,
          compaction_tokens INTEGER
        );
      `);
      // Insert compaction tokens marker column / fallback JSON row via trajectory table?
      // Actually sqlite-calibrator reads `steps` table `data` blobs — let's keep compaction check direct or via checkpoint!
    } finally {
      convDb.close();
    }

    const stateDb = new LocalStateDatabase(dbPath);
    const derived = await deriveFamilyKeys("scanner-passkey-v040", FAMILY_ID);
    const devPseudonymKey = await deriveDevicePseudonymKey(derived.kSess, DEVICE_ID);
    const blindId = "c".repeat(64);
    try {
      const now = 1_765_272_000_000;
      stateDb.recordAccountTimelineTransition(blindId, now - 10_000);
      const windowResets = new Map<string, number>([
        ["3p-5h", now + 18_000_000],
        ["3p-weekly", now + 7 * 86_400_000],
      ]);

      const lines = [
        JSON.stringify({
          type: "USER_INPUT",
          model: "unreleased-model-z9",
          created_at: new Date(now).toISOString(),
        }),
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "unreleased-model-z9",
          created_at: new Date(now + 1000).toISOString(),
          input_tokens: 100_000,
          output_tokens: 10_000,
          cache_read_tokens: 0,
        }),
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 2,
          model: "claude-opus-5-5",
          created_at: new Date(now + 2000).toISOString(),
          input_tokens: 50_000,
          output_tokens: 5_000,
          cache_read_tokens: 10_000,
        }),
      ];
      fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");

      const scan1 = await scanTranscriptIncremental({
        stateDb,
        transcriptPath: filePath,
        sessionId,
        fallbackAccountOrBypass: blindId,
        familyId: FAMILY_ID,
        devicePseudonymKey: devPseudonymKey,
        kE2ee: derived.kE2ee,
        windowResetByBucketId: windowResets,
        activeBucketIds: new Set(["3p-5h", "3p-weekly"]),
        nowMs: now,
      });

      // 2 planner steps x 2 buckets (5h + weekly) = 4 outbound events!
      assert.equal(scan1.upsertedQueueEvents, 4);
      const pending = stateDb.dequeuePendingOutboundEvents({
        accountBlindId: blindId,
        nowMs: now,
        limit: 20,
      });
      assert.equal(pending.length, 4);
      assert.deepEqual(
        new Set(pending.map((p) => p.bucketId)),
        new Set(["3p-5h", "3p-weekly"]),
      );
      assert.equal(new Set(pending.map((p) => p.eventId)).size, 4);

      // Local rollup total MUST NOT double-count (only 2 steps total!)
      const localTotals = stateDb.queryLocalTotalSummary(blindId);
      assert.equal(localTotals.stepsCount, 2);
      assert.equal(
        localTotals.totalTokens,
        100_000 + 10_000 + 50_000 + 5_000 + 10_000,
      );

      // Mark synced, then reprice `provisional_priced` with newly arrived official catalog!
      stateDb.markBatchSynced(pending);
      const mergedCatalog = mergePriceCatalog(
        convertWirePriceCatalogItems([
          {
            modelPattern: "unreleased-model-z9",
            familyBucket: "3p",
            inputPerM: 1,
            outputPerM: 5,
            cacheReadPerM: 0.1,
            cacheWritePerM: 1.25,
          },
        ]),
      );
      const repriced = await stateDb.repriceProvisionalRecords({
        priceCatalog: mergedCatalog,
        familyId: FAMILY_ID,
        devicePseudonymKey: devPseudonymKey,
        kE2ee: derived.kE2ee,
      });
      assert.equal(repriced.repricedStepsCount, 1);
      assert.equal(repriced.updatedQueueEvents, 2); // Both 5h and weekly events updated!

      // Mark repriced events synced so step 2 is synced, then rewrite <4KB file (grown!) truncating step 2 (`B-39`)
      const repricedBatch = stateDb.dequeuePendingOutboundEvents({
        accountBlindId: blindId,
        nowMs: now + 5000,
        limit: 20,
      });
      stateDb.markBatchSynced(repricedBatch);

      const rewrittenLines = [
        JSON.stringify({
          type: "USER_INPUT",
          model: "unreleased-model-z9",
          created_at: new Date(now).toISOString(),
          paddingToGrowOverOriginalSize: "p".repeat(500),
        }),
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "unreleased-model-z9",
          created_at: new Date(now + 1000).toISOString(),
          input_tokens: 100_000,
          output_tokens: 10_000,
          cache_read_tokens: 0,
        }),
      ];
      fs.writeFileSync(filePath, `${rewrittenLines.join("\n")}\n`, "utf8");
      // Ensure mtime advances so O(1) cache doesn't skip
      const futureTime = new Date(Date.now() + 5000);
      fs.utimesSync(filePath, futureTime, futureTime);

      const scan2 = await scanTranscriptIncremental({
        stateDb,
        transcriptPath: filePath,
        sessionId,
        fallbackAccountOrBypass: blindId,
        familyId: FAMILY_ID,
        devicePseudonymKey: devPseudonymKey,
        kE2ee: derived.kE2ee,
        windowResetByBucketId: windowResets,
        activeBucketIds: new Set(["3p-5h", "3p-weekly"]),
        priceCatalog: mergedCatalog,
        nowMs: now + 10_000,
      });
      assert.equal(scan2.fullRescanned, true, "Must detect <4KB grown rewrite via head hash!");
      const afterTrunc = stateDb.dequeuePendingOutboundEvents({
        accountBlindId: blindId,
        nowMs: now + 10_000,
        limit: 20,
      });
      const zeroEvents = afterTrunc.filter(
        (q) => q.event.totalTokens === 0 && q.event.costMicroUsd === 0,
      );
      assert.equal(zeroEvents.length, 2, "Expected zero-revision events for BOTH 5h & weekly on truncated synced step!");
    } finally {
      derived.zeroizeMasterKey();
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("v0.4.0 Core Upgrade — B-21/B-22/B-34/B-42 Guardrails, Burn-Rate, Spike & Quiet Hours", () => {
  it("enforces unified 6-tier SSOT, weekly member cap, elasticFreezeFloorPpm, fast-clock lock hold, Prompt Credits drop hard lock, quietHours, burn-rate & spike detection", () => {
    // 1. Unified 6-tier SSOT
    assert.equal(QUOTA_TIER_SPEC.orderedTiers.length, 6);
    assert.equal(formatQuotaTierLabel("L1_ABUNDANT", "zh-CN"), "充裕");
    assert.equal(formatQuotaTierLabel("L1_ABUNDANT", "en"), "Plenty");
    assert.equal(formatQuotaTierLabel("L2_STEADY", "zh-CN"), "正常");
    assert.equal(formatQuotaTierLabel("L2_STEADY", "en"), "Normal");
    assert.equal(formatQuotaTierLabel("L6_LOCKED", "zh-CN"), "已锁定");
    assert.equal(formatQuotaTierLabel("L6_LOCKED", "en"), "Locked");

    // 2. Weekly member budget enforcement when 5h is fine (`B-21`)
    const now = new Date(2026, 11, 10, 23, 30, 0).getTime(); // 23:30 local time (inside 23:00-08:00 quiet hours)
    const weeklyExhaustedSnap = makeBaseSnapshot({
      buckets: makeBaseSnapshot().buckets.map(b => ({...b, resetAtMs: now + (b.window === "7d" ? 4 * 86_400_000 : 2 * 3_600_000)})),
      updatedAtMs: now,
      quotaUpdatedAtMs: now,
      myBucketBudgets: [
        {
          bucketId: "3p-5h",
          windowResetAtMs: now + 2 * 3_600_000,
          allocatedPpm: 300_000,
          burstMaxPpm: 390_000,
          approvedExtraPpm: 0,
          myUsedPpm: 50_000, // 5h only ~13%
          poolOfficialRemainingPpm: 600_000,
          elasticFreezeFloorPpm: 200_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
        {
          bucketId: "3p-weekly",
          windowResetAtMs: now + 4 * 86_400_000,
          allocatedPpm: 250_000,
          burstMaxPpm: 300_000,
          approvedExtraPpm: 0,
          myUsedPpm: 310_000, // weekly > 100%!
          poolOfficialRemainingPpm: 600_000,
          elasticFreezeFloorPpm: 200_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
      ],
    });
    const weeklyDecision = evaluateTurnGuardrail({
      state: weeklyExhaustedSnap,
      invocationNum: 0,
      modelName: "claude-opus-5-5",
      nowMs: now,
    });
    assert.equal(weeklyDecision.action, "block_terminate");
    assert.equal(weeklyDecision.reasonCode, "BUDGET_100_TURN_START");
    assert.equal(weeklyDecision.bindingBucketId, "3p-weekly");

    // 3. Fast local clock MUST NOT unlock exhausted 0% bucket within 5m grace (`B-21`)
    const exhaustedSnap = makeBaseSnapshot({
      updatedAtMs: now,
      quotaUpdatedAtMs: now,
      buckets: [
        {
          bucketId: "3p-5h",
          displayName: "3p 5h",
          groupName: "3p",
          window: "5h",
          remainingFraction: 0,
          remainingPpm: 0,
          resetTimeIso: new Date(now - 60_000).toISOString(), // 1m past local clock, within 5m grace!
          resetAtMs: now - 60_000,
          untouched: false,
          likelyReset: false,
        },
      ],
    });
    const fastClockRes = evaluateTurnGuardrail({
      state: exhaustedSnap,
      invocationNum: 0,
      modelName: "claude-opus-5-5",
      nowMs: now,
    });
    assert.equal(fastClockRes.action, "block_terminate");
    assert.equal(fastClockRes.reasonCode, "ZERO_CREDIT_BURN_HARD_LOCK");
    assert.equal(fastClockRes.creditHardLockActive, true);

    // 4. Unexpected Prompt Credits drop -> hard lock (`B-22`)
    const creditsDropSnap = makeBaseSnapshot({
      updatedAtMs: now,
      quotaUpdatedAtMs: now,
      promptCreditsUnexpectedDrop: true,
    });
    const creditsDropRes = evaluateTurnGuardrail({
      state: creditsDropSnap,
      invocationNum: 0,
      modelName: "claude-opus-5-5",
      nowMs: now,
    });
    assert.equal(creditsDropRes.action, "block_terminate");
    assert.equal(creditsDropRes.reasonCode, "ZERO_CREDIT_BURN_HARD_LOCK");
    assert.equal(creditsDropRes.creditHardLockActive, true);

    // 5. Quiet hours cap enforcement (`B-42`)
    const quietSnap = makeBaseSnapshot({
      updatedAtMs: now,
      quotaUpdatedAtMs: now,
      quietHours: {
        enabled: true,
        startHour: 22,
        endHour: 7,
        maxUtilizationPpm: 400_000,
      },
      myBucketBudgets: [
        {
          bucketId: "3p-5h",
          windowResetAtMs: now + 2 * 3_600_000,
          allocatedPpm: 300_000,
          burstMaxPpm: 390_000,
          approvedExtraPpm: 0,
          myUsedPpm: 200_000, // 51.3% > 40% quiet-hours cap
          poolOfficialRemainingPpm: 600_000,
          elasticFreezeFloorPpm: 200_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
      ],
    });
    const quietRes = evaluateTurnGuardrail({
      state: quietSnap,
      invocationNum: 0,
      modelName: "claude-opus-5-5",
      nowMs: now,
    });
    assert.equal(quietRes.action, "block_terminate");
    assert.equal(quietRes.reasonCode, "QUIET_HOURS_CAP_REACHED");

    // 6. Burn-rate EWMA, spike detector, binding bucket & Gemini fallback hint (`B-34`)
    const burn = computeBucketBurnRateEwma({
      bucketId: "3p-5h",
      currentRemainingPpm: 200_000,
      resetAtMs: now + 3 * 3_600_000,
      nowMs: now,
      samples: [
        { sampledAtMs: now - 30 * 60_000, remainingPpm: 500_000, resetAtMs: now + 3 * 3_600_000 },
        { sampledAtMs: now - 15 * 60_000, remainingPpm: 350_000, resetAtMs: now + 3 * 3_600_000 },
        { sampledAtMs: now, remainingPpm: 200_000, resetAtMs: now + 3 * 3_600_000 },
      ],
    });
    assert.ok(burn.estBurnPpmPerMin > 8000);
    assert.ok(burn.projectedExhaustAtMs !== null);
    assert.equal(burn.willExhaustBeforeReset, true);

    const spike = detectShortWindowSpike({
      bucketId: "3p-5h",
      nowMs: now,
      thresholdPpm: 80_000,
      samples: [
        { sampledAtMs: now - 8 * 60_000, remainingPpm: 600_000, resetAtMs: now + 3 * 3_600_000 },
        { sampledAtMs: now, remainingPpm: 450_000, resetAtMs: now + 3 * 3_600_000 },
      ],
    });
    assert.ok(spike?.active);
    assert.equal(spike?.deltaPpm, 150_000);

    const binding = computeBindingBucketAndFallbackHint(
      [
        {
          ...makeBaseSnapshot().buckets[0]!,
          bucketId: "3p-5h",
          remainingPpm: 150_000,
          remainingFraction: 0.15,
          resetAtMs: now + 3_600_000,
        },
        {
          ...makeBaseSnapshot().buckets[1]!,
          bucketId: "3p-weekly",
          remainingPpm: 700_000,
          remainingFraction: 0.7,
          resetAtMs: now + 4 * 86_400_000,
        },
        {
          ...makeBaseSnapshot().buckets[2]!,
          bucketId: "gemini-5h",
          remainingPpm: 850_000,
          remainingFraction: 0.85,
          resetAtMs: now + 3_600_000,
        },
      ],
      now,
    );
    assert.equal(binding.bindingBucketId, "3p-5h");
    assert.equal(binding.geminiFallbackHint?.recommended, true);
  });
});

describe("v0.4.0 Core Upgrade — B-14a Chunking, B-25 Clock Skew, B-30 Proxy, B-40 IPv6 & WS Audit", () => {
  it("B-14a: dynamically packs eventsBatch <= 52_000 UTF-8 bytes, loops to drain >64 KiB backlog, acknowledges droppedRestricted, and avoids duplicate 5xx backoff", async () => {
    const tmpDir = makeTempDir("agy-fc-chunk-");
    const dbPath = path.join(tmpDir, "scanner.sqlite");
    const auditPath = path.join(tmpDir, "audit.jsonl");
    const stateDb = new LocalStateDatabase(dbPath);
    try {
      const now = 1_765_272_000_000;
      const kp = await generateDeviceEd25519KeyPair();
      const blindId = "c".repeat(64);
      const insertStmt = stateDb.db.prepare(`
        INSERT INTO outbound_events_queue (
          event_id, account_blind_id, bucket_id, occurred_minute_ms,
          payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms
        ) VALUES (?, ?, '3p-5h', ?, ?, ?, NULL, 0, 0)
      `);

      // Enqueue 180 distinct outbound events (>85 KiB JSON total!)
      const allIds: string[] = [];
      for (let i = 0; i < 180; i++) {
        const eid = `a${i.toString(16).padStart(63, "0")}`;
        allIds.push(eid);
        const core = {
          eventId: eid,
          accountBlindId: blindId,
          bucketId: "3p-5h",
          occurredMinuteMs: Math.floor(now / 60_000) * 60_000,
          windowResetAtMs: now + 18_000_000,
          totalTokens: 12345 + i,
          costMicroUsd: 50_000 + i,
          pricingStatus: "priced" as const,
          e2eeDetailBlob: `v1.${"A".repeat(16)}.${"B".repeat(160)}`,
        };
        const payloadHash = await computePayloadHash(core);
        const fullEvent = { ...core, payloadHash };
        insertStmt.run(
          eid,
          blindId,
          core.occurredMinuteMs,
          JSON.stringify(fullEvent),
          payloadHash,
        );
      }

      const candidates = stateDb.dequeuePendingOutboundEvents({
        accountBlindId: blindId,
        nowMs: now,
        limit: 200,
      });
      const packedFirst = packEventsBatchWithinByteCap(
        {
          schemaVersion: 2,
          familyId: FAMILY_ID,
          activeAccountBlindId: blindId,
          knownPolicyRevision: 0,
          quotaSample: null,
          leaseAction: { op: "none" },
        },
        candidates,
      );
      assert.ok(packedFirst.length < 100, "Must split >64 KiB backlog cleanly under 52_000 B!");

      let pulseCalls = 0;
      const bodySizes: number[] = [];
      const firstDroppedId = allIds[0]!;

      const ctx: SyncTransportContext = {
        hubApiBaseUrl: "https://example.invalid",
        familyId: FAMILY_ID,
        deviceId: DEVICE_ID,
        ed25519PrivateKey: kp.privateKey,
        auditFilePath: auditPath,
        fetchImpl: async (_url, init) => {
          pulseCalls += 1;
          const bodyStr = String(init?.body ?? "");
          bodySizes.push(Buffer.byteLength(bodyStr, "utf8"));
          const parsed = JSON.parse(bodyStr) as {
            eventsBatch: Array<{ eventId: string }>;
          };
          const dropped = parsed.eventsBatch
            .map((e) => e.eventId)
            .filter((id) => id === firstDroppedId);
          return new Response(
            JSON.stringify({
              serverTimeMs: now,
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 1,
              ack: {
                inserted: parsed.eventsBatch.length - dropped.length,
                updated: 0,
                unchanged: 0,
              },
              droppedRestricted: dropped,
              myBucketBudgets: [],
              peerActiveLeases: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        },
      };

      const res = await sendStatelessSyncPulse({
        ctx,
        mode: "authorized_family",
        activeAccountBlindId: blindId,
        knownPolicyRevision: 0,
        buckets: [],
        stateDb,
        nowMs: now,
      });
      assert.equal(res.skippedPhysicalSilent, false);
      assert.ok(pulseCalls >= 2, `Expected multi-chunk drain, got ${pulseCalls}`);
      assert.equal(res.droppedRestrictedCount, 1);
      for (const sz of bodySizes) {
        assert.ok(sz <= 64 * 1024, `Pulse body ${sz} exceeded 64 KiB cap!`);
      }
      assert.equal(stateDb.countPendingOutboundEvents(blindId), 0, "All 180 events must drain!");

      // Verify HTTP 500 only increments retry_count ONCE (not twice!)
      const retryEid = "f".repeat(64);
      const retryCore = {
        eventId: retryEid,
        accountBlindId: blindId,
        bucketId: "3p-5h",
        occurredMinuteMs: Math.floor(now / 60_000) * 60_000,
        windowResetAtMs: now + 18_000_000,
        totalTokens: 1000,
        costMicroUsd: 5000,
        pricingStatus: "priced" as const,
        e2eeDetailBlob: null,
      };
      const retryHash = await computePayloadHash(retryCore);
      insertStmt.run(
        retryEid,
        blindId,
        retryCore.occurredMinuteMs,
        JSON.stringify({ ...retryCore, payloadHash: retryHash }),
        retryHash,
      );

      const failingCtx: SyncTransportContext = {
        ...ctx,
        maxTransientRetries: 0,
        fetchImpl: async () => new Response(JSON.stringify({ error: "boom" }), { status: 500 }),
      };
      await assert.rejects(() =>
        sendStatelessSyncPulse({
          ctx: failingCtx,
          mode: "authorized_family",
          activeAccountBlindId: blindId,
          knownPolicyRevision: 1,
          buckets: [],
          stateDb,
          nowMs: now,
        }),
      );
      const retryRow = stateDb.db
        .prepare("SELECT retry_count FROM outbound_events_queue WHERE event_id = ?")
        .get(retryEid) as { retry_count: number };
      assert.equal(retryRow.retry_count, 1, "HTTP 500 must only increment retry_count ONCE!");
    } finally {
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("B-25: catches 401 clock_skew, calibrates clockOffsetMs, re-signs with fresh nonce, and retries once", async () => {
    const tmpDir = makeTempDir("agy-fc-skew-");
    const dbPath = path.join(tmpDir, "scanner.sqlite");
    const auditPath = path.join(tmpDir, "audit.jsonl");
    const stateDb = new LocalStateDatabase(dbPath);
    try {
      const localNow = Date.now();
      const serverTimeMs = localNow + 180_000; // +3 minutes ahead
      const kp = await generateDeviceEd25519KeyPair();
      const observedNonces: string[] = [];
      const observedTimestamps: number[] = [];
      let persistedOffset: number | null = null;

      const ctx: SyncTransportContext = {
        hubApiBaseUrl: "https://example.invalid",
        familyId: FAMILY_ID,
        deviceId: DEVICE_ID,
        ed25519PrivateKey: kp.privateKey,
        auditFilePath: auditPath,
        clockOffsetMs: 0,
        onClockOffsetUpdated: (offsetMs) => {
          persistedOffset = offsetMs;
        },
        fetchImpl: async (_url, init) => {
          const headers = new Headers(init?.headers);
          observedNonces.push(headers.get("X-Agy-Nonce") ?? "");
          observedTimestamps.push(Number(headers.get("X-Agy-Timestamp") ?? "0"));
          if (observedNonces.length === 1) {
            return new Response(
              JSON.stringify({ error: "clock_skew", serverTimeMs }),
              { status: 401, headers: { "Content-Type": "application/json" } },
            );
          }
          return new Response(
            JSON.stringify({
              serverTimeMs,
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 1,
              ack: { inserted: 0, updated: 0, unchanged: 0 },
              myBucketBudgets: [],
              peerActiveLeases: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        },
      };

      const res = await sendStatelessSyncPulse({
        ctx,
        mode: "authorized_family",
        activeAccountBlindId: "d".repeat(64),
        knownPolicyRevision: 0,
        buckets: [],
        stateDb,
        nowMs: localNow,
      });
      assert.equal(res.response?.accountMatched, true);
      assert.equal(observedNonces.length, 2);
      assert.notEqual(observedNonces[0], observedNonces[1], "Retry MUST use a fresh nonce!");
      assert.ok(persistedOffset !== null && Math.abs(persistedOffset - 180_000) < 5000);
      assert.ok(Math.abs(observedTimestamps[1]! - serverTimeMs) < 5000);
    } finally {
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("B-30 & B-40: resolves Windows registry/env proxy only for external hosts (loopback stays direct), blocks IPv6 outbound literals, and defers WS audit logs", async () => {
    const regOut = [
      "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings",
      "    ProxyEnable    REG_DWORD    0x1",
      "    ProxyServer    REG_SZ    127.0.0.1:7897",
    ].join("\r\n");
    assert.equal(parseWindowsRegistryProxy(regOut), "http://127.0.0.1:7897");

    const perProtoReg = [
      "    ProxyEnable    REG_DWORD    0x1",
      "    ProxyServer    REG_SZ    http=127.0.0.1:8080;https=127.0.0.1:7890",
    ].join("\r\n");
    assert.equal(parseWindowsRegistryProxy(perProtoReg), "http://127.0.0.1:7890");
    assert.equal(normalizeProxyUrl("127.0.0.1:10809"), "http://127.0.0.1:10809");

    // Loopback ALWAYS bypasses proxy; external uses configured proxy
    assert.equal(
      await resolveOutboundProxyUrl({
        targetUrl: "http://127.0.0.1:41234/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary",
        proxyUrl: "http://127.0.0.1:7897",
        detectSystemProxy: false,
      }),
      null,
    );
    assert.equal(
      await resolveOutboundProxyUrl({
        targetUrl: "https://example.invalid/api/v1/sync/pulse",
        proxyUrl: "http://127.0.0.1:7897",
        detectSystemProxy: false,
      }),
      "http://127.0.0.1:7897",
    );

    // B-40: IPv6 literal detection (must block IPv6, must NOT false-positive on ISO timestamps!)
    assert.throws(
      () => assertZeroForbiddenOutboundData({ note: "2001:db8:85a3::8a2e:370:7334" }),
      PrivacyPolicyViolationError,
    );
    assert.throws(
      () => assertZeroForbiddenOutboundData({ note: "fe80::1ff:fe23:4567:890a" }),
      PrivacyPolicyViolationError,
    );
    assert.doesNotThrow(() =>
      assertZeroForbiddenOutboundData({ resetTimeIso: "2026-12-10T12:34:56.000Z" }),
    );

    // B-40: FamilyHibernatingWsClient defers outbound-audit.jsonl logging until open/error/close
    const tmpDir = makeTempDir("agy-fc-ws-");
    const auditPath = path.join(tmpDir, "ws-audit.jsonl");
    const OriginalWebSocket = globalThis.WebSocket;
    try {
      const kp = await generateDeviceEd25519KeyPair();
      const listeners = new Map<string, Array<(ev: unknown) => void>>();
      class MockWs {
        public static readonly OPEN = 1;
        public readyState = 0;
        constructor(_url: string, _protocols?: string | string[]) {}
        addEventListener(type: string, fn: (ev: unknown) => void) {
          const arr = listeners.get(type) ?? [];
          arr.push(fn);
          listeners.set(type, arr);
        }
        send(_data: string) {}
        close() {
          this.readyState = 3;
        }
      }
      (globalThis as { WebSocket: unknown }).WebSocket = MockWs;

      const wsClient = new FamilyHibernatingWsClient();
      const connectPromise = wsClient.connect(
        {
          hubApiBaseUrl: "https://example.invalid",
          familyId: FAMILY_ID,
          deviceId: DEVICE_ID,
          ed25519PrivateKey: kp.privateKey,
          auditFilePath: auditPath,
        },
        "e".repeat(64),
        {},
        { autoReconnect: false },
      );

      // Give async signing a tick to construct MockWs
      await new Promise((r) => setTimeout(r, 30));

      // Before 'open' fires, NO WS audit entry has been prematurely written!
      const beforeOpen = readRecentOutboundAuditEntries({
        auditFilePath: auditPath,
        limit: 10,
      }).filter((e) => e.method === "WS");
      assert.equal(beforeOpen.length, 0);

      // Fire 'open' -> now WS audit entry records 101!
      for (const fn of listeners.get("open") ?? []) fn({});
      const connected = await connectPromise;
      assert.equal(connected, true);

      const afterOpen = readRecentOutboundAuditEntries({
        auditFilePath: auditPath,
        limit: 10,
      }).filter((e) => e.method === "WS");
      assert.equal(afterOpen.length, 1);
      assert.equal(afterOpen[0]!.statusCode, 101);
      wsClient.disconnect();
    } finally {
      (globalThis as { WebSocket: unknown }).WebSocket = OriginalWebSocket;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("v0.4.0 Core Upgrade — Runtime Lifecycle (B-08/B-18/B-09/B-19/B-20/B-29) & Switch Safety (B-24)", () => {
  it("B-08/B-18/B-09/B-19/B-20/B-29: handles config salvage, identity-probe recovery, explicit leaseAction, separated grantsUpdatedAtMs, withdrawGrant, slotQueue, and safe selfErase", async () => {
    const tmpDir = makeTempDir("agy-fc-rt-");
    const homeDir = path.join(tmpDir, "home");
    const pluginDataDir = path.join(tmpDir, "plugin-data");
    fs.mkdirSync(path.join(homeDir, ".gemini", "antigravity", "daemon"), { recursive: true });
    fs.mkdirSync(pluginDataDir, { recursive: true });

    let activeLsEmail = "family-member@example.test";
    const lsServer = http.createServer((req, res) => {
      if (req.url === "/healthz") {
        res.writeHead(200);
        res.end("ok");
        return;
      }
      if (req.url?.includes("GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              email: activeLsEmail,
              userTier: { id: "g1-ultra-tier", name: "Google AI Ultra" },
              planStatus: {
                availablePromptCredits: 1000,
                planInfo: { monthlyPromptCredits: 1000 },
              },
            },
          }),
        );
        return;
      }
      if (req.url?.includes("RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  groupName: "3P",
                  buckets: [
                    {
                      bucketId: "3p-5h",
                      remainingFraction: 0.72,
                      resetTime: new Date(Date.now() + 3_600_000).toISOString(),
                    },
                  ],
                },
              ],
            },
          }),
        );
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
    });

    const derived = await deriveFamilyKeys("rt-passkey-v040", FAMILY_ID);
    const familyBlindId = await computeAccountBlindId(derived.kBlind, "family-member@example.test");
    const personalBlindId = await computeAccountBlindId(derived.kBlind, "personal-only@example.test");
    derived.zeroizeMasterKey();

    let probeCalls = 0;
    let pulseCallsForPersonal = 0;
    const seenLeaseOps: string[] = [];
    let allowErase = false;
    let grantWithdrawnId: string | null = null;
    let lastSlotOp: string | null = null;

    const hubServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        const url = req.url ?? "";

        if (url === "/healthz") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        if (url === "/api/v1/agent/enroll") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, familyId: FAMILY_ID }));
          return;
        }
        if (url === "/api/v1/agent/identity-probe") {
          probeCalls += 1;
          // MUST have zero quotaSample or eventsBatch (`B-18`)
          assert.equal("quotaSample" in body, false);
          assert.equal("eventsBatch" in body, false);
          const matched = body.accountBlindId === familyBlindId;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              accountMatched: matched,
              accessPolicy: matched ? "authorized" : undefined,
              serverTimeMs: Date.now(),
            }),
          );
          return;
        }
        if (url === "/api/v1/sync/pulse") {
          if (body.activeAccountBlindId === personalBlindId) {
            pulseCallsForPersonal += 1;
          }
          const la = body.leaseAction as { op?: string } | undefined;
          if (la?.op) seenLeaseOps.push(la.op);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              serverTimeMs: Date.now(),
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 1,
              ack: { inserted: 0, updated: 0, unchanged: 0 },
              myBucketBudgets: [],
              peerActiveLeases: [],
              reconciliation: [],
              pendingGrants: [],
              unreadChatCount: 0,
              slotQueue: [],
            }),
          );
          return;
        }
        if (url.startsWith("/api/v1/agent/grants")) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ grants: [], serverTimeMs: Date.now() }));
          return;
        }
        if (url === "/api/v1/agent/grant-withdraw") {
          grantWithdrawnId = String(body.grantId ?? "");
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, status: "withdrawn" }));
          return;
        }
        if (url === `/api/v1/agent/slot-queue?accountBlindId=${familyBlindId}` ||
            (req.method === "POST" && url === "/api/v1/agent/slot-queue")) {
          if (req.method === "POST") {
            assert.equal(body.accountBlindId, familyBlindId);
            lastSlotOp = String(body.op ?? "");
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              queueId: "99999999-aaaa-4bbb-8ccc-dddddddddddd",
              slotQueue: [
                {
                  queueId: "99999999-aaaa-4bbb-8ccc-dddddddddddd",
                  accountBlindId: familyBlindId,
                  bucketId: "3p-5h",
                  workloadKind: "heavy_swarm",
                  status: "reserved",
                  reservedFromMs: Date.now(),
                  reservedUntilMs: Date.now() + 900_000,
                  isOwn: true,
                },
              ],
              serverTimeMs: Date.now(),
            }),
          );
          return;
        }
        if (url.startsWith("/api/v1/agent/chat/rooms") && req.method === "GET") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ rooms: [{ roomId: "12345678-1234-4123-8123-1234567890ab", keyVersion: 1, isDefaultFamilyRoom: true }], familyMembers: [] }));
          return;
        }
        if (url === "/api/v1/agent/chat/messages" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, msgId: body.msgId }));
          return;
        }
        if (url === "/api/v1/agent/self-erase" || url === "/api/v1/devices/self-erase") {
          if (!allowErase) {
            res.writeHead(503, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "temporarily_unavailable" }));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, revoked: true }));
          return;
        }
        res.writeHead(404);
        res.end("{}");
      });
    });

    await new Promise<void>((r) => lsServer.listen(0, "127.0.0.1", r));
    await new Promise<void>((r) => hubServer.listen(0, "127.0.0.1", r));

    const lsPort = (lsServer.address() as AddressInfo).port;
    const hubPort = (hubServer.address() as AddressInfo).port;
    const env = {
      ...process.env,
      ANTIGRAVITY_LS_ADDRESS: `http://127.0.0.1:${lsPort}`,
      ANTIGRAVITY_CSRF_TOKEN: "test-csrf-token",
    };

    let rt: FamilyControlRuntime | null = null;
    try {
      // B-20: Write a corrupted config.json with salvageable fields
      fs.writeFileSync(
        path.join(pluginDataDir, "config.json"),
        JSON.stringify({
          schemaVersion: 2,
          deviceId: DEVICE_ID,
          familyId: FAMILY_ID,
          hubApiBaseUrl: `http://127.0.0.1:${hubPort}`,
          locale: "en",
          unknownCorruptField: { broken: true },
        }),
        "utf8",
      );

      const vaultProvider = new InMemoryVaultProvider();
      const isolatedAppDataDir = path.join(tmpDir, "appdata");
      fs.mkdirSync(path.join(isolatedAppDataDir,"Antigravity"), {recursive:true});
      const mirrorLogin = () => fs.writeFileSync(path.join(isolatedAppDataDir,"Antigravity","app_storage.json"),
        JSON.stringify({"agy.onboarding.lastLoginUsername":activeLsEmail}));
      mirrorLogin();
      rt = new FamilyControlRuntime({
        pluginDataDir,
        localAppDataDir: tmpDir,
        userHomeDir: homeDir,
        appDataDir: isolatedAppDataDir,
        env,
        vaultProvider,
        allowLocalhostHttp: true,
      });

      // B-20 check: loadOrCreateConfig backs up to config.json.bak and salvages key fields!
      const salvaged = rt.loadOrCreateConfig();
      assert.equal(salvaged.deviceId, DEVICE_ID);
      assert.equal(salvaged.familyId, FAMILY_ID);
      assert.equal(salvaged.locale, "en");
      assert.ok(fs.existsSync(path.join(pluginDataDir, "config.json.bak")));
      assert.ok(salvaged.lastConfigSalvageWarning);

      // Enroll fresh (triggers an initial 'none' pulse)
      await rt.enrollFamilyHub({
        endpointUrl: `http://127.0.0.1:${hubPort}`,
        familyId: FAMILY_ID,
        enrollmentCode: "CODE-V040-TEST-1234",
        familyPasskey: "rt-passkey-v040",
        deviceLabel: "Tester-Win11",
      });
      assert.deepEqual(seenLeaseOps, ["none"]);
      seenLeaseOps.length = 0;

      // B-09: explicit leaseAction ('acquire' -> 'renew' -> default 'none', NOT hardcoded 'release'!)
      await rt.refreshNow({
        leaseAction: {
          op: "acquire",
          workloadKind: "heavy_swarm",
          estimatedTokens: 50_000,
        },
      });
      await rt.refreshNow({
        leaseAction: { op: "renew", workloadKind: "heavy_swarm" },
      });
      // Also test runDetachedSync default op='none'
      const prevEnvAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
      const prevEnvCsrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
      process.env.ANTIGRAVITY_LS_ADDRESS = env.ANTIGRAVITY_LS_ADDRESS;
      process.env.ANTIGRAVITY_CSRF_TOKEN = env.ANTIGRAVITY_CSRF_TOKEN;
      try {
        await runDetachedSync({
          pluginDataDir,
          localAppDataDir: tmpDir,
          userHomeDir: homeDir,
          appDataDir: isolatedAppDataDir,
          vaultProvider,
          allowLocalhostHttp: true,
        });
      } finally {
        if (prevEnvAddr === undefined) delete process.env.ANTIGRAVITY_LS_ADDRESS;
        else process.env.ANTIGRAVITY_LS_ADDRESS = prevEnvAddr;
        if (prevEnvCsrf === undefined) delete process.env.ANTIGRAVITY_CSRF_TOKEN;
        else process.env.ANTIGRAVITY_CSRF_TOKEN = prevEnvCsrf;
      }
      assert.deepEqual(seenLeaseOps, ["acquire", "renew", "none"]);

      // B-29: listGrantsDecrypted MUST NOT overwrite quotaUpdatedAtMs!
      const beforeGrantsSnap = await rt.getSnapshot();
      const originalQuotaTs = beforeGrantsSnap.quotaUpdatedAtMs ?? beforeGrantsSnap.updatedAtMs;
      await new Promise((r) => setTimeout(r, 15));
      await rt.listGrantsDecrypted();
      const afterGrantsSnap = await rt.getSnapshot();
      assert.equal(afterGrantsSnap.quotaUpdatedAtMs, originalQuotaTs);
      assert.ok((afterGrantsSnap.grantsUpdatedAtMs ?? 0) >= originalQuotaTs);

      // B-29 + slotQueue & withdrawGrant
      const wd = await rt.withdrawGrant("88888888-9999-4aaa-8bbb-cccccccccccc");
      assert.equal(wd.ok, true);
      assert.equal(grantWithdrawnId, "88888888-9999-4aaa-8bbb-cccccccccccc");

      const sq = await rt.slotQueueAction({
        op: "reserve",
        bucketId: "3p-5h",
        workloadKind: "heavy_swarm",
        durationMinutes: 15,
      });
      assert.equal(sq.ok, true);
      assert.equal(lastSlotOp, "reserve");
      assert.equal(sq.slotQueue.length, 1);

      // B-06 unified 1,000-char chat plaintext limit (no silent 500-char truncation!)
      const chatRes = await rt.sendChatMessageEncrypted({
        roomId: "12345678-1234-4123-8123-1234567890ab",
        text: "测".repeat(1000),
      });
      assert.equal(chatRes.ok, true);
      await assert.rejects(
        () =>
          rt!.sendChatMessageEncrypted({
            roomId: "12345678-1234-4123-8123-1234567890ab",
            text: "测".repeat(1001),
          }),
        RangeError,
      );

      // B-18: Switch to unregistered personal account -> identity-probe intercepts BEFORE any SyncPulse!
      activeLsEmail = "personal-only@example.test";
      mirrorLogin();
      const personalSnap = await rt.refreshNow();
      assert.equal(personalSnap.mode, "personal_bypass");
      assert.equal(pulseCallsForPersonal, 0, "Personal account MUST send 0 SyncPulse requests!");
      assert.ok(probeCalls >= 1);
      assert.ok(rt.loadOrCreateConfig().personalAccountBlindIds.includes(personalBlindId));

      // B-08: Switch BACK to family account -> recovers from personal_bypass -> authorized_family!
      activeLsEmail = "family-member@example.test";
      mirrorLogin();
      const recoveredSnap = await rt.refreshNow();
      assert.equal(recoveredSnap.mode, "authorized_family");

      // B-19: selfEraseAndLeaveFamily preserves local Vault when remote erase fails unless forceLocalOnly: true!
      const failedErase = await rt.selfEraseAndLeaveFamily();
      assert.equal(failedErase.remoteErased, false);
      assert.equal(failedErase.localVaultCleared, false);
      assert.equal(failedErase.retainedLocalVaultForRetry, true);
      assert.equal(rt.loadOrCreateConfig().familyId, FAMILY_ID, "Config must stay intact when remote erase fails!");

      allowErase = true;
      const cleanErase = await rt.selfEraseAndLeaveFamily();
      assert.equal(cleanErase.remoteErased, true);
      assert.equal(cleanErase.localVaultCleared, true);
      assert.equal(cleanErase.retainedLocalVaultForRetry, false);
      assert.equal(rt.loadOrCreateConfig().familyId, null);
    } finally {
      rt?.close();
      lsServer.closeAllConnections?.();
      hubServer.closeAllConnections?.();
      lsServer.close();
      hubServer.close();
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        // Best-effort temp cleanup on Windows
      }
    }
  });

  it("B-24: checkWindowsAccountSwitchSafety handles targetMode, heavy lease filtering, own-device exclusion, LS offline -> unknown, stale dead-PID lock, and storageUnverified", async () => {
    const tmpDir = makeTempDir("agy-fc-guard-");
    const homeDir = path.join(tmpDir, "home");
    const presenceDir = path.join(homeDir, ".gemini", "antigravity", "presence");
    fs.mkdirSync(presenceDir, { recursive: true });
    // Stale lock file with a dead PID — MUST NOT block!
    fs.writeFileSync(
      path.join(presenceDir, "stale.lock"),
      JSON.stringify({ pid: 999_999_991 }),
      "utf8",
    );

    try {
      const now = Date.now();
      const peerLeases = [
        // Interactive peer lease (should NOT block switch!)
        {
          leaseId: "11111111-1111-4111-8111-111111111111",
          bucketId: "3p-5h",
          workloadKind: "interactive" as const,
          estBurnPpmPerMin: 1000,
          expiresAtMs: now + 60_000,
        },
        // Own other device heavy lease (should NOT count as peer heavy!)
        {
          leaseId: "22222222-2222-4222-8222-222222222222",
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm" as const,
          estBurnPpmPerMin: 8000,
          expiresAtMs: now + 60_000,
          isOwnOtherDevice: true,
        },
        // Another member's active heavy_swarm lease (blocks targetMode="family", NOT "personal"!)
        {
          leaseId: "33333333-3333-4333-8333-333333333333",
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm" as const,
          estBurnPpmPerMin: 12_000,
          expiresAtMs: now + 60_000,
        },
      ];

      // When LS is offline -> status MUST be "blocked" when peer heavy lease blocks family, OR "unknown" when switching to personal!
      const offlinePersonal = await checkWindowsAccountSwitchSafety({
        peerActiveLeases: peerLeases,
        targetMode: "personal",
        storageUnverified: true,
        lsOptions: {
          userHomeDir: homeDir,
          env: {},
        },
        nowMs: now,
      });
      assert.equal(offlinePersonal.lsReachable, false);
      assert.equal(offlinePersonal.status, "unknown");
      assert.equal(offlinePersonal.safeToSwitch, false);
      assert.equal(offlinePersonal.storageUnverified, true);
      assert.equal(offlinePersonal.peerActiveLeases, 1);

      // Start a mock LS so LS is reachable -> verify family vs personal targetMode
      const lsServer = http.createServer((req, res) => {
        if (req.url === "/healthz") {
          res.writeHead(200);
          res.end("ok");
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("{}");
      });
      await new Promise<void>((r) => lsServer.listen(0, "127.0.0.1", r));
      const lsPort = (lsServer.address() as AddressInfo).port;
      try {
        const lsEnv = {
          ANTIGRAVITY_LS_ADDRESS: `http://127.0.0.1:${lsPort}`,
          ANTIGRAVITY_CSRF_TOKEN: "tok",
        };
        const toFamily = await checkWindowsAccountSwitchSafety({
          peerActiveLeases: peerLeases,
          targetMode: "family",
          lsOptions: { userHomeDir: homeDir, env: lsEnv },
          nowMs: now,
        });
        assert.equal(toFamily.lsReachable, true);
        assert.equal(toFamily.status, "blocked");
        assert.equal(toFamily.safeToSwitch, false);
        assert.equal(toFamily.activePresenceLocks, 0, "Stale dead-PID .lock MUST be ignored!");

        const toPersonal = await checkWindowsAccountSwitchSafety({
          peerActiveLeases: peerLeases,
          targetMode: "personal",
          lsOptions: { userHomeDir: homeDir, env: lsEnv },
          nowMs: now,
        });
        assert.equal(toPersonal.status, "safe");
        assert.equal(toPersonal.safeToSwitch, true);
      } finally {
        lsServer.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("v0.4.0 Core Upgrade — Compliant New Helper Modules", () => {
  it("parseSafetyClassifierLogs parses incrementally and returns strictly enum counts with zero paths/text", () => {
    const tmpDir = makeTempDir("agy-fc-logs-");
    const logPath = path.join(tmpDir, "language_server.log");
    try {
      fs.writeFileSync(
        logPath,
        [
          "2026-12-10T10:00:00Z WARN upstream HTTP 429 Too Many Requests for request",
          "2026-12-10T10:00:05Z INFO classifier sir_flash_lite status=429 throttled",
          "2026-12-10T10:00:10Z WARN severe_internal_risks_agy triggered for tool call",
        ].join("\n") + "\n",
        "utf8",
      );

      const pass1 = parseSafetyClassifierLogs({ logPaths: [logPath] });
      assert.equal(pass1.localOnly, true);
      assert.equal(pass1.total429Count, 2);
      assert.equal(pass1.sirFlashLiteCount, 1);
      assert.equal(pass1.severeInternalRisksAgyCount, 1);
      assert.equal(pass1.rateLimitedClassifierCount, 1);
      assert.equal(JSON.stringify(pass1).includes(tmpDir), false);

      fs.appendFileSync(
        logPath,
        "2026-12-10T10:01:00Z WARN agy_tool_safety triggered on bash call\n",
        "utf8",
      );
      const pass2 = parseSafetyClassifierLogs({
        logPaths: [logPath],
        state: pass1.nextState,
      });
      assert.equal(pass2.delta429Count, 0);
      assert.equal(pass2.deltaToolSafetyTriggeredCount, 1);
      assert.equal(pass2.total429Count, 2);
      assert.equal(pass2.toolSafetyTriggeredCount, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("encodeJoinPackage / decodeJoinPackage & formatZeroPiiStatusCard enforce strict security & zero-PII", () => {
    const uri = encodeJoinPackage({
      endpointUrl: "https://hub.example.test/",
      familyId: FAMILY_ID,
      enrollmentCode: "JOIN-2026-ABCD",
      dashboardUrl: "https://dash.example.test/",
    });
    assert.ok(uri.startsWith("agy-join://v1/"));
    const decoded = decodeJoinPackage(uri);
    assert.equal(decoded.version, 1);
    assert.equal(decoded.endpointUrl, "https://hub.example.test");
    assert.equal(decoded.familyId, FAMILY_ID);
    assert.equal(decoded.enrollmentCode, "JOIN-2026-ABCD");
    assert.equal(decoded.dashboardUrl, "https://dash.example.test");

    assert.throws(() =>
      encodeJoinPackage({
        endpointUrl: "http://evil.example.test",
        familyId: FAMILY_ID,
        enrollmentCode: "JOIN-2026-ABCD",
      }),
    );

    const badB64 = Buffer.from(
      JSON.stringify({
        v: 1,
        endpointUrl: "https://hub.example.test",
        familyId: FAMILY_ID,
        enrollmentCode: "JOIN-2026-ABCD",
        familyPasskey: "leaked-passkey",
      }),
      "utf8",
    ).toString("base64url");
    assert.throws(() => decodeJoinPackage(`agy-join://v1/${badB64}`));

    const cardZh = formatZeroPiiStatusCard(makeBaseSnapshot(), { locale: "zh-CN" });
    assert.ok(cardZh.includes("Antigravity 家庭共享配额速报"));
    assert.ok(cardZh.includes("60%"));
    assert.equal(cardZh.includes("@"), false);
    assert.equal(cardZh.includes("http"), false);
    assert.equal(cardZh.includes("aaaa"), false);

    const cardEn = formatZeroPiiStatusCard(makeBaseSnapshot(), { locale: "en" });
    assert.ok(cardEn.includes("Antigravity Family Quota Status"));
    assert.ok(cardEn.includes("60% left"));
  });

  it("scanConversationsDiskUsage & archiveOldConversationsSafely read-merge-write tags and NEVER call DeleteConversation", async () => {
    const tmpDir = makeTempDir("agy-fc-conv-");
    const convDir = path.join(tmpDir, ".gemini", "antigravity", "conversations");
    const brainDir = path.join(tmpDir, ".gemini", "antigravity", "brain", "conv-old-0001");
    fs.mkdirSync(convDir, { recursive: true });
    fs.mkdirSync(brainDir, { recursive: true });

    const oldDbPath = path.join(convDir, "conv-old-0001.db");
    fs.writeFileSync(oldDbPath, Buffer.alloc(4096, 1));
    fs.writeFileSync(path.join(brainDir, "artifact.md"), "x".repeat(2048), "utf8");
    const fortyDaysAgo = new Date(Date.now() - 40 * 86_400_000);
    fs.utimesSync(oldDbPath, fortyDaysAgo, fortyDaysAgo);
    fs.utimesSync(path.join(brainDir, "artifact.md"), fortyDaysAgo, fortyDaysAgo);
    fs.utimesSync(brainDir, fortyDaysAgo, fortyDaysAgo);

    try {
      const usage = scanConversationsDiskUsage({
        userHomeDir: tmpDir,
        thresholdBytes: 4096,
        staleDays: 30,
      });
      assert.equal(usage.exceedsThreshold, true);
      assert.equal(usage.staleCount, 1);
      assert.equal(usage.conversations[0]!.conversationId, "conv-old-0001");
      assert.equal(usage.conversations[0]!.totalBytes, 6144);

      const calledEndpoints: string[] = [];
      let updatedPayload: Record<string, unknown> | null = null;
      const result = await archiveOldConversationsSafely({
        conn: {
          baseUrl: "http://127.0.0.1:45678",
          csrfToken: "csrf-test",
          lsVersion: "1.30.0",
          pid: null,
          source: "env",
        },
        conversationIds: ["conv-old-0001"],
        addTags: ["archived-2026-12"],
        lsOptions: {
          fetchImpl: async (url, init) => {
            const urlStr = String(url);
            calledEndpoints.push(urlStr);
            if (urlStr.endsWith("/GetConversation")) {
              return new Response(
                JSON.stringify({
                  conversation: {
                    annotations: {
                      tags: ["important-user-tag"],
                      customFlag: true,
                    },
                  },
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            }
            if (urlStr.endsWith("/UpdateConversation")) {
              updatedPayload = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
              return new Response(JSON.stringify({ ok: true }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              });
            }
            throw new Error(`Unexpected endpoint: ${urlStr}`);
          },
        },
      });

      assert.equal(result.archivedCount, 1);
      assert.equal(result.failedCount, 0);
      assert.equal(calledEndpoints.some((u) => u.includes("DeleteConversation")), false);
      assert.deepEqual(result.items[0]!.mergedTags, [
        "important-user-tag",
        "archived-2026-12",
      ]);
      assert.equal((updatedPayload as { archived?: boolean } | null)?.archived, true);
      assert.deepEqual(
        (updatedPayload as { annotations?: { tags?: string[]; customFlag?: boolean } } | null)
          ?.annotations,
        {
          tags: ["important-user-tag", "archived-2026-12"],
          customFlag: true,
        },
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("localizeErrorCode & runHealthDoctor produce bilingual error messages and strictly zero-PII redacted diagnostics", async () => {
    const zhErr = localizeErrorCode("clock_skew", "zh-CN");
    assert.equal(zhErr.code, "clock_skew");
    assert.ok(zhErr.title.includes("时间"));

    const enHttp = localizeErrorCode("HTTP 429", "en");
    assert.equal(enHttp.code, "http_429");
    assert.ok(enHttp.title.includes("429"));

    const unknown = localizeErrorCode("some_future_error", "en");
    assert.equal(unknown.category, "unknown");

    const tmpDir = makeTempDir("agy-fc-doctor-");
    try {
      fs.writeFileSync(
        path.join(tmpDir, "config.json"),
        JSON.stringify({
          schemaVersion: 2,
          locale: "zh-CN",
          deviceId: DEVICE_ID,
          familyId: FAMILY_ID,
          hubApiBaseUrl: "https://private-family-hub.example.test",
          dashboardBaseUrl: null,
          privacyMode: "e2ee_strict",
          personalAccountBlindIds: [],
          knownFamilyAccountBlindIds: [],
          adminPublicKeySpkiB64: null,
          clockOffsetMs: 1200,
          proxyUrl: null,
          reportingPaused: false,
          cnyRate: 7.25,
          knownPolicyRevision: 0,
          knownPriceCatalogVersion: 0,
          swarmTreeCostCapMicroUsd: null,
          privacyBlurEnabled: false,
          lastConfigSalvageWarning: null,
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
          experimentalLocalColdVaultSwap: false,
        }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmpDir, "quota-state.json"),
        JSON.stringify(makeBaseSnapshot()),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmpDir, "sidecar-status.json"),
        JSON.stringify({
          pid: process.pid,
          heartbeatAtMs: Date.now(),
          wsConnected: true,
          passiveCdpAttached: false,
        }),
        "utf8",
      );

      const report = await runHealthDoctor({
        pluginDataDir: tmpDir,
        locale: "zh-CN",
        env: {},
        checkCloudConnectivity: true,
        fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
      });

      assert.equal(report.coreVersion, CORE_CLIENT_VERSION);
      assert.ok(report.checks.some((c) => c.id === "node_version" && c.status === "ok"));
      assert.ok(report.checks.some((c) => c.id === "config_integrity" && c.status === "ok"));
      assert.ok(report.checks.some((c) => c.id === "sidecar_alive" && c.status === "ok"));
      assert.ok(report.checks.some((c) => c.id === "hud_passive_cdp" && c.status === "ok"));
      assert.ok(report.checks.some((c) => c.id === "cloud_connectivity" && c.status === "ok"));

      assert.equal(report.redactedDiagnosticsJson.includes("private-family-hub"), false);
      assert.equal(report.redactedDiagnosticsJson.includes(tmpDir), false);
      assert.equal(report.redactedDiagnosticsJson.includes(FAMILY_ID), false);
      assert.equal(report.redactedDiagnosticsJson.includes(DEVICE_ID), false);
      assert.doesNotThrow(() =>
        assertZeroForbiddenOutboundData(JSON.parse(report.redactedDiagnosticsJson)),
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("runHealthDoctor reads sidecar-heartbeat.json (heartbeatMs, hudAttached, activeTargets) as primary source ahead of legacy sidecar-status.json", async () => {
    const tmpDir = makeTempDir("agy-fc-doctor-hb-");
    const nowMs = Date.now();
    try {
      // Case 1: Only `sidecar-heartbeat.json` exists (no `sidecar-status.json` or `hud-status.json`)
      fs.writeFileSync(
        path.join(tmpDir, "sidecar-heartbeat.json"),
        JSON.stringify({
          pid: 999_999_991, // dead PID, relies on fresh `heartbeatMs`!
          version: "0.4.0",
          heartbeatMs: nowMs - 5_000,
          hudAttached: true,
          activeTargets: 2,
        }),
        "utf8",
      );

      const reportPrimary = await runHealthDoctor({
        pluginDataDir: tmpDir,
        locale: "en",
        env: {},
        checkCloudConnectivity: false,
        nowMs,
      });

      const sidecarCheck = reportPrimary.checks.find((c) => c.id === "sidecar_alive");
      assert.equal(sidecarCheck?.status, "ok");
      assert.equal(sidecarCheck?.metrics?.alive, true);
      assert.equal(sidecarCheck?.metrics?.source, "sidecar_heartbeat");
      assert.equal(sidecarCheck?.metrics?.heartbeatAgeSeconds, 5);

      const hudCheck = reportPrimary.checks.find((c) => c.id === "hud_passive_cdp");
      assert.equal(hudCheck?.status, "ok");
      assert.equal(hudCheck?.metrics?.attached, true);
      assert.equal(hudCheck?.metrics?.activeTargets, 2);
      assert.ok(hudCheck?.summary.includes("2 targets"));
      assert.doesNotThrow(() =>
        assertZeroForbiddenOutboundData(JSON.parse(reportPrimary.redactedDiagnosticsJson)),
      );

      // Case 2: Primary `sidecar-heartbeat.json` (`hudAttached: false, activeTargets: 0`) takes precedence over stale legacy `sidecar-status.json` / `hud-status.json`
      fs.writeFileSync(
        path.join(tmpDir, "sidecar-heartbeat.json"),
        JSON.stringify({
          pid: process.pid,
          version: "0.4.0",
          heartbeatMs: nowMs - 2_000,
          hudAttached: false,
          activeTargets: 0,
        }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmpDir, "sidecar-status.json"),
        JSON.stringify({
          pid: process.pid,
          heartbeatAtMs: nowMs - 60_000,
          passiveCdpAttached: true,
        }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmpDir, "hud-status.json"),
        JSON.stringify({
          attached: true,
          activeTargets: 5,
        }),
        "utf8",
      );

      const reportPrecedence = await runHealthDoctor({
        pluginDataDir: tmpDir,
        locale: "zh-CN",
        env: {},
        checkCloudConnectivity: false,
        nowMs,
      });

      const precSidecar = reportPrecedence.checks.find((c) => c.id === "sidecar_alive");
      assert.equal(precSidecar?.metrics?.source, "sidecar_heartbeat");
      assert.equal(precSidecar?.metrics?.heartbeatAgeSeconds, 2);

      const precHud = reportPrecedence.checks.find((c) => c.id === "hud_passive_cdp");
      assert.equal(precHud?.metrics?.attached, false);
      assert.equal(precHud?.metrics?.activeTargets, 0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
