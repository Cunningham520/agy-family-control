/**
 * v0.8.2 Core Runtime, Self-Boost Confirmation, Concurrent Nonce Serialization,
 * Redacted Usage Explanation, Remote Refresh Jobs, Dual-RPC 5h Reconciliation,
 * Standalone IDE `state.vscdb`, and Strict `agy --version >= 1.5.28` Tests (W4).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  assertZeroForbiddenOutboundData,
  computeAccountBlindId,
  deriveFamilyKeys,
  extractFiveHourQuotaHintsFromUserStatus,
  FamilyControlRuntime,
  generateDeviceEd25519KeyPair,
  hashLocalIdentityFingerprintSync,
  isSupportedAgyCliVersion,
  LocalConfigSchema,
  parseAgyCliVersion,
  probeQuotaViaAgyCli,
  readAppStorageAccountInfoSync,
  reconcileFiveHourQuotaWithUserStatus,
  resolveIdeStateDbPathsFast,
  runHealthDoctor,
  lanPermissionPath,
  type FamilyVaultSecrets,
  type LocalQuotaBucketState,
  type MemberBucketBudgetView,
  type VaultProvider,
} from "../src/index.ts";

const FAMILY_ID = "11111111-2222-4333-8444-555555555555";
const DEVICE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeMockVault(familyId: string, secrets: FamilyVaultSecrets): VaultProvider {
  return {
    protectBytes: (p) => new Uint8Array(p),
    unprotectBytes: (c) => new Uint8Array(c),
    saveFamilyVault: () => {},
    loadFamilyVault: (fid) =>
      fid === familyId
        ? {
            kMasterRaw: new Uint8Array(secrets.kMasterRaw),
            ed25519PrivateKeyPkcs8: new Uint8Array(secrets.ed25519PrivateKeyPkcs8),
            createdAtMs: secrets.createdAtMs,
          }
        : null,
    deleteFamilyVault: () => true,
  };
}

function makeIsolatedEnv(params: {
  homeDir: string;
  appDataDir: string;
  localAppDataDir: string;
  lsPort?: number;
  csrfToken?: string;
  extra?: NodeJS.ProcessEnv;
}): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? "",
    SYSTEMROOT: process.env.SYSTEMROOT ?? "C:\\Windows",
    COMSPEC: process.env.COMSPEC ?? "C:\\Windows\\System32\\cmd.exe",
    TEMP: process.env.TEMP ?? os.tmpdir(),
    TMP: process.env.TMP ?? os.tmpdir(),
    HOME: params.homeDir,
    USERPROFILE: params.homeDir,
    APPDATA: params.appDataDir,
    LOCALAPPDATA: params.localAppDataDir,
    ...(params.lsPort
      ? {
          ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${params.lsPort}`,
          ANTIGRAVITY_CSRF_TOKEN: params.csrfToken ?? "csrf-v082-test",
        }
      : {}),
    ...(params.extra ?? {}),
  };
}

async function setupEnrolledHarness(
  t: test.TestContext,
  opts: {
    email?: string;
    personalEmails?: string[];
    lsHandler: (
      req: http.IncomingMessage,
      bodyText: string,
      res: http.ServerResponse,
    ) => void;
    hubHandler: (
      req: http.IncomingMessage,
      bodyText: string,
      res: http.ServerResponse,
    ) => void;
    dashboardBaseUrl?: string | null;
  },
) {
  const sandbox = makeTempDir("agy-fc-v082-rt-");
  const dataDir = path.join(sandbox, "data");
  const homeDir = path.join(sandbox, "home");
  const appDataDir = path.join(sandbox, "appdata");
  const localAppDataDir = path.join(sandbox, "localappdata");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  fs.mkdirSync(localAppDataDir, { recursive: true });

  const email = opts.email ?? "alice.v082@example.com";
  fs.writeFileSync(
    path.join(appDataDir, "Antigravity", "app_storage.json"),
    JSON.stringify({ "agy.onboarding.lastLoginUsername": email }),
    "utf8",
  );

  const derived = await deriveFamilyKeys("test-passkey-v082", FAMILY_ID);
  const edKp = await generateDeviceEd25519KeyPair();
  const secrets: FamilyVaultSecrets = {
    kMasterRaw: new Uint8Array(derived.kMasterRaw),
    ed25519PrivateKeyPkcs8: new Uint8Array(edKp.privateKeyPkcs8Bytes),
    createdAtMs: Date.now(),
  };
  const accountBlindId = await computeAccountBlindId(derived.kBlind, email);
  const personalBlindIds: string[] = [];
  for (const pe of opts.personalEmails ?? []) {
    personalBlindIds.push(await computeAccountBlindId(derived.kBlind, pe));
  }

  const mockLs = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      if (req.url === "/healthz") {
        res.writeHead(200);
        res.end("ok");
        return;
      }
      opts.lsHandler(req, Buffer.concat(chunks).toString("utf8"), res);
    });
  });

  const mockHub = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      opts.hubHandler(req, Buffer.concat(chunks).toString("utf8"), res);
    });
  });

  await new Promise<void>((r) => mockLs.listen(0, "127.0.0.1", () => r()));
  await new Promise<void>((r) => mockHub.listen(0, "127.0.0.1", () => r()));

  const lsPort = (mockLs.address() as AddressInfo).port;
  const hubPort = (mockHub.address() as AddressInfo).port;

  fs.writeFileSync(
    path.join(dataDir, "config.json"),
    JSON.stringify(
      LocalConfigSchema.parse({
        schemaVersion: 2,
        deviceId: DEVICE_ID,
        familyId: FAMILY_ID,
        hubApiBaseUrl: `http://127.0.0.1:${hubPort}`,
        dashboardBaseUrl:
          opts.dashboardBaseUrl !== undefined
            ? opts.dashboardBaseUrl
            : `http://127.0.0.1:${hubPort}/`,
        knownFamilyAccountBlindIds: opts.personalEmails?.includes(email)
          ? []
          : [accountBlindId],
        personalAccountBlindIds: personalBlindIds,
      }),
      null,
      2,
    ),
    "utf8",
  );

  const env = makeIsolatedEnv({ homeDir, appDataDir, localAppDataDir, lsPort });
  const runtime = new FamilyControlRuntime({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir,
    env,
    vaultProvider: makeMockVault(FAMILY_ID, secrets),
    allowLocalhostHttp: true,
    enableRealtimeWs: false,
  });

  t.after(() => {
    runtime.close();
    mockLs.close();
    mockHub.close();
    derived.zeroizeMasterKey();
    edKp.zeroizePrivateKey();
    fs.rmSync(sandbox, { recursive: true, force: true });
  });

  return {
    sandbox,
    dataDir,
    homeDir,
    appDataDir,
    localAppDataDir,
    env,
    runtime,
    accountBlindId,
    hubPort,
    lsPort,
    email,
    derived,
  };
}

test("Section 1 Self-Boost confirmation matrix (25%/35%/40% tail), weekly_exhausted, 409 sample_stale, pending_readback & V12 weekly fallback reset", async (t) => {
  const nowMs = Date.now();
  const reset5hMs = nowMs + 3 * 3_600_000;
  const reset7dMs = nowMs + 5 * 86_400_000;

  let scenario:
    | "seat25_elastic"
    | "seat40_tail_hysteresis"
    | "weekly_blocked"
    | "sample_stale_409"
    | "pending_readback"
    | "v12_weekly_fallback" = "seat25_elastic";

  let boostApplied = false;
  const capturedGrantRequests: Array<Record<string, unknown>> = [];

  const buildBudgetsForScenario = (): MemberBucketBudgetView[] => {
    if (scenario === "seat25_elastic") {
      // 25% base + 35% elastic burst; after self-boost +15% approvedExtra -> 50% effective ceiling
      // Notice allocatedPpm (250k) + approvedExtraPpm (150k) = 400k < 500k!
      return [
        {
          bucketId: "3p-5h",
          windowResetAtMs: reset5hMs,
          allocatedPpm: 250_000,
          burstMaxPpm: 350_000,
          approvedExtraPpm: boostApplied ? 150_000 : 0,
          effectiveCeilingPpm: boostApplied ? 500_000 : 350_000,
          myUsedPpm: 340_000,
          poolOfficialRemainingPpm: 600_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
        {
          bucketId: "3p-weekly",
          windowResetAtMs: reset7dMs,
          allocatedPpm: 250_000,
          burstMaxPpm: 350_000,
          approvedExtraPpm: 0,
          effectiveCeilingPpm: 350_000,
          myUsedPpm: 120_000,
          poolOfficialRemainingPpm: 750_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
      ];
    }
    if (scenario === "seat40_tail_hysteresis") {
      // 40% tail release -> after self-boost +10% extra = 50% effective ceiling, with 120s reset jitter
      return [
        {
          bucketId: "3p-5h",
          windowResetAtMs: boostApplied ? reset5hMs + 120_000 : reset5hMs,
          allocatedPpm: 250_000,
          burstMaxPpm: 350_000,
          tailBurstMaxPpm: 400_000,
          tailReleaseActive: true,
          approvedExtraPpm: boostApplied ? 100_000 : 0,
          effectiveCeilingPpm: boostApplied ? 500_000 : 400_000,
          myUsedPpm: 390_000,
          poolOfficialRemainingPpm: 550_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
        {
          bucketId: "3p-weekly",
          windowResetAtMs: reset7dMs,
          allocatedPpm: 250_000,
          burstMaxPpm: 350_000,
          approvedExtraPpm: 0,
          myUsedPpm: 100_000,
          poolOfficialRemainingPpm: 750_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
      ];
    }
    if (scenario === "weekly_blocked") {
      return [
        {
          bucketId: "3p-5h",
          windowResetAtMs: reset5hMs,
          allocatedPpm: 350_000,
          burstMaxPpm: 350_000,
          approvedExtraPpm: boostApplied ? 150_000 : 0,
          effectiveCeilingPpm: boostApplied ? 500_000 : 350_000,
          myUsedPpm: 350_000,
          poolOfficialRemainingPpm: 600_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
        {
          bucketId: "3p-weekly",
          windowResetAtMs: reset7dMs,
          allocatedPpm: 250_000,
          burstMaxPpm: 350_000,
          approvedExtraPpm: 0,
          effectiveCeilingPpm: 350_000,
          myUsedPpm: 350_000, // Weekly exhausted!
          poolOfficialRemainingPpm: 650_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
      ];
    }
    if (scenario === "v12_weekly_fallback") {
      return [];
    }
    // pending_readback & sample_stale_409: hub hasn't raised ceiling yet
    return [
      {
        bucketId: "3p-5h",
        windowResetAtMs: reset5hMs,
        allocatedPpm: 250_000,
        burstMaxPpm: 350_000,
        approvedExtraPpm: 0,
        effectiveCeilingPpm: 350_000,
        myUsedPpm: 350_000,
        poolOfficialRemainingPpm: 600_000,
        elasticFrozen: false,
        hardBlockEnabled: true,
      },
    ];
  };

  let omitWeeklyReset = false;

  const h = await setupEnrolledHarness(t, {
    lsHandler: (req, _body, res) => {
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              name: "Alice",
              email: "alice.v082@example.com",
              userTier: { id: "pro", name: "Pro" },
            },
          }),
        );
        return;
      }
      if (req.url?.endsWith("/RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  groupName: "Claude and GPT models",
                  buckets: [
                    {
                      bucketId: "3p-5h",
                      displayName: "Claude 5h",
                      window: "5h",
                      remainingFraction: 0.6,
                      resetTime: new Date(reset5hMs).toISOString(),
                    },
                    {
                      bucketId: "3p-weekly",
                      displayName: "Claude Weekly",
                      window: "7d",
                      remainingFraction: 0.75,
                      ...(omitWeeklyReset
                        ? {}
                        : { resetTime: new Date(reset7dMs).toISOString() }),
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
      res.end();
    },
    hubHandler: (req, bodyText, res) => {
      const parsed = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
      if (req.url === "/api/v1/agent/identity-probe") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            serverTimeMs: Date.now(),
          }),
        );
        return;
      }
      if (req.url === "/api/v1/sync/pulse") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            serverTimeMs: Date.now(),
            accountMatched: true,
            accessPolicy: "authorized",
            policyRevision: 3,
            ack: { inserted: 0, updated: 0, unchanged: 0 },
            myBucketBudgets: buildBudgetsForScenario(),
            peerActiveLeases: [],
          }),
        );
        return;
      }
      if (req.url === "/api/v1/agent/grant-request") {
        capturedGrantRequests.push(parsed);
        if (scenario === "sample_stale_409") {
          res.writeHead(409, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "sample_stale",
              sampleAgeMs: 420_000,
              boostConsumed: false,
              maxSampleAgeMs: 180_000,
            }),
          );
          return;
        }
        if (scenario === "seat25_elastic") {
          boostApplied = true;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              grantId: parsed.grantId,
              selfBoosted: true,
              accountBlindId: parsed.accountBlindId,
              bucketId: parsed.bucketId,
              windowResetAtMs: reset5hMs,
              previousCeilingPpm: 350_000,
              effectiveCeilingPpm: 500_000,
              approvedExtraPpm: 150_000,
              usableNow: true,
              blockingReason: "none",
              pairedWeeklyBucketId: "3p-weekly",
              pairedWeeklyUsedPpm: 120_000,
              pairedWeeklyCeilingPpm: 350_000,
            }),
          );
          return;
        }
        if (scenario === "weekly_blocked") {
          boostApplied = true;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              grantId: parsed.grantId,
              selfBoosted: true,
              accountBlindId: parsed.accountBlindId,
              bucketId: parsed.bucketId,
              windowResetAtMs: reset5hMs,
              previousCeilingPpm: 350_000,
              effectiveCeilingPpm: 500_000,
              approvedExtraPpm: 150_000,
              usableNow: false,
              blockingReason: "weekly_exhausted",
              pairedWeeklyBucketId: "3p-weekly",
              pairedWeeklyUsedPpm: 350_000,
              pairedWeeklyCeilingPpm: 350_000,
            }),
          );
          return;
        }
        // Legacy 200 without receipt (for seat40_tail_hysteresis, pending_readback, v12_weekly_fallback)
        if (scenario === "seat40_tail_hysteresis") {
          boostApplied = true;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, grantId: parsed.grantId }));
        return;
      }
      res.writeHead(404);
      res.end();
    },
  });

  // Prime snapshot
  await h.runtime.refreshNow();

  // 1. 25% elastic seat: allocatedPpm(250k) + approvedExtraPpm(150k) = 400k < 500k, yet effectiveCeilingPpm = 500k!
  const res25 = await h.runtime.requestQuotaOverride({
    bucketId: "3p-5h",
    extraPpm: 500_000,
    selfBoost: true,
  });
  assert.equal(res25.requested, true);
  assert.equal(res25.boostStatus, "usable_now");
  assert.equal(res25.usableNow, true);
  assert.equal(res25.blockingReason, "none");
  assert.equal(res25.receipt?.effectiveCeilingPpm, 500_000);
  const snapAfter25 = await h.runtime.getSnapshot();
  assert.equal(snapAfter25.lastSelfBoostReceipt?.effectiveCeilingPpm, 500_000);

  // 2. 40% tail seat + 120s reset hysteresis without explicit receipt (confirmed via readback effectiveCeilingPpm >= 500k!)
  scenario = "seat40_tail_hysteresis";
  boostApplied = false;
  await h.runtime.refreshNow();
  const res40 = await h.runtime.requestQuotaOverride({
    bucketId: "3p-5h",
    extraPpm: 500_000,
    selfBoost: true,
  });
  assert.equal(res40.requested, true);
  assert.equal(res40.boostStatus, "usable_now");
  assert.equal(res40.usableNow, true);

  // 3. Weekly exhausted while 5h boost succeeds -> weekly_exhausted + usableNow: false
  scenario = "weekly_blocked";
  boostApplied = false;
  await h.runtime.refreshNow();
  const resWeeklyBlocked = await h.runtime.requestQuotaOverride({
    bucketId: "3p-5h",
    extraPpm: 500_000,
    selfBoost: true,
  });
  assert.equal(resWeeklyBlocked.requested, true);
  assert.equal(resWeeklyBlocked.boostStatus, "weekly_exhausted");
  assert.equal(resWeeklyBlocked.usableNow, false);
  assert.equal(resWeeklyBlocked.blockingReason, "weekly_exhausted");
  assert.ok(resWeeklyBlocked.message.includes("周") || resWeeklyBlocked.message.includes("weekly"));

  // 4. 409 sample_stale -> boostConsumed: false, sampleStale: true, sampleAgeMs preserved
  scenario = "sample_stale_409";
  boostApplied = false;
  await h.runtime.refreshNow();
  const resStale = await h.runtime.requestQuotaOverride({
    bucketId: "3p-5h",
    extraPpm: 500_000,
    selfBoost: true,
  });
  assert.equal(resStale.requested, false);
  assert.equal(resStale.boostStatus, "sample_stale");
  assert.equal(resStale.sampleStale, true);
  assert.equal(resStale.boostConsumed, false);
  assert.equal(resStale.sampleAgeMs, 420_000);

  // 5. pending_readback when hub readback does not yet show >= 500_000
  scenario = "pending_readback";
  boostApplied = false;
  await h.runtime.refreshNow();
  const resPending = await h.runtime.requestQuotaOverride({
    bucketId: "3p-5h",
    extraPpm: 500_000,
    selfBoost: true,
  });
  assert.equal(resPending.requested, false);
  assert.equal(resPending.boostStatus, "pending_readback");
  assert.equal(resPending.boostConsumed, true);

  // 6. V12: Weekly fallback reset must use +7d (NOT +5h) when resetAtMs is absent
  scenario = "v12_weekly_fallback";
  boostApplied = false;
  omitWeeklyReset = true;
  // Clear prior cached 3p-weekly budget reset so fallback path executes cleanly
  const snapFile = path.join(h.dataDir, "quota-state.json");
  if (fs.existsSync(snapFile)) {
    const rawSnap = JSON.parse(fs.readFileSync(snapFile, "utf8")) as Record<string, unknown>;
    rawSnap.myBucketBudgets = [];
    delete rawSnap.sealMac;
    fs.writeFileSync(snapFile, JSON.stringify(rawSnap), "utf8");
  }
  await h.runtime.refreshNow();
  capturedGrantRequests.length = 0;
  const beforeReqMs = Date.now();
  await h.runtime.requestQuotaOverride({
    bucketId: "3p-weekly",
    extraPpm: 150_000,
    reason: "weekly surge",
  });
  assert.equal(capturedGrantRequests.length, 1);
  const sentWeeklyReset = Number(capturedGrantRequests[0]?.windowResetAtMs ?? 0);
  const deltaDays = (sentWeeklyReset - beforeReqMs) / 86_400_000;
  assert.ok(
    deltaDays >= 6.9 && deltaDays <= 7.1,
    `Expected ~7d fallback reset for 3p-weekly (V12), got ${deltaDays.toFixed(2)} days`,
  );
});

test("Q23 partial myBucketBudgets preservation, syncCoverage/confirmedPolicyRevision outbound fields, and usageThroughAtMs watermark guard", async (t) => {
  const nowMs = Date.now();
  const reset5hMs = nowMs + 4 * 3_600_000;
  const reset7dMs = nowMs + 6 * 86_400_000;
  let pulseCount = 0;
  const receivedPulses: Array<Record<string, unknown>> = [];

  const h = await setupEnrolledHarness(t, {
    lsHandler: (req, _body, res) => {
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              name: "Alice",
              email: "alice.v082@example.com",
              userTier: { id: "pro", name: "Pro" },
            },
          }),
        );
        return;
      }
      if (req.url?.endsWith("/RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  groupName: "Claude and GPT models",
                  buckets: [
                    {
                      bucketId: "3p-5h",
                      displayName: "Claude 5h",
                      window: "5h",
                      remainingFraction: 0.72,
                      resetTime: new Date(reset5hMs).toISOString(),
                    },
                    {
                      bucketId: "3p-weekly",
                      displayName: "Claude Weekly",
                      window: "7d",
                      remainingFraction: 0.88,
                      resetTime: new Date(reset7dMs).toISOString(),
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
      res.end();
    },
    hubHandler: (req, bodyText, res) => {
      const parsed = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
      if (req.url === "/api/v1/agent/identity-probe") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            serverTimeMs: Date.now(),
          }),
        );
        return;
      }
      if (req.url === "/api/v1/sync/pulse") {
        pulseCount += 1;
        receivedPulses.push(parsed);
        const budgets: MemberBucketBudgetView[] =
          pulseCount === 1
            ? [
                {
                  bucketId: "3p-5h",
                  windowResetAtMs: reset5hMs,
                  allocatedPpm: 250_000,
                  burstMaxPpm: 350_000,
                  approvedExtraPpm: 0,
                  myUsedPpm: 100_000,
                  poolOfficialRemainingPpm: 720_000,
                  elasticFrozen: false,
                  hardBlockEnabled: true,
                },
                {
                  bucketId: "3p-weekly",
                  windowResetAtMs: reset7dMs,
                  allocatedPpm: 250_000,
                  burstMaxPpm: 350_000,
                  approvedExtraPpm: 0,
                  myUsedPpm: 90_000,
                  poolOfficialRemainingPpm: 880_000,
                  elasticFrozen: false,
                  hardBlockEnabled: true,
                },
              ]
            : [
                // Pulse 2 returns partial myBucketBudgets (5h only)!
                {
                  bucketId: "3p-5h",
                  windowResetAtMs: reset5hMs,
                  allocatedPpm: 250_000,
                  burstMaxPpm: 350_000,
                  approvedExtraPpm: 0,
                  myUsedPpm: 145_000,
                  poolOfficialRemainingPpm: 720_000,
                  elasticFrozen: false,
                  hardBlockEnabled: true,
                },
              ];

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            serverTimeMs: Date.now(),
            accountMatched: true,
            accessPolicy: "authorized",
            policyRevision: pulseCount === 1 ? 7 : 8,
            ack: { inserted: 0, updated: 0, unchanged: 0 },
            myBucketBudgets: budgets,
            peerActiveLeases: [],
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    },
  });

  // Pulse 1: full scan -> advances usageThroughAtMs, sets confirmedPolicyRevision = 7
  const snap1 = await h.runtime.refreshNow();
  assert.equal(snap1.myBucketBudgets.length, 2);
  assert.equal(snap1.confirmedPolicyRevision, 7);
  assert.equal(typeof snap1.usageThroughAtMs, "number");
  assert.ok((snap1.usageThroughAtMs ?? 0) > 0);
  const firstCoverage = receivedPulses[0]?.syncCoverage as Record<string, unknown>;
  assert.equal(firstCoverage?.scanCompleted, true);
  assert.equal(firstCoverage?.batchComplete, true);

  // Pulse 2: single-transcript partial scan + partial myBucketBudgets (5h only)
  const fakeTranscript = path.join(h.sandbox, "single-transcript.jsonl");
  fs.writeFileSync(fakeTranscript, "", "utf8");
  const snap2 = await h.runtime.refreshNow({ transcriptPath: fakeTranscript });

  // Q23: 3p-weekly MUST be preserved when hub returned only 3p-5h!
  assert.equal(snap2.myBucketBudgets.length, 2, "Partial pulse must preserve still-active weekly budget (Q23)");
  assert.equal(snap2.myBucketBudgets.find((b) => b.bucketId === "3p-5h")?.myUsedPpm, 145_000);
  assert.equal(snap2.myBucketBudgets.find((b) => b.bucketId === "3p-weekly")?.myUsedPpm, 90_000);
  assert.equal(receivedPulses[1]?.confirmedPolicyRevision, 7);
  const secondCoverage = receivedPulses[1]?.syncCoverage as Record<string, unknown>;
  assert.equal(secondCoverage?.scanCompleted, false, "Single-transcript scan must report scanCompleted: false");
  assert.equal(secondCoverage?.batchComplete, false, "Partial scan must report batchComplete: false");
  assert.equal(
    snap2.usageThroughAtMs,
    snap1.usageThroughAtMs,
    "Partial scan must NOT advance usageThroughAtMs watermark",
  );
  assert.equal(snap2.confirmedPolicyRevision, 8);

  // Pulse 3: detached sync mode (includeFullDirectoryScan: true) completes full directory scan (scanCompleted: true)
  // so hook-triggered detached syncs never leave scan_incomplete=1 stuck on the server!
  await h.runtime.refreshNow({ transcriptPath: fakeTranscript, includeFullDirectoryScan: true });
  const thirdCoverage = receivedPulses[2]?.syncCoverage as Record<string, unknown>;
  assert.equal(
    thirdCoverage?.scanCompleted,
    true,
    "refreshNow({ transcriptPath, includeFullDirectoryScan: true }) must complete full brain directory scan",
  );

  // Redacted usage change explanation & zero-PII audit
  assert.ok((snap2.usageChangeBreakdowns ?? []).length > 0);
  const explain = await h.runtime.explainUsageChange("3p-5h");
  assert.equal(explain.ok, true);
  assert.ok(explain.summaryZh.length > 0);
  assert.ok(explain.summaryEn.length > 0);
  assert.doesNotThrow(() => assertZeroForbiddenOutboundData(explain));
  assert.equal(JSON.stringify(explain).includes("alice.v082"), false);
});

test("Live Anomaly #3: concurrent refreshNow() calls serialize attestReplyNonce rotation with ZERO nonce_mismatch", async (t) => {
  const nowMs = Date.now();
  const reset5hMs = nowMs + 3 * 3_600_000;
  let expectedNonce = "nonce-init-000";
  let nextSeq = 1;
  const receivedNonces: Array<string | null> = [];
  let mismatchCount = 0;

  const h = await setupEnrolledHarness(t, {
    lsHandler: (req, _body, res) => {
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              name: "Alice",
              email: "alice.v082@example.com",
              userTier: { id: "pro", name: "Pro" },
            },
          }),
        );
        return;
      }
      if (req.url?.endsWith("/RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  groupName: "Claude and GPT models",
                  buckets: [
                    {
                      bucketId: "3p-5h",
                      displayName: "Claude 5h",
                      window: "5h",
                      remainingFraction: 0.8,
                      resetTime: new Date(reset5hMs).toISOString(),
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
      res.end();
    },
    hubHandler: (req, bodyText, res) => {
      const parsed = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
      if (req.url === "/api/v1/agent/identity-probe") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            serverTimeMs: Date.now(),
          }),
        );
        return;
      }
      if (req.url === "/api/v1/sync/pulse") {
        const attest = (parsed.clientIntegrity ?? {}) as Record<string, unknown>;
        const gotNonce =
          typeof attest.attestReplyNonce === "string" ? attest.attestReplyNonce : null;
        receivedNonces.push(gotNonce);

        // Artificial 45ms latency to guarantee overlap if serialization were broken
        setTimeout(() => {
          if (gotNonce !== expectedNonce) {
            mismatchCount += 1;
            res.writeHead(409, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "nonce_mismatch" }));
            return;
          }
          const issued = `nonce-seq-${String(nextSeq++).padStart(3, "0")}`;
          expectedNonce = issued;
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
              nextAttestNonce: issued,
            }),
          );
        }, 45);
        return;
      }
      res.writeHead(404);
      res.end();
    },
  });

  // Seed initial attest nonce in sidecar cache (scoped to familyId + deviceId)
  fs.writeFileSync(
    path.join(h.dataDir, "attest-nonce.json"),
    JSON.stringify({
      familyId: FAMILY_ID,
      deviceId: DEVICE_ID,
      nonce: expectedNonce,
      updatedAtMs: nowMs,
    }),
    "utf8",
  );

  // Fire two overlapping refreshNow() calls simultaneously
  const [s1, s2] = await Promise.all([
    h.runtime.refreshNow(),
    h.runtime.refreshNow(),
  ]);

  assert.equal(mismatchCount, 0, "Serialized sync pulses MUST NEVER hit nonce_mismatch");
  assert.deepEqual(receivedNonces, ["nonce-init-000", "nonce-seq-001"]);
  const cachedNonce = JSON.parse(
    fs.readFileSync(path.join(h.dataDir, "attest-nonce.json"), "utf8"),
  ) as { nonce: string };
  assert.equal(cachedNonce.nonce, "nonce-seq-002");
  assert.equal(s1.mode, "authorized_family");
  assert.equal(s2.mode, "authorized_family");
});

test("Section 6 #6 executeDeviceRefreshJob lifecycle: completed, account_switched, ls_unavailable, stale_sample, and no_job", async (t) => {
  const jobId = "99999999-1111-4222-8333-444444444444";
  const claimId = "88888888-1111-4222-8333-555555555555";
  let lsAvailable = true;
  let activeEmail = "alice.v082@example.com";
  let queuedJob: Record<string, unknown> | null = null;
  const finishPayloads: Array<Record<string, unknown>> = [];

  const h = await setupEnrolledHarness(t, {
    personalEmails: ["personal.other@example.com"],
    lsHandler: (req, _body, res) => {
      if (!lsAvailable) {
        res.writeHead(503);
        res.end();
        return;
      }
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              name: "Alice",
              email: activeEmail,
              userTier: { id: "pro", name: "Pro" },
            },
          }),
        );
        return;
      }
      if (req.url?.endsWith("/RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  groupName: "Claude and GPT models",
                  buckets: [
                    {
                      bucketId: "3p-5h",
                      displayName: "Claude 5h",
                      window: "5h",
                      remainingFraction: 0.77,
                      resetTime: new Date(Date.now() + 3 * 3_600_000).toISOString(),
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
      res.end();
    },
    hubHandler: (req, bodyText, res) => {
      const parsed = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
      if (req.url === "/api/v1/agent/identity-probe") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            accountMatched: activeEmail === "alice.v082@example.com",
            accessPolicy: activeEmail === "alice.v082@example.com" ? "authorized" : null,
            serverTimeMs: Date.now(),
          }),
        );
        return;
      }
      if (req.url === "/api/v1/sync/pulse") {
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
          }),
        );
        return;
      }
      if (req.url === "/api/v1/agent/refresh-jobs/claim") {
        const job = queuedJob;
        queuedJob = null;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, job, serverTimeMs: Date.now() }));
        return;
      }
      if (req.url === "/api/v1/agent/refresh-jobs/finish") {
        finishPayloads.push(parsed);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            status: parsed.outcome === "completed" ? "completed" : "failed",
            accepted: true,
            serverTimeMs: Date.now(),
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    },
  });

  // Prime snapshot
  await h.runtime.refreshNow();

  // 1. no_job
  const noJob = await h.runtime.executeDeviceRefreshJob();
  assert.equal(noJob.ok, true);
  assert.equal(noJob.claimed, false);
  assert.equal(noJob.status, "no_job");

  // 2. completed with fresh sampleObservedAtMs >= requestedAtMs
  const tStart = Date.now();
  queuedJob = {
    jobId,
    claimId,
    requestedAtMs: tStart - 500,
    claimedAtMs: tStart,
    leaseExpiresAtMs: tStart + 60_000,
    expiresAtMs: tStart + 120_000,
    targetBucketId: "3p-5h",
  };
  const okJob = await h.runtime.executeDeviceRefreshJob({ jobId });
  assert.equal(okJob.ok, true);
  assert.equal(okJob.claimed, true);
  assert.equal(okJob.status, "completed");
  assert.equal(finishPayloads.at(-1)?.outcome, "completed");
  assert.ok(
    Number(finishPayloads.at(-1)?.sampleObservedAtMs ?? 0) >= tStart - 500,
  );

  // 3. stale_sample when job.requestedAtMs is in the future vs observed sample
  queuedJob = {
    jobId,
    claimId,
    requestedAtMs: Date.now() + 300_000,
    claimedAtMs: Date.now(),
    leaseExpiresAtMs: Date.now() + 60_000,
    expiresAtMs: Date.now() + 120_000,
  };
  const staleJob = await h.runtime.executeDeviceRefreshJob({ jobId });
  assert.equal(staleJob.ok, false);
  assert.equal(staleJob.status, "failed");
  assert.equal(staleJob.failureReason, "stale_sample");
  assert.equal(finishPayloads.at(-1)?.failureReason, "stale_sample");

  // 4. ls_unavailable
  lsAvailable = false;
  queuedJob = {
    jobId,
    claimId,
    requestedAtMs: Date.now() - 100,
    claimedAtMs: Date.now(),
    leaseExpiresAtMs: Date.now() + 60_000,
    expiresAtMs: Date.now() + 120_000,
  };
  const lsDownJob = await h.runtime.executeDeviceRefreshJob({ jobId });
  assert.equal(lsDownJob.ok, false);
  assert.equal(lsDownJob.failureReason, "ls_unavailable");
  assert.equal(finishPayloads.at(-1)?.failureReason, "ls_unavailable");
  lsAvailable = true;

  // 5. account_switched (switched to personal bypass)
  activeEmail = "personal.other@example.com";
  fs.writeFileSync(
    path.join(h.appDataDir, "Antigravity", "app_storage.json"),
    JSON.stringify({ "agy.onboarding.lastLoginUsername": activeEmail }),
    "utf8",
  );
  queuedJob = {
    jobId,
    claimId,
    requestedAtMs: Date.now() - 100,
    claimedAtMs: Date.now(),
    leaseExpiresAtMs: Date.now() + 60_000,
    expiresAtMs: Date.now() + 120_000,
  };
  const switchedJob = await h.runtime.executeDeviceRefreshJob({ jobId });
  assert.equal(switchedJob.ok, false);
  assert.equal(switchedJob.failureReason, "account_switched");
  assert.equal(finishPayloads.at(-1)?.failureReason, "account_switched");
});

test("Live Anomaly #4 dual-RPC 5h reconciliation + personal_bypass localOnlyQuotaRefresh (strictly 0 cloud bytes)", async (t) => {
  const nowMs = Date.now();
  const reset5hIso = new Date(nowMs + 4.5 * 3_600_000).toISOString();
  const reset3pIso = new Date(nowMs + 4.8 * 3_600_000).toISOString();
  const hubHits: string[] = [];

  // Unit check of extractFiveHourQuotaHintsFromUserStatus + reconcileFiveHourQuotaWithUserStatus
  const hints = extractFiveHourQuotaHintsFromUserStatus(
    {
      userStatus: {
        cascadeModelConfigData: {
          clientModelConfigs: [
            {
              label: "Gemini 4 (Neon)",
              modelOrAlias: { model: "MODEL_PLACEHOLDER_M537" },
              quotaInfo: { remainingFraction: 0.9745, resetTime: reset5hIso },
            },
            {
              label: "Claude Sonnet 5.5",
              modelOrAlias: { model: "MODEL_CLAUDE_SONNET_5_5" },
              quotaInfo: { remainingFraction: 0.92, resetTime: reset3pIso },
            },
          ],
        },
      },
    },
    nowMs,
  );
  assert.equal(hints.length, 2);
  const laggingSummary: LocalQuotaBucketState[] = [
    {
      bucketId: "gemini-5h",
      displayName: "Gemini 5h",
      groupName: "Gemini",
      window: "5h",
      remainingFraction: 1,
      remainingPpm: 1_000_000,
      resetTimeIso: reset5hIso,
      resetAtMs: Date.parse(reset5hIso),
      untouched: true,
      likelyReset: false,
    },
    {
      bucketId: "3p-5h",
      displayName: "Claude 5h",
      groupName: "Claude",
      window: "5h",
      remainingFraction: 1,
      remainingPpm: 1_000_000,
      resetTimeIso: null,
      resetAtMs: null,
      untouched: true,
      likelyReset: false,
    },
  ];
  const reconciled = reconcileFiveHourQuotaWithUserStatus(laggingSummary, hints, nowMs);
  assert.equal(reconciled.find((b) => b.bucketId === "gemini-5h")?.remainingPpm, 974_500);
  assert.equal(reconciled.find((b) => b.bucketId === "3p-5h")?.remainingPpm, 920_000);
  assert.equal(
    reconciled.find((b) => b.bucketId === "3p-5h")?.resetAtMs,
    Date.parse(reset3pIso),
  );

  // End-to-end personal_bypass localOnlyQuotaRefresh: 0 cloud calls, updates quotaUpdatedAtMs & reconciled 5h drops
  const personalEmail = "personal.local@example.com";
  const h = await setupEnrolledHarness(t, {
    email: personalEmail,
    personalEmails: [personalEmail],
    lsHandler: (req, _body, res) => {
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              name: "Personal",
              email: personalEmail,
              userTier: { id: "ultra", name: "Ultra" },
              cascadeModelConfigData: {
                clientModelConfigs: [
                  {
                    label: "Orchestrator (Neon)",
                    modelOrAlias: { model: "MODEL_PLACEHOLDER_M537" },
                    quotaInfo: { remainingFraction: 0.9745, resetTime: reset5hIso },
                  },
                ],
              },
            },
          }),
        );
        return;
      }
      if (req.url?.endsWith("/RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  groupName: "Gemini models",
                  buckets: [
                    {
                      bucketId: "gemini-5h",
                      displayName: "Gemini 5h",
                      window: "5h",
                      remainingFraction: 1,
                      resetTime: reset5hIso,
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
      res.end();
    },
    hubHandler: (req, _body, res) => {
      hubHits.push(req.url ?? "");
      res.writeHead(500);
      res.end();
    },
  });

  const snap = await h.runtime.refreshNow({ localOnlyQuotaRefresh: true });
  assert.equal(snap.mode, "personal_bypass");
  assert.equal(hubHits.length, 0, "personal_bypass localOnlyQuotaRefresh MUST send 0 cloud bytes");
  assert.ok((snap.quotaUpdatedAtMs ?? 0) > 0);
  assert.equal(snap.buckets.find((b) => b.bucketId === "gemini-5h")?.remainingPpm, 974_500);
});

test("Beyond-Docx: Antigravity 2.x IDE state.vscdb read-only detection, strict agy >= 1.5.28 guard, PR #2 dashboardUrl trim, and diagnostics /healthz fallback", async (t) => {
  const sandbox = makeTempDir("agy-fc-v082-beyond-");
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  // 1. Cross-OS IDE state.vscdb path resolution (construct synthetic paths dynamically for OSS hygiene)
  const syntheticWinAppData = ["C:", "Users", "demo", "AppData", "Roaming"].join("\\");
  const syntheticMacHome = ["", "Users", "demo"].join("/");
  const syntheticLinuxHome = ["", "home", "demo"].join("/");
  const winPaths = resolveIdeStateDbPathsFast({
    platform: "win32",
    env: { APPDATA: syntheticWinAppData },
  });
  assert.ok(winPaths.some((p) => p.includes("Antigravity IDE") && p.endsWith("state.vscdb")));
  const macPaths = resolveIdeStateDbPathsFast({
    platform: "darwin",
    userHomeDir: syntheticMacHome,
    env: {},
  });
  assert.ok(
    macPaths.some(
      (p) =>
        p.includes("Application Support") &&
        p.includes("Antigravity IDE") &&
        p.endsWith("state.vscdb"),
    ),
  );
  const linuxPaths = resolveIdeStateDbPathsFast({
    platform: "linux",
    userHomeDir: syntheticLinuxHome,
    env: { XDG_CONFIG_HOME: `${syntheticLinuxHome}/.config` },
  });
  assert.ok(linuxPaths.some((p) => p.includes("Antigravity IDE") && p.endsWith("state.vscdb")));

  // 2. Real SQLite state.vscdb read-only detection (Antigravity 2.x google.google-antigravity + 0 -wal/-shm created)
  const appDataDir = path.join(sandbox, "appdata");
  const desktopDir = path.join(appDataDir, "Antigravity");
  const ideDir = path.join(appDataDir, "Antigravity IDE", "User", "globalStorage");
  fs.mkdirSync(desktopDir, { recursive: true });
  fs.mkdirSync(ideDir, { recursive: true });

  const desktopStoragePath = path.join(desktopDir, "app_storage.json");
  fs.writeFileSync(
    desktopStoragePath,
    JSON.stringify({ "agy.onboarding.lastLoginUsername": "old.desktop@example.com" }),
    "utf8",
  );
  const oldTime = new Date(Date.now() - 60_000);
  fs.utimesSync(desktopStoragePath, oldTime, oldTime);

  const ideDbPath = path.join(ideDir, "state.vscdb");
  const db = new DatabaseSync(ideDbPath);
  db.exec("CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value TEXT)");
  db.prepare("INSERT INTO ItemTable (key, value) VALUES (?, ?)").run(
    "google.google-antigravity",
    JSON.stringify({
      "antigravity-storage": JSON.stringify({
        "agy.onboarding.lastLoginUsername": "ide.user@example.com",
      }),
    }),
  );
  db.close();

  const info = readAppStorageAccountInfoSync({ appDataDir, env: {} });
  assert.equal(info.activeSurface, "ide");
  assert.equal(
    info.localIdentityFingerprint,
    hashLocalIdentityFingerprintSync("ide.user@example.com"),
  );
  assert.equal(info.surfaceFingerprints?.desktop, hashLocalIdentityFingerprintSync("old.desktop@example.com"));
  assert.equal(info.surfaceFingerprints?.ide, hashLocalIdentityFingerprintSync("ide.user@example.com"));
  assert.equal(fs.existsSync(`${ideDbPath}-wal`), false, "Read-only open must not create -wal");
  assert.equal(fs.existsSync(`${ideDbPath}-shm`), false, "Read-only open must not create -shm");

  // 3. Strict agy --version >= 1.5.28 guard
  assert.deepEqual(parseAgyCliVersion("agy 1.5.28 (abc123)"), {
    major: 1,
    minor: 5,
    patch: 28,
    version: "1.5.28",
  });
  assert.equal(isSupportedAgyCliVersion("agy 1.5.27"), false);
  assert.equal(isSupportedAgyCliVersion("agy 1.5.28"), true);
  assert.equal(isSupportedAgyCliVersion("2.0.0"), true);
  assert.equal(isSupportedAgyCliVersion("unknown"), false);

  const isWin = process.platform === "win32";
  const makeShim = (name: string, versionOut: string) => {
    if (isWin) {
      const cmdPath = path.join(sandbox, `${name}.cmd`);
      fs.writeFileSync(
        cmdPath,
        `@echo off\r\nif "%1"=="--version" (\r\n  echo ${versionOut}\r\n  exit /b 0\r\n)\r\necho {"response":{"groups":[{"groupName":"Gemini","buckets":[{"bucketId":"gemini-5h","displayName":"Gemini 5h","window":"5h","remainingFraction":0.85}]}]}}\r\n`,
        "utf8",
      );
      return cmdPath;
    }
    const shPath = path.join(sandbox, `${name}.sh`);
    fs.writeFileSync(
      shPath,
      `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "${versionOut}"; exit 0; fi\necho '{"response":{"groups":[{"groupName":"Gemini","buckets":[{"bucketId":"gemini-5h","displayName":"Gemini 5h","window":"5h","remainingFraction":0.85}]}]}}'\n`,
      "utf8",
    );
    fs.chmodSync(shPath, 0o755);
    return shPath;
  };

  const oldShim = makeShim("agy-old", "agy 1.5.27");
  const newShim = makeShim("agy-new", "agy 1.5.28");
  const oldBuckets = await probeQuotaViaAgyCli({ cliExecutableOverride: oldShim });
  assert.equal(oldBuckets, null, "agy < 1.5.28 MUST be rejected");
  const newBuckets = await probeQuotaViaAgyCli({ cliExecutableOverride: newShim });
  assert.ok(Array.isArray(newBuckets) && newBuckets.length === 1);
  assert.equal(newBuckets?.[0]?.remainingPpm, 850_000);

  // 4. diagnostics.ts /healthz primary + 404 -> /health fallback + LAN /health
  const seenPaths: string[] = [];
  const fakeFetch = (async (input: string | URL) => {
    const u = new URL(String(input));
    seenPaths.push(u.pathname);
    if (u.pathname === "/healthz") {
      return new Response("not found", { status: 404 });
    }
    if (u.pathname === "/health") {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response("err", { status: 500 });
  }) as unknown as typeof globalThis.fetch;

  const diagDataDir = path.join(sandbox, "diag-data");
  fs.mkdirSync(diagDataDir, { recursive: true });
  fs.writeFileSync(
    path.join(diagDataDir, "config.json"),
    JSON.stringify(
      LocalConfigSchema.parse({
        schemaVersion: 2,
        deviceId: DEVICE_ID,
        familyId: FAMILY_ID,
        hubApiBaseUrl: "https://hub.example.test",
      }),
    ),
    "utf8",
  );
  const diagReport = await runHealthDoctor({
    pluginDataDir: diagDataDir,
    userHomeDir: sandbox,
    appDataDir: sandbox,
    env: makeIsolatedEnv({ homeDir: sandbox, appDataDir: sandbox, localAppDataDir: sandbox }),
    fetchImpl: fakeFetch,
  });
  const cloudCheck = diagReport.checks.find((c) => c.id === "cloud_connectivity");
  assert.equal(cloudCheck?.status, "ok");
  assert.deepEqual(seenPaths, ["/healthz", "/health"]);
  assert.equal(cloudCheck?.metrics?.healthPath, "/health");

  // 5. PR #2 trailing-slash dashboardUrl normalization in FamilyControlRuntime.enrollDevice (dryRun)
  const lanDataDir = path.join(sandbox, "lan-dash-data");
  const permFile = lanPermissionPath(lanDataDir, FAMILY_ID);
  fs.mkdirSync(path.dirname(permFile), { recursive: true });
  fs.writeFileSync(permFile, "http://192.168.1.50:8787\n", "utf8");
  const lanRt = new FamilyControlRuntime({
    pluginDataDir: lanDataDir,
    userHomeDir: sandbox,
    appDataDir: sandbox,
    localAppDataDir: sandbox,
    env: makeIsolatedEnv({ homeDir: sandbox, appDataDir: sandbox, localAppDataDir: sandbox }),
    enableRealtimeWs: false,
  });
  t.after(() => lanRt.close());
  const dryEnroll = await lanRt.enrollFamilyHub({
    endpointUrl: "http://192.168.1.50:8787/",
    dashboardUrl: "http://192.168.1.50:8787///",
    familyId: FAMILY_ID,
    enrollmentCode: "enroll-code-123456",
    familyPasskey: "lan-passkey-v082",
    dryRun: true,
  });
  assert.equal(dryEnroll.enrolled, false, "Trailing slash on LAN dashboardUrl must NOT throw origin mismatch");
});

test("v0.8.4 CLI dedup: refreshNow canonicalizes transcript.jsonl to sibling transcript_full.jsonl so differing tool_calls never 2x-count", async (t) => {
  const nowMs = Date.now();
  const reset5hMs = nowMs + 3 * 3_600_000;
  const receivedEvents: Array<Record<string, unknown>> = [];

  const h = await setupEnrolledHarness(t, {
    lsHandler: (req, _body, res) => {
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              name: "Alice",
              email: "alice.v082@example.com",
              userTier: { id: "pro", name: "Pro" },
            },
          }),
        );
        return;
      }
      if (req.url?.endsWith("/RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  groupName: "Gemini models",
                  buckets: [
                    {
                      bucketId: "gemini-5h",
                      displayName: "Gemini 5h",
                      remainingFraction: 0.9,
                      resetTime: new Date(reset5hMs).toISOString(),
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
      res.end();
    },
    hubHandler: (req, body, res) => {
      if (req.url?.includes("/identity-probe")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            serverTimeMs: Date.now(),
          }),
        );
        return;
      }
      const parsed = body ? (JSON.parse(body) as Record<string, unknown>) : {};
      const batch = Array.isArray(parsed.eventsBatch) ? parsed.eventsBatch : [];
      for (const ev of batch) {
        receivedEvents.push(ev as Record<string, unknown>);
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          serverTimeMs: Date.now(),
          accountMatched: true,
          accessPolicy: "authorized",
          policyRevision: 1,
          ack: { inserted: batch.length, updated: 0, unchanged: 0 },
          myBucketBudgets: [],
          reconciliation: [],
          peerActiveLeases: [],
        }),
      );
    },
  });

  const logsDir = path.join(
    h.sandbox,
    ".gemini",
    "antigravity-cli",
    "brain",
    "cli-dedup-sess-001",
    ".system_generated",
    "logs",
  );
  fs.mkdirSync(logsDir, { recursive: true });
  // Establish post-enrollment timeline before writing the CLI step
  await h.runtime.refreshNow();
  const compactPath = path.join(logsDir, "transcript.jsonl");
  const fullPath = path.join(logsDir, "transcript_full.jsonl");
  const createdIso = new Date(Date.now() + 1_000).toISOString();

  // Simulate real CLI behavior: compact transcript.jsonl & transcript_full.jsonl differ slightly in `tool_calls`
  fs.writeFileSync(
    compactPath,
    JSON.stringify({
      step_index: 2,
      type: "PLANNER_RESPONSE",
      status: "DONE",
      created_at: createdIso,
      model: "gemini-4-neon-high",
      input_tokens: 3000,
      cache_read_tokens: 28000,
      output_tokens: 250,
      tool_calls: [{ name: "read_file", truncated: true }],
    }) + "\n",
    "utf8",
  );
  fs.writeFileSync(
    fullPath,
    JSON.stringify({
      step_index: 2,
      type: "PLANNER_RESPONSE",
      status: "DONE",
      created_at: createdIso,
      model: "gemini-4-neon-high",
      input_tokens: 3000,
      cache_read_tokens: 28000,
      output_tokens: 250,
      tool_calls: [{ name: "read_file", args: { Path: "/tmp/example" } }],
    }) + "\n",
    "utf8",
  );

  // Hook-triggered detached sync passes compact transcript.jsonl + includeFullDirectoryScan: true
  await h.runtime.refreshNow({
    transcriptPath: compactPath,
    conversationId: "cli-dedup-sess-001",
    includeFullDirectoryScan: true,
  });

  // Must emit exact 1 event for gemini-5h (NEVER 2 duplicate events from compact vs full!)
  const gem5hEvents = receivedEvents.filter((e) => e.bucketId === "gemini-5h");
  assert.equal(gem5hEvents.length, 1, `Expected 1 gemini-5h event, got ${gem5hEvents.length}`);
});
