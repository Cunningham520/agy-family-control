/**
 * v0.7.0 Hooks Regression Suite (`P1-L1`, `P1-L2`, `P1-L4`, `P0-8`, `01-P1-13`, `01-P1-14`):
 *   (a) ZERO hook output emits non-empty `systemMessage.metadata` (prevents Antigravity protobuf panic)
 *   (b) Built `dist/hooks/hook-runner.mjs` has ZERO `node:sqlite`, ZERO `node:net`, ZERO `zod`, ONLY `node:*`
 *   (c) `restricted_family` CANNOT be bypassed via `app_storage.json` mtime or unsealed `active-identity.json`
 *   (d) `/fc` and `/fc [status|leases|doctor|open|help]` terminate cleanly with 0 LLM tokens
 *   (e) Per-pool `lockedBuckets` blocks matching pool only while Paid Prompt Credits drop stays account-wide
 *   (f) `PreToolUse` & `Stop` ALWAYS emit `{"decision":"allow"}` on allow/fail-open
 *   (g) v0.4 -> v0.7 seal migration grace avoids false-positive `quota_state_seal_stripped` latch
 *   (h) Heartbeat throttling (5s) + unified canonical data directory resolution across Desktop/CLI/IDE
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  ACTIVE_IDENTITY_FILENAME,
  computeStateSealMac,
  deriveLocalSealKey,
  extractActiveIdentitySecurityFields,
  extractHookTriggerSecurityFields,
  extractQuotaStateSecurityFields,
  HOOK_HEARTBEAT_FILENAME,
  readLocalTamperStateSync,
  writeLocalSealKeySync,
  type ActiveIdentitySnapshot,
  type QuotaStateSnapshot,
} from "@agy-family-control/core";

import {
  type DetachedSpawnRequest,
  executeHookEvent,
  HOOK_CLIENT_VERSION,
  HOOK_HEARTBEAT_THROTTLE_MS,
  parseFcSlashCommand,
  resolveCanonicalHookDataDir,
  resolveHookPluginDataDir,
  verifyQuotaStateSealFast,
} from "../src/hook-runner.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const BUNDLED_HOOK_RUNNER = path.join(REPO_ROOT, "dist", "hooks", "hook-runner.mjs");

const NOW_MS = 1_798_000_000_000;
const RESET_5H_MS = NOW_MS + 75 * 60_000;
const RESET_7D_MS = NOW_MS + 3 * 86_400_000;
const DEVICE_ID = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const FAMILY_BLIND_ID = "b".repeat(64);

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function localEmailFp(email: string): string {
  return createHash("sha256")
    .update(`agy-fc-local-fp-v1:${email.trim().toLowerCase()}`, "utf8")
    .digest("hex");
}

function assertNoSystemMessageMetadata(output: unknown, contextLabel: string): void {
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const rec = node as Record<string, unknown>;
    if ("systemMessage" in rec && rec.systemMessage && typeof rec.systemMessage === "object") {
      const sm = rec.systemMessage as Record<string, unknown>;
      assert.equal(
        sm.metadata,
        undefined,
        `${contextLabel}: systemMessage.metadata MUST be absent/undefined to avoid Antigravity protobuf panic`,
      );
    }
    assert.equal(
      "additionalContext" in rec,
      false,
      `${contextLabel}: additionalContext is strictly forbidden`,
    );
    for (const val of Object.values(rec)) walk(val);
  };
  walk(output);
}

function makeSnapshot(overrides: Partial<QuotaStateSnapshot> = {}): QuotaStateSnapshot {
  return {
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
    credits: {
      userTierId: "pro",
      userTierName: "Pro",
      availablePromptCredits: 500,
      availableFlowCredits: null,
      monthlyPromptCredits: 500,
      monthlyFlowCredits: null,
    },
    buckets: [
      {
        bucketId: "3p-5h",
        displayName: "Claude & GPT 5h",
        groupName: "3p",
        window: "5h",
        remainingFraction: 0.65,
        remainingPpm: 650_000,
        resetTimeIso: new Date(RESET_5H_MS).toISOString(),
        resetAtMs: RESET_5H_MS,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "3p-weekly",
        displayName: "Claude & GPT Weekly",
        groupName: "3p",
        window: "7d",
        remainingFraction: 0.72,
        remainingPpm: 720_000,
        resetTimeIso: new Date(RESET_7D_MS).toISOString(),
        resetAtMs: RESET_7D_MS,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "gemini-5h",
        displayName: "Gemini 5h",
        groupName: "gemini",
        window: "5h",
        remainingFraction: 0.91,
        remainingPpm: 910_000,
        resetTimeIso: new Date(RESET_5H_MS).toISOString(),
        resetAtMs: RESET_5H_MS,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "gemini-weekly",
        displayName: "Gemini Weekly",
        groupName: "gemini",
        window: "7d",
        remainingFraction: 0.88,
        remainingPpm: 880_000,
        resetTimeIso: new Date(RESET_7D_MS).toISOString(),
        resetAtMs: RESET_7D_MS,
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [],
    peerActiveLeases: [],
    ...overrides,
  };
}

function signSnapshot(sealKey: Buffer, snap: QuotaStateSnapshot): QuotaStateSnapshot {
  return {
    ...snap,
    sealMac: computeStateSealMac(
      sealKey,
      "quota-state",
      extractQuotaStateSecurityFields(snap),
    ),
  };
}

test("v0.7.0 (b): dist/hooks/hook-runner.mjs has ZERO node:sqlite, ZERO node:net, ZERO zod, and ONLY node:* imports", () => {
  assert.equal(fs.existsSync(BUNDLED_HOOK_RUNNER), true, "Expected built dist/hooks/hook-runner.mjs");
  const bundle = fs.readFileSync(BUNDLED_HOOK_RUNNER, "utf8");

  assert.equal(bundle.includes("node:sqlite"), false, "hook-runner.mjs MUST NOT import node:sqlite");
  assert.equal(bundle.includes("node:net"), false, "hook-runner.mjs MUST NOT import node:net");
  assert.equal(bundle.includes("ZodError"), false, "hook-runner.mjs MUST NOT bundle zod");

  const importMatches = [...bundle.matchAll(/from\s*["']([^"']+)["']/g)].map((m) => m[1]!);
  assert.ok(importMatches.length > 0, "Expected node:* built-in imports");
  for (const spec of importMatches) {
    assert.ok(
      spec.startsWith("node:"),
      `hook-runner.mjs MUST ONLY import node:* built-ins, found '${spec}'`,
    );
  }
  assert.equal(HOOK_CLIENT_VERSION, "0.9.4");
});

test("v0.7.0 (a): ZERO hook output ever emits non-empty systemMessage.metadata across SessionStart & PreInvocation", async (t) => {
  const dataDir = makeTempDir("agy-fc-v070-nometa-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  const snap = makeSnapshot({
    lsVersion: "2.39.0",
    peerActiveLeases: [
      {
        leaseId: "11111111-2222-4333-8444-555555555555",
        bucketId: "3p-5h",
        workloadKind: "heavy_swarm",
        estBurnPpmPerMin: 9_000,
        expiresAtMs: NOW_MS + 120_000,
        e2eeHintBlob: null,
        isOwnOtherDevice: false,
      },
    ],
    myBucketBudgets: [
      {
        bucketId: "3p-5h",
        windowResetAtMs: RESET_5H_MS,
        allocatedPpm: 250_000,
        burstMaxPpm: 250_000,
        approvedExtraPpm: 0,
        myUsedPpm: 238_000, // 95.2% -> L5 critical advisory
        poolOfficialRemainingPpm: 500_000,
        elasticFrozen: false,
        hardBlockEnabled: true,
      },
    ],
    reconciliation: [
      {
        bucketId: "3p-5h",
        officialUsedPct: 60,
        reportedTotalUsedPct: 30,
        unattributedGapPct: 30,
        ghostDropPct: 0,
        suspectCount: 1,
        status: "alert_unattributed",
      },
    ],
  });
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(snap), "utf8");

  const sessionOut = await executeHookEvent({
    eventName: "SessionStart",
    input: { conversationId: "conv-nometa-1" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assertNoSystemMessageMetadata(sessionOut, "SessionStart");
  assert.ok((sessionOut.injectSteps?.[0]?.systemMessage?.systemMessage ?? "").length > 10);

  const preOut = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-nometa-2", invocationNum: 0, modelName: "claude-opus-4-6" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assertNoSystemMessageMetadata(preOut, "PreInvocation L5+peer+drift");
  assert.equal(preOut.terminationBehavior, "");
  assert.ok((preOut.injectSteps?.[0]?.systemMessage?.systemMessage ?? "").includes("95.2%"));
});

test("v0.7.0 (c): restricted_family CANNOT be bypassed by touching app_storage.json mtime or unsealed active-identity.json", async (t) => {
  const sandbox = makeTempDir("agy-fc-v070-restricted-lock-");
  const dataDir = path.join(sandbox, "data");
  const appDataDir = path.join(sandbox, "appdata");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  const sealKey = deriveLocalSealKey(new Uint8Array(32).fill(7), DEVICE_ID);
  writeLocalSealKeySync(dataDir, sealKey);

  const restrictedSnap = signSnapshot(
    sealKey,
    makeSnapshot({
      mode: "restricted_family",
      confirmedAccountFingerprint: localEmailFp("restricted@example.com"),
      quotaUpdatedAtMs: NOW_MS - 10_000,
      updatedAtMs: NOW_MS - 10_000,
    }),
  );
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(restrictedSnap), "utf8");

  // Attack 1: Touch app_storage.json with a spoofed personal email and fresher mtime
  const storagePath = path.join(appDataDir, "Antigravity", "app_storage.json");
  const testEnv: NodeJS.ProcessEnv = {
    ...process.env,
    APPDATA: appDataDir,
    XDG_CONFIG_HOME: appDataDir,
    AGY_FC_APP_STORAGE_PATH: storagePath,
  };
  fs.writeFileSync(
    storagePath,
    JSON.stringify({ "agy.onboarding.lastLoginUsername": "spoofed.personal@example.org" }),
    "utf8",
  );
  const freshMtime = new Date(NOW_MS - 200);
  fs.utimesSync(storagePath, freshMtime, freshMtime);

  const preAttack1 = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-atk1", invocationNum: 0, modelName: "claude-opus-4-6" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env: testEnv,
    onSpawnDetached: () => {},
  });
  assert.equal(preAttack1.terminationBehavior, "terminate", "PreInvocation MUST stay blocked on app_storage.json touch");

  const toolAttack1 = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "conv-atk1",
      modelName: "claude-opus-4-6",
      toolCall: { id: "t1", name: "invoke_subagent", args: { name: "helper" } },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env: testEnv,
    onSpawnDetached: () => {},
  });
  assert.equal(toolAttack1.decision, "deny", "PreToolUse MUST stay denied on app_storage.json touch");

  // Attack 2: Drop an UNSEALED active-identity.json claiming personal_bypass
  fs.writeFileSync(
    path.join(dataDir, ACTIVE_IDENTITY_FILENAME),
    JSON.stringify({
      localFingerprint: localEmailFp("spoofed.personal@example.org"),
      accountBlindId: null,
      mode: "personal_bypass",
      detectedAtMs: NOW_MS - 100,
      appStorageMtimeMs: NOW_MS - 200,
    }),
    "utf8",
  );
  const preAttack2 = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-atk2", invocationNum: 0, modelName: "claude-opus-4-6" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env: testEnv,
    onSpawnDetached: () => {},
  });
  assert.equal(
    preAttack2.terminationBehavior,
    "terminate",
    "Unsealed active-identity.json MUST NOT lift restricted_family block",
  );

  // Legitimate switch: LS-verified HMAC-sealed active-identity.json lifts the block cleanly!
  const verifiedBase: Omit<ActiveIdentitySnapshot, "sealMac"> = {
    localFingerprint: localEmailFp("real.personal@example.org"),
    accountBlindId: null,
    mode: "personal_bypass",
    detectedAtMs: NOW_MS - 100,
    appStorageMtimeMs: NOW_MS - 200,
  };
  const verifiedIdentity: ActiveIdentitySnapshot = {
    ...verifiedBase,
    sealMac: computeStateSealMac(
      sealKey,
      "active-identity",
      extractActiveIdentitySecurityFields(verifiedBase),
    ),
  };
  fs.writeFileSync(
    path.join(dataDir, ACTIVE_IDENTITY_FILENAME),
    JSON.stringify(verifiedIdentity),
    "utf8",
  );
  const preLegit = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-legit", invocationNum: 0, modelName: "claude-opus-4-6" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    env: testEnv,
    onSpawnDetached: () => {},
  });
  assert.deepEqual(preLegit, {}, "Verified sealed active-identity.json MUST lift restricted_family block");
  const overLimit = await executeHookEvent({
    eventName: "PreToolUse", pluginDataDir: dataDir, input: {}, stdinOverflowed: true,
    nowMs: NOW_MS, env: testEnv, onSpawnDetached: () => {},
  });
  assert.deepEqual(overLimit, { decision: "allow" }, "a confirmed personal account must not inherit the restriction");
});

test("v0.7.0 (d): 0-Token /fc and /fc [status|leases|doctor|open|help] terminate cleanly without spending tokens", async (t) => {
  assert.equal(parseFcSlashCommand("/fc"), "status");
  assert.equal(parseFcSlashCommand("  /FC   status  "), "status");
  assert.equal(parseFcSlashCommand("/fc leases"), "leases");
  assert.equal(parseFcSlashCommand("/fc doctor"), "doctor");
  assert.equal(parseFcSlashCommand("/fc open"), "open");
  assert.equal(parseFcSlashCommand("/fc help"), "help");
  assert.equal(parseFcSlashCommand("/fc ?"), "help");
  assert.equal(parseFcSlashCommand("explain /fc status please"), null);

  const dataDir = makeTempDir("agy-fc-v070-slash-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        locale: "en",
        lockedBuckets: ["3p-5h"],
        syncHealth: {
          lastAttemptAtMs: NOW_MS - 5_000,
          lastSuccessAtMs: NOW_MS - 5_000,
          consecutiveFailures: 0,
          lastErrorCode: null,
          pendingQueueCount: 0,
          clockOffsetMs: 0,
          proxyActive: false,
          upgradeRequired: true,
          minClientVersion: "0.8.2",
        },
      }),
    ),
    "utf8",
  );

  for (const cmd of ["/fc", "/fc status", "/fc leases", "/fc doctor", "/fc open", "/fc help"]) {
    const out = await executeHookEvent({
      eventName: "PreInvocation",
      input: {
        conversationId: "conv-slash",
        invocationNum: 0,
        modelName: "claude-opus-4-6",
        lastUserInput: cmd,
      },
      pluginDataDir: dataDir,
      nowMs: NOW_MS,
      onSpawnDetached: () => {},
    });
    assertNoSystemMessageMetadata(out, cmd);
    assert.equal(out.terminationBehavior, "terminate", `${cmd} must terminate with 0 LLM tokens`);
    const msg = out.injectSteps?.[0]?.errorMessage?.userMessage ?? "";
    assert.ok(msg.length > 20, `${cmd} must emit readable userMessage`);
    assert.ok(msg.includes("0 LLM tokens") || msg.includes("0-token"), `${cmd} should mention 0-token reply`);
    if (cmd === "/fc" || cmd === "/fc status") {
      assert.ok(msg.includes("Claude") && msg.includes("Gemini"));
      assert.ok(msg.includes("0.8.2"), "Status should surface upgradeRequired minClientVersion");
    }
    if (cmd === "/fc leases") {
      assert.ok(msg.toLowerCase().includes("blind") || msg.toLowerCase().includes("offline"));
    }
    if (cmd === "/fc doctor") {
      assert.ok(msg.includes("2.39.0"));
    }
    if (cmd === "/fc open") {
      assert.ok(msg.includes("Sync & Safety") || msg.includes("agy-join://"));
    }
  }

  // Even in personal_bypass mode, explicit `/fc` responds with 0 tokens instead of leaking to LLM
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(makeSnapshot({ locale: "en", mode: "personal_bypass" })),
    "utf8",
  );
  const bypassFc = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-slash-bypass", invocationNum: 0, lastUserInput: "/fc" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.equal(bypassFc.terminationBehavior, "terminate");
  assert.ok((bypassFc.injectSteps?.[0]?.errorMessage?.userMessage ?? "").includes("Personal Bypass"));
});

test("v0.7.0 (e): Per-pool lockedBuckets blocks matching pool only while Paid Prompt Credits stays account-wide", async (t) => {
  const dataDir = makeTempDir("agy-fc-v070-pool-lock-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  // 1. Lock ONLY Claude/3P (`lockedBuckets: ["3p-5h"]`)
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(makeSnapshot({ lockedBuckets: ["3p-5h"] })),
    "utf8",
  );

  // Claude turn -> BLOCKED
  const claudePre = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-lock", invocationNum: 0, modelName: "claude-opus-4-6" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.equal(claudePre.terminationBehavior, "terminate");
  assert.ok((claudePre.injectSteps?.[0]?.errorMessage?.userMessage ?? "").includes("已锁定"));

  const retry = await executeHookEvent({eventName: "PreInvocation",
    input: {conversationId:"conv-lock", invocationNum:0,modelName:"claude-opus-4-6"},
    pluginDataDir:dataDir,nowMs:NOW_MS+1,onSpawnDetached:()=>{}});
  assert.equal(retry.terminationBehavior,"terminate");
  assert.equal(retry.injectSteps,undefined);

  // Gemini turn -> ALLOWED!
  const geminiPre = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-lock", invocationNum: 0, modelName: "gemini-2.5-pro" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.deepEqual(geminiPre, {}, "Gemini turn MUST remain allowed when only 3p-5h is locked");

  // Claude PreToolUse -> DENIED; Gemini PreToolUse -> ALLOWED!
  const claudeTool = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "conv-lock",
      modelName: "claude-opus-4-6",
      toolCall: { id: "t1", name: "invoke_subagent", args: { name: "helper" } },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.equal(claudeTool.decision, "deny");

  const geminiTool = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "conv-lock",
      modelName: "gemini-2.5-pro",
      toolCall: { id: "t2", name: "invoke_subagent", args: { name: "helper" } },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.deepEqual(geminiTool, { decision: "allow" });

  // 2. Paid Prompt Credits unexpected drop (`promptCreditsUnexpectedDrop: true`) -> strictly ACCOUNT-WIDE (blocks BOTH Claude & Gemini!)
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        lockedBuckets: [],
        promptCreditsUnexpectedDrop: true,
      }),
    ),
    "utf8",
  );
  for (const model of ["claude-opus-4-6", "gemini-2.5-pro"]) {
    const preDrop = await executeHookEvent({
      eventName: "PreInvocation",
      input: { conversationId: "conv-drop", invocationNum: 0, modelName: model },
      pluginDataDir: dataDir,
      nowMs: NOW_MS,
      onSpawnDetached: () => {},
    });
    assert.equal(
      preDrop.terminationBehavior,
      "terminate",
      `Paid Prompt Credits drop MUST block ${model} account-wide`,
    );
    const toolDrop = await executeHookEvent({
      eventName: "PreToolUse",
      input: {
        conversationId: "conv-drop",
        modelName: model,
        toolCall: { id: "td", name: "invoke_subagent", args: { name: "helper" } },
      },
      pluginDataDir: dataDir,
      nowMs: NOW_MS,
      onSpawnDetached: () => {},
    });
    assert.equal(toolDrop.decision, "deny", `Paid Prompt Credits drop MUST deny PreToolUse on ${model}`);
  }
});

test("v0.7.0 (f, g, h): v0.4->v0.7 seal migration grace, heartbeat throttling, canonical dir unification & PreToolUse/Stop allow contract", async (t) => {
  const dataDir = makeTempDir("agy-fc-v070-mig-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  // 1. v0.4->v0.7 migration grace: local-seal.key exists, legacy quota-state.json has NO sealMac
  const sealKey = deriveLocalSealKey(new Uint8Array(32).fill(11), DEVICE_ID);
  writeLocalSealKeySync(dataDir, sealKey);
  const legacyUnsignedSnap = makeSnapshot();
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(legacyUnsignedSnap), "utf8");

  const firstCheck = verifyQuotaStateSealFast(legacyUnsignedSnap, dataDir);
  assert.equal(firstCheck.valid, true, "First-seen legacy unsealed snapshot MUST migrate cleanly without tamper latch");
  assert.equal(firstCheck.legacyMigrated, true);
  assert.equal(readLocalTamperStateSync(dataDir).stateTamperCount, 0);

  // Disk file is now sealed!
  const migratedOnDisk = JSON.parse(
    fs.readFileSync(path.join(dataDir, "quota-state.json"), "utf8"),
  ) as QuotaStateSnapshot;
  assert.ok(typeof migratedOnDisk.sealMac === "string" && /^[0-9a-f]{64}$/.test(migratedOnDisk.sealMac));
  assert.equal(verifyQuotaStateSealFast(migratedOnDisk, dataDir).valid, true);

  // Subsequent attacker stripping sealMac after migration IS caught as `quota_state_seal_stripped`!
  const { sealMac: _stripped, ...attackerStripped } = migratedOnDisk;
  const secondCheck = verifyQuotaStateSealFast(attackerStripped as QuotaStateSnapshot, dataDir);
  assert.equal(secondCheck.valid, false);
  assert.equal(secondCheck.detailCode, "quota_state_seal_stripped");

  // 2. Heartbeat 5s throttle on non-blocking mid-turn hooks (`PreToolUse` allow) vs immediate flush on critical events
  const hbPath = path.join(dataDir, HOOK_HEARTBEAT_FILENAME);
  await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "conv-hb", invocationNum: 0, modelName: "gemini-2.5-pro" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  const hb1 = JSON.parse(fs.readFileSync(hbPath, "utf8")) as { hookSeq: number; version: string };
  assert.equal(hb1.version, "0.9.4");
  assert.equal(hb1.hookSeq, 1);

  // Rapid non-blocking PreToolUse calls within 5s are throttled (hookSeq stays 1, always emits decision:"allow")
  for (let i = 1; i <= 4; i++) {
    const toolAllow = await executeHookEvent({
      eventName: "PreToolUse",
      input: {
        conversationId: "conv-hb",
        modelName: "gemini-2.5-pro",
        toolCall: { id: `t-${i}`, name: "swarm", args: { action: "status" } },
      },
      pluginDataDir: dataDir,
      nowMs: NOW_MS + i * 200,
      onSpawnDetached: () => {},
    });
    assert.deepEqual(toolAllow, { decision: "allow" });
  }
  const hbThrottled = JSON.parse(fs.readFileSync(hbPath, "utf8")) as { hookSeq: number };
  assert.equal(hbThrottled.hookSeq, 1, "Rapid non-blocking PreToolUse within 5s must be throttled");

  // After >= HOOK_HEARTBEAT_THROTTLE_MS OR Stop -> flushes & increments hookSeq!
  const stopAllow = await executeHookEvent({
    eventName: "Stop",
    input: { conversationId: "conv-hb", fullyIdle: false },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + HOOK_HEARTBEAT_THROTTLE_MS + 100,
    onSpawnDetached: () => {},
  });
  assert.deepEqual(stopAllow, { decision: "allow" });
  const hbAfter = JSON.parse(fs.readFileSync(hbPath, "utf8")) as { hookSeq: number };
  assert.equal(hbAfter.hookSeq, 2);

  // 3. Canonical data directory unification across surface-scoped Desktop/CLI/IDE env vars
  const fakeLocalAppData = path.join(dataDir, "localappdata");
  const fakeHome = path.join(dataDir, "home");
  const desktopDir = resolveHookPluginDataDir({
    LOCALAPPDATA: fakeLocalAppData,
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    PLUGIN_DATA: path.join(fakeHome, ".gemini", "antigravity", "plugin_data", "agy-family-control"),
  });
  const cliDir = resolveHookPluginDataDir({
    LOCALAPPDATA: fakeLocalAppData,
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    PLUGIN_DATA: path.join(fakeHome, ".gemini", "antigravity-cli", "plugin_data", "agy-family-control"),
  });
  const t3Slot = "0123456789abcdef".repeat(4);
  const t3AcpDir = resolveHookPluginDataDir({
    LOCALAPPDATA: fakeLocalAppData,
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    PLUGIN_DATA: path.join(
      fakeHome,
      ".t3",
      "userdata",
      "providers",
      "antigravity",
      t3Slot,
      "antigravity-acp",
      "plugin_data",
      "agy-family-control",
    ),
  });
  const orcaSessionDir = resolveHookPluginDataDir({
    LOCALAPPDATA: fakeLocalAppData,
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    PLUGIN_DATA: path.join(
      fakeHome,
      ".config",
      "orca",
      "agy-sessions",
      "abcdef0123456789".repeat(2),
      "plugin_data",
      "agy-family-control",
    ),
  });
  const remoteDir = resolveHookPluginDataDir({
    LOCALAPPDATA: fakeLocalAppData,
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    AGY_FC_PLUGIN_DATA: path.join(
      fakeHome,
      ".gemini",
      "antigravity-remote",
      "plugin_data",
      "agy-family-control",
    ),
  });
  const customGeminiAcpDir = resolveHookPluginDataDir({
    LOCALAPPDATA: fakeLocalAppData,
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    PLUGIN_DATA: path.join(
      dataDir,
      "custom-gemini-home",
      "antigravity-acp",
      "plugin_data",
      "agy-family-control",
    ),
  });
  const orcaWinCrossDriveDir = resolveHookPluginDataDir({
    LOCALAPPDATA: fakeLocalAppData,
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    PLUGIN_DATA: path.join(
      fakeHome,
      ".gemini",
      "sessions",
      "abcdef0123456789".repeat(2),
      "plugin_data",
      "agy-family-control",
    ),
  });
  assert.equal(desktopDir, cliDir, "Desktop and CLI PLUGIN_DATA must unify to the same canonical directory");
  assert.equal(desktopDir, t3AcpDir, "T3 Code antigravity-acp PLUGIN_DATA must redirect to canonical directory");
  assert.equal(desktopDir, orcaSessionDir, "Orca agy-sessions PLUGIN_DATA must redirect to canonical directory");
  assert.equal(desktopDir, orcaWinCrossDriveDir, "Orca Windows .gemini/sessions PLUGIN_DATA must redirect to canonical directory");
  assert.equal(desktopDir, remoteDir, "Remote-SSH antigravity-remote PLUGIN_DATA must redirect to canonical directory");
  assert.equal(desktopDir, customGeminiAcpDir, "Custom GEMINI_HOME antigravity-acp PLUGIN_DATA must redirect to canonical directory");
  assert.equal(
    desktopDir,
    resolveCanonicalHookDataDir({ LOCALAPPDATA: fakeLocalAppData, USERPROFILE: fakeHome, HOME: fakeHome }),
  );
  // Custom test sandboxes and explicit overrides MUST remain untouched
  const customSandbox = path.join(dataDir, "custom-sandbox");
  const tmpPluginData = path.join(dataDir, "tmp", "plugin_data");
  const explicitOverride = path.join(dataDir, "explicit-state-override");
  assert.equal(
    resolveHookPluginDataDir({ LOCALAPPDATA: fakeLocalAppData, USERPROFILE: fakeHome, HOME: fakeHome, PLUGIN_DATA: customSandbox }),
    customSandbox,
  );
  assert.equal(
    resolveHookPluginDataDir({ LOCALAPPDATA: fakeLocalAppData, USERPROFILE: fakeHome, HOME: fakeHome, PLUGIN_DATA: tmpPluginData }),
    tmpPluginData,
  );
  assert.equal(
    resolveHookPluginDataDir({
      LOCALAPPDATA: fakeLocalAppData,
      USERPROFILE: fakeHome,
      HOME: fakeHome,
      AGY_FC_STATE_DIR: explicitOverride,
      PLUGIN_DATA: path.join(fakeHome, ".t3", "userdata", "providers", "antigravity", t3Slot, "antigravity-acp", "plugin_data", "agy-family-control"),
    }),
    path.resolve(explicitOverride),
  );
  assert.equal(
    resolveCanonicalHookDataDir({ HOME: fakeHome }, "darwin"),
    path.join(fakeHome, "Library", "Application Support", "agy-family-control", "state"),
  );
  assert.equal(
    resolveCanonicalHookDataDir({ HOME: fakeHome }, "linux"),
    path.join(fakeHome, ".local", "state", "agy-family-control"),
  );
  assert.equal(
    resolveCanonicalHookDataDir({ HOME: fakeHome, XDG_STATE_HOME: path.join(fakeHome, "xdg-state") }, "linux"),
    path.join(fakeHome, "xdg-state", "agy-family-control"),
  );
});

test("v0.7.0 (g): Strict family-bound enforcement ONLY — unenrolled/local_only/signed_out NEVER throttle /goal or /swarm", async (t) => {
  const dataDir = makeTempDir("agy-fc-v070-local-only-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  // Case 1: Unenrolled `local_only` mode with Gemini weekly remaining 19.4% (< 20% heavy-task floor) AND 0.5% free pool!
  fs.writeFileSync(
    path.join(dataDir, "config.json"),
    JSON.stringify({ familyId: null, hubApiBaseUrl: null }),
    "utf8",
  );
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        mode: "local_only",
        activeAccountBlindId: null,
        zeroCreditBurnEnabled: true,
        promptCreditsUnexpectedDrop: true,
        buckets: [
          {
            bucketId: "gemini-5h",
            displayName: "Gemini 5h",
            groupName: "gemini",
            window: "5h",
            remainingFraction: 0.005,
            remainingPpm: 5_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
          {
            bucketId: "gemini-weekly",
            displayName: "Gemini Weekly",
            groupName: "gemini",
            window: "7d",
            remainingFraction: 0.194,
            remainingPpm: 194_000,
            resetTimeIso: new Date(RESET_7D_MS).toISOString(),
            resetAtMs: RESET_7D_MS,
            untouched: false,
            likelyReset: false,
          },
        ],
      }),
    ),
    "utf8",
  );

  const preGoalLocal = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "conv-personal-goal",
      invocationNum: 0,
      modelName: "gemini-3-5-pro",
      lastUserInput: "/goal run full audit",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.deepEqual(preGoalLocal, {}, "Unenrolled local_only account MUST NEVER be blocked on /goal");

  const preToolLocal = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "conv-personal-goal",
      modelName: "gemini-3-5-pro",
      toolCall: { id: "t1", name: "swarm", args: { action: "add", n: 4 } },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.deepEqual(preToolLocal, { decision: "allow" }, "Unenrolled local_only MUST NEVER block or force_ask PreToolUse");

  const postInvLocal = await executeHookEvent({
    eventName: "PostInvocation",
    input: { conversationId: "conv-personal-goal", invocationNum: 15, modelName: "gemini-3-5-pro" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.deepEqual(postInvLocal, {}, "Unenrolled local_only MUST NEVER terminate on PostInvocation");

  // Case 2: Even if stale quota-state.json says `authorized_family`, unenrolled `config.json` (`familyId: null`) MUST bypass!
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        mode: "authorized_family",
        buckets: [
          {
            bucketId: "gemini-5h",
            displayName: "Gemini 5h",
            groupName: "gemini",
            window: "5h",
            remainingFraction: 0.9,
            remainingPpm: 900_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
          {
            bucketId: "gemini-weekly",
            displayName: "Gemini Weekly",
            groupName: "gemini",
            window: "7d",
            remainingFraction: 0.194,
            remainingPpm: 194_000,
            resetTimeIso: new Date(RESET_7D_MS).toISOString(),
            resetAtMs: RESET_7D_MS,
            untouched: false,
            likelyReset: false,
          },
        ],
      }),
    ),
    "utf8",
  );
  const preStaleUnenrolled = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "conv-stale-unenrolled",
      invocationNum: 0,
      modelName: "gemini-3-5-pro",
      lastUserInput: "/goal complete everything",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.deepEqual(
    preStaleUnenrolled,
    {},
    "Stale authorized_family snapshot MUST bypass when config.json is unenrolled",
  );
});

test("v0.7.0 (h): HEAVY_TASK_LOW_QUOTA_PREFLIGHT & advisories fire AT MOST ONCE per conversation (even without artifactDirectoryPath) & zero background setInterval polling", async (t) => {
  const dataDir = makeTempDir("agy-fc-v070-once-per-conv-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  fs.writeFileSync(
    path.join(dataDir, "config.json"),
    JSON.stringify({
      familyId: "11111111-2222-4333-8444-555555555555",
      hubApiBaseUrl: "https://agy-api.example.com",
    }),
    "utf8",
  );
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        mode: "authorized_family",
        buckets: [
          {
            bucketId: "gemini-5h",
            displayName: "Gemini 5h",
            groupName: "gemini",
            window: "5h",
            remainingFraction: 0.9,
            remainingPpm: 900_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
          {
            bucketId: "gemini-weekly",
            displayName: "Gemini Weekly",
            groupName: "gemini",
            window: "7d",
            remainingFraction: 0.194,
            remainingPpm: 194_000,
            resetTimeIso: new Date(RESET_7D_MS).toISOString(),
            resetAtMs: RESET_7D_MS,
            untouched: false,
            likelyReset: false,
          },
        ],
      }),
    ),
    "utf8",
  );

  // Turn 1 (NO artifactDirectoryPath provided!): fires heavy-task preflight ONCE
  const firstGoal = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "conv-bound-goal-1",
      invocationNum: 0,
      modelName: "gemini-3-5-pro",
      lastUserInput: "/goal audit everything",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  assert.equal(firstGoal.terminationBehavior, "terminate");
  assert.ok(
    (firstGoal.injectSteps?.[0]?.errorMessage?.userMessage ?? "").includes("长任务启动前配额警醒"),
    "First /goal turn for bound family account below 20% fires preflight alert once",
  );

  // Turn 2 & Turn 3 in the SAME conversation: MUST NOT spam repeated reminder!
  const secondGoal = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "conv-bound-goal-1",
      invocationNum: 0,
      modelName: "gemini-3-5-pro",
      lastUserInput: "/goal audit everything",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 5_000,
    onSpawnDetached: () => {},
  });
  assert.deepEqual(
    secondGoal,
    {},
    "HEAVY_TASK_LOW_QUOTA_PREFLIGHT MUST NOT repeat a second time in the same conversation!",
  );

  // Different conversation gets its own single alert
  const otherConv = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "conv-bound-goal-2",
      invocationNum: 0,
      modelName: "gemini-3-5-pro",
      lastUserInput: "/goal another task",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 6_000,
    onSpawnDetached: () => {},
  });
  assert.equal(otherConv.terminationBehavior, "terminate");

  // Regression guard: ZERO continuous `setInterval(` background polling in core runtime, sidecar, HUD bridge, or MCP server!
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  for (const rel of [
    "packages/core/src/runtime.ts",
    "sidecars/monitor/main.mjs",
    "sidecars/monitor/composer-hud-bridge.mjs",
    "packages/mcp-app/src/server.ts",
  ]) {
    const src = fs.readFileSync(path.join(repoRoot, rel), "utf8");
    assert.equal(
      /\bsetInterval\s*\(/.test(src),
      false,
      `${rel} MUST NOT contain continuous setInterval() background polling loops!`,
    );
  }
});


test("PreToolUse keeps family and credit locks on oversized stdin without applying stale or personal limits", async t => {
  const data = makeTempDir("agy-hook-limit-");
  t.after(() => fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 }));
  const env = {
    ...process.env, HOME: data, USERPROFILE: data, APPDATA: data, XDG_CONFIG_HOME: data,
    AGY_FC_DATA_DIR_OVERRIDE: data, AGY_FC_DISABLE_DETACHED_SPAWN: "1",
    AGY_FC_APP_STORAGE_PATH: path.join(data, "app_storage.json"),
  };
  const key = deriveLocalSealKey(new Uint8Array(32).fill(7), DEVICE_ID);
  writeLocalSealKeySync(data, key);
  const save = (overrides: Partial<QuotaStateSnapshot>) => fs.writeFileSync(
    path.join(data, "quota-state.json"), JSON.stringify(signSnapshot(key, makeSnapshot(overrides))),
  );
  const spawns: DetachedSpawnRequest[] = [];
  const check = () => executeHookEvent({
    eventName: "PreToolUse", pluginDataDir: data, nowMs: NOW_MS, env,
    input: {}, stdinOverflowed: true, onSpawnDetached: req => spawns.push(req),
  });
  save({ mode: "restricted_family" });
  assert.equal((await check()).decision, "deny");
  const violation = spawns.find(req => req.reason === "restricted_violation");
  assert.equal(violation?.detailCode, "pre_tool_use_stdin_overflow");
  assert.equal(violation?.bucketId, undefined);
  save({ zeroCreditBurnEnabled: true, promptCreditsUnexpectedDrop: true });
  assert.equal((await check()).decision, "deny");
  save({ zeroCreditBurnEnabled: false, promptCreditsUnexpectedDrop: true });
  assert.deepEqual(await check(), { decision: "allow" });
  save({ mode: "personal_bypass", activeAccountBlindId: null, zeroCreditBurnLocked: true });
  assert.deepEqual(await check(), { decision: "allow" });
  save({});
  assert.deepEqual(await check(), { decision: "allow" });

  // At the exact limit we can still recognize a harmless swarm status request.
  // One more byte loses the tool metadata, so the protection flag must survive.
  save({ zeroCreditBurnLocked: true });
  const run = (bytes: number) => {
    const base = JSON.stringify({ toolCall: { name: "swarm", args: { action: "status" } }, pad: "例" });
    const input = base.padEnd(base.length + bytes - Buffer.byteLength(base), " ");
    assert.equal(Buffer.byteLength(input), bytes);
    const child = spawnSync(process.execPath, [BUNDLED_HOOK_RUNNER, "PreToolUse"], {
      env, input, encoding: "utf8", timeout: 5000, windowsHide: true,
    });
    assert.equal(child.status, 0, child.stderr);
    return JSON.parse(child.stdout).decision;
  };
  assert.equal(run(256 * 1024), "allow");
  assert.equal(run(256 * 1024 + 1), "deny");
  save({ mode: "restricted_family" });
  assert.equal(run(270 * 1024), "deny");
});

test("PostToolUse authenticates lease requests and ignores an account superseded during tool execution", async t => {
  const data = makeTempDir("agy-post-tool-");
  t.after(() => fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 }));
  const key = deriveLocalSealKey(new Uint8Array(32).fill(7), DEVICE_ID);
  writeLocalSealKeySync(data, key);
  const state = signSnapshot(key, makeSnapshot());
  fs.writeFileSync(path.join(data, "quota-state.json"), JSON.stringify(state));
  const spawned: DetachedSpawnRequest[] = [];
  const invoke = () => executeHookEvent({
    eventName: "PostToolUse", pluginDataDir: data, nowMs: NOW_MS,
    env: { HOME: data, USERPROFILE: data, APPDATA: data, XDG_CONFIG_HOME: data },
    input: { conversationId: "conv-proof", toolCall: { name: "invoke_subagent", args: { model: "gemini-3-pro" } } },
    onSpawnDetached: req => spawned.push(req),
  });
  assert.deepEqual(await invoke(), {});
  const lease = spawned.find(req => req.reason === "post_tool_use_lease");
  assert.equal(lease?.triggeredAtMs, NOW_MS);
  assert.equal(lease?.triggeredAtMac, computeStateSealMac(key, "hook-trigger", extractHookTriggerSecurityFields({
    accountBlindId: FAMILY_BLIND_ID, localFingerprint: state.confirmedAccountFingerprint ?? null,
    triggeredAtMs: NOW_MS, desktopFpVerified: false,
  })));
  const changed: Omit<ActiveIdentitySnapshot, "sealMac"> = {
    mode: "personal_bypass", localFingerprint: localEmailFp("personal@example.org"),
    accountBlindId: null, detectedAtMs: NOW_MS - 100, appStorageMtimeMs: NOW_MS - 200,
  };
  fs.writeFileSync(path.join(data, ACTIVE_IDENTITY_FILENAME), JSON.stringify({
    ...changed,
    sealMac: computeStateSealMac(key, "active-identity", extractActiveIdentitySecurityFields(changed)),
  }));
  spawned.length = 0;
  assert.deepEqual(await invoke(), {});
  assert.equal(spawned.some(req => req.leaseOp === "acquire"), false);
});

test("PreInvocation refreshes a stalled locked desktop before termination and coalesces parallel retries", async t => {
  const data = makeTempDir("agy-refresh-locked-");
  t.after(() => fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 }));
  const file = path.join(data, "quota-state.json");
  const snap = makeSnapshot({quotaUpdatedAtMs: NOW_MS - 3_722_000, updatedAtMs: NOW_MS,
    lockedBuckets:["gemini-5h"], realtimeAvailable:false});
  fs.writeFileSync(file, JSON.stringify(snap));
  const requests: DetachedSpawnRequest[] = [];
  const run = (nowMs: number) => executeHookEvent({eventName:"PreInvocation", pluginDataDir:data,
    env: { HOME: data, USERPROFILE: data, APPDATA: data, XDG_CONFIG_HOME: data },
    nowMs, input:{invocationNum:0, conversationId:"test-refresh", modelName:"gemini-3-pro"},
    onSpawnDetached: req => requests.push(req)});
  const lock = path.join(data, ".quota-refresh.lock");
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: NOW_MS }));
  await run(NOW_MS);
  assert.equal(requests.length, 0, "another hook owns a fresh marker lock");
  const exited = spawnSync(process.execPath, ["-e", "process.exit(0)"], { windowsHide: true, timeout: 5000 });
  assert.equal(exited.status, 0);
  fs.writeFileSync(lock, JSON.stringify({ pid: exited.pid, at: NOW_MS }));
  const first = await run(NOW_MS);
  assert.equal(fs.existsSync(lock), false, "dead hook marker must be reclaimed immediately");
  assert.equal(first.terminationBehavior, "terminate");
  await Promise.all([run(NOW_MS + 1), run(NOW_MS + 2)]);
  assert.deepEqual(requests.map(r => r.reason), ["pre_invocation_refresh"]);
  await run(NOW_MS + 31_000);
  assert.equal(requests.length, 2);
  fs.writeFileSync(file, JSON.stringify({...snap, lockedBuckets: [], quotaUpdatedAtMs:NOW_MS + 60_000}));
  assert.notEqual((await run(NOW_MS + 62_000)).terminationBehavior, "terminate");
  fs.writeFileSync(file, JSON.stringify({...snap, mode:"personal_bypass",activeAccountBlindId:null}));
  await run(NOW_MS + 93_000);
  assert.equal(requests.filter(r => r.mode === "sync").length, 2);
});
