/**
 * v0.8.2 Lifecycle Hooks, Stale `personal_bypass` Local-Only Refresh,
 * Remote Refresh Job Action, IDE `state.vscdb` Mtime Trigger, and
 * Wave 0 `parseQuotaStateSnapshotFast` Preservation Tests (W4).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  computeAccountBlindId,
  deriveFamilyKeys,
  generateDeviceEd25519KeyPair,
  LocalConfigSchema,
  type FamilyVaultSecrets,
  type QuotaStateSnapshot,
  type VaultProvider,
} from "@agy-family-control/core";

import {
  type DetachedSpawnRequest,
  executeHookEvent,
  parseQuotaStateSnapshotFast,
  PERSONAL_BYPASS_LOCAL_QUOTA_STALE_MS,
} from "../src/hook-runner.ts";
import {
  executeDetachedAction,
  executeRefreshJobAction,
  identityProbeOnly,
} from "../src/sync-detached.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const FAMILY_ID = "22222222-3333-4444-8555-666666666666";
const DEVICE_ID = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const SAMPLE_BLIND_ID =
  "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
const NOW_MS = 1_765_272_000_000;

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeIsolatedEnv(params: {
  homeDir: string;
  appDataDir: string;
  localAppDataDir: string;
  lsPort?: number;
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
          ANTIGRAVITY_CSRF_TOKEN: "csrf-hooks-v082",
        }
      : {}),
    ...(params.extra ?? {}),
  };
}

function makeSnapshot(overrides: Partial<QuotaStateSnapshot> = {}): QuotaStateSnapshot {
  return {
    schemaVersion: 2,
    locale: "zh-CN",
    updatedAtMs: NOW_MS - 5_000,
    quotaUpdatedAtMs: NOW_MS - 5_000,
    lsVersion: "2.41.0",
    mode: "authorized_family",
    activeAccountBlindId: SAMPLE_BLIND_ID,
    confirmedAccountFingerprint: SAMPLE_BLIND_ID,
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
    credits: null,
    buckets: [
      {
        bucketId: "3p-5h",
        displayName: "Claude 5h",
        groupName: "Claude",
        window: "5h",
        remainingFraction: 0.8,
        remainingPpm: 800_000,
        resetTimeIso: new Date(NOW_MS + 3_600_000).toISOString(),
        resetAtMs: NOW_MS + 3_600_000,
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [],
    peerActiveLeases: [],
    ...overrides,
  };
}

test("personal_bypass fresh (<=10m) spawns 0 workers on Stop/PostInvocation, while stale (>10m) spawns strictly local identity-probe refresh", async (t) => {
  const sandbox = makeTempDir("agy-fc-v082-hooks-bypass-");
  const dataDir = path.join(sandbox, "data");
  const appDataDir = path.join(sandbox, "appdata");
  const homeDir = path.join(sandbox, "home");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(appDataDir, { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  const env = makeIsolatedEnv({
    homeDir,
    appDataDir,
    localAppDataDir: path.join(sandbox, "localappdata"),
  });

  // 1. Fresh personal_bypass (60s old <= 10m) -> ZERO workers on Stop and PostInvocation
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        mode: "personal_bypass",
        activeAccountBlindId: null,
        updatedAtMs: NOW_MS - 60_000,
        quotaUpdatedAtMs: NOW_MS - 60_000,
      }),
    ),
    "utf8",
  );
  const spawned: DetachedSpawnRequest[] = [];
  await executeHookEvent({
    eventName: "Stop",
    input: { conversationId: "conv-fresh-1", fullyIdle: true },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env,
    onSpawnDetached: (req) => spawned.push(req),
  });
  await executeHookEvent({
    eventName: "PostInvocation",
    input: { conversationId: "conv-fresh-1", invocationNum: 1 },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.equal(spawned.length, 0, "Fresh personal_bypass must spawn 0 workers");

  // 2. Stale personal_bypass (>10m old) -> Stop (fullyIdle: true) spawns local identity-probe refresh (NEVER mode: 'sync')
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        mode: "personal_bypass",
        activeAccountBlindId: null,
        updatedAtMs: NOW_MS - PERSONAL_BYPASS_LOCAL_QUOTA_STALE_MS - 120_000,
        quotaUpdatedAtMs: NOW_MS - PERSONAL_BYPASS_LOCAL_QUOTA_STALE_MS - 120_000,
      }),
    ),
    "utf8",
  );
  spawned.length = 0;
  const stopOut = await executeHookEvent({
    eventName: "Stop",
    input: { conversationId: "conv-stale-stop", fullyIdle: true },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.deepEqual(stopOut, { decision: "allow" });
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]?.mode, "identity-probe");
  assert.equal(spawned[0]?.reason, "personal_bypass_local_quota_refresh");
  assert.equal(spawned[0]?.leaseOp, "none");

  // Immediate follow-up within 30s is debounced by claimQuotaRefresh
  spawned.length = 0;
  await executeHookEvent({
    eventName: "PostInvocation",
    input: { conversationId: "conv-stale-post", invocationNum: 1 },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 5_000,
    env,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.equal(spawned.length, 0, "Back-to-back stale personal_bypass refresh must debounce");

  // After 31s cooldown, PostInvocation triggers local-only refresh cleanly
  await executeHookEvent({
    eventName: "PostInvocation",
    input: { conversationId: "conv-stale-post", invocationNum: 2 },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 35_000,
    env,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]?.mode, "identity-probe");
  assert.equal(spawned[0]?.reason, "personal_bypass_local_quota_refresh");
});

test("identityProbeOnly refreshes stale personal_bypass local LS quota + dual-RPC 5h drop with ZERO cloud bytes", async (t) => {
  const sandbox = makeTempDir("agy-fc-v082-probe-local-");
  const dataDir = path.join(sandbox, "data");
  const homeDir = path.join(sandbox, "home");
  const appDataDir = path.join(sandbox, "appdata");
  const localAppDataDir = path.join(sandbox, "localappdata");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  fs.mkdirSync(localAppDataDir, { recursive: true });

  const derived = await deriveFamilyKeys("test-passkey-hooks", FAMILY_ID);
  const edKp = await generateDeviceEd25519KeyPair();
  const secrets: FamilyVaultSecrets = {
    kMasterRaw: new Uint8Array(derived.kMasterRaw),
    ed25519PrivateKeyPkcs8: new Uint8Array(edKp.privateKeyPkcs8Bytes),
    createdAtMs: Date.now(),
  };
  const personalEmail = "my.personal@example.com";
  const personalBlind = await computeAccountBlindId(derived.kBlind, personalEmail);

  const hubHits: string[] = [];
  const resetIso = new Date(Date.now() + 4 * 3_600_000).toISOString();

  const mockLs = http.createServer((req, res) => {
    if (req.url === "/healthz") {
      res.writeHead(200);
      res.end("ok");
      return;
    }
    if (req.url?.endsWith("/GetUserStatus")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          userStatus: {
            name: "Personal User",
            email: personalEmail,
            userTier: { id: "ultra", name: "Ultra" },
            cascadeModelConfigData: {
              clientModelConfigs: [
                {
                  label: "Gemini 4 (Neon)",
                  modelOrAlias: { model: "MODEL_PLACEHOLDER_M537" },
                  quotaInfo: { remainingFraction: 0.9745, resetTime: resetIso },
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
                    resetTime: resetIso,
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
  });

  const mockHub = http.createServer((req, res) => {
    hubHits.push(req.url ?? "");
    res.writeHead(500);
    res.end();
  });

  await new Promise<void>((r) => mockLs.listen(0, "127.0.0.1", () => r()));
  await new Promise<void>((r) => mockHub.listen(0, "127.0.0.1", () => r()));
  t.after(() => {
    mockLs.close();
    mockHub.close();
    derived.zeroizeMasterKey();
    edKp.zeroizePrivateKey();
    fs.rmSync(sandbox, { recursive: true, force: true });
  });

  const lsPort = (mockLs.address() as AddressInfo).port;
  const hubPort = (mockHub.address() as AddressInfo).port;

  fs.writeFileSync(
    path.join(appDataDir, "Antigravity", "app_storage.json"),
    JSON.stringify({ "agy.onboarding.lastLoginUsername": personalEmail }),
    "utf8",
  );
  fs.writeFileSync(
    path.join(dataDir, "config.json"),
    JSON.stringify(
      LocalConfigSchema.parse({
        schemaVersion: 2,
        deviceId: DEVICE_ID,
        familyId: FAMILY_ID,
        hubApiBaseUrl: `http://127.0.0.1:${hubPort}`,
        personalAccountBlindIds: [personalBlind],
      }),
    ),
    "utf8",
  );
  // Seed stale personal_bypass snapshot (20 minutes old)
  const staleTs = Date.now() - 20 * 60_000;
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        mode: "personal_bypass",
        activeAccountBlindId: null,
        updatedAtMs: staleTs,
        quotaUpdatedAtMs: staleTs,
        buckets: [],
      }),
    ),
    "utf8",
  );

  const mockVault: VaultProvider = {
    protectBytes: (p) => new Uint8Array(p),
    unprotectBytes: (c) => new Uint8Array(c),
    saveFamilyVault: () => {},
    loadFamilyVault: (fid) =>
      fid === FAMILY_ID
        ? {
            kMasterRaw: new Uint8Array(secrets.kMasterRaw),
            ed25519PrivateKeyPkcs8: new Uint8Array(secrets.ed25519PrivateKeyPkcs8),
            createdAtMs: secrets.createdAtMs,
          }
        : null,
    deleteFamilyVault: () => true,
  };

  const res = await identityProbeOnly({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir,
    env: makeIsolatedEnv({ homeDir, appDataDir, localAppDataDir, lsPort }),
    vaultProvider: mockVault,
    allowLocalhostHttp: true,
    nowMs: Date.now(),
  });

  assert.equal(res.mode, "personal_bypass");
  assert.equal(res.networkProbed, false);
  assert.equal(res.localQuotaRefreshed, true);
  assert.equal(hubHits.length, 0, "Stale personal_bypass refresh MUST send 0 cloud requests");

  const updated = JSON.parse(
    fs.readFileSync(path.join(dataDir, "quota-state.json"), "utf8"),
  ) as QuotaStateSnapshot;
  assert.ok((updated.quotaUpdatedAtMs ?? 0) > staleTs);
  assert.equal(
    updated.buckets.find((b) => b.bucketId === "gemini-5h")?.remainingPpm,
    974_500,
    "Local personal_bypass refresh must reconcile GetUserStatus 5h drop",
  );
});

test("executeRefreshJobAction & executeDetachedAction(['execute-refresh-job', jobId]) + dedicated lock deduplication", async (t) => {
  const sandbox = makeTempDir("agy-fc-v082-refresh-job-");
  const dataDir = path.join(sandbox, "data");
  const homeDir = path.join(sandbox, "home");
  const appDataDir = path.join(sandbox, "appdata");
  const localAppDataDir = path.join(sandbox, "localappdata");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  fs.mkdirSync(localAppDataDir, { recursive: true });

  const derived = await deriveFamilyKeys("test-passkey-job", FAMILY_ID);
  const edKp = await generateDeviceEd25519KeyPair();
  const secrets: FamilyVaultSecrets = {
    kMasterRaw: new Uint8Array(derived.kMasterRaw),
    ed25519PrivateKeyPkcs8: new Uint8Array(edKp.privateKeyPkcs8Bytes),
    createdAtMs: Date.now(),
  };
  const email = "member.job@example.com";
  const blindId = await computeAccountBlindId(derived.kBlind, email);
  const jobId = "77777777-1111-4222-8333-444444444444";
  const claimId = "66666666-1111-4222-8333-555555555555";
  let finishCount = 0;

  const mockLs = http.createServer((req, res) => {
    if (req.url === "/healthz") {
      res.writeHead(200);
      res.end("ok");
      return;
    }
    if (req.url?.endsWith("/GetUserStatus")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          userStatus: {
            name: "Member",
            email,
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
                    remainingFraction: 0.65,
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
  });

  const mockHub = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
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
            policyRevision: 1,
            ack: { inserted: 0, updated: 0, unchanged: 0 },
            myBucketBudgets: [],
            peerActiveLeases: [],
          }),
        );
        return;
      }
      if (req.url === "/api/v1/agent/refresh-jobs/claim") {
        const now = Date.now();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            job: {
              jobId,
              claimId,
              requestedAtMs: now - 500,
              claimedAtMs: now,
              leaseExpiresAtMs: now + 60_000,
              expiresAtMs: now + 120_000,
            },
            serverTimeMs: now,
          }),
        );
        return;
      }
      if (req.url === "/api/v1/agent/refresh-jobs/finish") {
        finishCount += 1;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            status: "completed",
            accepted: true,
            serverTimeMs: Date.now(),
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });

  await new Promise<void>((r) => mockLs.listen(0, "127.0.0.1", () => r()));
  await new Promise<void>((r) => mockHub.listen(0, "127.0.0.1", () => r()));
  t.after(() => {
    mockLs.close();
    mockHub.close();
    derived.zeroizeMasterKey();
    edKp.zeroizePrivateKey();
    fs.rmSync(sandbox, { recursive: true, force: true });
  });

  const lsPort = (mockLs.address() as AddressInfo).port;
  const hubPort = (mockHub.address() as AddressInfo).port;
  fs.writeFileSync(
    path.join(appDataDir, "Antigravity", "app_storage.json"),
    JSON.stringify({ "agy.onboarding.lastLoginUsername": email }),
    "utf8",
  );
  fs.writeFileSync(
    path.join(dataDir, "config.json"),
    JSON.stringify(
      LocalConfigSchema.parse({
        schemaVersion: 2,
        deviceId: DEVICE_ID,
        familyId: FAMILY_ID,
        hubApiBaseUrl: `http://127.0.0.1:${hubPort}`,
        knownFamilyAccountBlindIds: [blindId],
      }),
    ),
    "utf8",
  );

  const mockVault: VaultProvider = {
    protectBytes: (p) => new Uint8Array(p),
    unprotectBytes: (c) => new Uint8Array(c),
    saveFamilyVault: () => {},
    loadFamilyVault: (fid) =>
      fid === FAMILY_ID
        ? {
            kMasterRaw: new Uint8Array(secrets.kMasterRaw),
            ed25519PrivateKeyPkcs8: new Uint8Array(secrets.ed25519PrivateKeyPkcs8),
            createdAtMs: secrets.createdAtMs,
          }
        : null,
    deleteFamilyVault: () => true,
  };
  const env = makeIsolatedEnv({
    homeDir,
    appDataDir,
    localAppDataDir,
    lsPort,
    extra: { AGY_FC_DATA_DIR_OVERRIDE: dataDir },
  });

  // 1. Dedicated lock deduplication
  const lockPath = path.join(dataDir, "sync-detached.refresh-job.lock");
  fs.writeFileSync(
    lockPath,
    JSON.stringify({ pid: process.pid, mode: "execute-refresh-job", acquiredAtMs: Date.now() }),
    "utf8",
  );
  const lockedRes = await executeRefreshJobAction({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir,
    env,
    vaultProvider: mockVault,
    allowLocalhostHttp: true,
    jobId,
  });
  assert.equal(lockedRes.skippedLocked, true);
  assert.equal(lockedRes.claimed, false);
  fs.unlinkSync(lockPath);

  // 2. Full executeRefreshJobAction succeeds and releases dedicated lock
  const runRes = await executeRefreshJobAction({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir,
    env,
    vaultProvider: mockVault,
    allowLocalhostHttp: true,
    jobId,
  });
  assert.equal(runRes.ok, true);
  assert.equal(runRes.claimed, true);
  assert.equal(runRes.status, "completed");
  assert.equal(finishCount, 1);
  assert.equal(fs.existsSync(lockPath), false, "Refresh job lock must be released");

  // 3. CLI action router `executeDetachedAction(["execute-refresh-job", jobId])` & `self-boost` handle actions cleanly
  const cliRes = await executeDetachedAction(["execute-refresh-job", jobId], env);
  assert.equal(typeof cliRes.claimed, "boolean");
  const selfBoostCli = await executeDetachedAction(["self-boost", "3p-5h"], env);
  assert.equal(typeof selfBoostCli.requested, "boolean");
  assert.equal(typeof selfBoostCli.message, "string");
});

test("Standalone IDE state.vscdb mtime triggers identity-probe in zero-SQLite hook-runner + Wave 0 parseQuotaStateSnapshotFast fields", async (t) => {
  const sandbox = makeTempDir("agy-fc-v082-ide-hook-");
  const dataDir = path.join(sandbox, "data");
  const homeDir = path.join(sandbox, "home");
  const appDataDir = path.join(sandbox, "appdata");
  const xdgConfigDir = path.join(sandbox, "xdg-config");
  const ideConfigRoot =
    process.platform === "win32"
      ? appDataDir
      : process.platform === "darwin"
        ? path.join(homeDir, "Library", "Application Support")
        : xdgConfigDir;
  const ideDir = path.join(ideConfigRoot, "Antigravity IDE", "User", "globalStorage");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(ideDir, { recursive: true });
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  // 1. Verify zero-SQLite/zero-net/zero-zod boundary in app-storage-fast.ts and hook-runner.ts
  const fastSrc = fs.readFileSync(
    path.join(REPO_ROOT, "packages", "core", "src", "app-storage-fast.ts"),
    "utf8",
  );
  const hookSrc = fs.readFileSync(
    path.join(REPO_ROOT, "packages", "hooks", "src", "hook-runner.ts"),
    "utf8",
  );
  for (const [label, src] of [
    ["app-storage-fast.ts", fastSrc],
    ["hook-runner.ts", hookSrc],
  ] as const) {
    assert.equal(
      /from\s+["']node:sqlite["']/.test(src),
      false,
      `${label} MUST NOT import node:sqlite`,
    );
    assert.equal(
      /from\s+["']node:net["']/.test(src),
      false,
      `${label} MUST NOT import node:net`,
    );
    assert.equal(
      /from\s+["']zod["']/.test(src),
      false,
      `${label} MUST NOT import zod`,
    );
  }

  // 2. Create IDE state.vscdb with mtime newer than snapshot (NO Desktop app_storage.json!)
  const ideDbPath = path.join(ideDir, "state.vscdb");
  const db = new DatabaseSync(ideDbPath);
  db.exec("CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value TEXT)");
  db.close();
  const ideTouchMs = NOW_MS - 1_000;
  fs.utimesSync(ideDbPath, new Date(ideTouchMs), new Date(ideTouchMs));

  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        updatedAtMs: NOW_MS - 20_000,
        quotaUpdatedAtMs: NOW_MS - 20_000,
      }),
    ),
    "utf8",
  );

  const spawned: DetachedSpawnRequest[] = [];
  await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-ide-mtime", invocationNum: 0, modelName: "claude-sonnet-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env: makeIsolatedEnv({
      homeDir,
      appDataDir,
      localAppDataDir: path.join(sandbox, "localappdata"),
      extra: { XDG_CONFIG_HOME: xdgConfigDir },
    }),
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.ok(
    spawned.some(
      (r) => r.mode === "identity-probe" && r.reason === "account_switch_identity_probe",
    ),
    "IDE state.vscdb mtime advance must trigger detached identity-probe",
  );

  // 3. Wave 0 fields preserved in parseQuotaStateSnapshotFast
  const richSnap = makeSnapshot({
    activeSurface: "ide",
    usageThroughAtMs: NOW_MS - 3_000,
    confirmedPolicyRevision: 12,
    myBucketBudgets: [
      {
        bucketId: "3p-5h",
        windowResetAtMs: NOW_MS + 3_600_000,
        allocatedPpm: 250_000,
        burstMaxPpm: 350_000,
        approvedExtraPpm: 0,
        myUsedPpm: 200_000,
        poolOfficialRemainingPpm: 700_000,
        elasticFrozen: false,
        hardBlockEnabled: true,
        provisionalUsage: true,
        deferredPersonalLock: true,
        verificationState: "pending_peer_sync",
        verifiedThroughAtMs: NOW_MS - 15_000,
        pendingAllocatedPpm: 300_000,
        pendingEffectiveAfterResetMs: NOW_MS + 3_600_000,
        limitStatus: "near_limit",
      },
    ],
    poolVerification: [
      {
        bucketId: "3p-5h",
        state: "pending_peer_sync",
        coveredDeviceCount: 2,
        expectedDeviceCount: 3,
        unverifiedDeviceCount: 1,
        verifiedThroughAtMs: NOW_MS - 15_000,
        officialSampleAtMs: NOW_MS - 5_000,
        lastUploadAtMs: NOW_MS - 5_000,
        calibrationMode: "prior_cycle_baseline",
      },
    ],
    usageChangeBreakdowns: [
      {
        bucketId: "3p-5h",
        windowResetAtMs: NOW_MS + 3_600_000,
        updatedAtMs: NOW_MS - 1_000,
        newScannedStepsPpm: 12_000,
        lateBackfillPpm: 0,
        pricingOrValuationDeltaPpm: 0,
        ceilingChangeDeltaPpm: 0,
        pricingSource: "official_table",
      },
    ],
    pendingRefreshJob: {
      jobId: "77777777-1111-4222-8333-444444444444",
      requestedAtMs: NOW_MS - 2_000,
      expiresAtMs: NOW_MS + 118_000,
      targetBucketId: "3p-5h",
    },
  });
  const reparsed = parseQuotaStateSnapshotFast(JSON.stringify(richSnap));
  assert.ok(reparsed);
  assert.equal(reparsed.activeSurface, "ide");
  assert.equal(reparsed.usageThroughAtMs, NOW_MS - 3_000);
  assert.equal(reparsed.confirmedPolicyRevision, 12);
  assert.equal(reparsed.myBucketBudgets[0]?.provisionalUsage, true);
  assert.equal(reparsed.myBucketBudgets[0]?.deferredPersonalLock, true);
  assert.equal(reparsed.myBucketBudgets[0]?.verificationState, "pending_peer_sync");
  assert.equal(reparsed.myBucketBudgets[0]?.pendingAllocatedPpm, 300_000);
  assert.equal(reparsed.myBucketBudgets[0]?.limitStatus, "near_limit");
  assert.equal(reparsed.poolVerification?.[0]?.unverifiedDeviceCount, 1);
  assert.equal(reparsed.usageChangeBreakdowns?.[0]?.newScannedStepsPpm, 12_000);
  assert.equal(reparsed.pendingRefreshJob?.targetBucketId, "3p-5h");
});
