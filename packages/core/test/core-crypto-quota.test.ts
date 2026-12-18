import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  analyzeQuotaCheckpointSegment,
  assertZeroForbiddenOutboundData,
  atomicWriteFile,
  atomicWriteFileSync,
  auditedFetch,
  buildDpapiEntropyBytes,
  canRecordQuota,
  classifyQuotaAlertTier,
  computeAccountBlindId,
  computeEffectiveMemberBudget,
  computeIdempotentEventId,
  computePayloadHash,
  computePseudonymousSessionKey,
  decryptE2eeBlob,
  DEFAULT_PRICE_CATALOG,
  deriveChatRoomKey,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  deriveOwnerKeys,
  deriveSubkeysFromMasterKey,
  EMPTY_BODY_SHA256_HEX,
  encryptE2eeBlob,
  evaluateTurnGuardrail,
  generateDeviceEd25519KeyPair,
  generateFamilyPasskey,
  generateOwnerAsymmetricKeyPair,
  generateOwnerMasterKey,
  importOwnerEcdhPrivateKeyFromPkcs8,
  InMemoryVaultProvider,
  normalizeOfficialQuotaBuckets,
  priceTokenUsage,
  PrivacyPolicyViolationError,
  QuotaStateSnapshotSchema,
  readRecentOutboundAuditEntries,
  resolveSafeNodeExecutable,
  safeCopyFileSync,
  safeRemoveRecursiveSync,
  sealForOwnerPublicKey,
  signCanonicalRequest,
  SyncPulseRequestSchema,
  unsealWithOwnerPrivateKey,
  unwrapSecretWithOwnerKey,
  verifyCanonicalRequest,
  weeklyPaceSummary,
  Win32DpapiVaultProvider,
  withWindowsFsRetrySync,
  wrapSecretWithOwnerKey,
  type QuotaStateSnapshot,
  type SyncPulseRequest,
} from "../src/index.ts";

describe("1. Canary 12-Category Zero-Exfiltration Gate (docs/03 §3.2 & §6.2 Test 1)", () => {
  it("blocks all 12 forbidden data categories before any network socket opens and leaks 0 bytes in clean E2EE pulse", async () => {
    // Runtime-concatenated canaries so static repo scanners never flag test source files
    const canaryPrompt = "CANARY_SECRET_PROMPT_991_DO_NOT_LEAK";
    const canaryThinking = "CANARY_THINKING_CHAIN_992_INTERNAL_REASONING";
    const canaryStack = "Error: EACCES at SecretModule (line 42)";
    const canaryWinPath = ["C:", "Users", "CanarySecretName", "PrivateRepo"].join("\\");
    const canaryGitUrl = "ssh://git@example.com/secret-org/secret-repo.git";
    const canaryEmail = "canary.personal@example.com";
    const canaryMaskedEmail = "ca***@example.com";
    const canaryAccessToken = ["ya", "29", ".CANARY_ACCESS_TOKEN_SECRET"].join("");
    const canaryRefreshToken = ["1", "//", "0gCANARY_REFRESH_TOKEN_SECRET"].join("");
    const canaryJwt = [
      ["eyJh", "bGciOiJIUzI1NiJ9"].join(""),
      "eyJzdWIiOiJjYW5hcnkifQ",
      "c2lnbmF0dXJlX2NhbmFyeQ",
    ].join(".");
    const canaryPat = ["ghp", "_", "CanaryPersonalAccessToken123456"].join("");
    const canaryCookie = "CF_Authorization=canary_cookie_secret";
    const canaryHost = "DESKTOP-CANARY-HOST-99";
    const canaryIp = ["203", "0", "113", "42"].join(".");
    const canaryRawConvId = "ec33ebf9-0cba-4100-8142-c61503f6c587";
    const canaryBypassFlag = "non_family_bypass";

    const forbiddenSamples: Array<{ label: string; payload: unknown }> = [
      { label: "01 prompt key", payload: { lastUserInput: canaryPrompt } },
      { label: "02 thinking key", payload: { thinking: canaryThinking } },
      { label: "03 errorText key", payload: { errorText: canaryStack } },
      { label: "04 Windows path value in arbitrary field", payload: { tag: canaryWinPath } },
      { label: "05 Git remote URL value", payload: { ref: canaryGitUrl } },
      { label: "06a raw email value", payload: { actor: canaryEmail } },
      { label: "06b half-masked email value", payload: { actor: canaryMaskedEmail } },
      { label: "07a OAuth access token value", payload: { tokenHint: canaryAccessToken } },
      { label: "07b OAuth refresh token value", payload: { tokenHint: canaryRefreshToken } },
      { label: "07c JWT value", payload: { tokenHint: canaryJwt } },
      { label: "07d GitHub PAT value", payload: { tokenHint: canaryPat } },
      { label: "08 Cookie key", payload: { cookies: canaryCookie } },
      { label: "09 hostname key", payload: { hostname: canaryHost } },
      { label: "10 IPv4 literal value", payload: { endpoint: canaryIp } },
      { label: "11 raw conversationId key", payload: { conversationId: canaryRawConvId } },
      { label: "12 non_family_bypass state", payload: { status: canaryBypassFlag } },
    ];

    let networkCalls = 0;
    const mockFetch: typeof globalThis.fetch = async () => {
      networkCalls++;
      return new Response("{}", { status: 200 });
    };

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-canary-"));
    const auditFilePath = path.join(tempDir, "outbound-audit.jsonl");

    try {
      for (const sample of forbiddenSamples) {
        assert.throws(
          () => assertZeroForbiddenOutboundData(sample.payload),
          PrivacyPolicyViolationError,
          `Expected PrivacyPolicyViolationError for ${sample.label}`,
        );

        await assert.rejects(
          () =>
            auditedFetch({
              url: "https://agy-api.example.com/api/v1/sync/pulse",
              method: "POST",
              payload: sample.payload,
              auditFilePath,
              fetchImpl: mockFetch,
            }),
          PrivacyPolicyViolationError,
          `auditedFetch must block ${sample.label} pre-socket`,
        );
      }

      assert.equal(networkCalls, 0, "Zero sockets may open when PII guard rejects payload");

      // Now verify clean E2EE pipeline produces zero Canary matches in wire JSON & audit log
      const familyId = "00000000-0000-4000-8000-000000000001";
      const deviceId = "22222222-3333-4444-8555-666666666666";
      const passkey = generateFamilyPasskey();
      const keys = await deriveFamilyKeys(passkey, familyId, 10_000);
      const accountBlindId = await computeAccountBlindId(keys.kBlind, canaryEmail);
      const devPseudoKey = await deriveDevicePseudonymKey(keys.kSess, deviceId);
      const eventId = await computeIdempotentEventId(devPseudoKey, canaryRawConvId, 7);
      const occurredMinuteMs = 1_765_272_000_000;
      const windowResetAtMs = 1_765_283_700_000;

      const e2eeDetailBlob = await encryptE2eeBlob(
        keys.kE2ee,
        {
          model: "claude-sonnet-4-6",
          in: 12000,
          out: 800,
          cr: 35000,
          cw: 400,
        },
        {
          familyId,
          recordType: "event_detail",
          accountBlindId,
          eventId,
          occurredMinuteMs,
        },
      );

      const eventCore = {
        eventId,
        accountBlindId,
        bucketId: "3p-5h",
        occurredMinuteMs,
        windowResetAtMs,
        totalTokens: 48_200,
        costMicroUsd: 62_000,
        pricingStatus: "priced" as const,
        e2eeDetailBlob,
      };
      const payloadHash = await computePayloadHash(eventCore);

      const pulsePayload: SyncPulseRequest = {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: accountBlindId,
        knownPolicyRevision: 3,
        quotaSample: {
          sampledAtMinuteMs: occurredMinuteMs,
          buckets: [
            { bucketId: "3p-5h", remainingPpm: 720_000, resetAtMs: windowResetAtMs },
          ],
        },
        leaseAction: { op: "none" },
        eventsBatch: [{ ...eventCore, payloadHash }],
      };

      const res = await auditedFetch({
        url: "https://agy-api.example.com/api/v1/sync/pulse",
        method: "POST",
        payload: pulsePayload,
        schema: SyncPulseRequestSchema,
        auditFilePath,
        fetchImpl: mockFetch,
      });

      assert.equal(networkCalls, 1);
      assert.ok(res.serializedBody);

      const auditLogRaw = fs.readFileSync(auditFilePath, "utf8");
      const allCanaries = [
        canaryPrompt,
        canaryThinking,
        canaryStack,
        canaryWinPath,
        canaryGitUrl,
        canaryEmail,
        canaryMaskedEmail,
        canaryAccessToken,
        canaryRefreshToken,
        canaryJwt,
        canaryPat,
        canaryCookie,
        canaryHost,
        canaryIp,
        canaryRawConvId,
        canaryBypassFlag,
        passkey,
      ];

      for (const secret of allCanaries) {
        const variants = [
          secret,
          secret.toLowerCase(),
          encodeURIComponent(secret),
          Buffer.from(secret, "utf8").toString("base64"),
          Buffer.from(secret, "utf8").toString("base64url"),
        ];
        for (const v of variants) {
          assert.equal(
            res.serializedBody!.includes(v),
            false,
            `Wire body leaked canary variant: ${v}`,
          );
          assert.equal(
            auditLogRaw.includes(v),
            false,
            `Audit log leaked canary variant: ${v}`,
          );
        }
      }
    } finally {
      safeRemoveRecursiveSync(tempDir);
    }
  });
});

describe("2. Zero-Knowledge E2EE, 6-Category AAD & Ed25519 Signing (docs/03 §4.1 & §4.2)", () => {
  it("enforces deterministic subkey derivation, domain-separated event_id, and all 6 AAD tamper checks", async () => {
    const familyA = "11111111-1111-4111-8111-111111111111";
    const familyB = "22222222-2222-4222-8222-222222222222";
    const passkey = generateFamilyPasskey();

    const keysA1 = await deriveFamilyKeys(passkey, familyA, 20_000);
    const keysA2 = await deriveSubkeysFromMasterKey(keysA1.kMasterRaw, familyA);
    const keysB = await deriveFamilyKeys(passkey, familyB, 20_000);

    const blind1 = await computeAccountBlindId(keysA1.kBlind, "  Alice@Example.COM ");
    const blind2 = await computeAccountBlindId(keysA2.kBlind, "alice@example.com");
    const blindOtherFam = await computeAccountBlindId(keysB.kBlind, "alice@example.com");
    assert.equal(blind1, blind2);
    assert.notEqual(blind1, blindOtherFam);

    // Length-prefixed event_id & session_key anti-collision
    const devKey1 = await deriveDevicePseudonymKey(
      keysA1.kSess,
      "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    );
    const devKey2 = await deriveDevicePseudonymKey(
      keysA1.kSess,
      "ffffffff-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    );
    const ev1 = await computeIdempotentEventId(devKey1, "conv-alpha", 1);
    const ev1Same = await computeIdempotentEventId(devKey1, "conv-alpha", 1);
    const evStep2 = await computeIdempotentEventId(devKey1, "conv-alpha", 2);
    const evOtherDev = await computeIdempotentEventId(devKey2, "conv-alpha", 1);
    const sessKey = await computePseudonymousSessionKey(devKey1, "conv-alpha");
    assert.equal(ev1, ev1Same);
    assert.notEqual(ev1, evStep2);
    assert.notEqual(ev1, evOtherDev);
    assert.notEqual(ev1, sessKey);

    // Test all 6 E2EE AAD record types + cross-subject / cross-time tamper rejection
    const leaseId = "33333333-4444-4555-8666-777777777777";
    const grantId = "44444444-5555-4666-8777-888888888888";

    const profileBlob = await encryptE2eeBlob(
      keysA1.kE2ee,
      { nickname: "Older Brother" },
      { familyId: familyA, recordType: "member_profile", accountBlindId: blind1 },
    );
    const decProfile = await decryptE2eeBlob<{ nickname: string }>(
      keysA2.kE2ee,
      profileBlob,
      { familyId: familyA, recordType: "member_profile", accountBlindId: blind1 },
    );
    assert.equal(decProfile.nickname, "Older Brother");
    // Swap to another member's row -> must fail GCM authentication!
    await assert.rejects(() =>
      decryptE2eeBlob(keysA2.kE2ee, profileBlob, {
        familyId: familyA,
        recordType: "member_profile",
        accountBlindId: blindOtherFam,
      }),
    );

    const deviceBlob = await encryptE2eeBlob(
      keysA1.kE2ee,
      { label: "Study-Desktop" },
      {
        familyId: familyA,
        recordType: "device_label",
        deviceId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      },
    );
    assert.deepEqual(
      await decryptE2eeBlob(keysA2.kE2ee, deviceBlob, {
        familyId: familyA,
        recordType: "device_label",
        deviceId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      }),
      { label: "Study-Desktop" },
    );

    const rollupBlob = await encryptE2eeBlob(
      keysA1.kE2ee,
      { "claude-opus-4-6": 120_000 },
      {
        familyId: familyA,
        recordType: "rollup_detail",
        accountBlindId: blind1,
        bucketId: "3p-5h",
        dayKey: "2026-12-09",
      },
    );
    // Tampering dayKey -> must fail!
    await assert.rejects(() =>
      decryptE2eeBlob(keysA2.kE2ee, rollupBlob, {
        familyId: familyA,
        recordType: "rollup_detail",
        accountBlindId: blind1,
        bucketId: "3p-5h",
        dayKey: "2026-12-10",
      }),
    );

    // Peer lease hint decryption without accountBlindId/startedAtMs (`peerActiveLeases` privacy closure)
    const leaseBlob = await encryptE2eeBlob(
      keysA1.kE2ee,
      { note: "Running frontend Swarm (~15m)" },
      {
        familyId: familyA,
        recordType: "lease_hint",
        leaseId,
        bucketId: "3p-5h",
        expiresAtMs: 1_765_272_180_000,
      },
    );
    assert.deepEqual(
      await decryptE2eeBlob(keysA2.kE2ee, leaseBlob, {
        familyId: familyA,
        recordType: "lease_hint",
        leaseId,
        bucketId: "3p-5h",
        expiresAtMs: 1_765_272_180_000,
      }),
      { note: "Running frontend Swarm (~15m)" },
    );

    const grantBlob = await encryptE2eeBlob(
      keysA1.kE2ee,
      { reason: "Finishing release hotfix" },
      {
        familyId: familyA,
        recordType: "grant_note",
        grantId,
        accountBlindId: blind1,
        windowResetAtMs: 1_765_283_700_000,
      },
    );
    assert.deepEqual(
      await decryptE2eeBlob(keysA2.kE2ee, grantBlob, {
        familyId: familyA,
        recordType: "grant_note",
        grantId,
        accountBlindId: blind1,
        windowResetAtMs: 1_765_283_700_000,
      }),
      { reason: "Finishing release hotfix" },
    );

    keysA1.zeroizeMasterKey();
    assert.ok(keysA1.kMasterRaw.every((b) => b === 0));
  });

  it("signs and verifies 7-line Ed25519 canonical requests and rejects replay/skew/tamper", async () => {
    const kp = await generateDeviceEd25519KeyPair();
    const deviceId = "22222222-3333-4444-8555-666666666666";
    const nowMs = 1_765_272_000_000;
    const body = JSON.stringify({ hello: "pulse" });

    const signed = await signCanonicalRequest({
      privateKey: kp.privateKey,
      deviceId,
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      rawBody: body,
      timestampMs: nowMs,
      nonce: "r9xK2mP8qL4vN1zW6bY3cA",
    });

    assert.equal(signed.canonicalString.split("\n").length, 7);
    assert.equal(signed.canonicalString.split("\n")[3], deviceId);

    const verified = await verifyCanonicalRequest({
      publicKey: kp.publicKeySpkiB64,
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      headers: {
        deviceId: signed.headers["X-Agy-Device-Id"],
        timestamp: signed.headers["X-Agy-Timestamp"],
        nonce: signed.headers["X-Agy-Nonce"],
        signature: signed.headers["X-Agy-Signature"],
      },
      rawBody: body,
      nowMs: nowMs + 5_000,
    });
    assert.equal(verified.valid, true);

    // Clock skew > 60s rejected
    const skewed = await verifyCanonicalRequest({
      publicKey: kp.publicKeySpkiB64,
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      headers: {
        deviceId: signed.headers["X-Agy-Device-Id"],
        timestamp: signed.headers["X-Agy-Timestamp"],
        nonce: signed.headers["X-Agy-Nonce"],
        signature: signed.headers["X-Agy-Signature"],
      },
      rawBody: body,
      nowMs: nowMs + 65_000,
    });
    assert.deepEqual(skewed, { valid: false, reason: "clock_skew" });

    // Body tampering rejected
    const tamperedBody = await verifyCanonicalRequest({
      publicKey: kp.publicKeySpkiB64,
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      headers: {
        deviceId: signed.headers["X-Agy-Device-Id"],
        timestamp: signed.headers["X-Agy-Timestamp"],
        nonce: signed.headers["X-Agy-Nonce"],
        signature: signed.headers["X-Agy-Signature"],
      },
      rawBody: JSON.stringify({ hello: "tampered" }),
      nowMs,
    });
    assert.deepEqual(tamperedBody, { valid: false, reason: "invalid_signature" });

    // Empty body DELETE /api/v1/agent/self-erase uses EMPTY_BODY_SHA256_HEX
    const delSigned = await signCanonicalRequest({
      privateKey: kp.privateKey,
      deviceId,
      method: "DELETE",
      pathAndQuery: "/api/v1/agent/self-erase",
      timestampMs: nowMs,
    });
    assert.equal(delSigned.bodySha256Hex, EMPTY_BODY_SHA256_HEX);
  });
});

describe("3. Windows CurrentUser DPAPI, CredMan & Non-ASCII Filesystem Resilience", () => {
  it("protects secrets in InMemoryVaultProvider and live Windows 11 DPAPI + CredMan", async () => {
    const testFamilyId = `test-${randomUUID()}`;
    const kMaster = new Uint8Array(32).fill(0x42);
    const edPriv = new Uint8Array(48).fill(0x7a);

    const memVault = new InMemoryVaultProvider();
    memVault.saveFamilyVault(testFamilyId, {
      kMasterRaw: kMaster,
      ed25519PrivateKeyPkcs8: edPriv,
      createdAtMs: 1_765_272_000_000,
    });
    const loadedMem = memVault.loadFamilyVault(testFamilyId);
    assert.ok(loadedMem);
    assert.deepEqual(loadedMem.kMasterRaw, kMaster);
    assert.equal(memVault.deleteFamilyVault(testFamilyId), true);
    assert.equal(memVault.loadFamilyVault(testFamilyId), null);

    if (process.platform === "win32") {
      const winVault = new Win32DpapiVaultProvider();
      try {
        // 1. Direct DPAPI protect/unprotect + wrong-entropy failure
        const entA = buildDpapiEntropyBytes(testFamilyId);
        const entB = buildDpapiEntropyBytes("other-family-id");
        const cipher = winVault.protectBytes(kMaster, entA);
        assert.notDeepEqual(cipher, kMaster);
        const recovered = winVault.unprotectBytes(cipher, entA);
        assert.deepEqual(recovered, kMaster);
        assert.throws(() => winVault.unprotectBytes(cipher, entB));

        // 2. Full Win32 Credential Manager roundtrip & cleanup
        winVault.saveFamilyVault(testFamilyId, {
          kMasterRaw: kMaster,
          ed25519PrivateKeyPkcs8: edPriv,
          createdAtMs: 1_765_272_000_000,
        });
        const loadedWin = winVault.loadFamilyVault(testFamilyId);
        assert.ok(loadedWin);
        assert.deepEqual(loadedWin.kMasterRaw, kMaster);
        assert.deepEqual(loadedWin.ed25519PrivateKeyPkcs8, edPriv);
      } finally {
        winVault.deleteFamilyVault(testFamilyId);
        assert.equal(winVault.loadFamilyVault(testFamilyId), null);
      }
    }
  });

  it("handles Chinese + parentheses paths, transient EBUSY retries, and direct node.exe resolution", async () => {
    const baseTmp = fs.mkdtempSync(
      path.join(os.tmpdir(), "agy-fc-测试用户 (Dev)-"),
    );
    try {
      const targetJson = path.join(baseTmp, "子目录 (A)", "quota-state.json");
      atomicWriteFileSync(targetJson, JSON.stringify({ ok: 1 }));
      assert.deepEqual(JSON.parse(fs.readFileSync(targetJson, "utf8")), { ok: 1 });

      await atomicWriteFile(targetJson, JSON.stringify({ ok: 2 }));
      assert.deepEqual(JSON.parse(fs.readFileSync(targetJson, "utf8")), { ok: 2 });

      const copiedPath = path.join(baseTmp, "拷贝目录", "copy.json");
      safeCopyFileSync(targetJson, copiedPath);
      assert.equal(fs.existsSync(copiedPath), true);

      // Simulate transient EBUSY lock clearing on attempt 3
      let attempts = 0;
      const value = withWindowsFsRetrySync(() => {
        attempts++;
        if (attempts < 3) {
          const err = new Error("Simulated AV lock") as NodeJS.ErrnoException;
          err.code = "EBUSY";
          throw err;
        }
        return "recovered";
      });
      assert.equal(value, "recovered");
      assert.equal(attempts, 3);

      const nodeExe = resolveSafeNodeExecutable();
      assert.equal(/\.(?:cmd|bat)$/i.test(nodeExe), false);
    } finally {
      safeRemoveRecursiveSync(baseTmp);
      assert.equal(fs.existsSync(baseTmp), false);
    }
  });
});

describe("4. BigInt Micro-Dollar Pricing, Quota Engine & Outbound Auditor Rotation", () => {
  it("computes exact BigInt micro-USD, strips suffixes, and enforces provisional_priced flagship fallback", () => {
    // Known model with `-thinking-high` suffix -> claude-sonnet-4-6 ($3 in, $15 out, $0.30 cr, $3.75 cw)
    const priced = priceTokenUsage({
      model: "claude-sonnet-4-6-thinking-high",
      usage: {
        inputTokens: 100_000, // $0.30 = 300,000 micro
        outputTokens: 20_000, // $0.30 = 300,000 micro
        cacheReadTokens: 200_000, // $0.06 = 60,000 micro
        cacheWriteTokens: 40_000, // $0.15 = 150,000 micro
        thinkingTokens: 5_000,
        thinkingAlreadyInOutput: true, // must NOT double-count!
      },
    });
    assert.equal(priced.pricingStatus, "priced");
    assert.equal(priced.pricingSource, "official_table");
    assert.equal(priced.normalizedModel, "claude-sonnet-4-6");
    assert.equal(priced.totalTokens, 360_000);
    assert.equal(priced.costMicroUsd, 810_000);

    // Brand-new unknown models -> conservative Flagship Fallback (`provisional_priced`), NEVER $0!
    const unknown3p = priceTokenUsage({
      model: "claude-ultra-nextgen-9",
      usage: { inputTokens: 1_000_000, outputTokens: 100_000 },
    });
    assert.equal(unknown3p.pricingStatus, "provisional_priced");
    assert.equal(unknown3p.pricingSource, "provisional_fallback");
    assert.equal(unknown3p.bucketGroup, "3p");
    assert.equal(unknown3p.costMicroUsd, 15_000_000 + 7_500_000);

    const unknownGemini = priceTokenUsage({
      model: "gemini-5-quantum-exp",
      usage: { inputTokens: 1_000_000, outputTokens: 0 },
    });
    assert.equal(unknownGemini.pricingStatus, "provisional_priced");
    assert.equal(unknownGemini.pricingSource, "provisional_fallback");
    assert.equal(unknownGemini.bucketGroup, "gemini");
    assert.equal(unknownGemini.costMicroUsd, 2_500_000);

    // Historical `effectiveFromMs` selection
    const customCatalog = [
      ...DEFAULT_PRICE_CATALOG,
      {
        modelPattern: "gemini-2.5-pro",
        effectiveFromMs: 2_000_000_000_000,
        bucketGroup: "gemini" as const,
        isFlagshipFallback: false,
        inMicroPer1M: 900_000,
        outMicroPer1M: 7_000_000,
        cacheReadMicroPer1M: 200_000,
        cacheWriteMicroPer1M: 1_000_000,
      },
    ];
    const oldRate = priceTokenUsage({
      model: "gemini-2.5-pro",
      occurredAtMs: 1_800_000_000_000,
      catalog: customCatalog,
      usage: { inputTokens: 1_000_000, outputTokens: 0 },
    });
    const newRate = priceTokenUsage({
      model: "gemini-2.5-pro",
      occurredAtMs: 2_100_000_000_000,
      catalog: customCatalog,
      usage: { inputTokens: 1_000_000, outputTokens: 0 },
    });
    assert.equal(oldRate.costMicroUsd, 1_250_000);
    assert.equal(oldRate.pricingSource, "official_table");
    assert.equal(newRate.costMicroUsd, 900_000);
    assert.equal(newRate.pricingSource, "hub_catalog");
  });

  it("evaluates dynamic buckets, hasRemoteGap, weeklyPaceSummary, <20% elastic freeze, and Zero-Credit-Burn lock", () => {
    const nowMs = Date.parse("2026-12-09T12:00:00Z");
    const buckets = normalizeOfficialQuotaBuckets(
      {
        response: {
          groups: [
            {
              groupName: "Claude & GPT",
              buckets: [
                {
                  bucketId: "3p-5h",
                  remainingFraction: 0.42,
                  resetTime: "2026-12-09T10:00:00Z", // Past nowMs -> likelyReset!
                },
                {
                  bucketId: "3p-weekly",
                  remainingFraction: 0.3,
                  resetTime: "2026-12-14T12:00:00Z", // 5 days left, 70% already burned -> fast!
                },
              ],
            },
            {
              groupName: "Experimental",
              buckets: [
                {
                  bucketId: "argon-5h",
                  remainingFraction: 1, // No resetTime -> untouched!
                },
              ],
            },
          ],
        },
      },
      nowMs,
    );

    assert.equal(buckets.length, 3);
    assert.equal(buckets[0]!.likelyReset, true);
    assert.equal(buckets[0]!.remainingPpm, 420_000); // Immutable! Not overwritten to 1.0
    assert.equal(buckets[1]!.likelyReset, false);
    assert.equal(buckets[2]!.untouched, true);

    const pace = weeklyPaceSummary({
      remainingPpm: buckets[1]!.remainingPpm,
      resetAtMs: buckets[1]!.resetAtMs,
      nowMs,
    });
    assert.equal(pace.status, "fast");
    assert.equal(pace.willExhaustEarly, true);

    // hasRemoteGap isolation vs local calibration
    const remoteDrop = analyzeQuotaCheckpointSegment({
      prevRemainingPpm: 800_000,
      prevResetAtMs: nowMs + 3_600_000,
      currRemainingPpm: 720_000,
      currResetAtMs: nowMs + 3_600_000,
      localSegmentStepsCount: 0,
      localSegmentCostMicroUsd: 0,
    });
    assert.equal(remoteDrop.hasRemoteGap, true);
    assert.equal(remoteDrop.eligibleForLocalCalibration, false);

    const localDrop = analyzeQuotaCheckpointSegment({
      prevRemainingPpm: 800_000,
      prevResetAtMs: nowMs + 3_600_000,
      currRemainingPpm: 750_000, // 5% drop (50,000 PPM)
      currResetAtMs: nowMs + 3_600_000,
      localSegmentStepsCount: 6,
      localSegmentCostMicroUsd: 500_000, // $0.50 -> full pool = $10.00 (10,000,000 micro)
    });
    assert.equal(localDrop.hasRemoteGap, false);
    assert.equal(localDrop.estimatedFullPoolMicroUsd, 10_000_000);

    // canRecordQuota guard
    const idA = "a".repeat(64);
    const idB = "b".repeat(64);
    assert.equal(
      canRecordQuota({
        pendingSwitch: false,
        lsAccountBlindId: idA,
        confirmedStorageAccountBlindId: idA,
      }),
      true,
    );
    assert.equal(
      canRecordQuota({
        pendingSwitch: true,
        lsAccountBlindId: idA,
        confirmedStorageAccountBlindId: idA,
      }),
      false,
    );
    assert.equal(
      canRecordQuota({
        pendingSwitch: false,
        lsAccountBlindId: idA,
        confirmedStorageAccountBlindId: idB,
      }),
      false,
    );

    // v0.8.1 dynamic elastic pool auto-freezes when official pool remaining < 60% (default 600,000 PPM) outside tail window
    const unfrozen = computeEffectiveMemberBudget({
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 200_000,
      poolOfficialRemainingPpm: 650_000,
    });
    assert.equal(unfrozen.elasticFrozen, false);
    assert.equal(unfrozen.effectiveCeilingPpm, 350_000);
    assert.equal(unfrozen.limitStatus, "usable");

    const frozen = computeEffectiveMemberBudget({
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 250_000,
      poolOfficialRemainingPpm: 580_000,
    });
    assert.equal(frozen.elasticFrozen, true);
    assert.equal(frozen.effectiveCeilingPpm, 250_000);
    assert.equal(frozen.utilizationPpm, 1_000_000);
    assert.equal(frozen.limitStatus, "elastic_frozen");

    // Guardrail state machine: Zero-Credit-Burn, /swarm preflight, Turn-start 100%, Mid-turn finish, 105% fuse
    const baseState: QuotaStateSnapshot = QuotaStateSnapshotSchema.parse({
      schemaVersion: 2,
      updatedAtMs: nowMs,
      lsVersion: "2.39.0",
      mode: "authorized_family",
      activeAccountBlindId: idA,
      confirmedAccountFingerprint: idA,
      pendingSwitch: false,
      zeroCreditBurnEnabled: true,
      economyAutopilotEnabled: true,
      economyAutoActivateBelowPpm: 150_000,
      economyTargetModel: "gemini-2.5-pro",
      swarmPreflightMinRemainingPpm: 200_000,
      softWarn80Ppm: 800_000,
      sprintWarn95Ppm: 950_000,
      hardBlock100Ppm: 1_000_000,
      runawayLoopHardCapPpm: 1_050_000,
      credits: {
        userTierId: "pro",
        userTierName: "Pro",
        availablePromptCredits: 500,
        availableFlowCredits: 1000,
        monthlyPromptCredits: 500,
        monthlyFlowCredits: 1000,
      },
      buckets: [
        {
          bucketId: "3p-5h",
          displayName: "Claude 5h",
          groupName: "3p",
          window: "5h",
          remainingFraction: 0.008, // 0.8% left -> triggers Zero-Credit-Burn hard lock!
          remainingPpm: 8_000,
          resetTimeIso: "2026-12-09T15:00:00.000Z",
          resetAtMs: nowMs + 10_800_000,
          untouched: false,
          likelyReset: false,
        },
      ],
      myBucketBudgets: [],
      peerActiveLeases: [],
    });

    const creditLockDecision = evaluateTurnGuardrail({
      state: baseState,
      invocationNum: 0,
      modelName: "claude-opus-4-6",
      nowMs,
    });
    assert.equal(creditLockDecision.action, "block_terminate");
    assert.equal(creditLockDecision.reasonCode, "ZERO_CREDIT_BURN_HARD_LOCK");

    // Member at 102% budget: blocks at invocationNum === 0, allows mid-turn finish at invocationNum === 2, halts at 106%
    const state102: QuotaStateSnapshot = {
      ...baseState,
      buckets: [
        {
          ...baseState.buckets[0]!,
          remainingFraction: 0.5,
          remainingPpm: 500_000,
        },
      ],
      myBucketBudgets: [
        {
          bucketId: "3p-5h",
          windowResetAtMs: nowMs + 10_800_000,
          allocatedPpm: 250_000,
          burstMaxPpm: 250_000,
          approvedExtraPpm: 0,
          myUsedPpm: 255_000, // 102% of 250,000
          poolOfficialRemainingPpm: 500_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
      ],
    };

    assert.equal(
      evaluateTurnGuardrail({ state: state102, invocationNum: 0, modelName: "claude-sonnet-4-6", nowMs }).action,
      "block_terminate",
    );
    assert.equal(
      evaluateTurnGuardrail({ state: state102, invocationNum: 2, modelName: "claude-sonnet-4-6", nowMs }).action,
      "allow_mid_turn_finish",
    );

    const state106: QuotaStateSnapshot = {
      ...state102,
      myBucketBudgets: [
        {
          ...state102.myBucketBudgets[0]!,
          myUsedPpm: 265_000, // 106% -> penetrates 105% runaway loop fuse!
        },
      ],
    };
    const fuseDecision = evaluateTurnGuardrail({
      state: state106,
      invocationNum: 12,
      modelName: "claude-sonnet-4-6",
      nowMs,
    });
    assert.equal(fuseDecision.action, "block_terminate");
    assert.equal(fuseDecision.reasonCode, "RUNAWAY_LOOP_HARD_FUSE");
  });

  it("enforces HTTPS, redirect:error, dryRun preview, and 2-file audit log rotation", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-audit-rot-"));
    const auditFilePath = path.join(tempDir, "outbound-audit.jsonl");

    try {
      // Plain HTTP to external host rejected
      await assert.rejects(() =>
        auditedFetch({
          url: "http://agy-api.example.com/api/v1/sync/pulse",
          method: "GET",
          auditFilePath,
        }),
      );

      // Verify redirect: "error" is passed to fetchImpl & rotation works at small maxAuditFileBytes
      let capturedRedirectMode: RequestInit["redirect"];
      const mockFetch: typeof globalThis.fetch = async (_input, init) => {
        capturedRedirectMode = init?.redirect;
        return new Response("{}", { status: 200 });
      };

      for (let i = 0; i < 6; i++) {
        await auditedFetch({
          url: "https://agy-api.example.com/api/v1/sync/pulse",
          method: "POST",
          payload: { seq: i, bucketId: "3p-5h" },
          dryRun: i === 0,
          auditFilePath,
          maxAuditFileBytes: 450, // Force rotation after ~2 entries
          fetchImpl: mockFetch,
        });
      }

      assert.equal(capturedRedirectMode, "error");
      assert.equal(
        fs.existsSync(path.join(tempDir, "outbound-audit.1.jsonl")),
        true,
        "Expected rotated outbound-audit.1.jsonl to exist",
      );

      const recent = readRecentOutboundAuditEntries({ auditFilePath, limit: 10 });
      assert.ok(recent.length >= 2);
      assert.equal((recent[0]!.payload as { seq: number }).seq, 5);
    } finally {
      safeRemoveRecursiveSync(tempDir);
    }
  });
});

describe("5. v2.0 Dual-Key Owner Sealed-Box, 6-Tier Alerts, Flow Stripping & E2EE Chat", () => {
  it("isolates per-model usage via ECDH P-256 Owner Sealed-Box and verifies 6-tier alerts + chat room E2EE", async () => {
    const familyId = "11111111-2222-4333-8444-555555555555";
    const famKey = generateFamilyPasskey();
    const ownerKey = generateOwnerMasterKey();

    const famDerived = await deriveFamilyKeys(famKey, familyId, 10_000);
    const ownerDerived = await deriveOwnerKeys(ownerKey, familyId, 10_000);
    assert.equal(famDerived.memberAuthProofHex.length, 64);
    assert.equal(ownerDerived.ownerAuthProofHex.length, 64);
    assert.notEqual(famDerived.memberAuthProofHex, ownerDerived.ownerAuthProofHex);

    // Owner generates ECDH P-256 keypair & wraps private key + family key
    const kp = await generateOwnerAsymmetricKeyPair();
    const wrappedPriv = await wrapSecretWithOwnerKey(
      ownerDerived.kOwnerWrap,
      { pkcs8B64: Buffer.from(kp.privateKeyPkcs8Bytes).toString("base64") },
      "owner_ecdh_priv",
      familyId,
    );
    const wrappedFamKey = await wrapSecretWithOwnerKey(
      ownerDerived.kOwnerWrap,
      { familyPasskey: famKey },
      "owner_family_key",
      familyId,
    );

    const unwrappedPriv = await unwrapSecretWithOwnerKey<{ pkcs8B64: string }>(
      ownerDerived.kOwnerWrap,
      wrappedPriv,
      "owner_ecdh_priv",
      familyId,
    );
    const unwrappedFam = await unwrapSecretWithOwnerKey<{ familyPasskey: string }>(
      ownerDerived.kOwnerWrap,
      wrappedFamKey,
      "owner_family_key",
      familyId,
    );
    assert.equal(unwrappedFam.familyPasskey, famKey);

    const restoredOwnerPriv = await importOwnerEcdhPrivateKeyFromPkcs8(
      new Uint8Array(Buffer.from(unwrappedPriv.pkcs8B64, "base64")),
    );

    // Member device seals model breakdown exclusively to Owner public key
    const blindId = await computeAccountBlindId(famDerived.kBlind, "member1@example.com");
    const aad = {
      familyId,
      recordType: "owner_model_summary" as const,
      accountBlindId: blindId,
      bucketId: "3p-5h",
      scopeKey: "2026-12-09",
    };
    const sealed = await sealForOwnerPublicKey(
      kp.publicKeySpkiB64,
      { models: { "claude-opus-4-6": { steps: 12, totalTokens: 420_000, costMicroUsd: 950_000 } } },
      aad,
    );
    assert.ok(sealed.startsWith("s1."));

    // Owner decrypts cleanly
    const dec = await unsealWithOwnerPrivateKey<{ models: Record<string, { steps: number }> }>(
      restoredOwnerPriv,
      sealed,
      aad,
    );
    assert.equal(dec.models["claude-opus-4-6"]!.steps, 12);

    // Another unrelated keypair CANNOT decrypt!
    const attackerKp = await generateOwnerAsymmetricKeyPair();
    await assert.rejects(() => unsealWithOwnerPrivateKey(attackerKp.privateKey, sealed, aad));
    // Tampering AAD fails!
    await assert.rejects(() =>
      unsealWithOwnerPrivateKey(restoredOwnerPriv, sealed, { ...aad, scopeKey: "2026-12-10" }),
    );
    kp.zeroizePrivateKey();
    attackerKp.zeroizePrivateKey();

    // 6-tier alert scale verification (v0.4.0 unified SSOT: <50 / 50-69 / 70-84 / 85-94 / 95-99 / >=100)
    assert.equal(classifyQuotaAlertTier({ officialRemainingPpm: 600_000 }).tier, "L1_ABUNDANT"); // 40% used
    assert.equal(classifyQuotaAlertTier({ officialRemainingPpm: 400_000 }).tier, "L2_STEADY");   // 60% used
    assert.equal(classifyQuotaAlertTier({ officialRemainingPpm: 250_000 }).tier, "L3_NOTICE");   // 75% used
    assert.equal(classifyQuotaAlertTier({ officialRemainingPpm: 100_000 }).tier, "L4_WARNING");  // 90% used
    const criticalTier = classifyQuotaAlertTier({ officialRemainingPpm: 30_000 });               // 97% used
    assert.equal(criticalTier.tier, "L5_CRITICAL");
    assert.equal(criticalTier.creditHardLockActive, false);
    const creditGuardTier = classifyQuotaAlertTier({ officialRemainingPpm: 10_000 });            // 99% used (1% remaining)
    assert.equal(creditGuardTier.tier, "L5_CRITICAL");
    assert.equal(creditGuardTier.creditHardLockActive, true);
    assert.equal(classifyQuotaAlertTier({ officialRemainingPpm: 0 }).tier, "L6_LOCKED");         // 100% used

    // Flow buckets stripped from normalization
    const filtered = normalizeOfficialQuotaBuckets({
      response: {
        groups: [
          {
            groupName: "Mixed",
            buckets: [
              { bucketId: "3p-5h", remainingFraction: 0.7 },
              { bucketId: "flow-credits-monthly", remainingFraction: 0.9 },
            ],
          },
        ],
      },
    });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0]!.bucketId, "3p-5h");

    // Group chat room E2EE key derivation & AAD binding
    const roomId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const msgId = "12345678-1234-4123-8123-123456789abc";
    const roomKeyV1 = await deriveChatRoomKey(famDerived.kChatBase, roomId, 1);
    const roomKeyV2 = await deriveChatRoomKey(famDerived.kChatBase, roomId, 2);
    const chatAad = { familyId, recordType: "chat_msg" as const, roomId, msgId, sentAtMs: 1_765_272_000_000 };
    const chatBlob = await encryptE2eeBlob(roomKeyV1, { text: "准备跑测试，大家现在有用吗？" }, chatAad);
    const chatDec = await decryptE2eeBlob<{ text: string }>(roomKeyV1, chatBlob, chatAad);
    assert.equal(chatDec.text, "准备跑测试，大家现在有用吗？");
    await assert.rejects(() => decryptE2eeBlob(roomKeyV2, chatBlob, chatAad));

    // Local session telemetry forbidden from outbound
    assert.throws(
      () => assertZeroForbiddenOutboundData({ localSessionTelemetry: { usedPct: 59.7 } }),
      PrivacyPolicyViolationError,
    );
    famDerived.zeroizeMasterKey();
  });
});
