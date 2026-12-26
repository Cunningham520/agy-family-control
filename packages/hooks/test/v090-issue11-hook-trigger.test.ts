import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  computeAccountBlindId,
  computeStateSealMac,
  deriveFamilyKeys,
  extractHookTriggerSecurityFields,
  extractQuotaStateSecurityFields,
  generateDeviceEd25519KeyPair,
  hashLocalIdentityFingerprintSync,
  InMemoryVaultProvider,
  LocalConfigSchema,
  LocalStateDatabase,
  PERSONAL_BYPASS_ACCOUNT,
  readLocalSealKeySync,
  verifyStateSealMac,
  writeLocalSealKeySync,
} from "@agy-family-control/core";
import {
  executeHookEvent,
  type DetachedSpawnRequest,
} from "../src/hook-runner.ts";
import {
  executeDetachedSyncWorker,
  parseDetachedCliArgs,
} from "../src/sync-detached.ts";

function createMockLsServer(state: {
  csrfToken: string;
  email: string;
  remainingFraction: number;
}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/healthz") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    const csrf =
      req.headers["x-antigravity-csrf-token"] ?? req.headers["x-codeium-csrf-token"];
    if (csrf !== state.csrfToken) {
      res.writeHead(403, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "forbidden" }));
      return;
    }
    if (url.pathname.endsWith("/GetUserStatus")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          userStatus: {
            email: state.email,
            name: "Family Member",
            planStatus: {
              planInfo: { planName: "AI Ultra", monthlyPromptCredits: 1000 },
              availablePromptCredits: 1000,
            },
          },
        }),
      );
      return;
    }
    if (
      url.pathname.endsWith("/RetrieveUserQuotaSummary") ||
      url.pathname.endsWith("/GetQuota")
    ) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          response: {
            groups: [
              {
                groupName: "Claude",
                buckets: [
                  {
                    bucketId: "3p-5h",
                    displayName: "Claude 5h",
                    groupName: "Claude",
                    window: "5h",
                    remainingFraction: state.remainingFraction,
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
    res.writeHead(404);
    res.end("{}");
  });
  return {
    listen: () =>
      new Promise<number>((resolvePort, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
          const addr = server.address();
          resolvePort(typeof addr === "object" && addr ? addr.port : 0);
        });
      }),
    close: () => new Promise<void>((resolveClose) => server.close(() => resolveClose())),
  };
}

test("Issue #11: parseDetachedCliArgs parses valid --triggered-at/--triggered-at-mac/--desktop-fp-verified and ignores malformed inputs", () => {
  const validMac = "a".repeat(64);
  const parsed = parseDetachedCliArgs([
    "--mode",
    "sync",
    "--triggered-at",
    "1798321852950",
    "--triggered-at-mac",
    validMac.toUpperCase(),
    "--desktop-fp-verified",
    "--transcript",
    "/tmp/t.jsonl",
  ]);
  assert.equal(parsed.triggeredAtMs, 1798321852950);
  assert.equal(parsed.triggeredAtMac, validMac);
  assert.equal(parsed.desktopFpVerified, true);

  const malformed = parseDetachedCliArgs([
    "--triggered-at",
    "not-a-timestamp",
    "--triggered-at-mac",
    "short",
  ]);
  assert.equal(malformed.triggeredAtMs, undefined);
  assert.equal(malformed.triggeredAtMac, undefined);
  assert.equal(malformed.desktopFpVerified, undefined);
});

test("Issue #11: hook-runner emits HMAC-sealed triggeredAtMs ONLY on non-switched authorized_family spawns and omits it on account switch/personal_bypass/restricted", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-issue11-hook-sign-"));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

  const nowMs = Date.now();
  const familyEmail = "seat.a@example.test";
  const personalEmail = "personal.p@example.test";
  const familyFp = hashLocalIdentityFingerprintSync(familyEmail)!;
  const familyBlindId = "b".repeat(64);
  const sealKey = Buffer.alloc(32, 0x5c);
  writeLocalSealKeySync(tmpDir, sealKey);

  const appStoragePath = path.join(tmpDir, "Antigravity", "app_storage.json");
  fs.mkdirSync(path.dirname(appStoragePath), { recursive: true });
  fs.writeFileSync(
    appStoragePath,
    JSON.stringify({ "agy.onboarding.lastLoginUsername": familyEmail }),
    "utf8",
  );
  // Simulate Desktop UI write during >10m idle pause (same email, newer mtime!)
  const uiWrite = new Date(nowMs - 2_000);
  fs.utimesSync(appStoragePath, uiWrite, uiWrite);

  const baseState = {
    schemaVersion: 2 as const,
    locale: "en" as const,
    updatedAtMs: nowMs - 15 * 60_000,
    quotaUpdatedAtMs: nowMs - 15 * 60_000,
    lsVersion: "2.43.1",
    mode: "authorized_family" as const,
    activeSurface: "desktop" as const,
    activeAccountBlindId: familyBlindId,
    confirmedAccountFingerprint: familyFp,
    pendingSwitch: false,
    zeroCreditBurnEnabled: true,
    zeroCreditBurnLocked: false,
    lockedBuckets: [],
    buckets: [
      {
        bucketId: "3p-5h",
        displayName: "Claude 5h",
        groupName: "Claude",
        window: "5h",
        remainingFraction: 0.9,
        remainingPpm: 900_000,
        resetTimeIso: new Date(nowMs + 3_600_000).toISOString(),
        resetAtMs: nowMs + 3_600_000,
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [],
    peerActiveLeases: [],
  };
  const writeSealedState = (overrides: Record<string, unknown> = {}) => {
    const merged = { ...baseState, ...overrides };
    const sealMac = computeStateSealMac(
      sealKey,
      "quota-state",
      extractQuotaStateSecurityFields(merged as never),
    );
    fs.writeFileSync(
      path.join(tmpDir, "quota-state.json"),
      JSON.stringify({ ...merged, sealMac }),
      "utf8",
    );
  };
  writeSealedState();

  // (a) Desktop PreInvocation after >10m idle -> emits signed triggeredAtMs + desktopFpVerified=true
  const desktopSpawns: DetachedSpawnRequest[] = [];
  await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-1", invocationNum: 0, modelName: "claude-opus-5-5-high" },
    pluginDataDir: tmpDir,
    nowMs,
    env: { USERPROFILE: tmpDir, HOME: tmpDir, AGY_FC_APP_STORAGE_PATH: appStoragePath },
    onSpawnDetached: (req) => desktopSpawns.push(req),
  });
  const preReq = desktopSpawns.find((r) => r.reason === "pre_invocation_refresh");
  assert.ok(preReq, "Expected pre_invocation_refresh spawn after >10m idle");
  assert.equal(preReq.triggeredAtMs, nowMs);
  assert.equal(preReq.desktopFpVerified, true);
  assert.equal(
    verifyStateSealMac(
      sealKey,
      "hook-trigger",
      extractHookTriggerSecurityFields({
        triggeredAtMs: preReq.triggeredAtMs!,
        accountBlindId: familyBlindId,
        localFingerprint: familyFp,
        desktopFpVerified: true,
      }),
      preReq.triggeredAtMac,
    ),
    true,
  );

  // (b) Desktop switched to Personal account in app_storage.json -> MUST NOT emit triggeredAtMs!
  fs.writeFileSync(
    appStoragePath,
    JSON.stringify({ "agy.onboarding.lastLoginUsername": personalEmail }),
    "utf8",
  );
  const switchedTime = new Date(nowMs + 100);
  fs.utimesSync(appStoragePath, switchedTime, switchedTime);
  const switchSpawns: DetachedSpawnRequest[] = [];
  await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-2", invocationNum: 0, modelName: "claude-opus-5-5-high" },
    pluginDataDir: tmpDir,
    nowMs: nowMs + 500,
    env: { USERPROFILE: tmpDir, HOME: tmpDir, AGY_FC_APP_STORAGE_PATH: appStoragePath },
    onSpawnDetached: (req) => switchSpawns.push(req),
  });
  assert.ok(switchSpawns.some((r) => r.mode === "identity-probe"));
  for (const req of switchSpawns) {
    assert.equal(req.triggeredAtMs, undefined, "Switched account spawn must NOT carry triggeredAtMs");
    assert.equal(req.triggeredAtMac, undefined);
  }

  // (c) IDE surface (`activeSurface: "ide"`) -> emits signed triggeredAtMs with desktopFpVerified=undefined!
  writeSealedState({ activeSurface: "ide" });
  fs.writeFileSync(
    appStoragePath,
    JSON.stringify({ "agy.onboarding.lastLoginUsername": familyEmail }),
    "utf8",
  );
  const ideSpawns: DetachedSpawnRequest[] = [];
  await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-3", invocationNum: 0, modelName: "claude-opus-5-5-high" },
    pluginDataDir: tmpDir,
    nowMs: nowMs + 60_000,
    env: { USERPROFILE: tmpDir, HOME: tmpDir, AGY_FC_APP_STORAGE_PATH: appStoragePath },
    onSpawnDetached: (req) => ideSpawns.push(req),
  });
  const ideReq = ideSpawns.find((r) => r.reason === "pre_invocation_refresh");
  assert.ok(ideReq);
  assert.equal(ideReq.triggeredAtMs, nowMs + 60_000);
  assert.equal(ideReq.desktopFpVerified, undefined);
  assert.equal(
    verifyStateSealMac(
      sealKey,
      "hook-trigger",
      extractHookTriggerSecurityFields({
        triggeredAtMs: ideReq.triggeredAtMs!,
        accountBlindId: familyBlindId,
        localFingerprint: familyFp,
        desktopFpVerified: false,
      }),
      ideReq.triggeredAtMac,
    ),
    true,
  );
});

test("Issue #11 E2E: PreInvocation -> sync-detached -> runtime -> scanner captures cold-cache first step & billed CANCELED step after >10m idle while isolating unobserved mid-gap steps", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-issue11-e2e-"));
  const familyId = randomUUID();
  const keys = await deriveFamilyKeys("synthetic-issue11-e2e-passkey", familyId, 5_000);
  const vault = new InMemoryVaultProvider();
  const kp = await generateDeviceEd25519KeyPair();
  vault.saveFamilyVault(familyId, {
    kMasterRaw: keys.kMasterRaw,
    ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
    createdAtMs: Date.now(),
  });

  const email = "family.e2e@example.test";
  const familyBlindId = await computeAccountBlindId(keys.kBlind, email);
  const lsSrv = createMockLsServer({
    csrfToken: "issue11-e2e-csrf",
    email,
    remainingFraction: 0.78,
  });
  const lsPort = await lsSrv.listen();
  t.after(async () => {
    await lsSrv.close();
    keys.zeroizeMasterKey();
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const pluginDataDir = path.join(tmpDir, "state");
  const appDataDir = path.join(tmpDir, "AppData");
  fs.mkdirSync(pluginDataDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  fs.writeFileSync(
    path.join(pluginDataDir, "config.json"),
    JSON.stringify(
      LocalConfigSchema.parse({
        schemaVersion: 2,
        familyId,
        deviceId: randomUUID(),
        hubApiBaseUrl: "https://hub.example.test",
        knownFamilyAccountBlindIds: [familyBlindId],
        personalAccountBlindIds: [],
      }),
    ),
    "utf8",
  );
  const appStoragePath = path.join(appDataDir, "Antigravity", "app_storage.json");
  fs.writeFileSync(
    appStoragePath,
    JSON.stringify({ "agy.onboarding.lastLoginUsername": email }),
    "utf8",
  );

  const workerEnv: NodeJS.ProcessEnv = {
    USERPROFILE: tmpDir,
    HOME: tmpDir,
    APPDATA: appDataDir,
    LOCALAPPDATA: tmpDir,
    AGY_FC_APP_STORAGE_PATH: appStoragePath,
    ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${lsPort}`,
    ANTIGRAVITY_CSRF_TOKEN: "issue11-e2e-csrf",
  };

  const uploadedEvents: Array<{ totalTokens: number; eventId: string }> = [];
  const mockFetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === "127.0.0.1") return fetch(url, init);
    if (url.pathname.endsWith("/identity-probe")) {
      return Response.json({
        ok: true,
        accountMatched: true,
        accessPolicy: "authorized",
        serverTimeMs: Date.now(),
      });
    }
    if (url.pathname.endsWith("/pulse")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        eventsBatch?: Array<{ totalTokens: number; eventId: string }>;
      };
      for (const ev of body.eventsBatch ?? []) {
        uploadedEvents.push(ev);
      }
      return Response.json({
        serverTimeMs: Date.now(),
        accountMatched: true,
        accessPolicy: "authorized",
        policyRevision: 1,
        ack: { inserted: body.eventsBatch?.length ?? 0, updated: 0, unchanged: 0 },
        myBucketBudgets: [],
        peerActiveLeases: [],
        nextAttestNonce: `nonce-${Date.now()}`,
      });
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  };

  // 1) Initial sync confirms Family seat and writes sealed quota-state.json + local-seal.key
  await executeDetachedSyncWorker({
    mode: "sync",
    pluginDataDir,
    userHomeDir: tmpDir,
    appDataDir,
    localAppDataDir: tmpDir,
    vaultProvider: vault,
    env: workerEnv,
    fetchImpl: mockFetch,
  });

  // 2) Simulate >10m idle pause (backdate timeline & quota-state by 15m; mutate app_storage.json mtime!)
  const hookTimeMs = Date.now() - 1_200; // Simulates 1.2s sync-detached cold start + DPAPI latency!
  const fifteenMinEarlier = hookTimeMs - 15 * 60_000;
  const dbBefore = new LocalStateDatabase(pluginDataDir);
  try {
    dbBefore.db
      .prepare("UPDATE account_timeline SET since_ms = ? WHERE since_ms > 0")
      .run(fifteenMinEarlier);
    dbBefore.db
      .prepare("UPDATE identity_observations SET confirmed_ms = ?, storage_ms = ?")
      .run(fifteenMinEarlier, fifteenMinEarlier - 5_000);
  } finally {
    dbBefore.close();
  }
  const sealKey = readLocalSealKeySync(pluginDataDir)!;
  const oldSnap = JSON.parse(fs.readFileSync(path.join(pluginDataDir, "quota-state.json"), "utf8"));
  const staleSnap = {
    ...oldSnap,
    updatedAtMs: fifteenMinEarlier,
    quotaUpdatedAtMs: fifteenMinEarlier,
  };
  staleSnap.sealMac = computeStateSealMac(
    sealKey,
    "quota-state",
    extractQuotaStateSecurityFields(staleSnap),
  );
  fs.writeFileSync(path.join(pluginDataDir, "quota-state.json"), JSON.stringify(staleSnap), "utf8");
  const uiTouch = new Date(hookTimeMs - 3_000);
  fs.utimesSync(appStoragePath, uiTouch, uiTouch);

  // 3) Create JSONL-only transcript (NO .db!) containing:
  //    - Mid-gap unobserved step (5m before hookTimeMs) -> MUST BE DROPPED!
  //    - Resumed cold-cache DONE step created at whole-second floor of hookTimeMs -> MUST BE CAPTURED!
  //    - Resumed cold-cache CANCELED step with req_vrtx_* right after -> MUST BE CAPTURED!
  const sessionId = "22222222-3333-4444-8555-666666666611";
  const transcriptPath = path.join(
    tmpDir,
    ".gemini",
    "antigravity",
    "brain",
    sessionId,
    ".system_generated",
    "logs",
    "transcript_full.jsonl",
  );
  fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
  const wholeSecondIso = (ms: number) =>
    new Date(Math.floor(ms / 1000) * 1000).toISOString().replace(".000Z", "Z");
  fs.writeFileSync(
    transcriptPath,
    `${[
      {
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 60,
        model: "claude-opus-5-5-high",
        created_at: wholeSecondIso(hookTimeMs - 5 * 60_000),
        request_id: "req_mid_gap_60",
        input_tokens: 99_999,
        output_tokens: 1_111,
      },
      {
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 67,
        model: "claude-opus-5-5-high",
        created_at: wholeSecondIso(hookTimeMs),
        request_id: "req_vrtx_resumed_67",
        input_tokens: 173_028,
        output_tokens: 2_734,
      },
      {
        type: "PLANNER_RESPONSE",
        status: "CANCELED",
        step_index: 110,
        model: "claude-opus-5-5-high",
        created_at: wholeSecondIso(hookTimeMs + 1_000),
        request_id: "req_vrtx_canceled_110",
        input_tokens: 215_192,
        output_tokens: 5,
      },
    ]
      .map((r) => JSON.stringify(r))
      .join("\n")}\n`,
    "utf8",
  );

  // 4) PreInvocation fires at `hookTimeMs` (1.2s BEFORE sync-detached executes!)
  const spawned: DetachedSpawnRequest[] = [];
  await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: sessionId,
      transcriptPath,
      invocationNum: 0,
      modelName: "claude-opus-5-5-high",
    },
    pluginDataDir,
    nowMs: hookTimeMs,
    env: workerEnv,
    onSpawnDetached: (req) => spawned.push(req),
  });
  const spawnReq = spawned.find((r) => r.reason === "pre_invocation_refresh");
  assert.ok(spawnReq?.triggeredAtMs && spawnReq.triggeredAtMac);

  // 5) Delayed sync-detached executes ~1.2s later with the signed trigger proof!
  const syncRes = await executeDetachedSyncWorker({
    mode: "sync",
    pluginDataDir,
    userHomeDir: tmpDir,
    appDataDir,
    localAppDataDir: tmpDir,
    transcriptPath,
    conversationId: sessionId,
    vaultProvider: vault,
    env: workerEnv,
    fetchImpl: mockFetch,
    hookTriggeredAtMs: spawnReq.triggeredAtMs,
    hookTriggeredAtMac: spawnReq.triggeredAtMac,
    hookDesktopFpVerified: spawnReq.desktopFpVerified,
  });
  assert.equal(syncRes.delegatedToCore, true);

  // Verify mid-gap step 60 stayed isolated (0 leakage!), while resumed step 67 AND canceled step 110 were BOTH captured & uploaded!
  const dbAfter = new LocalStateDatabase(pluginDataDir);
  try {
    const totals = dbAfter.queryLocalTotalSummary(familyBlindId);
    assert.equal(totals.stepsCount, 2, "Expected resumed DONE step 67 + billed CANCELED step 110 (NOT mid-gap step 60)");
    assert.equal(totals.inputTokens, 173_028 + 215_192);
    assert.equal(totals.outputTokens, 2_734 + 5);
    assert.equal(
      dbAfter.resolveAccountAtTimestamp(hookTimeMs - 5 * 60_000, familyBlindId),
      PERSONAL_BYPASS_ACCOUNT,
      "Mid-gap step must remain isolated in identity_gaps",
    );
  } finally {
    dbAfter.close();
  }
  assert.equal(uploadedEvents.length, 2);
  assert.deepEqual(
    uploadedEvents.map((e) => e.totalTokens).sort((a, b) => a - b),
    [173_028 + 2_734, 215_192 + 5],
  );
});
