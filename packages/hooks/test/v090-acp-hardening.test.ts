import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  computeAccountBlindId,
  computeStateSealMac,
  deriveFamilyKeys,
  extractQuotaStateSecurityFields,
  generateDeviceEd25519KeyPair,
  hashLocalIdentityFingerprintSync,
  InMemoryVaultProvider,
  LocalConfigSchema,
  writeLocalSealKeySync,
} from "@agy-family-control/core";
import {
  executeHookEvent,
  resolveCanonicalHookDataDir,
  resolveHookPluginDataDir,
  type DetachedSpawnRequest,
} from "../src/hook-runner.ts";
import {
  executeDetachedAction,
  executeDetachedSyncWorker,
} from "../src/sync-detached.ts";

function createMockAcpLsServer(state: {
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
    const csrf = req.headers["x-antigravity-csrf-token"] ?? req.headers["x-codeium-csrf-token"];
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
            name: "ACP Family Member",
            planStatus: {
              planInfo: {
                planName: "AI Pro",
                monthlyPromptCredits: 1000,
              },
              availablePromptCredits: 950,
            },
            cascadeModelConfigData: {
              clientModelConfigs: [
                {
                  label: "Claude Sonnet 4.5",
                  modelOrAlias: { model: "claude-sonnet-4-5" },
                  quotaInfo: {
                    remainingFraction: state.remainingFraction,
                    resetTime: new Date(Date.now() + 3_600_000).toISOString(),
                  },
                },
              ],
            },
          },
        }),
      );
      return;
    }
    if (url.pathname.endsWith("/RetrieveUserQuotaSummary") || url.pathname.endsWith("/GetQuota")) {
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

test("v0.9.0 resolveHookPluginDataDir handles Orca .gemini/sessions, raw Windows paths, custom normalization, and pre-v0.9.0 enrollment fallback (symlink-safe)", (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v090-hook-dir-"));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

  const fakeHome = path.join(tmpDir, "home");
  const fakeLocalAppData = path.join(fakeHome, "AppData", "Local");
  const baseEnv: NodeJS.ProcessEnv = {
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    LOCALAPPDATA: fakeLocalAppData,
  };
  const expectedCanonicalWin = resolveCanonicalHookDataDir(baseEnv, "win32");

  // 1) Orca Windows cross-drive .gemini\sessions\<32-HEX> with raw backslashes, uppercase hex, trailing backslash
  const orcaWinCrossDrive = resolveHookPluginDataDir(
    {
      ...baseEnv,
      PLUGIN_DATA: "C:\\TestHome\\.gemini\\sessions\\ABCDEF0123456789ABCDEF0123456789\\plugin_data\\agy-family-control\\",
    },
    "win32",
  );
  assert.equal(orcaWinCrossDrive, expectedCanonicalWin);

  // 2) Pre-v0.9.0 populated Remote-SSH / T3 Code / Orca enrollment is NOT orphaned when canonical & default legacy are empty
  const remotePreV090 = path.join(fakeHome, ".gemini", "antigravity-remote", "plugin_data", "agy-family-control");
  fs.mkdirSync(remotePreV090, { recursive: true });
  fs.writeFileSync(path.join(remotePreV090, "config.json"), JSON.stringify({ deviceId: "remote-legacy" }), "utf8");

  assert.equal(
    resolveHookPluginDataDir({ ...baseEnv, PLUGIN_DATA: remotePreV090 }, "win32"),
    path.resolve(remotePreV090),
  );

  // Symlinked/junctioned redirected source dir must be rejected and redirect to canonical
  const fakeOrcaParent = path.join(fakeHome, ".config", "orca", "agy-sessions", "1234567890abcdef".repeat(2), "plugin_data");
  fs.mkdirSync(fakeOrcaParent, { recursive: true });
  const symlinkedOrcaData = path.join(fakeOrcaParent, "agy-family-control");
  fs.symlinkSync(remotePreV090, symlinkedOrcaData, process.platform === "win32" ? "junction" : "dir");
  assert.equal(
    resolveHookPluginDataDir({ ...baseEnv, PLUGIN_DATA: symlinkedOrcaData }, "win32"),
    expectedCanonicalWin,
  );

  // Once canonical is populated, canonical takes precedence over pre-v0.9.0 redirected dir
  fs.mkdirSync(expectedCanonicalWin, { recursive: true });
  fs.writeFileSync(path.join(expectedCanonicalWin, "config.json"), JSON.stringify({ deviceId: "canonical" }), "utf8");
  assert.equal(
    resolveHookPluginDataDir({ ...baseEnv, PLUGIN_DATA: remotePreV090 }, "win32"),
    expectedCanonicalWin,
  );

  // Non-surface custom PLUGIN_DATA is normalized via path.resolve
  const customWithTrailing = path.join(tmpDir, "my-custom-box") + path.sep;
  assert.equal(
    resolveHookPluginDataDir({ ...baseEnv, PLUGIN_DATA: customWithTrailing }, "win32"),
    path.resolve(customWithTrailing),
  );
});

test("v0.9.0 hook-runner keeps authorized_family guardrails active on env_headless / hosted ACP when stale closed-Desktop app_storage.json advances (and yields if Desktop hub is alive)", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v090-hook-antidowngrade-"));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

  const nowMs = Date.now();
  const familyEmail = "family.acp.hook@example.test";
  const staleDesktopEmail = "personal.closed.desktop@example.test";
  const familyFp = hashLocalIdentityFingerprintSync(familyEmail)!;

  const sealKey = Buffer.alloc(32, 0x3b);
  writeLocalSealKeySync(tmpDir, sealKey);

  const staleAppStoragePath = path.join(tmpDir, "Antigravity", "app_storage.json");
  fs.mkdirSync(path.dirname(staleAppStoragePath), { recursive: true });
  fs.writeFileSync(
    staleAppStoragePath,
    JSON.stringify({ "agy.onboarding.lastLoginUsername": staleDesktopEmail }),
    "utf8",
  );
  // Advance app_storage.json mtime past snapshot updatedAtMs!
  const newerTime = new Date(nowMs - 1_000);
  fs.utimesSync(staleAppStoragePath, newerTime, newerTime);

  const baseState = {
    schemaVersion: 2 as const,
    locale: "en" as const,
    updatedAtMs: nowMs - 60_000,
    quotaUpdatedAtMs: nowMs - 60_000,
    lsVersion: "1.6.9",
    mode: "authorized_family" as const,
    activeSurface: "cli" as const,
    activeAccountBlindId: "f".repeat(64),
    confirmedAccountFingerprint: familyFp,
    pendingSwitch: false,
    zeroCreditBurnEnabled: true,
    zeroCreditBurnLocked: true,
    lockedBuckets: ["3p-5h"],
    buckets: [
      {
        bucketId: "3p-5h",
        displayName: "Claude 5h",
        groupName: "Claude",
        window: "5h",
        remainingFraction: 0.005,
        remainingPpm: 5_000,
        resetTimeIso: new Date(nowMs + 3_600_000).toISOString(),
        resetAtMs: nowMs + 3_600_000,
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [],
    peerActiveLeases: [],
  };
  const sealMac = computeStateSealMac(
    sealKey,
    "quota-state",
    extractQuotaStateSecurityFields(baseState as never),
  );
  fs.writeFileSync(
    path.join(tmpDir, "quota-state.json"),
    JSON.stringify({ ...baseState, sealMac }),
    "utf8",
  );

  const orcaPluginData = path.join(
    tmpDir,
    ".config",
    "orca",
    "agy-sessions",
    "abcdef0123456789".repeat(2),
    "plugin_data",
    "agy-family-control",
  );

  // (a) Active env_headless ACP (NO cli-server.json!) with stale Desktop app_storage.json newer mtime -> MUST STAY BLOCKED + spawn identity-probe!
  const spawnsEnvHeadless: DetachedSpawnRequest[] = [];
  const resEnvHeadless = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-acp-1", invocationNum: 0, modelName: "claude-sonnet-4-5" },
    pluginDataDir: tmpDir,
    nowMs,
    env: {
      USERPROFILE: tmpDir,
      HOME: tmpDir,
      AGY_FC_APP_STORAGE_PATH: staleAppStoragePath,
      ANTIGRAVITY_LS_ADDRESS: "127.0.0.1:49999",
      ANTIGRAVITY_CSRF_TOKEN: "tok",
      PLUGIN_DATA: orcaPluginData,
    },
    onSpawnDetached: (req) => spawnsEnvHeadless.push(req),
  });
  assert.equal(resEnvHeadless.terminationBehavior, "terminate");
  assert.ok(spawnsEnvHeadless.some((r) => r.mode === "identity-probe"));

  // (b) Hosted ACP without ANTIGRAVITY_LS_ADDRESS (e.g. agy acp 1.5.31) + activeSurface="cli" + closed Desktop -> MUST STAY BLOCKED!
  const spawnsHostedNoLs: DetachedSpawnRequest[] = [];
  const resHostedNoLs = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-acp-2", invocationNum: 0, modelName: "claude-sonnet-4-5" },
    pluginDataDir: tmpDir,
    nowMs,
    env: {
      USERPROFILE: tmpDir,
      HOME: tmpDir,
      AGY_FC_APP_STORAGE_PATH: staleAppStoragePath,
      PLUGIN_DATA: orcaPluginData,
    },
    onSpawnDetached: (req) => spawnsHostedNoLs.push(req),
  });
  assert.equal(resHostedNoLs.terminationBehavior, "terminate");
  assert.ok(spawnsHostedNoLs.some((r) => r.mode === "identity-probe"));

  // (c) Alive Desktop hub_*.json -> Desktop took over -> downgrades to personal_bypass and passes through!
  const deskDaemonDir = path.join(tmpDir, ".gemini", "antigravity", "daemon");
  fs.mkdirSync(deskDaemonDir, { recursive: true });
  fs.writeFileSync(
    path.join(deskDaemonDir, `hub_${process.pid}.json`),
    JSON.stringify({ pid: process.pid, httpPort: 49998, csrfToken: "desk" }),
    "utf8",
  );
  const resDesktopAlive = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-acp-3", invocationNum: 0, modelName: "claude-sonnet-4-5" },
    pluginDataDir: tmpDir,
    nowMs,
    env: {
      USERPROFILE: tmpDir,
      HOME: tmpDir,
      AGY_FC_APP_STORAGE_PATH: staleAppStoragePath,
      PLUGIN_DATA: orcaPluginData,
    },
    onSpawnDetached: () => {},
  });
  assert.notEqual(resDesktopAlive.terminationBehavior, "terminate");
});

test("v0.9.0 sync-detached preserves AGY_FC_ORIGINAL_PLUGIN_DATA surface identity, updates account-profiles.json on env_headless ACP with stale Desktop storage, and forwards env to collectLocalSessionTelemetry", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v090-sync-acp-"));
  const familyId = randomUUID();
  const keys = await deriveFamilyKeys("synthetic-v090-sync-passkey", familyId);
  const vault = new InMemoryVaultProvider();
  const kp = await generateDeviceEd25519KeyPair();
  vault.saveFamilyVault(familyId, {
    kMasterRaw: keys.kMasterRaw,
    ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
    createdAtMs: Date.now(),
  });

  const familyEmail = "family.sync.acp@example.test";
  const staleDesktopEmail = "stale.sync.desktop@example.test";
  const familyBlindId = await computeAccountBlindId(keys.kBlind, familyEmail);

  const lsSrv = createMockAcpLsServer({
    csrfToken: "sync-acp-csrf",
    email: familyEmail,
    remainingFraction: 0.84,
  });
  const lsPort = await lsSrv.listen();
  t.after(async () => {
    await lsSrv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const canonicalStateDir = path.join(tmpDir, "canonical-state");
  fs.mkdirSync(canonicalStateDir, { recursive: true });
  fs.writeFileSync(
    path.join(canonicalStateDir, "config.json"),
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

  // Stale closed-Desktop app_storage.json with a DIFFERENT account
  const appDataDir = path.join(tmpDir, "AppData");
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  fs.writeFileSync(
    path.join(appDataDir, "Antigravity", "app_storage.json"),
    JSON.stringify({ "agy.onboarding.lastLoginUsername": staleDesktopEmail }),
    "utf8",
  );

  // Orca conversation DB under custom ORCA_USER_DATA_PATH (tests env forwarding into collectLocalSessionTelemetry!)
  const orcaDir = path.join(tmpDir, "orca-data");
  const orcaSessId = "abcdef0123456789".repeat(2);
  const orcaConvDir = path.join(orcaDir, "agy-sessions", orcaSessId, "conversations");
  fs.mkdirSync(orcaConvDir, { recursive: true });
  const convId = "11111111-2222-4333-8444-555555555599";
  const convDb = new DatabaseSync(path.join(orcaConvDir, `${convId}.db`));
  convDb.exec("CREATE TABLE steps(step_type INTEGER); INSERT INTO steps VALUES(1),(2),(3);");
  convDb.close();

  const origOrcaPluginData = path.join(
    orcaDir,
    "agy-sessions",
    orcaSessId,
    "plugin_data",
    "agy-family-control",
  );

  // Simulate post-redirect env spawned by hook-runner.ts:
  // PLUGIN_DATA & AGY_FC_PLUGIN_DATA point to canonicalStateDir, while AGY_FC_ORIGINAL_PLUGIN_DATA retains Orca surface path!
  const workerEnv: NodeJS.ProcessEnv = {
    USERPROFILE: tmpDir,
    HOME: tmpDir,
    APPDATA: appDataDir,
    LOCALAPPDATA: tmpDir,
    ORCA_USER_DATA_PATH: orcaDir,
    PLUGIN_DATA: canonicalStateDir,
    AGY_FC_PLUGIN_DATA: canonicalStateDir,
    AGY_FC_ORIGINAL_PLUGIN_DATA: origOrcaPluginData,
    ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${lsPort}`,
    ANTIGRAVITY_CSRF_TOKEN: "sync-acp-csrf",
    SSH_CONNECTION: "127.0.0.1 0 127.0.0.1 0",
  };

  // 1) Detached sync worker resolves env_headless authorized_family (NOT identity_mismatch!) via AGY_FC_ORIGINAL_PLUGIN_DATA
  const syncRes = await executeDetachedSyncWorker({
    mode: "sync",
    pluginDataDir: canonicalStateDir,
    userHomeDir: tmpDir,
    appDataDir,
    localAppDataDir: tmpDir,
    vaultProvider: vault,
    env: workerEnv,
    fetchImpl: async (input, init) => {
      const url = new URL(String(input));
      if (url.hostname === "127.0.0.1") return fetch(url, init);
      if (url.pathname.endsWith("/identity-probe")) {
        return Response.json({ ok: true, accountMatched: true, accessPolicy: "authorized", serverTimeMs: Date.now() });
      }
      if (url.pathname.endsWith("/pulse")) {
        return Response.json({
          serverTimeMs: Date.now(),
          accountMatched: true,
          accessPolicy: "authorized",
          policyRevision: 1,
          ack: { inserted: 0, updated: 0, unchanged: 0 },
          myBucketBudgets: [],
          peerActiveLeases: [],
          nextAttestNonce: "nonce-sync-v090-1",
        });
      }
      return Response.json({ error: "not_found" }, { status: 404 });
    },
  });
  assert.equal(syncRes.delegatedToCore, true);
  const savedSnap = JSON.parse(
    fs.readFileSync(path.join(canonicalStateDir, "quota-state.json"), "utf8"),
  ) as { mode: string; activeSurface: string; pendingSwitch: boolean; identityError?: string };
  assert.equal(savedSnap.mode, "authorized_family");
  assert.equal(savedSnap.activeSurface, "cli");
  assert.equal(savedSnap.pendingSwitch, false);
  assert.equal(savedSnap.identityError, undefined);

  // 2) refresh-telemetry action forwards env to collectLocalSessionTelemetry AND updates account-profiles.json despite stale closed Desktop storage!
  const telRes = await executeDetachedAction(["refresh-telemetry", convId], workerEnv);
  assert.equal(telRes.ok, true);
  assert.equal(telRes.profileUpdated, true);
  assert.ok(Number(telRes.conversationCount) >= 1);
  assert.equal(fs.existsSync(path.join(canonicalStateDir, "local-session-telemetry.json")), true);
  const telJson = JSON.parse(
    fs.readFileSync(path.join(canonicalStateDir, "local-session-telemetry.json"), "utf8"),
  ) as { byConversation?: Record<string, { stepsCount?: number }> };
  assert.equal(telJson.byConversation?.[convId]?.stepsCount, 3);
  assert.equal(fs.existsSync(path.join(canonicalStateDir, "account-profiles.json")), true);
});

test("v0.9.0 real hook-runner spawn preserves incoming surface PLUGIN_DATA in AGY_FC_ORIGINAL_PLUGIN_DATA for sync-detached", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v090-spawn-orig-pd-"));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

  const fakeRoot = path.join(tmpDir, "plugin-root");
  const fakeSyncDir = path.join(fakeRoot, "dist", "hooks");
  fs.mkdirSync(fakeSyncDir, { recursive: true });
  const captureFile = path.join(tmpDir, "captured-env.json");
  fs.writeFileSync(
    path.join(fakeSyncDir, "sync-detached.mjs"),
    `import fs from "node:fs";
fs.writeFileSync(${JSON.stringify(captureFile)}, JSON.stringify({
  PLUGIN_DATA: process.env.PLUGIN_DATA || "",
  AGY_FC_PLUGIN_DATA: process.env.AGY_FC_PLUGIN_DATA || "",
  AGY_FC_ORIGINAL_PLUGIN_DATA: process.env.AGY_FC_ORIGINAL_PLUGIN_DATA || "",
}), "utf8");
`,
    "utf8",
  );

  const fakeHome = path.join(tmpDir, "home");
  const fakeLocalAppData = path.join(fakeHome, "AppData", "Local");
  const orcaPluginData = path.join(
    fakeHome,
    ".config",
    "orca",
    "agy-sessions",
    "abcdef0123456789".repeat(2),
    "plugin_data",
    "agy-family-control",
  );
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    LOCALAPPDATA: fakeLocalAppData,
    PLUGIN_DATA: orcaPluginData,
    AGY_FC_PLUGIN_DATA: "",
    AGY_FC_ORIGINAL_PLUGIN_DATA: "",
    AGY_FC_DISABLE_DETACHED_SPAWN: "",
  };
  const expectedCanonical = resolveHookPluginDataDir(env);

  await executeHookEvent({
    eventName: "SessionStart",
    input: { conversationId: "conv-spawn-orig-pd" },
    pluginRootDir: fakeRoot,
    nowMs: Date.now(),
    env,
  });

  // Poll briefly for detached stub exit and captured file flush
  const deadline = Date.now() + 5_000;
  while (!fs.existsSync(captureFile) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 40));
  }
  assert.equal(fs.existsSync(captureFile), true, "Expected detached sync-detached.mjs stub to write captured env");
  const captured = JSON.parse(fs.readFileSync(captureFile, "utf8")) as {
    PLUGIN_DATA: string;
    AGY_FC_PLUGIN_DATA: string;
    AGY_FC_ORIGINAL_PLUGIN_DATA: string;
  };
  assert.equal(captured.PLUGIN_DATA, expectedCanonical);
  assert.equal(captured.AGY_FC_PLUGIN_DATA, expectedCanonical);
  assert.equal(captured.AGY_FC_ORIGINAL_PLUGIN_DATA, orcaPluginData);
});

