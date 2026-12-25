/**
 * Comprehensive v0.5.0 Hooks Anti-Tamper, Real-Time Switch Detection, Option A Fairness & Minified Build Tests.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import test, { mock } from "node:test";
import { fileURLToPath } from "node:url";

import {
  ACTIVE_IDENTITY_FILENAME,
  computeAccountBlindId,
  computeStateSealMac,
  deriveFamilyKeys,
  deriveLocalSealKey,
  extractActiveIdentitySecurityFields,
  extractQuotaStateSecurityFields,
  generateDeviceEd25519KeyPair,
  HOOK_HEARTBEAT_FILENAME,
  LocalConfigSchema,
  readLocalTamperStateSync,
  writeLocalSealKeySync,
  type ActiveIdentitySnapshot,
  type FamilyVaultSecrets,
  type QuotaStateSnapshot,
  type VaultProvider,
} from "@agy-family-control/core";

import {
  type DetachedSpawnRequest,
  executeHookEvent,
  verifyQuotaStateSealFast,
  parseQuotaStateSnapshotFast,
} from "../src/hook-runner.ts";
import {
  executeDetachedSyncWorker,
  identityProbeOnly,
  parseDetachedCliArgs,
  resolveSyncLockFilePath,
} from "../src/sync-detached.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

const NOW_MS = 1_797_000_000_000;
const RESET_5H_MS = NOW_MS + 90 * 60_000;
const FAMILY_ID = "11111111-2222-4333-8444-555555555555";
const DEVICE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const FAMILY_BLIND_ID = "a".repeat(64);

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function localEmailFp(email: string): string {
  return createHash("sha256")
    .update(`agy-fc-local-fp-v1:${email.trim().toLowerCase()}`, "utf8")
    .digest("hex");
}

function makeSignedSnapshot(
  sealKey: Buffer,
  overrides: Partial<QuotaStateSnapshot> = {},
): QuotaStateSnapshot {
  const base: QuotaStateSnapshot = {
    schemaVersion: 2,
    locale: "zh-CN",
    updatedAtMs: NOW_MS - 5_000,
    quotaUpdatedAtMs: NOW_MS - 5_000,
    grantsUpdatedAtMs: null,
    lsVersion: "2.39.0",
    mode: "authorized_family",
    activeAccountBlindId: FAMILY_BLIND_ID,
    confirmedAccountFingerprint: localEmailFp("member@example.com"),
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
        groupName: "3p",
        window: "5h",
        remainingFraction: 0.7,
        remainingPpm: 700_000,
        resetTimeIso: new Date(RESET_5H_MS).toISOString(),
        resetAtMs: RESET_5H_MS,
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [],
    peerActiveLeases: [],
    ...overrides,
  };
  return {
    ...base,
    sealMac: computeStateSealMac(
      sealKey,
      "quota-state",
      extractQuotaStateSecurityFields(base),
    ),
  };
}

test("v0.5.0 L2 DPAPI-HMAC seal check (<0.3ms), tamper escalation & signed monotonic hookSeq", async (t) => {
  const dataDir = makeTempDir("agy-fc-v050-seal-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  const sealKey = deriveLocalSealKey(new Uint8Array(32).fill(9), DEVICE_ID);
  writeLocalSealKeySync(dataDir, sealKey);

  // 1. Clean signed snapshot passes verification with 0 tamper events & increments monotonic hookSeq
  const cleanSnap = makeSignedSnapshot(sealKey, { identityGeneration: 7 });
  const parsed = parseQuotaStateSnapshotFast(JSON.stringify(cleanSnap));
  assert.ok(parsed);
  assert.equal(parsed.identityGeneration, 7);
  const withEvidence = makeSignedSnapshot(sealKey, {identityGeneration: 7, confirmedMemberUsage: [
    {bucketId:"gemini-5h", windowResetAtMs:NOW_MS + 60_000, usedPpm:76_124},
  ]});
  const parsedEvidence = parseQuotaStateSnapshotFast(JSON.stringify(withEvidence))!;
  assert.ok(verifyQuotaStateSealFast(parsedEvidence, dataDir).valid);
  assert.equal(verifyQuotaStateSealFast({...parsedEvidence,quotaUpdatedAtMs:0}, dataDir).valid, false);
  assert.equal(verifyQuotaStateSealFast({...parsedEvidence,confirmedMemberUsage:[]}, dataDir).valid, false);
  assert.ok(verifyQuotaStateSealFast(parsed, dataDir).valid);
  assert.equal(verifyQuotaStateSealFast({ ...parsed, pendingSwitch: true }, dataDir).valid, false);
  assert.equal(verifyQuotaStateSealFast({ ...parsed, identityGeneration: 8 }, dataDir).valid, false);
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(cleanSnap), "utf8");
  assert.equal(verifyQuotaStateSealFast(cleanSnap, dataDir).valid, true);

  const spawnedClean: DetachedSpawnRequest[] = [];
  await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-1", invocationNum: 0, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: (req) => spawnedClean.push(req),
  });
  await executeHookEvent({
    eventName: "PostInvocation",
    input: { conversationId: "conv-1", invocationNum: 0, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 6_000,
    onSpawnDetached: (req) => spawnedClean.push(req),
  });
  assert.equal(readLocalTamperStateSync(dataDir).stateTamperCount, 0);
  const hb = JSON.parse(
    fs.readFileSync(path.join(dataDir, HOOK_HEARTBEAT_FILENAME), "utf8"),
  ) as { version: string; hookSeq: number; sealMac?: string };
  assert.equal(hb.version, "0.8.7");
  assert.equal(hb.hookSeq, 2, "hookSeq must increment monotonically across hook calls");
  assert.ok(hb.sealMac && /^[0-9a-f]{64}$/.test(hb.sealMac), "hook-heartbeat.json must be HMAC-sealed");

  // 2. Attacker edits `quota-state.json` changing mode to `personal_bypass` without valid HMAC!
  const tamperedSnap = { ...cleanSnap, mode: "personal_bypass" as const };
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(tamperedSnap), "utf8");
  assert.equal(verifyQuotaStateSealFast(tamperedSnap, dataDir).valid, false);

  const spawnedTamper: DetachedSpawnRequest[] = [];
  await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-1", invocationNum: 0, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 200,
    onSpawnDetached: (req) => spawnedTamper.push(req),
  });

  assert.ok(readLocalTamperStateSync(dataDir).stateTamperCount >= 1);
  assert.ok(
    spawnedTamper.some((s) => s.reason === "state_tamper_refresh" && s.mode === "sync"),
    "Tamper detection MUST force detached authoritative refresh",
  );
  assert.ok(
    spawnedTamper.some(
      (s) =>
        s.mode === "report-violation" &&
        s.violationKind === "state_tamper_detected",
    ),
    "Tamper detection MUST spawn report-violation state_tamper_detected",
  );
});

test("v0.5.0 Option A Fairness: RESTRICTED_ZERO_QUOTA_ACCOUNT blocks AND reports violation across PreInvocation, PostInvocation, and PreToolUse", async (t) => {
  const dataDir = makeTempDir("agy-fc-v050-restricted-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  const sealKey = deriveLocalSealKey(new Uint8Array(32).fill(5), DEVICE_ID);
  writeLocalSealKeySync(dataDir, sealKey);

  const restrictedSnap = makeSignedSnapshot(sealKey, { mode: "restricted_family" });
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(restrictedSnap), "utf8");

  // PreInvocation
  const preSpawns: DetachedSpawnRequest[] = [];
  const preRes = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-r1", invocationNum: 0, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: (req) => preSpawns.push(req),
  });
  assert.equal(preRes.terminationBehavior, "terminate");
  assert.ok(
    preSpawns.some(
      (s) => s.mode === "report-violation" && s.violationKind === "restricted_usage_attempt",
    ),
  );

  // PostInvocation
  const postSpawns: DetachedSpawnRequest[] = [];
  const postRes = await executeHookEvent({
    eventName: "PostInvocation",
    input: { conversationId: "conv-r1", invocationNum: 1, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 100,
    onSpawnDetached: (req) => postSpawns.push(req),
  });
  assert.equal(postRes.terminationBehavior, "terminate");
  assert.ok(
    postSpawns.some(
      (s) => s.mode === "report-violation" && s.violationKind === "restricted_usage_attempt",
    ),
  );

  // PreToolUse
  const toolSpawns: DetachedSpawnRequest[] = [];
  const toolRes = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "conv-r1",
      modelName: "claude-opus-5-5",
      toolCall: { id: "t1", name: "invoke_subagent", args: { name: "helper" } },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 200,
    onSpawnDetached: (req) => toolSpawns.push(req),
  });
  assert.equal(toolRes.decision, "deny");
  assert.ok(
    toolSpawns.some(
      (s) => s.mode === "report-violation" && s.violationKind === "restricted_usage_attempt",
    ),
  );
});

test("v0.5.0 Real-time switch check in hooks: active-identity.json & app_storage.json prevent applying stale family state to a switched personal account", async (t) => {
  const sandbox = makeTempDir("agy-fc-v050-switch-");
  const dataDir = path.join(sandbox, "data");
  const appDataDir = path.join(sandbox, "appdata");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  const sealKey = deriveLocalSealKey(new Uint8Array(32).fill(3), DEVICE_ID);
  writeLocalSealKeySync(dataDir, sealKey);

  // Stale quota-state.json still says restricted_family for old family email
  const staleRestricted = makeSignedSnapshot(sealKey, {
    mode: "restricted_family",
    confirmedAccountFingerprint: localEmailFp("old.family@example.com"),
    quotaUpdatedAtMs: NOW_MS - 10_000,
    updatedAtMs: NOW_MS - 10_000,
  });
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(staleRestricted), "utf8");

  // Case A: Newer signed active-identity.json reports personal_bypass -> PreInvocation passes through & Stop skips family sync!
  const activeIdBase: Omit<ActiveIdentitySnapshot, "sealMac"> = {
    localFingerprint: localEmailFp("fresh.personal@example.org"),
    accountBlindId: null,
    mode: "personal_bypass",
    detectedAtMs: NOW_MS - 1_000,
    appStorageMtimeMs: NOW_MS - 1_000,
  };
  const signedActiveId: ActiveIdentitySnapshot = {
    ...activeIdBase,
    sealMac: computeStateSealMac(
      sealKey,
      "active-identity",
      extractActiveIdentitySecurityFields(activeIdBase),
    ),
  };
  fs.writeFileSync(
    path.join(dataDir, ACTIVE_IDENTITY_FILENAME),
    JSON.stringify(signedActiveId),
    "utf8",
  );

  const storagePath = path.join(appDataDir, "Antigravity", "app_storage.json");
  const testEnv: NodeJS.ProcessEnv = {
    ...process.env,
    APPDATA: appDataDir,
    XDG_CONFIG_HOME: appDataDir,
    AGY_FC_APP_STORAGE_PATH: storagePath,
  };

  const spawnsA: DetachedSpawnRequest[] = [];
  const preA = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-p1", invocationNum: 0, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env: testEnv,
    onSpawnDetached: (req) => spawnsA.push(req),
  });
  assert.deepEqual(preA, {}, "MUST NOT block personal account using stale restricted family state!");

  const stopA = await executeHookEvent({
    eventName: "Stop",
    input: { conversationId: "conv-p1", fullyIdle: true },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env: testEnv,
    onSpawnDetached: (req) => spawnsA.push(req),
  });
  assert.deepEqual(stopA, { decision: "allow" });
  assert.equal(spawnsA.some((s) => s.reason === "stop_idle"), false, "Stop MUST NOT run family sync when switched to personal!");

  // Case B: No active-identity.json yet, and app_storage.json mtime & email changed:
  //   - For `restricted_family` (`P1-L4`): MUST keep blocking synchronously (never bypass via unauthenticated app_storage.json!),
  //     while STILL spawning detached `identity-probe` so genuine switches get verified via LS `GetUserStatus`!
  //   - For `authorized_family`: immediately triggers detached `identity-probe` and avoids applying stale family quota.
  fs.unlinkSync(path.join(dataDir, ACTIVE_IDENTITY_FILENAME));
  fs.writeFileSync(
    storagePath,
    JSON.stringify({ "agy.onboarding.lastLoginUsername": "brandnew.personal@example.org" }),
    "utf8",
  );
  const newMtime = new Date(NOW_MS - 500);
  fs.utimesSync(storagePath, newMtime, newMtime);

  const spawnsRestricted: DetachedSpawnRequest[] = [];
  const preRestricted = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-p2-r", invocationNum: 0, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env: testEnv,
    onSpawnDetached: (req) => spawnsRestricted.push(req),
  });
  assert.equal(
    preRestricted.terminationBehavior,
    "terminate",
    "P1-L4: restricted_family MUST NOT be bypassed by touching app_storage.json alone!",
  );
  assert.ok(
    spawnsRestricted.some((s) => s.mode === "identity-probe"),
    "Changing app_storage.json MUST still trigger detached identity-probe for restricted_family!",
  );

  // Authorized family snapshot -> avoids applying stale family state on app_storage change while probing
  const staleAuthorized = makeSignedSnapshot(sealKey, {
    mode: "authorized_family",
    confirmedAccountFingerprint: localEmailFp("old.family@example.com"),
    quotaUpdatedAtMs: NOW_MS - 10_000,
    updatedAtMs: NOW_MS - 10_000,
  });
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(staleAuthorized), "utf8");

  const spawnsB: DetachedSpawnRequest[] = [];
  const preB = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-p2", invocationNum: 0, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env: testEnv,
    onSpawnDetached: (req) => spawnsB.push(req),
  });
  assert.deepEqual(preB, {});
  assert.ok(
    spawnsB.some((s) => s.mode === "identity-probe"),
    "Changing app_storage.json MUST trigger detached identity-probe immediately!",
  );
});

test("v0.5.0 sync-detached: report-violation mode, L3 precedence in identityProbeOnly & minified build config", async (t) => {
  const parsed = parseDetachedCliArgs([
    "--mode",
    "report-violation",
    "--violation-kind",
    "restricted_usage_attempt",
    "--bucket-id",
    "3p-5h",
    "--detail-code",
    "pre_invocation_restricted_block",
  ]);
  assert.equal(parsed.mode, "report-violation");
  assert.equal(parsed.violationKind, "restricted_usage_attempt");
  assert.equal(parsed.bucketId, "3p-5h");
  assert.equal(parsed.detailCode, "pre_invocation_restricted_block");

  // Verify build.mjs sets minify: true and sourcemap: false
  const buildMjs = fs.readFileSync(
    path.join(REPO_ROOT, "packages", "hooks", "build.mjs"),
    "utf8",
  );
  assert.ok(buildMjs.includes("minify: true"));
  assert.ok(buildMjs.includes("sourcemap: false"));

  // End-to-end report-violation worker + identityProbeOnly L3 precedence
  const sandbox = makeTempDir("agy-fc-v050-detached-");
  const dataDir = path.join(sandbox, "data");
  const appDataDir = path.join(sandbox, "appdata");
  const homeDir = path.join(sandbox, "home");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  assert.equal(
    path.basename(resolveSyncLockFilePath(dataDir, "report-violation")),
    "sync-detached.report-violation.lock",
  );

  const derived = await deriveFamilyKeys("v050-detached-passkey", FAMILY_ID);
  const edKp = await generateDeviceEd25519KeyPair();
  const familyEmail = "enrolled.admin@example.com";
  const familyBlindId = await computeAccountBlindId(derived.kBlind, familyEmail);
  const vaultSecrets: FamilyVaultSecrets = {
    kMasterRaw: new Uint8Array(derived.kMasterRaw),
    ed25519PrivateKeyPkcs8: new Uint8Array(edKp.privateKeyPkcs8Bytes),
    createdAtMs: NOW_MS,
  };
  const mockVault: VaultProvider = {
    protectBytes: (p) => new Uint8Array(p),
    unprotectBytes: (c) => new Uint8Array(c),
    saveFamilyVault: () => {},
    loadFamilyVault: (fid) =>
      fid === FAMILY_ID
        ? {
            kMasterRaw: new Uint8Array(vaultSecrets.kMasterRaw),
            ed25519PrivateKeyPkcs8: new Uint8Array(vaultSecrets.ed25519PrivateKeyPkcs8),
            createdAtMs: vaultSecrets.createdAtMs,
          }
        : null,
    deleteFamilyVault: () => true,
  };

  let receivedViolation: Record<string, unknown> | null = null;
  const mockHub = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      if (req.url === "/api/v1/agent/violation") {
        receivedViolation = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            alertId: "v-detached-1",
            actorRole: "admin",
            serverTimeMs: NOW_MS,
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });

  const mockLs = http.createServer((req, res) => {
    if (req.url === "/healthz") {
      res.writeHead(200);
      res.end("ok");
      return;
    }
    if (req.url?.includes("GetUserStatus")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ userStatus: { email: familyEmail } }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((r) => mockHub.listen(0, "127.0.0.1", r));
  await new Promise<void>((r) => mockLs.listen(0, "127.0.0.1", r));
  t.after(() => {
    mockHub.close();
    mockLs.close();
    derived.zeroizeMasterKey();
    edKp.zeroizePrivateKey();
  });
  const hubPort = (mockHub.address() as AddressInfo).port;
  const lsPort = (mockLs.address() as AddressInfo).port;

  // Put familyBlindId in BOTH knownFamilyAccountBlindIds AND personalAccountBlindIds (simulating bypass attempt!)
  fs.writeFileSync(
    path.join(dataDir, "config.json"),
    JSON.stringify(
      LocalConfigSchema.parse({
        schemaVersion: 2,
        deviceId: DEVICE_ID,
        familyId: FAMILY_ID,
        hubApiBaseUrl: `http://127.0.0.1:${hubPort}`,
        knownFamilyAccountBlindIds: [familyBlindId],
        personalAccountBlindIds: [familyBlindId],
      }),
    ),
    "utf8",
  );
  const sealKey = deriveLocalSealKey(vaultSecrets.kMasterRaw, DEVICE_ID);
  writeLocalSealKeySync(dataDir, sealKey);
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSignedSnapshot(sealKey, {
        mode: "restricted_family",
        activeAccountBlindId: familyBlindId,
        confirmedAccountFingerprint: localEmailFp(familyEmail),
      }),
    ),
    "utf8",
  );
  fs.writeFileSync(
    path.join(appDataDir, "Antigravity", "app_storage.json"),
    JSON.stringify({ "agy.onboarding.lastLoginUsername": familyEmail }),
    "utf8",
  );

  // 1. identityProbeOnly MUST NOT treat known family account as personal_bypass!
  const probeRes = await identityProbeOnly({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir: path.join(sandbox, "localappdata"),
    env: {
      ...process.env,
      ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${lsPort}`,
      ANTIGRAVITY_CSRF_TOKEN: "csrf-test",
    },
    vaultProvider: mockVault,
    allowLocalhostHttp: true,
    nowMs: NOW_MS,
    triggerSyncOnRecover: false,
  });
  assert.equal(probeRes.mode, "restricted_family", "knownFamilyAccountBlindIds MUST override personalAccountBlindIds!");
  assert.equal(fs.existsSync(path.join(dataDir, ACTIVE_IDENTITY_FILENAME)), true);

  // 2. report-violation worker sends Ed25519-signed POST /api/v1/agent/violation!
  const reportRes = await executeDetachedSyncWorker({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir: path.join(sandbox, "localappdata"),
    vaultProvider: mockVault,
    allowLocalhostHttp: true,
    mode: "report-violation",
    violationKind: "restricted_usage_attempt",
    bucketId: "3p-5h",
    detailCode: "pre_invocation_restricted_block",
    nowMs: NOW_MS,
  });
  assert.equal(reportRes.status, "violation_reported");
  assert.equal(receivedViolation?.["violationKind"], "restricted_usage_attempt");
  assert.equal(receivedViolation?.["accountBlindId"], familyBlindId);
});

test("Hook retries enrollment rotation once and ignores a late report only after recovery",async t=>{
  const dir=makeTempDir("agy-fc-key-rotate-");
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const oldKey=Buffer.alloc(32,3),newKey=Buffer.alloc(32,4);
  const file=path.join(dir,"local-seal.key"), stamp=new Date(1730000000000);
  writeLocalSealKeySync(dir,oldKey);
  fs.utimesSync(file,stamp,stamp);
  const old=makeSignedSnapshot(oldKey,{identityGeneration:1});
  assert.ok(verifyQuotaStateSealFast(old,dir).valid);
  writeLocalSealKeySync(dir,newKey);
  fs.utimesSync(file,stamp,stamp);
  const fresh=makeSignedSnapshot(newKey,{identityGeneration:2});
  assert.ok(verifyQuotaStateSealFast(fresh,dir).valid);
  let reads=0;
  const spawned:DetachedSpawnRequest[]=[];
  await executeHookEvent({
    eventName:"PreInvocation",pluginDataDir:dir,nowMs:NOW_MS,
    input:{conversationId:"fixture",invocationNum:0},
    readStateFileAsync:async()=>JSON.stringify(++reads===1?old:fresh),
    onSpawnDetached:req=>spawned.push(req),
  });
  assert.equal(reads,2);
  assert.equal(readLocalTamperStateSync(dir).stateTamperCount,0);
  assert.ok(!spawned.some(s=>s.reason==="state_tamper_violation"));
  const result=await executeDetachedSyncWorker({
    pluginDataDir:dir,mode:"report-violation",violationKind:"state_tamper_detected",
    env:{AGY_FC_SYNC_REASON:"state_tamper_violation"},
  });
  assert.equal(result.status,"violation_skipped");
});

test("Hook fast seal verification tolerates inflated statSync sizes when fstatSync reflects actual 65-byte local-seal.key", async t => {
  const dir = makeTempDir("agy-fc-hook-dlp-header-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const key = Buffer.alloc(32, 0x5c);
  writeLocalSealKeySync(dir, key);
  const snapshot = makeSignedSnapshot(key, { identityGeneration: 1 });

  const realStatSync = fs.statSync.bind(fs);
  mock.method(fs, "statSync", ((p: fs.PathLike, opts?: fs.StatOptions) => {
    const st = realStatSync(p, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 4096 });
  }) as typeof fs.statSync);
  t.after(() => mock.restoreAll());

  assert.deepEqual(verifyQuotaStateSealFast(snapshot, dir), { valid: true, detailCode: null });
});

test("executeHookEvent async state reader tolerates +4096 DLP headers on statSync, fstatSync, and near-128KiB quota-state.json", async t => {
  const dir = makeTempDir("agy-fc-hook-async-dlp-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const key = Buffer.alloc(32, 0x6d);
  writeLocalSealKeySync(dir, key);
  const snapshot = makeSignedSnapshot(key, {
    identityGeneration: 1,
    lockedBuckets: ["gemini-5h"],
  });
  // Pad non-sealed whitespace so decoded quota-state.json is ~126 KiB (<= 128 KiB cap),
  // which would exceed 128 KiB (`130 KiB > 128 KiB`) if a +4096 DLP header were counted!
  const rawJson = JSON.stringify(snapshot) + " ".repeat(125 * 1024);
  assert.ok(Buffer.byteLength(rawJson, "utf8") <= 128 * 1024);
  assert.ok(Buffer.byteLength(rawJson, "utf8") + 4096 > 128 * 1024);
  fs.writeFileSync(path.join(dir, "quota-state.json"), rawJson, "utf8");

  const realStatSync = fs.statSync.bind(fs);
  const realFstatSync = fs.fstatSync.bind(fs);
  mock.method(fs, "statSync", ((p: fs.PathLike, opts?: fs.StatOptions) => {
    const st = realStatSync(p, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 4096 });
  }) as typeof fs.statSync);
  mock.method(fs, "fstatSync", ((fd: number, opts?: fs.StatOptions) => {
    const st = realFstatSync(fd, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 4096 });
  }) as typeof fs.fstatSync);
  t.after(() => mock.restoreAll());

  const res = await executeHookEvent({
    eventName: "PreInvocation",
    pluginDataDir: dir,
    nowMs: NOW_MS,
    input: {
      invocationNum: 0,
      conversationId: "dlp-async-state-test",
      modelName: "gemini-3.1-pro",
    },
    onSpawnDetached: () => {},
  });
  assert.equal(res.terminationBehavior, "terminate");
  assert.equal(readLocalTamperStateSync(dir).stateTamperCount, 0);
});
