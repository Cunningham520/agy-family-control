import assert from "node:assert/strict";
import { generateKeyPairSync, sign as cryptoSign, webcrypto } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  auditedFetch,
  fetchReleaseResource,
  extractHookHeartbeatSecurityFields,
  readHookHeartbeatSync,
  readLocalSealKeySync,
  normalizeProxyUrl,
  clearRecoveredTamperState,
  computeAccountBlindId,
  computeBucketBurnRateEwma,
  computeSessionWatermarkDigest,
  computeStateSealMac,
  computeWsReconnectDelayMs,
  CORE_CLIENT_VERSION,
  decodeGenMetadataBlob,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  deriveLocalProfileKey,
  deriveLocalSealKey,
  discoverAntigravityUsageRoots,
  discoverLocalLanguageServer,
  doesBucketLockApply,
  encodeGenMetadataBlob,
  encodeStepDirectUsageMetadataBlob,
  encryptE2eeBlob,
  ensureLocalSealKeySync,
  evaluateTurnGuardrail,
  extractQuotaStateSecurityFields,
  FamilyControlRuntime,
  FamilyHibernatingWsClient,
  generateDeviceEd25519KeyPair,
  generateMemberEcdhKeyPair,
  getGlobalLsSchemaHealth,
  getUserStatusAndBlindIdentity,
  HARD_LOCK_CLOCK_GRACE_MS,
  InMemoryVaultProvider,
  KNOWN_AGY_MODEL_ENUMS,
  LinuxSecretVaultProvider,
  loadSqliteSync,
  LOCAL_ONLY_ACCOUNT,
  LocalStateDatabase,
  mergeLiveSyncedPriceCatalog,
  PERSONAL_BYPASS_ACCOUNT,
  priceTokenUsage,
  readActiveIdentityFastSync,
  readAppStorageAccountInfoFastSync,
  readLocalAccountProfiles,
  readLocalTamperStateSync,
  recordLocalTamperEventSync,
  recordLsSchemaFallback,
  resetGlobalLsSchemaHealth,
  resolveAgyModelEnum,
  resolveCanonicalPluginDataDir,
  resolveDefaultOutboundAuditLogPath,
  resolveRuntimeDirectories,
  resolveStepWindowResetAtMs,
  sanitizeViolationDetailCode,
  scanBrainDirectoryIncremental,
  scanConversationDbIncremental,
  scanTranscriptIncremental,
  sendAgentViolationReport,
  sendStatelessSyncPulse,
  suppressSqliteExperimentalWarning,
  SyncHttpError,
  unwrapEpochKeyChain,
  unwrapRoomKeyForMember,
  upsertLocalAccountProfile,
  verifyStateSealMac,
  wrapEpochKey,
  wrapRoomKeyForMember,
  wrapSecretWithOwnerKey,
  type QuotaStateSnapshot,
  type SyncTransportContext,
  type VaultProvider,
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
    lsVersion: "2.39.0",
    mode: "authorized_family",
    activeAccountBlindId: "a".repeat(64),
    confirmedAccountFingerprint: "b".repeat(64),
    pendingSwitch: false,
    storageUnverified: false,
    reportingPaused: false,
    inFlightReservedPpm: 0,
    promptCreditsUnexpectedDrop: false,
    previousAvailablePromptCredits: 100,
    zeroCreditBurnEnabled: true,
    zeroCreditBurnLocked: false,
    lockedBuckets: [],
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: 250_000,
    economyTargetModel: "gemini-3.5-flash",
    swarmPreflightMinRemainingPpm: 200_000,
    softWarn80Ppm: 800_000,
    sprintWarn95Ppm: 950_000,
    hardBlock100Ppm: 1_000_000,
    runawayLoopHardCapPpm: 1_200_000,
    composerHudEnabled: true,
    composerLocalStatsEnabled: true,
    composerCoexistCompact: true,
    sidebarAccountSwitcherEnabled: true,
    votePopupEnabled: true,
    credits: {
      userTierId: "pro",
      userTierName: "Pro",
      availablePromptCredits: 100,
      availableFlowCredits: null,
      monthlyPromptCredits: 500,
      monthlyFlowCredits: null,
    },
    buckets: [
      {
        bucketId: "3p-5h",
        window: "5h",
        displayName: "3P 5h",
        groupName: "3p",
        remainingFraction: 0.5,
        remainingPpm: 500_000,
        resetAtMs: now + 3_600_000,
        resetTimeIso: new Date(now + 3_600_000).toISOString(),
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "gemini-5h",
        window: "5h",
        displayName: "Gemini 5h",
        groupName: "gemini",
        remainingFraction: 0.8,
        remainingPpm: 800_000,
        resetAtMs: now + 3_600_000,
        resetTimeIso: new Date(now + 3_600_000).toISOString(),
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [],
    peerActiveLeases: [],
    reconciliation: [],
    pendingGrants: [],
    slotQueue: [],
    unreadChatCount: 0,
    lsSchemaHealth: {
      status: "ok",
      unknownTagCount: 0,
      unknownTagsSample: [],
      fallbackStreak: 0,
      totalDecoded: 1,
      lastUpdatedAtMs: now,
    },
    bindingBucketId: null,
    geminiFallbackHint: null,
    spikeAlert: null,
    swarmTreeRollups: [],
    configWarning: null,
    ...overrides,
  };
}

/**
 * Generates a minimal self-signed DER X.509 certificate for 127.0.0.1 using pure Node crypto (no openssl CLI!).
 */
function createLoopbackSelfSignedCert(host = "127.0.0.1"): { key: string; cert: string } {
  // Use RSA 2048 + minimal DER X.509 v3 cert builder
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const derLen = (len: number): Buffer => {
    if (len < 0x80) return Buffer.from([len]);
    const bytes: number[] = [];
    let n = len;
    while (n > 0) {
      bytes.unshift(n & 0xff);
      n >>= 8;
    }
    return Buffer.from([0x80 | bytes.length, ...bytes]);
  };
  const wrap = (tag: number, content: Buffer): Buffer =>
    Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
  const seq = (...items: Buffer[]) => wrap(0x30, Buffer.concat(items));
  const set = (...items: Buffer[]) => wrap(0x31, Buffer.concat(items));
  const oid = (nums: number[]): Buffer => {
    const out = [nums[0]! * 40 + nums[1]!];
    for (let i = 2; i < nums.length; i++) {
      let v = nums[i]!;
      const enc = [v & 0x7f];
      v >>= 7;
      while (v > 0) {
        enc.unshift((v & 0x7f) | 0x80);
        v >>= 7;
      }
      out.push(...enc);
    }
    return wrap(0x06, Buffer.from(out));
  };
  const intBuf = (buf: Buffer): Buffer => {
    let b = buf;
    while (b.length > 1 && b[0] === 0 && (b[1]! & 0x80) === 0) {
      b = b.subarray(1);
    }
    if (b[0]! & 0x80) {
      b = Buffer.concat([Buffer.from([0x00]), b]);
    }
    return wrap(0x02, b);
  };
  const bitString = (buf: Buffer) =>
    wrap(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
  const utf8 = (s: string) => wrap(0x0c, Buffer.from(s, "utf8"));
  const utcTime = (s: string) => wrap(0x17, Buffer.from(s, "ascii"));

  const sha256WithRsa = seq(
    oid([1, 2, 840, 113549, 1, 1, 11]),
    Buffer.from([0x05, 0x00]),
  );
  const cnName = seq(set(seq(oid([2, 5, 4, 3]), utf8(host))));
  const validity = seq(utcTime("250101000000Z"), utcTime("350101000000Z"));
  const tbs = seq(
    wrap(0xa0, intBuf(Buffer.from([2]))), // v3
    intBuf(Buffer.from([1])), // serial
    sha256WithRsa,
    cnName,
    validity,
    cnName,
    publicKey,
  );

  const sig = cryptoSign("sha256", tbs, privateKey);
  const certDer = seq(tbs, sha256WithRsa, bitString(sig));
  const b64 = certDer.toString("base64").match(/.{1,64}/g)!.join("\n");
  return {
    key: privateKey,
    cert: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`,
  };
}

describe("v0.7.0 Deliverable 1: 3-Way Attribution, Pre-Enrollment Isolation, Stale Window & fastCheckpointIndex", () => {
  it("enforces 3-way attribution, blocks pre-enrollment leaks (>60s), stamps historical window boundaries, and preserves fastCheckpointIndex context tokens", async () => {
    const tmpDir = makeTempDir("agy-v070-d1-");
    const stateDb = new LocalStateDatabase(tmpDir);
    const derived = await deriveFamilyKeys("v070-d1-passkey", FAMILY_ID, 5_000);
    const devKey = await deriveDevicePseudonymKey(derived.kSess, DEVICE_ID);
    const familyBlindId = "f".repeat(64);
    const tEnroll = 1_765_300_000_000;

    try {
      // 1. Fresh DB seeds ('local_bypass', 0) baseline -> NEVER falls back to 64-hex familyBlindId!
      assert.equal(
        stateDb.resolveAccountAtTimestamp(tEnroll, familyBlindId),
        PERSONAL_BYPASS_ACCOUNT,
      );
      assert.equal(
        stateDb.resolveAccountAtTimestamp(tEnroll, LOCAL_ONLY_ACCOUNT),
        LOCAL_ONLY_ACCOUNT,
      );

      // Record local_only window, then enrollment window, then personal_bypass switch
      stateDb.recordAccountTimelineTransition(LOCAL_ONLY_ACCOUNT, tEnroll - 3_600_000);
      stateDb.recordAccountTimelineTransition(familyBlindId, tEnroll);
      stateDb.recordAccountTimelineTransition(PERSONAL_BYPASS_ACCOUNT, tEnroll + 300_000);

      // Before earliest timeline entry by >60s -> strictly personal_bypass
      assert.equal(
        stateDb.resolveAccountAtTimestamp(tEnroll - 3_600_000 - 120_000, familyBlindId),
        PERSONAL_BYPASS_ACCOUNT,
      );
      // Within local_only interval -> local_only
      assert.equal(
        stateDb.resolveAccountAtTimestamp(tEnroll - 1_800_000, familyBlindId),
        LOCAL_ONLY_ACCOUNT,
      );
      // Within family interval -> familyBlindId
      assert.equal(
        stateDb.resolveAccountAtTimestamp(tEnroll + 60_000, familyBlindId),
        familyBlindId,
      );
      // After personal switch -> personal_bypass
      assert.equal(
        stateDb.resolveAccountAtTimestamp(tEnroll + 360_000, familyBlindId),
        PERSONAL_BYPASS_ACCOUNT,
      );

      // Write transcript with 4 steps: pre-timeline, local_only, family active, family stale historical, personal_bypass
      const activeReset5h = tEnroll + 18_000_000;
      const transcriptPath = path.join(
        tmpDir,
        "brain",
        "sess-d1",
        ".system_generated",
        "logs",
        "transcript_full.jsonl",
      );
      fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
      const lines = [
        // Step 1: Pre-timeline (>60s before earliest entry) -> dropped from BOTH rollups & queue!
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "claude-opus-4-6",
          created_at: new Date(tEnroll - 4_000_000).toISOString(),
          input_tokens: 1_000,
          output_tokens: 200,
        }),
        // Step 2: local_only -> written to local_hourly_rollups ONLY, NEVER queued outbound!
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 2,
          model: "claude-opus-4-6",
          created_at: new Date(tEnroll - 1_800_000).toISOString(),
          input_tokens: 2_000,
          output_tokens: 300,
        }),
        // Step 3: family active -> written to BOTH rollups & queue, stamped with activeReset5h!
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 3,
          model: "claude-opus-4-6",
          created_at: new Date(tEnroll + 60_000).toISOString(),
          input_tokens: 12_000,
          output_tokens: 800,
          cache_read_tokens: 28_000,
        }),
        // Step 4: personal_bypass -> dropped from BOTH rollups & queue!
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 4,
          model: "claude-opus-4-6",
          created_at: new Date(tEnroll + 400_000).toISOString(),
          input_tokens: 5_000,
          output_tokens: 500,
        }),
      ];
      fs.writeFileSync(transcriptPath, `${lines.join("\n")}\n`, "utf8");

      const scan1 = await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: familyBlindId,
        familyId: FAMILY_ID,
        devicePseudonymKey: devKey,
        kE2ee: derived.kE2ee,
        windowResetByBucketId: new Map([["3p-5h", activeReset5h]]),
        nowMs: tEnroll + 410_000,
      });

      assert.equal(scan1.skippedO1, false);
      assert.equal(scan1.bypassDroppedSteps, 2); // step 1 & step 4
      assert.equal(scan1.upsertedQueueEvents, 1); // ONLY step 3!
      assert.equal(scan1.activeContextTokens, 5_000);

      // Local rollups have step 2 under local_only and step 3 under familyBlindId; ZERO under personal_bypass!
      assert.equal(stateDb.queryLocalTotalSummary(LOCAL_ONLY_ACCOUNT).stepsCount, 1);
      assert.equal(stateDb.queryLocalTotalSummary(familyBlindId).stepsCount, 1);
      assert.equal(stateDb.queryLocalTotalSummary(PERSONAL_BYPASS_ACCOUNT).stepsCount, 0);
      assert.equal(stateDb.countPendingOutboundEvents(LOCAL_ONLY_ACCOUNT), 0);
      assert.equal(stateDb.countPendingOutboundEvents(familyBlindId), 1);

      // 2. fastCheckpointIndex O(1) early return preserves cached activeContextTokens instead of 0!
      const fastIndex = stateDb.preloadCheckpointFastIndex();
      const scan2 = await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: familyBlindId,
        familyId: FAMILY_ID,
        devicePseudonymKey: devKey,
        fastCheckpointIndex: fastIndex,
      });
      assert.equal(scan2.skippedO1, true);
      assert.ok(scan2.activeContextTokens !== null && scan2.activeContextTokens > 0);
      assert.equal(scan2.activeContextTokens, scan1.activeContextTokens);

      // 3. Stale window boundary check: historical step >5h before activeReset NEVER stamps activeReset!
      const staleReset = resolveStepWindowResetAtMs(
        tEnroll - 20_000_000,
        tEnroll - 20_000_000,
        activeReset5h,
        18_000_000,
      );
      assert.ok(staleReset < activeReset5h);
      assert.ok(staleReset >= tEnroll - 20_000_000);
      const activeStamped = resolveStepWindowResetAtMs(
        tEnroll + 60_000,
        tEnroll + 60_000,
        activeReset5h,
        18_000_000,
      );
      assert.equal(activeStamped, activeReset5h);
    } finally {
      derived.zeroizeMasterKey();
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("v0.7.0 Deliverable 2: Multi-Root Scanner, Conversations DB Fallback, quiet-sqlite-warning & app-storage-fast", () => {
  it("discovers all 6 roots, pairs per-root conversations DBs, scans DB-only sessions retaining status=5 with WAL cache keys", async () => {
    const tmpHome = makeTempDir("agy-v070-d2-");
    const pluginData = path.join(tmpHome, "state");
    const stateDb = new LocalStateDatabase(pluginData);
    const derived = await deriveFamilyKeys("v070-d2-passkey", FAMILY_ID, 5_000);
    const devKey = await deriveDevicePseudonymKey(derived.kSess, DEVICE_ID);
    const familyBlindId = "e".repeat(64);
    const t0 = 1_765_400_000_000;

    try {
      stateDb.recordAccountTimelineTransition(familyBlindId, t0 - 60_000);

      // Populate multi-root directories: desktop, cli, orca slot, t3code slot, acp
      const orcaDir = path.join(tmpHome, "orca-data");
      const orcaSlot = "0123456789abcdef0123456789abcdef";
      const t3Home = path.join(tmpHome, "t3-home");
      const t3Slot = "a".repeat(64);
      fs.mkdirSync(path.join(tmpHome, ".gemini", "antigravity", "conversations"), { recursive: true });
      fs.mkdirSync(path.join(tmpHome, ".gemini", "antigravity-cli", "conversations"), { recursive: true });
      fs.mkdirSync(path.join(orcaDir, "agy-sessions", orcaSlot, "conversations"), { recursive: true });
      fs.mkdirSync(
        path.join(t3Home, "userdata", "providers", "antigravity", t3Slot, "antigravity-acp", "conversations"),
        { recursive: true },
      );
      fs.mkdirSync(path.join(tmpHome, ".gemini", "antigravity-acp", "conversations"), { recursive: true });

      const roots = discoverAntigravityUsageRoots({
        userHomeDir: tmpHome,
        env: { ORCA_USER_DATA_PATH: orcaDir, T3CODE_HOME: t3Home },
      });
      const sources = new Set(roots.map((r) => r.source));
      assert.ok(sources.has("desktop"));
      assert.ok(sources.has("ide"));
      assert.ok(sources.has("cli"));
      assert.ok(sources.has("orca"));
      assert.ok(sources.has("t3code"));
      assert.ok(sources.has("acp"));

      // Create a DB-only session in `antigravity-cli/conversations/cli-db-only.db` (NO transcript.jsonl!)
      // containing status=3 (completed), status=5 (compacted billed — MUST BE RETAINED!), and status=1 (unbilled)
      const cliConvDbPath = path.join(
        tmpHome,
        ".gemini",
        "antigravity-cli",
        "conversations",
        "cli-db-only.db",
      );
      const { DatabaseSync } = loadSqliteSync();
      const convDb = new DatabaseSync(cliConvDbPath, { open: true });
      try {
        convDb.exec(`
          PRAGMA journal_mode = WAL;
          CREATE TABLE steps (
            idx INTEGER PRIMARY KEY,
            step_type INTEGER NOT NULL,
            status INTEGER,
            created_at_ms INTEGER,
            metadata BLOB
          );
          CREATE TABLE gen_metadata (
            idx INTEGER PRIMARY KEY,
            data BLOB
          );
        `);
        const metaStep1 = encodeStepDirectUsageMetadataBlob({
          modelEnum: 1037, // Claude Opus 4.5 (ported enum!)
          inputTokens: 10_000,
          outputTokens: 1_000,
          cacheReadTokens: 5_000,
          thinkingTokens: 500,
          timestampMs: t0 + 1_000,
        });
        const metaStep2Compacted = encodeStepDirectUsageMetadataBlob({
          modelEnum: 1018, // Gemini 3 Flash (ported enum!)
          inputTokens: 8_000,
          outputTokens: 600,
          cacheReadTokens: 2_000,
          timestampMs: t0 + 2_000,
        });
        const metaStep3Unbilled = encodeStepDirectUsageMetadataBlob({
          modelEnum: 1037,
          inputTokens: 99_000,
          outputTokens: 9_000,
          timestampMs: t0 + 3_000,
        });
        convDb
          .prepare("INSERT INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (?, ?, ?, ?, ?)")
          .run(1, 15, 3, t0 + 1_000, metaStep1);
        convDb
          .prepare("INSERT INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (?, ?, ?, ?, ?)")
          .run(2, 15, 5, t0 + 2_000, metaStep2Compacted);
        convDb
          .prepare("INSERT INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (?, ?, ?, ?, ?)")
          .run(3, 15, 1, t0 + 3_000, metaStep3Unbilled);

        // Scan while WAL writer is STILL OPEN (proves lock-free %TEMP% copy!)
        const res1 = await scanBrainDirectoryIncremental({
          stateDb,
          brainRootDirs: roots.map((r) => r.brainDir),
          usageRoots: roots,
          fallbackAccountOrBypass: familyBlindId,
          familyId: FAMILY_ID,
          devicePseudonymKey: devKey,
          kE2ee: derived.kE2ee,
          nowMs: t0 + 5_000,
        });
        assert.equal(res1.scannedCount, 1);
        assert.equal(res1.upsertedQueueEvents, 2); // step 1 (status=3) + step 2 (status=5), NOT step 3 (status=1)!
        assert.equal(stateDb.queryLocalTotalSummary(familyBlindId).stepsCount, 2);

        // Second pass with unchanged DB + WAL -> O(1) skip!
        const res2 = await scanBrainDirectoryIncremental({
          stateDb,
          brainRootDirs: roots.map((r) => r.brainDir),
          usageRoots: roots,
          fallbackAccountOrBypass: familyBlindId,
          familyId: FAMILY_ID,
          devicePseudonymKey: devKey,
          nowMs: t0 + 6_000,
        });
        assert.equal(res2.skippedO1Count, 1);
        assert.equal(res2.scannedCount, 0);

        // Append a new step into WAL without checkpointing main .db -> -wal cache key detects change immediately!
        const metaStep4 = encodeStepDirectUsageMetadataBlob({
          modelEnum: 1037,
          inputTokens: 4_000,
          outputTokens: 400,
          timestampMs: t0 + 10_000,
        });
        convDb
          .prepare("INSERT INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (?, ?, ?, ?, ?)")
          .run(4, 15, 3, t0 + 10_000, metaStep4);

        const res3 = await scanConversationDbIncremental({
          stateDb,
          sessionDbPath: cliConvDbPath,
          sessionId: "cli-db-only",
          fallbackAccountOrBypass: familyBlindId,
          familyId: FAMILY_ID,
          devicePseudonymKey: devKey,
          kE2ee: derived.kE2ee,
          nowMs: t0 + 12_000,
        });
        assert.equal(res3.skippedO1, false);
        assert.equal(res3.upsertedQueueEvents, 1);
        assert.equal(stateDb.queryLocalTotalSummary(familyBlindId).stepsCount, 3);
      } finally {
        convDb.close();
      }
    } finally {
      derived.zeroizeMasterKey();
      stateDb.close();
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("verifies quiet-sqlite-warning and zero-dep app-storage-fast leaf module", () => {
    suppressSqliteExperimentalWarning();
    const fastSrc = fs.readFileSync(
      path.resolve(import.meta.dirname, "../src/app-storage-fast.ts"),
      "utf8",
    );
    assert.equal(/\bfrom\s+["']node:sqlite["']/.test(fastSrc), false);
    assert.equal(/\bfrom\s+["']node:net["']/.test(fastSrc), false);
    assert.equal(/\bfrom\s+["']zod["']/.test(fastSrc), false);

    const tmpDir = makeTempDir("agy-v070-fast-");
    try {
      const appDataDir = path.join(tmpDir, "roaming");
      const agyDir = path.join(appDataDir, "Antigravity");
      fs.mkdirSync(agyDir, { recursive: true });
      fs.writeFileSync(
        path.join(agyDir, "app_storage.json"),
        JSON.stringify({ "agy.onboarding.lastLoginUsername": "FastUser@Example.COM" }),
        "utf8",
      );
      const info = readAppStorageAccountInfoFastSync({ appDataDir });
      assert.match(info.localIdentityFingerprint ?? "", /^[0-9a-f]{64}$/);
      assert.ok(typeof info.mtimeMs === "number" && info.mtimeMs > 0);

      fs.writeFileSync(
        path.join(tmpDir, "active-identity.json"),
        JSON.stringify({
          schemaVersion: 1,
          localFingerprint: info.localIdentityFingerprint,
          accountBlindId: "a".repeat(64),
          mode: "authorized_family",
          detectedAtMs: Date.now(),
          appStorageMtimeMs: info.mtimeMs,
        }),
        "utf8",
      );
      const active = readActiveIdentityFastSync(tmpDir);
      assert.equal(active.tampered, false);
      assert.equal(active.identity?.mode, "authorized_family");
      assert.equal(active.identity?.localFingerprint, info.localIdentityFingerprint);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("v0.7.0 Deliverable 3: LS v2.39.0 Protobuf Tags & 16 Ported Model Enums", () => {
  it("accepts LS v2.39.0 additive tags [1,7,8,11,12] cleanly, drives drift from real failures, and resolves all 16 ported model enums", () => {
    resetGlobalLsSchemaHealth();
    const v239Blob = encodeGenMetadataBlob({
      modelEnum: 1037,
      inputTokens: 15_000,
      outputTokens: 1_200,
      cacheReadTokens: 8_000,
      thinkingTokens: 400,
      unknownUsageTags: [
        { tag: 1, value: 1037 },
        { tag: 7, value: 1 },
        { tag: 8, value: 2 },
        { tag: 11, value: 3 },
        { tag: 12, value: 4 },
      ],
    });
    const decoded = decodeGenMetadataBlob(v239Blob);
    assert.deepEqual(decoded.unknownUsageTags, []);
    assert.equal(decoded.modelName, "Claude Opus 4.5");
    assert.equal(getGlobalLsSchemaHealth().status, "ok");

    // Additive unknown tags with 0 fallbacks stay `ok`
    const additiveBlob = encodeGenMetadataBlob({
      inputTokens: 5_000,
      outputTokens: 200,
      unknownUsageTags: [
        { tag: 29, value: 1 },
        { tag: 30, value: 2 },
      ],
    });
    for (let i = 0; i < 6; i++) {
      decodeGenMetadataBlob(additiveBlob);
    }
    assert.equal(getGlobalLsSchemaHealth().status, "ok");

    // 5 consecutive real decode failures -> drift_detected
    for (let i = 0; i < 5; i++) {
      recordLsSchemaFallback();
    }
    assert.equal(getGlobalLsSchemaHealth().status, "drift_detected");
    resetGlobalLsSchemaHealth();

    // All 16 newly ported model enum IDs resolve!
    const portedIds = [
      1018, 1019, 1021, 1028, 1037, 1050, 1198, 1322,
      1400, 1403, 1404, 1405, 1438, 1534, 1578, 1681,
    ];
    for (const id of portedIds) {
      assert.ok(KNOWN_AGY_MODEL_ENUMS.has(id), `Missing enum ${id}`);
      assert.ok(resolveAgyModelEnum(id), `resolveAgyModelEnum(${id}) returned null`);
    }
  });
});

describe("v0.7.0 Deliverable 4: Pricing Parity & Live Synced Pricing Merge", () => {
  it("matches D1 pricing for claude-opus-4-5, claude-opus-4-6, and o3, and merges live catalog updates with ETag", () => {
    for (const model of [
      "claude-opus-4-5",
      "claude-opus-4-6",
      "Claude Opus 4.5",
      "Claude Opus 4.6 (Thinking)",
    ]) {
      const p = priceTokenUsage({
        model,
        usage: {
          inputTokens: 1_000_000,
          outputTokens: 1_000_000,
          cacheReadTokens: 1_000_000,
          cacheWriteTokens: 1_000_000,
        },
      });
      // $5 + $25 + $0.50 + $6.25 = $36.75 = 36_750_000 micro-USD
      assert.equal(p.pricingStatus, "priced", `Expected ${model} priced`);
      assert.equal(p.costMicroUsd, 36_750_000, `Unexpected cost for ${model}`);
    }

    const o3 = priceTokenUsage({
      model: "o3",
      usage: {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        cacheReadTokens: 1_000_000,
        cacheWriteTokens: 1_000_000,
      },
    });
    // $2 + $8 + $0.50 + $2.00 = $12.50 = 12_500_000 micro-USD
    assert.equal(o3.pricingStatus, "priced");
    assert.equal(o3.costMicroUsd, 12_500_000);

    const synced = mergeLiveSyncedPriceCatalog({
      version: 42,
      etag: 'W/"pricing-v42"',
      source: "hub_live_etag",
      liveItems: [
        {
          modelPattern: "claude-opus-4-6",
          familyBucket: "3p",
          inputPerM: 4,
          outputPerM: 20,
          cacheReadPerM: 0.4,
          cacheWritePerM: 5,
          effectiveFromMs: 0,
        },
      ],
    });
    assert.equal(synced.persisted.version, 42);
    assert.equal(synced.persisted.etag, 'W/"pricing-v42"');
    const livePrice = priceTokenUsage({
      model: "claude-opus-4-6",
      catalog: synced.catalog,
      usage: { inputTokens: 1_000_000, outputTokens: 0 },
    });
    assert.equal(livePrice.costMicroUsd, 4_000_000);
  });
});

describe("v0.7.0 Deliverable 5: Quota Engine Fail-Closed Unlock, Clock Grace, Continuous EWMA & Per-Pool lockedBuckets", () => {
  it("keeps exhausted bucket fail-closed until RPC reports recovery, applies clock grace to personal budgets, and enforces per-pool lockedBuckets", () => {
    const nowMs = 1_765_500_000_000;

    // 1. Exhausted bucket with elapsed resetAtMs STILL stays hard-locked until RPC reports > 10_000 ppm!
    const exhaustedSnap = makeBaseSnapshot({
      buckets: [
        {
          bucketId: "3p-5h",
          window: "5h",
          displayName: "3P 5h",
          groupName: "3p",
          remainingFraction: 0,
          remainingPpm: 0,
          resetAtMs: nowMs - 10 * 60_000, // reset timestamp elapsed, but RPC still reports 0!
          resetTimeIso: new Date(nowMs - 10 * 60_000).toISOString(),
          untouched: false,
          likelyReset: false,
        },
        {
          bucketId: "gemini-5h",
          window: "5h",
          displayName: "Gemini 5h",
          groupName: "gemini",
          remainingFraction: 0.9,
          remainingPpm: 900_000,
          resetAtMs: nowMs + 3_600_000,
          resetTimeIso: new Date(nowMs + 3_600_000).toISOString(),
          untouched: false,
          likelyReset: false,
        },
      ],
    });
    const exhaustedDec = evaluateTurnGuardrail({
      state: exhaustedSnap,
      modelName: "claude-opus-4-6",
      invocationNum: 1,
      nowMs,
    });
    assert.equal(exhaustedDec.action, "block_terminate");
    assert.equal(exhaustedDec.reasonCode, "ZERO_CREDIT_BURN_HARD_LOCK");

    // 2. Personal 5h budget clock grace (`HARD_LOCK_CLOCK_GRACE_MS`)
    const graceSnap = makeBaseSnapshot({
      quotaUpdatedAtMs: nowMs,
      buckets: [], // offline: no newer official window is known
      myBucketBudgets: [
        {
          bucketId: "3p-5h",
          windowResetAtMs: nowMs - Math.floor(HARD_LOCK_CLOCK_GRACE_MS / 2), // within grace window -> STILL enforced!
          allocatedPpm: 250_000,
          burstMaxPpm: 250_000,
          approvedExtraPpm: 0,
          myUsedPpm: 260_000, // 104% utilization (>100% cap, below 120% runaway fuse)
          poolOfficialRemainingPpm: 500_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
      ],
    });
    const duringGrace = evaluateTurnGuardrail({
      state: graceSnap,
      modelName: "claude-opus-4-6",
      invocationNum: 0,
      nowMs,
    });
    assert.equal(duringGrace.action, "block_terminate");
    assert.equal(duringGrace.reasonCode, "BUDGET_100_TURN_START");

    const afterGrace = evaluateTurnGuardrail({
      state: graceSnap,
      modelName: "claude-opus-4-6",
      invocationNum: 0,
      nowMs: nowMs + HARD_LOCK_CLOCK_GRACE_MS + 1_000,
    });
    assert.equal(afterGrace.action, "allow");

    // 3. Per-pool lockedBuckets: locking "3p-5h" blocks Claude/3P while allowing Gemini!
    const poolLockSnap = makeBaseSnapshot({
      lockedBuckets: ["3p-5h"],
    });
    assert.equal(doesBucketLockApply(["3p-5h"], ["3p-5h", "3p-weekly"]), "3p-5h");
    assert.equal(doesBucketLockApply(["3p-5h"], ["gemini-5h", "gemini-weekly"]), null);
    const claudeBlocked = evaluateTurnGuardrail({
      state: poolLockSnap,
      modelName: "claude-sonnet-4-6",
      invocationNum: 1,
      nowMs,
    });
    assert.equal(claudeBlocked.action, "block_terminate");
    assert.equal(claudeBlocked.reasonCode, "POOL_BUCKET_LOCKED");

    const geminiAllowed = evaluateTurnGuardrail({
      state: poolLockSnap,
      modelName: "gemini-3.5-pro",
      invocationNum: 1,
      nowMs,
    });
    assert.equal(geminiAllowed.action, "allow");

    // Paid Prompt Credits drop remains strictly account-wide (blocks Gemini too!)
    const creditsDropSnap = makeBaseSnapshot({
      promptCreditsUnexpectedDrop: true,
    });
    const geminiBlockedByCredits = evaluateTurnGuardrail({
      state: creditsDropSnap,
      modelName: "gemini-3.5-pro",
      invocationNum: 1,
      nowMs,
    });
    assert.equal(geminiBlockedByCredits.action, "block_terminate");
    assert.equal(geminiBlockedByCredits.reasonCode, "ZERO_CREDIT_BURN_HARD_LOCK");
  });

  it("computes continuous-time EWMA burn rate with idle decay and resetAtMs shift (>60s) clearing", () => {
    const t0 = 1_765_500_000_000;
    const reset1 = t0 + 18_000_000;

    // Active burn: 50_000 ppm over 5 minutes = 10_000 ppm/min
    const activeEwma = computeBucketBurnRateEwma({
      bucketId: "3p-5h",
      samples: [
        { sampledAtMs: t0 - 10 * 60_000, remainingPpm: 800_000, resetAtMs: reset1 },
        { sampledAtMs: t0 - 5 * 60_000, remainingPpm: 750_000, resetAtMs: reset1 },
        { sampledAtMs: t0, remainingPpm: 700_000, resetAtMs: reset1 },
      ],
      currentRemainingPpm: 700_000,
      resetAtMs: reset1,
      nowMs: t0,
    });
    assert.ok(activeEwma.estBurnPpmPerMin > 9_000 && activeEwma.estBurnPpmPerMin < 11_000);

    // 20 minutes of idle later -> continuous-time decay exp(-20/10) ~ 0.135x!
    const idleEwma = computeBucketBurnRateEwma({
      bucketId: "3p-5h",
      samples: [
        { sampledAtMs: t0 - 10 * 60_000, remainingPpm: 800_000, resetAtMs: reset1 },
        { sampledAtMs: t0 - 5 * 60_000, remainingPpm: 750_000, resetAtMs: reset1 },
        { sampledAtMs: t0, remainingPpm: 700_000, resetAtMs: reset1 },
      ],
      currentRemainingPpm: 700_000,
      resetAtMs: reset1,
      nowMs: t0 + 20 * 60_000,
    });
    assert.ok(idleEwma.estBurnPpmPerMin < activeEwma.estBurnPpmPerMin * 0.25);

    // Reset boundary shift (>60s) discards prior-window burn history cleanly!
    const shiftedEwma = computeBucketBurnRateEwma({
      bucketId: "3p-5h",
      samples: [
        { sampledAtMs: t0 - 10 * 60_000, remainingPpm: 800_000, resetAtMs: reset1 },
        { sampledAtMs: t0 - 5 * 60_000, remainingPpm: 750_000, resetAtMs: reset1 },
      ],
      currentRemainingPpm: 1_000_000,
      resetAtMs: reset1 + 18_000_000,
      nowMs: t0,
    });
    assert.equal(shiftedEwma.estBurnPpmPerMin, 0);
  });
});

describe("v0.7.0 Deliverable 6: L2/L4 Integrity, Epoch Forward-Secrecy, Non-Sticky Tamper & integrityUnavailable", () => {
  it("seals buckets/zeroCreditBurnLocked/aiCredits/lsVersion, unwraps Epoch key chains, migrates v0.4 unsigned state, and clears recovered tamper state", async () => {
    const sealKey = deriveLocalSealKey(Buffer.alloc(32, 0x42), DEVICE_ID);
    const snap = makeBaseSnapshot({
      lsVersion: "2.39.0",
      zeroCreditBurnLocked: true,
      lockedBuckets: ["3p-5h"],
    });
    const mac = computeStateSealMac(
      sealKey,
      "quota-state",
      extractQuotaStateSecurityFields(snap),
    );
    assert.equal(
      verifyStateSealMac(sealKey, "quota-state", extractQuotaStateSecurityFields(snap), mac),
      true,
    );

    // Tampering buckets.remainingPpm, zeroCreditBurnLocked, lsVersion, or lockedBuckets MUST fail MAC!
    const tamperedBucket = {
      ...snap,
      buckets: snap.buckets.map((b) =>
        b.bucketId === "3p-5h" ? { ...b, remainingPpm: 999_999 } : b,
      ),
    };
    assert.equal(
      verifyStateSealMac(sealKey, "quota-state", extractQuotaStateSecurityFields(tamperedBucket), mac),
      false,
    );
    assert.equal(
      verifyStateSealMac(
        sealKey,
        "quota-state",
        extractQuotaStateSecurityFields({ ...snap, zeroCreditBurnLocked: false }),
        mac,
      ),
      false,
    );
    assert.equal(
      verifyStateSealMac(
        sealKey,
        "quota-state",
        extractQuotaStateSecurityFields({ ...snap, lsVersion: "2.40.0" }),
        mac,
      ),
      false,
    );

    // Epoch forward-secrecy chain (epoch 3 -> 2 -> 1)
    const e1 = await deriveFamilyKeys("epoch-1-secret", FAMILY_ID, 2_000);
    const e2 = await deriveFamilyKeys("epoch-2-secret", FAMILY_ID, 2_000);
    const e3 = await deriveFamilyKeys("epoch-3-secret", FAMILY_ID, 2_000);
    try {
      const wrap2To1 = await wrapEpochKey({
        familyId: FAMILY_ID,
        newEpoch: 2,
        newFamilyKey: e2.kE2ee,
        prevFamilyKey: "epoch-1-secret",
      });
      const wrap3To2 = await wrapEpochKey({
        familyId: FAMILY_ID,
        newEpoch: 3,
        newFamilyKey: e3.kE2ee,
        prevFamilyKey: "epoch-2-secret",
      });
      const chain = await unwrapEpochKeyChain({
        currentEpoch: 3,
        currentFamilyKey: "epoch-3-secret",
        familyId: FAMILY_ID,
        epochChain: [
          { epoch: 3, wrappedPrevEpochKeyBlob: wrap3To2 },
          { epoch: 2, wrappedPrevKeyBlob: wrap2To1 },
        ],
        iterations: 2_000,
      });
      assert.equal(chain.get(3), "epoch-3-secret");
      assert.equal(chain.get(2), "epoch-2-secret");
      assert.equal(chain.get(1), "epoch-1-secret");
    } finally {
      e1.zeroizeMasterKey();
      e2.zeroizeMasterKey();
      e3.zeroizeMasterKey();
    }

    // One-time v0.4 unsigned state migration + non-sticky tamper recovery
    const tmpDir = makeTempDir("agy-v070-seal-");
    try {
      // Pre-existing v0.4 unsigned quota-state.json & config.json (no sealMac, no local-seal.key)
      fs.writeFileSync(
        path.join(tmpDir, "quota-state.json"),
        JSON.stringify(makeBaseSnapshot()),
        "utf8",
      );
      const key = ensureLocalSealKeySync(tmpDir);
      const migratedSnap = JSON.parse(
        fs.readFileSync(path.join(tmpDir, "quota-state.json"), "utf8"),
      ) as QuotaStateSnapshot;
      assert.ok(typeof migratedSnap.sealMac === "string" && migratedSnap.sealMac.length === 64);
      assert.equal(
        verifyStateSealMac(
          key,
          "quota-state",
          extractQuotaStateSecurityFields(migratedSnap),
          migratedSnap.sealMac,
        ),
        true,
      );
      assert.equal(readLocalTamperStateSync(tmpDir).stateTamperCount, 0);

      // Record a tamper event, then recover cleanly via runtime.clearRecoveredTamperState()!
      recordLocalTamperEventSync(tmpDir, "quota_state_seal_mismatch");
      assert.equal(readLocalTamperStateSync(tmpDir).stateTamperCount, 1);

      const rt = new FamilyControlRuntime({
        pluginDataDir: tmpDir,
        vaultProvider: new InMemoryVaultProvider(),
      });
      try {
        const res = await rt.clearRecoveredTamperState();
        assert.equal(res.cleared, true);
        assert.equal(res.stateTamperDetected, false);
        assert.equal(readLocalTamperStateSync(tmpDir).stateTamperCount, 0);
        const cleaned = clearRecoveredTamperState(tmpDir);
        assert.equal(cleaned.stateTamperCount, 0);
      } finally {
        rt.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("v0.7.0 Deliverable 7: Private-Chat CryptoKey Caching & Cross-OS Vault", () => {
  it("decrypts 50 private ECDH chat messages with at most 1 DPAPI unprotectBytes call and clears cache on close()", async () => {
    const tmpDir = makeTempDir("agy-v070-chat-");
    const memVault = new InMemoryVaultProvider();
    let unprotectCalls = 0;
    const countingVault: VaultProvider = {
      protectBytes: (plain, entropy) => memVault.protectBytes(plain, entropy),
      unprotectBytes: (cipher, entropy) => {
        unprotectCalls += 1;
        return memVault.unprotectBytes(cipher, entropy);
      },
      saveFamilyVault: (fid, sec) => memVault.saveFamilyVault(fid, sec),
      loadFamilyVault: (fid) => memVault.loadFamilyVault(fid),
      deleteFamilyVault: (fid) => memVault.deleteFamilyVault(fid),
    };

    const derived = await deriveFamilyKeys("v070-chat-passkey", FAMILY_ID, 5_000);
    const kp = await generateDeviceEd25519KeyPair();
    const myBlindId = await computeAccountBlindId(derived.kBlind,"chat@example.test");
    fs.mkdirSync(path.join(tmpDir,"Antigravity"));
    fs.writeFileSync(path.join(tmpDir,"Antigravity","app_storage.json"),JSON.stringify({"agy.onboarding.lastLoginUsername":"chat@example.test"}));
    const roomId = "22222222-3333-4444-8555-666666666666";

    try {
      // Create local chat device key on disk via countingVault
      const memberPair = await generateMemberEcdhKeyPair();
      const entropy = Buffer.from(`agy-chat-device:${FAMILY_ID}:${myBlindId}`);
      const keyPayload = Buffer.from(
        JSON.stringify({
          jwk: memberPair.publicKeyJwk,
          pkcs8: Buffer.from(memberPair.privateKeyPkcs8Bytes).toString("base64"),
        }),
      );
      fs.writeFileSync(
        path.join(tmpDir, `chat-${myBlindId}.dpapi`),
        countingVault.protectBytes(keyPayload, entropy),
      );
      keyPayload.fill(0);

      // Wrap 1 random room key for this member and encrypt 50 private messages
      const roomKeyRaw = new Uint8Array(32).fill(0x7a);
      const wrappedKeyBlob = await wrapRoomKeyForMember({
        memberPublicKeyJwk: memberPair.publicKeyJwk,
        roomKeyRaw,
        familyId: FAMILY_ID,
        roomId,
        keyVersion: 1,
        recipientAccountBlindId: myBlindId,
      });
      const memberPrivKey = await webcrypto.subtle.importKey(
        "pkcs8",
        memberPair.privateKeyPkcs8Bytes,
        { name: "ECDH", namedCurve: "P-256" },
        false,
        ["deriveBits"],
      );
      const roomKey = await unwrapRoomKeyForMember({
        memberPrivateKey: memberPrivKey,
        wrappedKeyBlob,
        familyId: FAMILY_ID,
        roomId,
        keyVersion: 1,
        recipientAccountBlindId: myBlindId,
      });
      memberPair.zeroizePrivateKey();

      const encryptedMessages: Array<{
        msgId: string;
        roomId: string;
        senderAccountBlindId: string;
        msgKind: "text";
        keyVersion: number;
        e2eeBodyBlob: string;
        sentAtMs: number;
      }> = [];
      for (let i = 0; i < 50; i++) {
        const msgId = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
        const e2eeBodyBlob = await encryptE2eeBlob(
          roomKey,
          { text: `Private message #${i}` },
          { familyId: FAMILY_ID, recordType: "chat_msg", roomId, msgId },
        );
        encryptedMessages.push({
          msgId,
          roomId,
          senderAccountBlindId: myBlindId,
          msgKind: "text" as const,
          keyVersion: 1,
          e2eeBodyBlob,
          sentAtMs: 1_765_500_000_000 + i * 1_000,
        });
      }

      countingVault.saveFamilyVault(FAMILY_ID, {
        kMasterRaw: derived.kMasterRaw,
        ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
        createdAtMs: Date.now(),
      });

      const rt = new FamilyControlRuntime({
        pluginDataDir: tmpDir,
        appDataDir: tmpDir,
        localAppDataDir: tmpDir,
        userHomeDir: tmpDir,
        vaultProvider: countingVault,
        env:{ANTIGRAVITY_LS_ADDRESS:"127.0.0.1:40880",ANTIGRAVITY_CSRF_TOKEN:"test"},
        allowLocalhostHttp: true,
        fetchImpl: async (url) => {
          const u = String(url);
          if (u.includes(":40880/healthz")) return Response.json({});
          if (u.includes("GetUserStatus")) return Response.json({userStatus:{email:"chat@example.test"}});
          if (u.endsWith("/identity-probe")) return Response.json({ok:true,accountMatched:true,accessPolicy:"authorized",serverTimeMs:Date.now()});
          if (u.includes("/api/v1/agent/chat/messages")) {
            return new Response(JSON.stringify({ messages: encryptedMessages }), { status: 200 });
          }
          if (u.includes("/api/v1/agent/chat/rooms")) {
            return new Response(
              JSON.stringify({
                rooms: [
                  {
                    roomId,
                    e2eeRoomNameBlob: "",
                    creatorAccountBlindId: myBlindId,
                    keyVersion: 1,
                    isDefaultFamilyRoom: false,
                    memberAccountBlindIds: [myBlindId],
                    createdAtMs: 1_765_500_000_000,
                    roomKeyWraps: [
                      { keyVersion: 1, accountBlindId: myBlindId, wrappedKeyBlob },
                    ],
                  },
                ],
                familyMembers: [
                  {
                    accountBlindId: myBlindId,
                    accessPolicy: "authorized",
                    e2eeProfileBlob: null,
                    memberEcdhPublicJwk: JSON.stringify(memberPair.publicKeyJwk),
                  },
                ],
              }),
              { status: 200 },
            );
          }
          return new Response("{}", { status: 404 });
        },
      });

      try {
        // Persist enrolled config + authorized snapshot
        const cfg = rt.loadOrCreateConfig();
        fs.writeFileSync(
          rt.configPath,
          JSON.stringify({
            ...cfg,
            familyId: FAMILY_ID,
            hubApiBaseUrl: "http://127.0.0.1:19999",
          }),
          "utf8",
        );
        const verified = await rt.refreshNow({identityOnly:true});
        assert.equal(verified.mode,"authorized_family",verified.identityError);

        unprotectCalls = 0;
        const tStart = performance.now();
        const msgs = await rt.listChatMessagesDecrypted(roomId, 1, 50);
        const elapsedMs = performance.now() - tStart;

        assert.equal(msgs.length, 50);
        assert.equal(msgs[0]?.text, "Private message #0");
        assert.equal(msgs[49]?.text, "Private message #49");
        assert.equal(unprotectCalls, 1, "Expected exactly 1 DPAPI call across 50 private messages!");
        assert.ok(elapsedMs < 1_000, `Expected fast decryption, took ${elapsedMs.toFixed(1)}ms`);

        // Second call uses cached CryptoKey -> 0 additional DPAPI calls!
        await rt.listChatMessagesDecrypted(roomId, 1, 50);
        assert.equal(unprotectCalls, 1);
      } finally {
        rt.close();
      }
    } finally {
      derived.zeroizeMasterKey();
      kp.zeroizePrivateKey();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("round-trips LinuxSecretVaultProvider keyfile fallback with entropy binding", () => {
    const tmpDir = makeTempDir("agy-v070-linux-vault-");
    try {
      const vault = new LinuxSecretVaultProvider({
        vaultDir: tmpDir,
        preferLibsecret: false,
      });
      const plain = Buffer.from("super-secret-bytes-v070", "utf8");
      const entA = Buffer.from("entropy-A", "utf8");
      const entB = Buffer.from("entropy-B", "utf8");
      const sealed = vault.protectBytes(plain, entA);
      assert.deepEqual(Buffer.from(vault.unprotectBytes(sealed, entA)), plain);
      assert.throws(() => vault.unprotectBytes(sealed, entB));

      vault.saveFamilyVault(FAMILY_ID, {
        kMasterRaw: new Uint8Array(32).fill(0x11),
        ed25519PrivateKeyPkcs8: new Uint8Array(48).fill(0x22),
        createdAtMs: 1_765_500_000_000,
      });
      const loaded = vault.loadFamilyVault(FAMILY_ID);
      assert.ok(loaded);
      assert.equal(loaded.kMasterRaw[0], 0x11);
      assert.equal(loaded.ed25519PrivateKeyPkcs8[0], 0x22);
      assert.equal(vault.deleteFamilyVault(FAMILY_ID), true);
      assert.equal(vault.loadFamilyVault(FAMILY_ID), null);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("v0.7.0 Deliverable 8: Canonical PLUGIN_DATA Migration, WAL Checkpointing, Loopback HTTPS LS, Masked Profiles & Test Audit Isolation", () => {
  it("resolves canonical OS PLUGIN_DATA, non-destructively copy-migrates legacy files once, masks account-profiles emails, and isolates audit path in NODE_TEST_CONTEXT", () => {
    const tmpHome = makeTempDir("agy-v070-d8-");
    try {
      const localAppData = path.join(tmpHome, "LocalAppData");
      assert.equal(
        resolveCanonicalPluginDataDir({
          platform: "win32",
          userHomeDir: tmpHome,
          localAppDataDir: localAppData,
          env: {},
        }),
        path.join(localAppData, "agy-family-control", "state"),
      );
      assert.equal(
        resolveCanonicalPluginDataDir({
          platform: "darwin",
          userHomeDir: tmpHome,
          env: {},
        }),
        path.join(tmpHome, "Library", "Application Support", "agy-family-control", "state"),
      );
      assert.equal(
        resolveCanonicalPluginDataDir({
          platform: "linux",
          userHomeDir: tmpHome,
          env: { XDG_STATE_HOME: path.join(tmpHome, "xdg-state") },
        }),
        path.join(tmpHome, "xdg-state", "agy-family-control"),
      );
      assert.equal(
        resolveCanonicalPluginDataDir({
          platform: "linux",
          userHomeDir: tmpHome,
          env: {},
        }),
        path.join(tmpHome, ".local", "state", "agy-family-control"),
      );
      assert.equal(
        resolveCanonicalPluginDataDir({
          env: { AGY_FC_DATA_DIR_OVERRIDE: path.join(tmpHome, "custom-override") },
        }),
        path.resolve(path.join(tmpHome, "custom-override")),
      );
      assert.equal(
        resolveCanonicalPluginDataDir({
          env: { AGY_FC_STATE_DIR: path.join(tmpHome, "state-dir-override") },
        }),
        path.resolve(path.join(tmpHome, "state-dir-override")),
      );
      assert.equal(
        resolveDefaultOutboundAuditLogPath(
          { XDG_STATE_HOME: path.join(tmpHome, "xdg-state") },
          { platform: "linux", userHomeDir: tmpHome },
        ),
        path.join(tmpHome, "xdg-state", "agy-family-control", "audit", "outbound-audit.jsonl"),
      );
      assert.equal(
        resolveDefaultOutboundAuditLogPath(
          {},
          { platform: "linux", userHomeDir: tmpHome },
        ),
        path.join(tmpHome, ".local", "state", "agy-family-control", "audit", "outbound-audit.jsonl"),
      );

      // Seed legacy ~/.gemini/antigravity/plugin_data/agy-family-control/config.json
      const legacyDir = path.join(
        tmpHome,
        ".gemini",
        "antigravity",
        "plugin_data",
        "agy-family-control",
      );
      fs.mkdirSync(legacyDir, { recursive: true });
      fs.writeFileSync(
        path.join(legacyDir, "config.json"),
        JSON.stringify({ schemaVersion: 2, deviceId: DEVICE_ID }),
        "utf8",
      );

      const resolved1 = resolveRuntimeDirectories({
        platform: "win32",
        userHomeDir: tmpHome,
        localAppDataDir: localAppData,
        env: {},
      });
      assert.deepEqual(resolved1.migratedFiles, ["config.json"]);
      assert.equal(fs.existsSync(path.join(resolved1.pluginDataDir, "config.json")), true);
      // Non-destructive: legacy file remains intact!
      assert.equal(fs.existsSync(path.join(legacyDir, "config.json")), true);

      // Second call skips migration since canonical dir is no longer empty!
      const resolved2 = resolveRuntimeDirectories({
        platform: "win32",
        userHomeDir: tmpHome,
        localAppDataDir: localAppData,
        env: {},
      });
      assert.deepEqual(resolved2.migratedFiles, []);

      // account-profiles.json masks emails on disk while keeping profileKey & alias lookups working
      const profilesPath = path.join(tmpHome, "account-profiles.json");
      const rawEmail = "alice.secret@example.com";
      const key = deriveLocalProfileKey(rawEmail);
      const store = upsertLocalAccountProfile(profilesPath, {
        email: rawEmail,
        alias: "Primary",
        buckets: [],
      });
      assert.equal(store.activeProfileKey, key);
      assert.equal(store.profiles[0]?.email, "ali***@example.com");
      const diskText = fs.readFileSync(profilesPath, "utf8");
      assert.equal(diskText.includes("alice.secret"), false);
      assert.equal(readLocalAccountProfiles(profilesPath).profiles[0]?.profileKey, key);

      // NODE_TEST_CONTEXT redirects default audit log path to os.tmpdir()
      const testAuditPath = resolveDefaultOutboundAuditLogPath();
      assert.ok(
        path.resolve(testAuditPath).toLowerCase().startsWith(path.resolve(os.tmpdir()).toLowerCase()),
        `Expected test audit path under os.tmpdir(), got ${testAuditPath}`,
      );

      // WAL checkpoint runs cleanly
      const db = new LocalStateDatabase(path.join(tmpHome, "wal-test"));
      const passive = db.checkpointWal("PASSIVE");
      assert.equal(passive.busy, 0);
      db.close();
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("discovers and calls loopback self-signed HTTPS Language Server when httpPort is absent", async () => {
    const tmpHome = makeTempDir("agy-v070-https-ls-");
    const { key, cert } = createLoopbackSelfSignedCert();
    const server = https.createServer({ key, cert }, (req, res) => {
      if (req.url === "/healthz") {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("ok");
        return;
      }
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              name: "HTTPS User",
              email: "https.user@example.com",
              planStatus: { availablePromptCredits: 250 },
            },
          }),
        );
        return;
      }
      res.writeHead(404).end();
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const httpsPort = (server.address() as AddressInfo).port;

    try {
      const daemonDir = path.join(tmpHome, ".gemini", "antigravity", "daemon");
      fs.mkdirSync(daemonDir, { recursive: true });
      fs.writeFileSync(
        path.join(daemonDir, `hub_${process.pid}.json`),
        JSON.stringify({
          pid: process.pid,
          httpsPort,
          lsVersion: "2.39.0",
          csrfToken: "csrf-https-token",
        }),
        "utf8",
      );

      // No custom fetchImpl -> exercises real node:https loopback self-signed TLS path!
      const conn = await discoverLocalLanguageServer({
        userHomeDir: tmpHome,
        env: {},
        healthTimeoutMs: 2_000,
      });
      assert.ok(conn, "Expected HTTPS loopback LS discovery to succeed");
      assert.equal(conn.baseUrl, `https://127.0.0.1:${httpsPort}`);

      const status = await getUserStatusAndBlindIdentity(conn, {
        lsOptions: { userHomeDir: tmpHome, env: {}, rpcTimeoutMs: 2_000 },
      });
      assert.equal(status.signedIn, true);
      assert.equal(status.credits.availablePromptCredits, 250);
    } finally {
      server.close();
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});

it("checks release redirects over an authenticated proxy without following or forwarding credentials", async t => {
  if (typeof tls.setDefaultCACertificates !== "function") return t.skip("requires local test CA support");
  // Never bypass the in-process test proxy, even on hosts with a global NO_PROXY rule.
  for (const key of ["NO_PROXY", "no_proxy"]) {
    const original = process.env[key];
    process.env[key] = "";
    t.after(() => { if (original === undefined) delete process.env[key]; else process.env[key] = original; });
    if (process.platform === "win32") break;
  }
  const old = tls.getCACertificates();
  const cert = createLoopbackSelfSignedCert("github.com");
  const proxy = http.createServer();
  const target = https.createServer(cert, (req, res) => {
    assert.equal(req.headers["proxy-authorization"], undefined);
    if (req.url === "/latest") res.writeHead(302, {location:"https://example.test/untrusted"});
    res.end("bounded payload");
  });
  let tunnels = 0;
  proxy.on("connect", (req, socket) => {
    tunnels++;
    assert.equal(req.url, "github.com:443");
    assert.equal(req.headers["proxy-authorization"], "Basic " + Buffer.from("demo:pw@1").toString("base64"));
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    target.emit("connection", socket);
  });
  await new Promise<void>(resolve => proxy.listen(0, "127.0.0.1", resolve));
  t.after(() => { tls.setDefaultCACertificates(old); proxy.close(); target.close(); });
  tls.setDefaultCACertificates([cert.cert]);
  const proxyUrl = "http://demo:pw%401@127.0.0.1:" + (proxy.address() as AddressInfo).port;
  const get = (targetUrl: string, maxBytes = 128) => fetchReleaseResource({targetUrl, proxyUrl,
    maxBytes, signal: AbortSignal.timeout(3000)});
  const result = await get("https://github.com/latest");
  assert.equal(result.status, 302);
  assert.equal(result.headers.get("location"), "https://example.test/untrusted");
  await assert.rejects(get(result.headers.get("location")!), /Unexpected release host/);
  await assert.rejects(get("https://github.com/download", 4), /size limit/);
  assert.equal(await (await get("https://github.com/download")).text(), "bounded payload");
  assert.equal(tunnels, 3);
});

it("authenticates only the CONNECT hop, including escaped credentials and 407s", async (t) => {
  const dir = makeTempDir("agy-proxy-");
  const auditFilePath = path.join(dir, "audit.jsonl");
  const proxy = http.createServer();
  const cert = createLoopbackSelfSignedCert("hub.example.test");
  const origin = https.createServer(cert, (req, res) => {
    assert.equal(req.headers["proxy-authorization"], undefined);
    assert.equal(req.url, "/healthz");
    res.end("origin reached");
  });
  const expected = Buffer.from("demo:pa@ss:word%1").toString("base64");
  proxy.on("connect", (req, socket) => {
    assert.equal(req.url, "hub.example.test:443");
    if (req.headers["proxy-authorization"] !== `Basic ${expected}`) {
      socket.end("HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic\r\n\r\n");
      return;
    }
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    origin.emit("connection", socket);
  });
  await new Promise<void>(resolve => proxy.listen(0, "127.0.0.1", resolve));
  t.after(() => { proxy.close(); origin.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const port = (proxy.address() as AddressInfo).port;
  const request = (auth: string) => auditedFetch({ method: "GET", url: "https://hub.example.test/healthz",
    proxyUrl: `http://${auth}127.0.0.1:${port}`, auditFilePath, timeoutMs: 3000 });
  assert.equal(normalizeProxyUrl("http://a:%0d%0a@localhost:8888"), null);
  await assert.rejects(request(""), /407/);
  await assert.rejects(request("demo:invalid@"), /407/);
  if (typeof tls.setDefaultCACertificates === "function") {
    const previous = tls.getCACertificates();
    try {
      tls.setDefaultCACertificates([cert.cert]);
      const result = await request("demo:pa%40ss%3Aword%251@");
      assert.equal(result.proxyUsed, true);
      assert.equal(await result.response?.text(), "origin reached");
    } finally { tls.setDefaultCACertificates(previous); }
  }
  const audit = fs.readFileSync(auditFilePath, "utf8");
  assert.match(audit, /407/);
  assert.ok(!audit.includes(expected) && !audit.includes("demo") && !audit.includes("pa%40"));
});

describe("v0.7.0 Deliverable 9: Auth-Gated Enroll, Dead-Letter Quarantine, 426/401/403, detailCode, sessionWatermarks & WS Resilience", () => {
  for (const altered of [false, true]) {
    it(`first enrollment preserves integrity of a ${altered ? "modified" : "valid"} local snapshot`, async () => {
      const home = makeTempDir("agy-enroll-seal-");
      const pluginDataDir = path.join(home, "state");
      const rt = new FamilyControlRuntime({
        pluginDataDir, userHomeDir: home, appDataDir: home, env: {},
        pluginRootDir: path.resolve(import.meta.dirname, "../../.."),
        vaultProvider: new InMemoryVaultProvider(),
        fetchImpl: async () => Response.json({ enrolled: true }),
      });
      try {
        const oldKey = ensureLocalSealKeySync(pluginDataDir);
        const heartbeat = { version: "0.7.1", hookSeq: 42, lastTriggeredAtMs: Date.now(), lastEvent: "Stop", pid: 1234 };
        fs.writeFileSync(path.join(pluginDataDir, "hook-heartbeat.json"), JSON.stringify({ ...heartbeat,
          sealMac: computeStateSealMac(oldKey, "hook-heartbeat", extractHookHeartbeatSecurityFields(heartbeat)) }));
        const local = await rt.getSnapshot();
        assert.ok(local.sealMac);
        if (altered) {
          fs.writeFileSync(path.join(pluginDataDir, "quota-state.json"),
            JSON.stringify({ ...local, sealMac: "0".repeat(64) }));
        }
        await rt.enrollFamilyHub({
          endpointUrl: "https://hub.example.com", familyId: FAMILY_ID,
          familyPasskey: "test-only-passkey", enrollmentCode: "ENROLL-CODE-V070",
        });
        const migrated = readHookHeartbeatSync(pluginDataDir)!;
        assert.equal(migrated.hookSeq, 42);
        assert.equal(verifyStateSealMac(readLocalSealKeySync(pluginDataDir)!, "hook-heartbeat",
          extractHookHeartbeatSecurityFields(migrated), migrated.sealMac), true);
        assert.equal((await rt.getSnapshot()).stateTamperDetected, altered);
        assert.equal(readLocalTamperStateSync(pluginDataDir).stateTamperCount, altered ? 1 : 0);
        if (!altered) {
          recordLocalTamperEventSync(pluginDataDir, "hook_heartbeat_seal_mismatch", Date.now() - 5000);
          assert.equal((await rt.refreshNow()).stateTamperDetected, false);
          assert.equal(readLocalTamperStateSync(pluginDataDir).stateTamperCount, 0);
          // Existing 0.7.1 installations can recover after a clean recheck.
          recordLocalTamperEventSync(pluginDataDir, "quota_state_seal_mismatch");
          const file = path.join(pluginDataDir, "quota-state.json");
          const clean = fs.readFileSync(file, "utf8");
          const unsigned = JSON.parse(clean);
          delete unsigned.sealMac;
          fs.writeFileSync(file, JSON.stringify(unsigned));
          assert.equal((await rt.clearRecoveredTamperState()).cleared, false);
          fs.writeFileSync(file, clean);
          assert.equal((await rt.clearRecoveredTamperState()).cleared, true);
          assert.equal(readLocalTamperStateSync(pluginDataDir).stateTamperCount, 0);
        }
      } finally {
        rt.close();
        fs.rmSync(home, { recursive: true, force: true });
      }
    });
  }

  it("reads wrappedDataKeyBlob from POST /enroll (0 calls to /enrollment-key), omits manifestHash with integrityUnavailable:true, sends sessionWatermarks, and handles 426 & 401", async () => {
    const tmpHome = makeTempDir("agy-v070-d9-rt-");
    const pluginDataDir = path.join(tmpHome, "state");
    const appDataDir = path.join(tmpHome, "roaming");
    const brainSessionLog = path.join(
      tmpHome,
      ".gemini",
      "antigravity",
      "brain",
      "sess-wm-1",
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    );
    fs.mkdirSync(path.dirname(brainSessionLog), { recursive: true });
    fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
    fs.writeFileSync(
      path.join(appDataDir, "Antigravity", "app_storage.json"),
      JSON.stringify({ "agy.onboarding.lastLoginUsername": "wm.member@example.com" }),
      "utf8",
    );

    const passkey = "enroll-passkey-v070";
    const stableFamilyKey = "stable-data-key-v070";
    const passDerived = await deriveFamilyKeys(passkey, FAMILY_ID);
    const wrappedDataKeyBlob = await wrapSecretWithOwnerKey(
      passDerived.kE2ee,
      { familyKey: stableFamilyKey },
      "family_data_key",
      FAMILY_ID,
    );
    passDerived.zeroizeMasterKey();

    const stableDerived = await deriveFamilyKeys(stableFamilyKey, FAMILY_ID);
    const expectedBlindId = await computeAccountBlindId(
      stableDerived.kBlind,
      "wm.member@example.com",
    );
    const expectedSessionDigest = await computeSessionWatermarkDigest(
      stableDerived.kBlind,
      "sess-wm-1",
    );
    stableDerived.zeroizeMasterKey();

    // Start mock local LS server
    const lsServer = http.createServer((req, res) => {
      if (req.url === "/healthz") {
        res.writeHead(200).end("ok");
        return;
      }
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              name: "WM Member",
              email: "wm.member@example.com",
              planStatus: { availablePromptCredits: 100 },
            },
          }),
        );
        return;
      }
      if (req.url?.endsWith("/RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            buckets: [
              {
                bucketId: "3p-5h",
                remainingFraction: 0.75,
                resetTime: new Date(Date.now() + 3_600_000).toISOString(),
              },
            ],
          }),
        );
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => lsServer.listen(0, "127.0.0.1", () => resolve()));
    const lsPort = (lsServer.address() as AddressInfo).port;

    let enrollmentKeyCalls = 0;
    let pulseMode: "ok" | "426" | "401" = "ok";
    let lastPulseBody: Record<string, unknown> | null = null;

    const rt = new FamilyControlRuntime({
      pluginDataDir,
      userHomeDir: tmpHome,
      appDataDir,
      env: {
        ANTIGRAVITY_LS_ADDRESS: `http://127.0.0.1:${lsPort}`,
        ANTIGRAVITY_CSRF_TOKEN: "csrf-d9",
      },
      vaultProvider: new InMemoryVaultProvider(),
      allowLocalhostHttp: true,
      fetchImpl: async (url, init) => {
        const u = String(url);
        if (u.startsWith(`http://127.0.0.1:${lsPort}`)) {
          return globalThis.fetch(url, init);
        }
        if (u.includes("/api/v1/agent/enrollment-key")) {
          enrollmentKeyCalls += 1;
          return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
        }
        if (u.includes("/api/v1/agent/enroll")) {
          return new Response(JSON.stringify({ ok: true, wrappedDataKeyBlob }), { status: 200 });
        }
        if (u.includes("/api/v1/agent/identity-probe")) {
          return new Response(
            JSON.stringify({
              ok: true,
              accountMatched: true,
              accessPolicy: "authorized",
              serverTimeMs: Date.now(),
            }),
            { status: 200 },
          );
        }
        if (u.includes("/api/v1/sync/pulse")) {
          lastPulseBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          if (pulseMode === "426") {
            return new Response(
              JSON.stringify({
                error: "client_upgrade_required",
                minClientVersion: "0.8.0",
              }),
              { status: 426 },
            );
          }
          if (pulseMode === "401") {
            return new Response(
              JSON.stringify({ error: "device_revoked" }),
              { status: 401 },
            );
          }
          const eventsCount = Array.isArray(lastPulseBody.eventsBatch)
            ? lastPulseBody.eventsBatch.length
            : 0;
          return new Response(
            JSON.stringify({
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 3,
              serverTimeMs: Date.now(),
              myBucketBudgets: [],
              lockedBuckets: ["3p-5h"],
              peerActiveLeases: [],
              ack: { inserted: eventsCount, updated: 0, unchanged: 0 },
              nextAttestNonce: "nonce-no-root",
            }),
            { status: 200 },
          );
        }
        return new Response("{}", { status: 404 });
      },
    });

    try {
      const enrolled = await rt.enrollFamilyHub({
        endpointUrl: "http://127.0.0.1:19876",
        familyId: FAMILY_ID,
        familyPasskey: passkey,
        enrollmentCode: "ENROLL-CODE-V070",
      });
      assert.equal(enrolled.enrolled, true);
      assert.equal(enrollmentKeyCalls, 0, "MUST NOT call unauthenticated /enrollment-key!");
      const firstPulse = lastPulseBody as Record<string, unknown> | null;
      assert.ok(firstPulse);
      assert.equal(firstPulse.activeAccountBlindId, expectedBlindId);
      assert.equal(firstPulse.sessionWatermarks, undefined);
      // Write a transcript step after enrollment time
      fs.writeFileSync(
        brainSessionLog,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "claude-opus-4-6",
          created_at: new Date().toISOString(),
          input_tokens: 5_000,
          output_tokens: 500,
        })}\n`,
        "utf8",
      );

      // Refresh again (now replying to nextAttestNonce WITHOUT pluginRootDir!) -> integrityUnavailable: true, NO manifestHash!
      const snapOk = await rt.refreshNow();
      assert.deepEqual(snapOk.lockedBuckets, ["3p-5h"]);
      const secondPulse = lastPulseBody as Record<string, unknown> | null;
      assert.deepEqual(secondPulse?.sessionWatermarks, [{sessionDigest:expectedSessionDigest,totalTokens:5500}]);
      const ci = secondPulse?.clientIntegrity as Record<string, unknown> | undefined;
      assert.ok(ci);
      assert.equal(ci.clientVersion, CORE_CLIENT_VERSION);
      assert.equal(ci.integrityUnavailable, true);
      assert.equal("manifestHash" in ci, false);

      // HTTP 426 -> upgradeRequired + minClientVersion
      pulseMode = "426";
      const snap426 = await rt.refreshNow();
      assert.equal(snap426.syncHealth?.upgradeRequired, true);
      assert.equal(snap426.syncHealth?.minClientVersion, "0.8.0");

      // Permanent HTTP 401 -> authRevoked
      pulseMode = "401";
      const snap401 = await rt.refreshNow();
      assert.equal(snap401.syncHealth?.authRevoked, true);
    } finally {
      rt.close();
      lsServer.close();
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("quarantines corrupt and oversized (>63.5 KiB) queue rows into dead_letter while draining healthy events, and sanitizes detailCode", async () => {
    const tmpDir = makeTempDir("agy-v070-dlq-");
    const stateDb = new LocalStateDatabase(tmpDir);
    const kp = await generateDeviceEd25519KeyPair();
    const accountBlindId = "a".repeat(64);
    const nowMs = 1_765_600_000_000;

    try {
      // 1. Corrupt JSON row -> quarantined on dequeue!
      stateDb.db
        .prepare(
          `INSERT INTO outbound_events_queue
             (event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json, payload_hash)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run("b".repeat(64), accountBlindId, "3p-5h", nowMs, "{not-valid-json", "c".repeat(64));

      // 2. Oversized (> 63.5 KiB) schema-valid row -> quarantined by sendStatelessSyncPulse so healthy row drains!
      const hugeBlob = `v1.${"A".repeat(16)}.${"B".repeat(64_000)}`;
      const oversizedEvent = {
        eventId: "d".repeat(64),
        accountBlindId,
        bucketId: "3p-5h",
        occurredMinuteMs: nowMs + 60_000,
        windowResetAtMs: nowMs + 18_000_000,
        totalTokens: 1_000,
        costMicroUsd: 1_000,
        pricingStatus: "priced" as const,
        e2eeDetailBlob: hugeBlob,
        payloadHash: "e".repeat(64),
      };
      stateDb.db
        .prepare(
          `INSERT INTO outbound_events_queue
             (event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json, payload_hash)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          oversizedEvent.eventId,
          accountBlindId,
          "3p-5h",
          oversizedEvent.occurredMinuteMs,
          JSON.stringify(oversizedEvent),
          oversizedEvent.payloadHash,
        );

      // 3. Healthy event row -> MUST drain successfully!
      const healthyEvent = {
        eventId: "f".repeat(64),
        accountBlindId,
        bucketId: "3p-5h",
        occurredMinuteMs: nowMs + 120_000,
        windowResetAtMs: nowMs + 18_000_000,
        totalTokens: 2_000,
        costMicroUsd: 2_000,
        pricingStatus: "priced" as const,
        e2eeDetailBlob: null,
        payloadHash: "1".repeat(64),
      };
      stateDb.db
        .prepare(
          `INSERT INTO outbound_events_queue
             (event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json, payload_hash)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          healthyEvent.eventId,
          accountBlindId,
          "3p-5h",
          healthyEvent.occurredMinuteMs,
          JSON.stringify(healthyEvent),
          healthyEvent.payloadHash,
        );

      const sentEventIds: string[] = [];
      const ctx: SyncTransportContext = {
        hubApiBaseUrl: "http://127.0.0.1:19991",
        familyId: FAMILY_ID,
        deviceId: DEVICE_ID,
        ed25519PrivateKey: kp.privateKey,
        allowLocalhostHttp: true,
        auditFilePath: path.join(tmpDir, "audit.jsonl"),
        fetchImpl: async (url, init) => {
          const u = String(url);
          if (u.includes("/api/v1/agent/violation")) {
            const body = JSON.parse(String(init?.body ?? "{}")) as { detailCode?: string };
            assert.ok(body.detailCode && body.detailCode.length <= 64);
            assert.match(body.detailCode, /^[a-z0-9._:-]{1,64}$/i);
            return new Response(
              JSON.stringify({
                ok: true,
                alertId: "33333333-4444-4555-8666-777777777777",
                actorRole: "member",
                serverTimeMs: nowMs,
              }),
              { status: 200 },
            );
          }
          const body = JSON.parse(String(init?.body ?? "{}")) as {
            eventsBatch: Array<{ eventId: string }>;
          };
          for (const ev of body.eventsBatch) {
            sentEventIds.push(ev.eventId);
          }
          return new Response(
            JSON.stringify({
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 1,
              serverTimeMs: nowMs,
              myBucketBudgets: [],
              peerActiveLeases: [],
              ack: { inserted: body.eventsBatch.length, updated: 0, unchanged: 0 },
            }),
            { status: 200 },
          );
        },
      };

      const res = await sendStatelessSyncPulse({
        ctx,
        mode: "authorized_family",
        activeAccountBlindId: accountBlindId,
        knownPolicyRevision: 0,
        buckets: [],
        stateDb,
        nowMs,
      });
      assert.deepEqual(sentEventIds, [healthyEvent.eventId]);
      assert.equal(res.syncedEventsCount, 1);
      assert.equal(res.deadLetteredCount, 1);
      assert.equal(stateDb.countDeadLetterOutboundEvents(accountBlindId), 2); // corrupt + oversized
      assert.equal(stateDb.countPendingOutboundEvents(accountBlindId), 0);

      // Permanent 401 does NOT mark retry backoff
      const revokedCtx: SyncTransportContext = {
        ...ctx,
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: "device_revoked" }), { status: 401 }),
      };
      await assert.rejects(
        () =>
          sendStatelessSyncPulse({
            ctx: revokedCtx,
            mode: "authorized_family",
            activeAccountBlindId: accountBlindId,
            knownPolicyRevision: 1,
            buckets: [],
            stateDb,
            nowMs,
          }),
        (err: unknown) =>
          err instanceof SyncHttpError &&
          err.statusCode === 401 &&
          err.permanentAuthRevoked === true,
      );

      // detailCode sanitization (`max(64)` + `/^[a-z0-9._:-]{1,64}$/i`)
      assert.equal(
        sanitizeViolationDetailCode("bad detail / with spaces!! " + "x".repeat(80))?.length,
        64,
      );
      await sendAgentViolationReport({
        ctx,
        accountBlindId,
        violationKind: "state_tamper_detected",
        detailCode: "tamper / invalid chars $$$ " + "z".repeat(80),
      });
    } finally {
      kp.zeroizePrivateKey();
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("applies WS full jitter, closes half-open sockets on pong watchdog timeout, and halts reconnect on auth revocation", async () => {
    // Full jitter range checks
    assert.equal(computeWsReconnectDelayMs(0, () => 0), 500);
    assert.equal(computeWsReconnectDelayMs(0, () => 1), 2_000);
    assert.equal(computeWsReconnectDelayMs(5, () => 0.5), 30_000);
    assert.equal(computeWsReconnectDelayMs(10, () => 1), 60_000);

    // Mock global WebSocket to deterministically test pong watchdog timeout & 4401 auth halt
    const OrigWebSocket = globalThis.WebSocket;
    const sockets: FakeSocket[] = [];
    class FakeSocket extends EventTarget {
      static readonly OPEN = 1;
      static readonly CLOSED = 3;
      readyState = 0;
      sent: string[] = [];
      closedWith: { code?: number; reason?: string } | null = null;
      constructor(_url: string, _protocols?: string[]) {
        super();
        sockets.push(this);
        queueMicrotask(() => {
          this.readyState = 1;
          this.dispatchEvent(new Event("open"));
        });
      }
      send(data: string) {
        this.sent.push(data);
      }
      close(code?: number, reason?: string) {
        this.readyState = 3;
        this.closedWith = { code, reason };
        const ev = Object.assign(new Event("close"), { code: code ?? 1000, reason: reason ?? "" });
        this.dispatchEvent(ev);
      }
    }

    const kp = await generateDeviceEd25519KeyPair();
    const tmpDir = makeTempDir("agy-v070-ws-");
    (globalThis as { WebSocket: unknown }).WebSocket = FakeSocket;

    try {
      const ctx: SyncTransportContext = {
        hubApiBaseUrl: "http://127.0.0.1:19992",
        familyId: FAMILY_ID,
        deviceId: DEVICE_ID,
        ed25519PrivateKey: kp.privateKey,
        allowLocalhostHttp: true,
        auditFilePath: path.join(tmpDir, "ws-audit.jsonl"),
      };

      // 1. Pong watchdog closes half-open socket when no "pong" arrives
      const ws1 = new FamilyHibernatingWsClient();
      const connected1 = await ws1.connect(ctx, "a".repeat(64), {}, {
        autoReconnect: false,
        keepaliveIntervalMs: 50,
        pongTimeoutMs: 30,
      });
      assert.equal(connected1, true);
      await new Promise((r) => setTimeout(r, 140));
      assert.ok(sockets[0]?.sent.includes("ping"));
      assert.equal(sockets[0]?.closedWith?.code, 4000);
      assert.equal(sockets[0]?.closedWith?.reason, "pong_timeout");
      ws1.disconnect();

      // 2. Auth close code 4401 halts reconnect permanently and invokes onAuthHalted
      const ws2 = new FamilyHibernatingWsClient();
      let halted = false;
      await ws2.connect(
        ctx,
        "a".repeat(64),
        {
          onAuthHalted: () => {
            halted = true;
          },
        },
        { autoReconnect: true, keepaliveIntervalMs: 5_000, pongTimeoutMs: 2_000 },
      );
      const sock2 = sockets[1]!;
      sock2.close(4401, "device_revoked");
      assert.equal(halted, true);
      assert.equal(ws2.isAuthHalted, true);
      ws2.disconnect();

      // A delayed 4401 from account A must not halt the new socket for B.
      const ws3 = new FamilyHibernatingWsClient();
      let oldCallback = false;
      await ws3.connect(ctx, "a".repeat(64), { onAuthHalted: () => { oldCallback = true; } });
      const previous = sockets.at(-1)!;
      const delayedClose = previous.close.bind(previous);
      previous.close = () => {};
      await ws3.connect(ctx, "b".repeat(64), { onRefreshRequested: async () => true });
      const newSocket = sockets.at(-1)!;
      const requestId = "12121212-3434-4545-8686-787878787878";
      newSocket.dispatchEvent(new MessageEvent("message", {
        data: JSON.stringify({ type: "REFRESH_REQUESTED", requestId }),
      }));
      await Promise.resolve();
      assert.deepEqual(JSON.parse(newSocket.sent[0]!), { type: "REFRESH_RESULT", requestId, status: "completed" });
      delayedClose(4401, "device_revoked");
      assert.equal(ws3.isConnected, true);
      assert.equal(ws3.isAuthHalted, false);
      assert.equal(oldCallback, false);
      ws3.disconnect();
    } finally {
      (globalThis as { WebSocket: unknown }).WebSocket = OrigWebSocket;
      kp.zeroizePrivateKey();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});


it("personal 25% shares: independent windows, reservations, reconciliation and rollover", () => {
  const nowMs = Date.now();
  const state = makeBaseSnapshot({inFlightReservedPpm: 500_000, lockedBuckets:["gemini-5h"]});
  const b = {bucketId:"gemini-5h",windowResetAtMs:nowMs+3_600_000,allocatedPpm:250_000,burstMaxPpm:250_000,
    approvedExtraPpm:0,myUsedPpm:482_390,poolOfficialRemainingPpm:831_767,elasticFrozen:false,hardBlockEnabled:true};
  state.myBucketBudgets = [b];
  const run = () => evaluateTurnGuardrail({state,modelName:"gemini-2.5-pro", invocationNum:0,nowMs});
  assert.equal(run().utilizationPpm,672_932);
  b.poolOfficialRemainingPpm=50_000;
  Object.assign(state.buckets.find(row => row.bucketId === b.bucketId)!, {remainingPpm:50_000,remainingFraction:0.05});
  b.myUsedPpm=100_000;
  assert.equal(run().utilizationPpm,400_000);
  b.myUsedPpm=249_999;
  assert.notEqual(run().action,"block_terminate");
  b.myUsedPpm=250_000;
  assert.equal(run().action,"block_terminate");
  b.approvedExtraPpm=50_000;
  assert.notEqual(run().action,"block_terminate");
  const weekly = {...b,bucketId:"gemini-weekly",approvedExtraPpm:0,windowResetAtMs:nowMs+5*86400000};
  state.myBucketBudgets.push(weekly);
  assert.equal(run().bindingBucketId,"gemini-weekly");
  assert.equal(run().action,"block_terminate");
  weekly.myUsedPpm=249_999;
  b.approvedExtraPpm=0;
  b.windowResetAtMs=nowMs-30_000;
  assert.notEqual(run().action,"block_terminate");
});


it("limits member estimates to same-window official consumption and retains confirmed limits on stale samples", () => {
  const nowMs = Date.now();
  const state = makeBaseSnapshot({updatedAtMs: nowMs, quotaUpdatedAtMs: nowMs - 3_722_000,
    realtimeAvailable: false, quotaSource: "desktop", lockedBuckets: ["gemini-5h"]});
  const live = state.buckets.find(row => row.bucketId === "gemini-5h")!;
  const reset = nowMs + 3_600_000;
  Object.assign(live, {remainingPpm: 923_876, remainingFraction: 0.923876, resetAtMs: reset});
  const budget = {bucketId: live.bucketId, allocatedPpm: 250_000, burstMaxPpm: 250_000,
    hardBlockEnabled: true, elasticFrozen: false, windowResetAtMs: reset, myUsedPpm: 258_489,
    poolOfficialRemainingPpm: 923_876, approvedExtraPpm: 0};
  const week = {...budget, bucketId: "gemini-weekly", windowResetAtMs: nowMs + 5*86400000,
    poolOfficialRemainingPpm: 941_482, myUsedPpm: 51_698};
  state.myBucketBudgets = [budget, week];
  const run = () => evaluateTurnGuardrail({state, modelName:"gemini-3-pro", invocationNum:0, nowMs});
  assert.equal(run().utilizationPpm, 304_496);
  assert.notEqual(run().action, "block_terminate");
  budget.poolOfficialRemainingPpm = 500_000;
  assert.equal(run().utilizationPpm, 304_496, "an older Hub reading must not override the smaller desktop bound");
  live.remainingPpm = 510_000;
  assert.notEqual(run().action, "block_terminate", "cost-only growth cannot start a lock after a 62-minute outage");
  state.confirmedMemberUsage = [{bucketId: budget.bucketId, windowResetAtMs: reset, usedPpm: 76_124}];
  assert.equal(run().utilizationPpm, 304_496);
  state.confirmedMemberUsage[0]!.usedPpm = 250_000;
  assert.equal(run().action, "block_terminate", "an already confirmed lock survives loss of connectivity");
  state.confirmedMemberUsage[0]!.windowResetAtMs -= 5 * 3600000;
  assert.notEqual(run().action, "block_terminate");
  state.quotaUpdatedAtMs = nowMs;
  assert.equal(run().action, "block_terminate");
  live.resetAtMs = reset + 5 * 3600000;
  live.remainingPpm = 1_000_000;
  assert.equal(run().utilizationPpm, 206_792, "the 5h reset preserves weekly usage");
  week.myUsedPpm = 250_000;
  week.poolOfficialRemainingPpm = 650_000;
  assert.equal(run().action, "block_terminate");
  assert.equal(run().bindingBucketId, "gemini-weekly");
  state.quotaUpdatedAtMs = 0;
  budget.allocatedPpm = 0;
  budget.burstMaxPpm = 0;
  assert.equal(run().action, "block_terminate", "explicit zero is policy, not an estimate");
  live.remainingPpm = 0;
  assert.equal(run().reasonCode, "ZERO_CREDIT_BURN_HARD_LOCK");
  state.mode = "restricted_family";
  assert.equal(run().reasonCode, "RESTRICTED_ZERO_QUOTA_ACCOUNT");
});
