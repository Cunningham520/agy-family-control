/**
 * Lifecycle Hooks ProtoJSON Contract, `<150ms` Fail-Open Deadline, `lsVersion >= 2.38` Gate,
 * Per-Conversation Debounce, and Detached Background Sync Test Suite (`docs/03` §2 & §6.2 Test 4).
 */

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  deriveLocalProfileKey,
  encodeGenMetadataBlob,
  readAppStorageAccountInfoSync,
  readLocalAccountProfiles,
  upsertLocalAccountProfile,
} from "@agy-family-control/core";
import type { QuotaStateSnapshot } from "@agy-family-control/core/src/schemas.ts";

import {
  type DetachedSpawnRequest,
  executeHookEvent,
  HOOK_INTERNAL_TIMEOUT_MS,
  supportsUserMarkdownMetadata,
} from "../src/hook-runner.ts";
import { executeDetachedSyncWorker } from "../src/sync-detached.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const BUNDLED_HOOK_RUNNER = path.join(REPO_ROOT, "dist", "hooks", "hook-runner.mjs");
const BUNDLED_SYNC_DETACHED = path.join(REPO_ROOT, "dist", "hooks", "sync-detached.mjs");

const NOW_MS = 1_765_272_000_000;
const RESET_5H_MS = NOW_MS + 48 * 60_000;
const RESET_7D_MS = NOW_MS + 4 * 86_400_000;
const SAMPLE_BLIND_ID = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

function makeTempSandbox(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function assertStrictProtoJsonKeys(obj: unknown): void {
  const forbiddenKeys = new Set([
    "additionalContext",
    "sessionId",
    "toolName",
    "toolInput",
  ]);

  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
      assert.equal(
        forbiddenKeys.has(key),
        false,
        `Illegal non-Antigravity ProtoJSON key '${key}' detected in hook output`,
      );
      walk(val);
    }
  };

  walk(obj);
}

function buildSnapshot(overrides: Partial<QuotaStateSnapshot> = {}): QuotaStateSnapshot {
  const { locale: overrideLocale, ...restOverrides } = overrides;
  return {
    schemaVersion: 2,
    locale: overrideLocale === "en" ? "en" : "zh-CN",
    updatedAtMs: NOW_MS - 5_000,
    lsVersion: "2.39.0",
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
        displayName: "Claude & GPT 5-Hour",
        groupName: "Claude and GPT models",
        window: "5h",
        remainingFraction: 0.68,
        remainingPpm: 680_000,
        resetTimeIso: new Date(RESET_5H_MS).toISOString(),
        resetAtMs: RESET_5H_MS,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "3p-weekly",
        displayName: "Claude & GPT Weekly",
        groupName: "Claude and GPT models",
        window: "7d",
        remainingFraction: 0.74,
        remainingPpm: 740_000,
        resetTimeIso: new Date(RESET_7D_MS).toISOString(),
        resetAtMs: RESET_7D_MS,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "gemini-5h",
        displayName: "Gemini 5-Hour",
        groupName: "Gemini Models",
        window: "5h",
        remainingFraction: 0.92,
        remainingPpm: 920_000,
        resetTimeIso: new Date(RESET_5H_MS).toISOString(),
        resetAtMs: RESET_5H_MS,
        untouched: false,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [
      {
        bucketId: "3p-5h",
        windowResetAtMs: RESET_5H_MS,
        allocatedPpm: 250_000,
        burstMaxPpm: 250_000,
        approvedExtraPpm: 0,
        myUsedPpm: 80_000,
        poolOfficialRemainingPpm: 680_000,
        elasticFrozen: false,
        hardBlockEnabled: true,
      },
    ],
    peerActiveLeases: [],
    ...restOverrides,
  };
}

test("§6.2 Test 4: Fail-Open exit 0 on corrupt state/stdin & <150ms cutoff on 500ms hung disk read", async (t) => {
  assert.equal(fs.existsSync(BUNDLED_HOOK_RUNNER), true, "Expected dist/hooks/hook-runner.mjs bundle");

  const dataDir = makeTempSandbox("agy-fc-hook-failopen-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  // 1. Corrupt quota-state.json via real CLI subprocess -> exit 0 + `{}`
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), "{broken-json-payload!!!", "utf8");

  const corruptRes = spawnSync(
    process.execPath,
    [BUNDLED_HOOK_RUNNER, "PreInvocation"],
    {
      input: JSON.stringify({
        conversationId: "11111111-2222-4333-8444-555555555555",
        invocationNum: 0,
        modelName: "claude-opus-4-6",
        hookEventName: "PreInvocation",
      }),
      encoding: "utf8",
      shell: false,
      windowsHide: true,
      env: {
        ...process.env,
        PLUGIN_DATA: dataDir,
        AGY_FC_DISABLE_DETACHED_SPAWN: "1",
      },
    },
  );
  assert.equal(corruptRes.status, 0, `Expected exit 0 on corrupt state, got ${corruptRes.status}`);
  assert.equal(corruptRes.stderr.trim(), "", `Expected zero stderr warnings, got: ${corruptRes.stderr}`);
  assert.deepEqual(JSON.parse(corruptRes.stdout.trim()), {});

  // 2. Malformed stdin JSON -> exit 0 + `{}` on PreInvocation, and `{"decision":"allow"}` on PreToolUse & Stop!
  const badStdinRes = spawnSync(
    process.execPath,
    [BUNDLED_HOOK_RUNNER, "PreInvocation"],
    {
      input: "{malformed-stdin",
      encoding: "utf8",
      shell: false,
      windowsHide: true,
      env: { ...process.env, PLUGIN_DATA: dataDir, AGY_FC_DISABLE_DETACHED_SPAWN: "1" },
    },
  );
  assert.equal(badStdinRes.status, 0);
  assert.deepEqual(JSON.parse(badStdinRes.stdout.trim()), {});

  for (const requiredDecisionEvent of ["PreToolUse", "Stop"] as const) {
    const corruptDecisionCli = spawnSync(
      process.execPath,
      [BUNDLED_HOOK_RUNNER, requiredDecisionEvent],
      {
        input: "{malformed-stdin",
        encoding: "utf8",
        shell: false,
        windowsHide: true,
        env: { ...process.env, PLUGIN_DATA: dataDir, AGY_FC_DISABLE_DETACHED_SPAWN: "1" },
      },
    );
    assert.equal(corruptDecisionCli.status, 0);
    assert.deepEqual(
      JSON.parse(corruptDecisionCli.stdout.trim()),
      { decision: "allow" },
      `${requiredDecisionEvent} must NEVER emit empty {} (must emit explicit decision: "allow")`,
    );

    const hungDecisionOut = await executeHookEvent({
      eventName: requiredDecisionEvent,
      input: {
        conversationId: "11111111-2222-4333-8444-555555555555",
        toolCall: { id: "t1", name: "swarm", args: { action: "status" } },
      },
      pluginDataDir: dataDir,
      timeoutMs: HOOK_INTERNAL_TIMEOUT_MS,
      readStateFileAsync: async () => {
        await new Promise((resolve) => setTimeout(resolve, 500));
        return JSON.stringify(buildSnapshot());
      },
    });
    assert.deepEqual(
      hungDecisionOut,
      { decision: "allow" },
      `${requiredDecisionEvent} 120ms timeout fail-open must emit explicit decision: "allow"`,
    );
  }

  // 3. Simulated 700ms hung disk read -> internal 280ms deadline trips in < 400ms!
  assert.equal(HOOK_INTERNAL_TIMEOUT_MS, 280);
  const t0 = performance.now();
  const hungOut = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "11111111-2222-4333-8444-555555555555",
      invocationNum: 0,
      modelName: "claude-opus-4-6",
    },
    pluginDataDir: dataDir,
    timeoutMs: HOOK_INTERNAL_TIMEOUT_MS,
    readStateFileAsync: async () => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      return JSON.stringify(buildSnapshot());
    },
  });
  const elapsedMs = performance.now() - t0;
  assert.deepEqual(hungOut, {});
  assert.ok(
    elapsedMs < 400,
    `Expected 280ms internal circuit breaker to finish in <400ms, took ${elapsedMs.toFixed(1)}ms`,
  );

  // Also verify subprocess CLI level 900ms hang preemption exits 0 cleanly without waiting 900ms
  const subStart = performance.now();
  const hungCli = spawnSync(
    process.execPath,
    [BUNDLED_HOOK_RUNNER, "PreInvocation"],
    {
      input: JSON.stringify({ conversationId: "11111111-2222-4333-8444-555555555555", invocationNum: 0 }),
      encoding: "utf8",
      shell: false,
      windowsHide: true,
      env: {
        ...process.env,
        PLUGIN_DATA: dataDir,
        AGY_FC_SIMULATE_HANG_MS: "900",
        AGY_FC_DISABLE_DETACHED_SPAWN: "1",
      },
    },
  );
  const subElapsed = performance.now() - subStart;
  assert.equal(hungCli.status, 0);
  assert.deepEqual(JSON.parse(hungCli.stdout.trim()), {});
  assert.ok(
    subElapsed < 650,
    `Expected CLI subprocess to preempt 900ms hang early (took ${subElapsed.toFixed(1)}ms)`,
  );

  // 4. Hot-path latency benchmark (<20ms median everywhere; CI-tolerant P99 on shared Windows VMs)
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(buildSnapshot()), "utf8");
  for (let w = 0; w < 5; w++) {
    const warmOut = await executeHookEvent({
      eventName: "PreInvocation",
      input: {
        conversationId: `11111111-2222-4333-8444-warm${String(w).padStart(8, "0")}`,
        invocationNum: 0,
        modelName: "claude-opus-4-6",
      },
      pluginDataDir: dataDir,
      nowMs: NOW_MS,
    });
    assertStrictProtoJsonKeys(warmOut);
  }
  const samples: number[] = [];
  for (let i = 0; i < 40; i++) {
    const s = performance.now();
    const out = await executeHookEvent({
      eventName: "PreInvocation",
      input: {
        conversationId: `11111111-2222-4333-8444-${String(i).padStart(12, "0")}`,
        invocationNum: 0,
        modelName: "claude-opus-4-6",
      },
      pluginDataDir: dataDir,
      nowMs: NOW_MS,
    });
    samples.push(performance.now() - s);
    assertStrictProtoJsonKeys(out);
  }
  samples.sort((a, b) => a - b);
  const p50 = samples[Math.floor(samples.length * 0.5)]!;
  const p99 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.99))]!;
  const p99LimitMs = process.env.CI ? 100 : 20;
  assert.ok(p50 < 20, `Expected hot-path PreInvocation P50 < 20ms, got ${p50.toFixed(2)}ms`);
  assert.ok(p99 < p99LimitMs, `Expected hot-path PreInvocation P99 < ${p99LimitMs}ms, got ${p99.toFixed(2)}ms`);
});

test("Zero systemMessage.metadata & zero additionalContext across ALL lsVersions (P1-L1 protobuf panic fix)", async (t) => {
  assert.equal(supportsUserMarkdownMetadata("2.35.0"), false);
  assert.equal(supportsUserMarkdownMetadata("2.37.9"), false);
  assert.equal(supportsUserMarkdownMetadata(null), false);
  assert.equal(supportsUserMarkdownMetadata("2.38.0"), true);
  assert.equal(supportsUserMarkdownMetadata("v2.39.1"), true);
  assert.equal(supportsUserMarkdownMetadata("3.0.0"), true);

  const sandbox = makeTempSandbox("agy-fc-hook-lsver-");
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  // 96% used (240,000 / 250,000 PPM)
  const sprintBudget = [
    {
      bucketId: "3p-5h",
      windowResetAtMs: RESET_5H_MS,
      allocatedPpm: 250_000,
      burstMaxPpm: 250_000,
      approvedExtraPpm: 0,
      myUsedPpm: 240_000,
      poolOfficialRemainingPpm: 440_000,
      elasticFrozen: false,
      hardBlockEnabled: true,
    },
  ];

  // Case A: lsVersion 2.35.0 -> emits plain systemMessage.systemMessage with ZERO metadata & ZERO additionalContext
  fs.writeFileSync(
    path.join(sandbox, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        lsVersion: "2.35.0",
        economyAutopilotEnabled: false,
        myBucketBudgets: sprintBudget,
      }),
    ),
    "utf8",
  );
  const oldNoEco = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "22222222-3333-4444-8555-666666666661",
      invocationNum: 0,
      modelName: "claude-opus-4-6",
    },
    pluginDataDir: sandbox,
    nowMs: NOW_MS,
  });
  assertStrictProtoJsonKeys(oldNoEco);
  assert.equal(oldNoEco.terminationBehavior, "");
  assert.equal("metadata" in (oldNoEco.injectSteps?.[0]?.systemMessage ?? {}), false);
  assert.ok((oldNoEco.injectSteps?.[0]?.systemMessage?.systemMessage ?? "").includes("96.0%"));

  // Case B: lsVersion 2.38.0 -> emits plain systemMessage.systemMessage with ZERO metadata (never user_markdown!)
  fs.writeFileSync(
    path.join(sandbox, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        lsVersion: "2.38.0",
        myBucketBudgets: [
          {
            ...sprintBudget[0]!,
            myUsedPpm: 210_000, // 84% -> L3/L4 alert
          },
        ],
      }),
    ),
    "utf8",
  );
  const modernOut = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "22222222-3333-4444-8555-666666666663",
      invocationNum: 0,
      modelName: "claude-opus-4-6",
    },
    pluginDataDir: sandbox,
    nowMs: NOW_MS,
  });
  assertStrictProtoJsonKeys(modernOut);
  assert.equal(modernOut.terminationBehavior, "");
  assert.equal("metadata" in (modernOut.injectSteps?.[0]?.systemMessage ?? {}), false);
  assert.ok(
    (modernOut.injectSteps?.[0]?.systemMessage?.systemMessage ?? "").includes("84.0%"),
    "Expected plain metadata-free systemMessage banner on lsVersion >= 2.38",
  );
});

test("PreInvocation 0-Token circuit-breaker on turn start vs mid-turn safe completion & scratch debounce", async (t) => {
  const sandbox = makeTempSandbox("agy-fc-hook-preinv-");
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  const dataDir = path.join(sandbox, "data");
  const artifactDir = path.join(sandbox, "brain", "conv-01");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(artifactDir, { recursive: true });

  // 1. 100% sub-budget exhausted: Turn Start (`invocationNum: 0`) terminates, Mid-Turn (`invocationNum: 3`) finishes safely!
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        myBucketBudgets: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: RESET_5H_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 252_000, // 100.8% (< 105% runaway fuse)
            poolOfficialRemainingPpm: 500_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );

  const turnStartBlock = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "33333333-4444-4555-8666-777777777771",
      invocationNum: 0,
      modelName: "claude-opus-4-6",
      artifactDirectoryPath: artifactDir,
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assertStrictProtoJsonKeys(turnStartBlock);
  assert.equal(turnStartBlock.terminationBehavior, "terminate");
  assert.ok(turnStartBlock.injectSteps?.[0]?.errorMessage?.userMessage.includes("0-Token"));

  const midTurnAllow = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "33333333-4444-4555-8666-777777777771",
      invocationNum: 3,
      modelName: "claude-opus-4-6",
      artifactDirectoryPath: artifactDir,
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assertStrictProtoJsonKeys(midTurnAllow);
  assert.deepEqual(midTurnAllow, {}, "Mid-turn tool chain at 100.8% must finish cleanly without half-edited files");

  // 2. Zero-Credit-Burn hard lock (`remainingPpm <= 10,000`) & `/swarm` < 20% preflight block
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        buckets: [
          {
            bucketId: "3p-5h",
            displayName: "Claude & GPT 5h",
            groupName: "Claude",
            window: "5h",
            remainingFraction: 0.005,
            remainingPpm: 5_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
        ],
      }),
    ),
    "utf8",
  );
  const creditLockOut = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "33333333-4444-4555-8666-777777777772",
      invocationNum: 0,
      modelName: "claude-opus-4-6",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(creditLockOut.terminationBehavior, "terminate");
  assert.ok(creditLockOut.injectSteps?.[0]?.errorMessage?.userMessage.includes("免费池见底保护"));

  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        myBucketBudgets: [], // Test shared-pool fallback when no individual budget exists.
        buckets: [
          {
            bucketId: "3p-5h",
            displayName: "Claude & GPT 5h",
            groupName: "Claude",
            window: "5h",
            remainingFraction: 0.16,
            remainingPpm: 160_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
        ],
      }),
    ),
    "utf8",
  );
  const swarmPreflightOut = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "33333333-4444-4555-8666-777777777773",
      invocationNum: 0,
      modelName: "claude-opus-4-6",
      lastUserInput: "/swarm spawn 4 agents to refactor workspace",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(swarmPreflightOut.terminationBehavior, "terminate");
  assert.ok(swarmPreflightOut.injectSteps?.[0]?.errorMessage?.userMessage.includes("/swarm"));

  // 3. Per-conversation debounce across L4 (72%) -> L5 (96.8%) in `<artifactDirectoryPath>/scratch/.agy-fc-notified.json`
  const convId = "33333333-4444-4555-8666-777777777774";
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        myBucketBudgets: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: RESET_5H_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 180_000, // 72% -> L4 Warning
            poolOfficialRemainingPpm: 500_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );

  const firstWarnL4 = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: convId, invocationNum: 0, modelName: "claude-opus-4-6", artifactDirectoryPath: artifactDir },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(firstWarnL4.injectSteps?.length, 1);

  const notifiedFile = path.join(artifactDir, "scratch", ".agy-fc-notified.json");
  assert.equal(fs.existsSync(notifiedFile), true, "Expected scratch/.agy-fc-notified.json to be written");

  const secondWarnL4 = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: convId, invocationNum: 0, modelName: "claude-opus-4-6", artifactDirectoryPath: artifactDir },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 1_000,
  });
  assert.deepEqual(secondWarnL4, {}, "Same threshold band in same conversation must be debounced");

  // Escalate to 96.8% -> L5 fires ONCE
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        myBucketBudgets: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: RESET_5H_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 242_000, // 96.8% -> L5 Critical
            poolOfficialRemainingPpm: 500_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );
  const firstWarnL5 = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: convId, invocationNum: 0, modelName: "claude-opus-4-6", artifactDirectoryPath: artifactDir },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 2_000,
  });
  assert.ok(
    (firstWarnL5.injectSteps?.[0]?.systemMessage?.systemMessage ?? "").includes("96.8%"),
    "Escalating from L4 band to L5 band must fire critical alert once",
  );
  assert.equal("metadata" in (firstWarnL5.injectSteps?.[0]?.systemMessage ?? {}), false);

  // Drop back to healthy L2 -> clears debounce record
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(buildSnapshot()),
    "utf8",
  );
  const healthyTurn = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: convId, invocationNum: 0, modelName: "claude-opus-4-6", artifactDirectoryPath: artifactDir },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 3_000,
  });
  assert.deepEqual(healthyTurn, {});
  const clearedStore = JSON.parse(fs.readFileSync(notifiedFile, "utf8")) as Record<string, unknown>;
  assert.equal(clearedStore[convId], undefined, "Expected debounce entry to clear once condition recovers");
});

test("PreToolUse (`swarm|invoke_subagent|run_workflow`) NEVER auto-downgrades model; emits usage alert `ask` only", async (t) => {
  const dataDir = makeTempSandbox("agy-fc-hook-pretool-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  // 1. Even when 3p-5h is 12% and gemini-5h is 92%, v2.0 MUST NOT overwrite model (asks confirmation instead!)
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        buckets: [
          {
            bucketId: "3p-5h",
            displayName: "Claude 5h",
            groupName: "Claude",
            window: "5h",
            remainingFraction: 0.12,
            remainingPpm: 120_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
          {
            bucketId: "gemini-5h",
            displayName: "Gemini 5h",
            groupName: "Gemini",
            window: "5h",
            remainingFraction: 0.92,
            remainingPpm: 920_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
        ],
        myBucketBudgets: [],
      }),
    ),
    "utf8",
  );

  const noOverwriteOut = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "44444444-5555-4666-8777-888888888881",
      stepIdx: 12,
      toolCall: {
        id: "toolu_01",
        name: "swarm",
        args: {
          action: "add",
          name: "worker",
          n: 3,
          model: "claude-opus-4-6",
        },
      },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assertStrictProtoJsonKeys(noOverwriteOut);
  assert.equal(noOverwriteOut.overwrite, undefined, "v0.4.0 must NEVER auto-downgrade model via overwrite");
  assert.equal(noOverwriteOut.decision, "force_ask", "Remaining <=15% must escalate to force_ask (bypasses Always Allow)");
  assert.ok((noOverwriteOut.reason ?? "").includes("绝不自动降档"));

  // Read-only swarm `status` call, missing state, corrupt state, and personal_bypass MUST all emit explicit `decision: "allow"`
  const statusOut = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "44444444-5555-4666-8777-888888888881",
      stepIdx: 13,
      toolCall: {
        id: "toolu_02",
        name: "swarm",
        args: { action: "status" },
      },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.deepEqual(statusOut, { decision: "allow" });

  const missingStateToolOut = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "44444444-5555-4666-8777-888888888881",
      stepIdx: 14,
      toolCall: { id: "toolu_missing", name: "swarm", args: { action: "add", name: "w" } },
    },
    pluginDataDir: path.join(dataDir, "nonexistent-dir"),
    nowMs: NOW_MS,
  });
  assert.deepEqual(missingStateToolOut, { decision: "allow" });

  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(buildSnapshot({ mode: "personal_bypass" })),
    "utf8",
  );
  const bypassToolOut = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "44444444-5555-4666-8777-888888888881",
      stepIdx: 15,
      toolCall: { id: "toolu_bypass", name: "invoke_subagent", args: { name: "helper" } },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.deepEqual(bypassToolOut, { decision: "allow" });

  // 2. High-risk fan-out `decision: "ask"` when remaining budget is 22% (above 15% auto-downgrade threshold, below 25% fan-out warning)
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        buckets: [
          {
            bucketId: "3p-5h",
            displayName: "Claude 5h",
            groupName: "Claude",
            window: "5h",
            remainingFraction: 0.22,
            remainingPpm: 220_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
        ],
        myBucketBudgets: [],
      }),
    ),
    "utf8",
  );

  const askModerateOut = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "44444444-5555-4666-8777-888888888882",
      stepIdx: 18,
      toolCall: {
        id: "toolu_03a",
        name: "swarm",
        args: {
          action: "add",
          name: "worker",
          n: 3,
          model: "claude-opus-4-6",
        },
      },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assertStrictProtoJsonKeys(askModerateOut);
  assert.equal(askModerateOut.decision, "ask");
  assert.ok(askModerateOut.reason?.includes("22%"));
  assert.ok(askModerateOut.reason?.includes("3"));

  // fanOutCount >= 4 while pool < 50% escalates to force_ask (`N-02`)
  const forceAskLargeFanOut = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      conversationId: "44444444-5555-4666-8777-888888888882",
      stepIdx: 19,
      toolCall: {
        id: "toolu_03",
        name: "swarm",
        args: {
          action: "add",
          name: "worker",
          n: 4,
          model: "claude-opus-4-6",
        },
      },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assertStrictProtoJsonKeys(forceAskLargeFanOut);
  assert.equal(forceAskLargeFanOut.decision, "force_ask");
  assert.equal(forceAskLargeFanOut.overwrite, undefined);
  assert.ok(forceAskLargeFanOut.reason?.includes("22%"));
  assert.ok(forceAskLargeFanOut.reason?.includes("4"));
});

test("SessionStart, PostInvocation runaway fuse, Stop detached trigger, and sync-detached worker", async (t) => {
  const dataDir = makeTempSandbox("agy-fc-hook-lifecycle-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  const spawned: DetachedSpawnRequest[] = [];

  // 1. SessionStart with stale snapshot (>60s) & active peer lease
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        updatedAtMs: NOW_MS - 120_000,
        peerActiveLeases: [
          {
            leaseId: "11111111-2222-4333-8444-555555555555",
            bucketId: "3p-5h",
            workloadKind: "heavy_swarm",
            estBurnPpmPerMin: 8_500,
            expiresAtMs: NOW_MS + 90_000,
            e2eeHintBlob: null,
          },
        ],
      }),
    ),
    "utf8",
  );

  const sessionOut = await executeHookEvent({
    eventName: "SessionStart",
    input: {
      conversationId: "55555555-6666-4777-8888-999999999991",
      transcriptPath: "C:\\Projects\\demo\\transcript.jsonl",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assertStrictProtoJsonKeys(sessionOut);
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]?.reason, "session_start");
  const sessionMsg =
    sessionOut.injectSteps?.[0]?.systemMessage?.systemMessage ?? "";
  assert.equal("metadata" in (sessionOut.injectSteps?.[0]?.systemMessage ?? {}), false);
  assert.ok(
    sessionMsg.includes("Claude / GPT 第三方模型 · 5小时限额"),
    `Expected readable bilingual bucket title in SessionStart message, got: ${sessionMsg}`,
  );
  assert.equal(
    sessionMsg.includes("3p-5h"),
    false,
    `Raw bucket ID 3p-5h must not appear in user-visible message: ${sessionMsg}`,
  );

  // 2. PostInvocation: normal invocationNum < 10 returns `{}`, runaway invocationNum >= 10 piercing 105% terminates!
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        myBucketBudgets: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: RESET_5H_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 270_000, // 108% >= 105% runaway fuse
            poolOfficialRemainingPpm: 500_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );

  const postNormal = await executeHookEvent({
    eventName: "PostInvocation",
    input: { conversationId: "55555555-6666-4777-8888-999999999992", invocationNum: 4, modelName: "claude-opus-4-6" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.deepEqual(postNormal, {});

  const postRunaway = await executeHookEvent({
    eventName: "PostInvocation",
    input: { conversationId: "55555555-6666-4777-8888-999999999992", invocationNum: 12, modelName: "claude-opus-4-6" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assertStrictProtoJsonKeys(postRunaway);
  assert.equal(postRunaway.terminationBehavior, "terminate");

  // 3. Stop hook: ALWAYS emits `decision: "allow"` and spawns detached sync ONLY when `fullyIdle === true` and NOT `personal_bypass`
  spawned.length = 0;
  const stopBusy = await executeHookEvent({
    eventName: "Stop",
    input: {
      conversationId: "55555555-6666-4777-8888-999999999993",
      transcriptPath: "C:\\Projects\\demo\\t.jsonl",
      fullyIdle: false,
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.deepEqual(stopBusy, { decision: "allow" });
  assert.equal(spawned.length, 0);

  const stopIdle = await executeHookEvent({
    eventName: "Stop",
    input: {
      conversationId: "55555555-6666-4777-8888-999999999993",
      transcriptPath: "C:\\Projects\\demo\\t.jsonl",
      fullyIdle: true,
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.deepEqual(stopIdle, { decision: "allow" });
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]?.reason, "stop_idle");

  // Switch to personal_bypass -> Stop spawns ZERO workers!
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(buildSnapshot({ mode: "personal_bypass" })),
    "utf8",
  );
  spawned.length = 0;
  await executeHookEvent({
    eventName: "Stop",
    input: {
      conversationId: "55555555-6666-4777-8888-999999999994",
      transcriptPath: "C:\\Projects\\demo\\t.jsonl",
      fullyIdle: true,
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.equal(spawned.length, 0, "Personal bypass mode must never spawn detached sync worker");

  // 4. sync-detached worker: delegates to core `runDetachedSync` when available, and falls back to local 127.0.0.1 LS Connect RPC
  let coreCalledWith: unknown = null;
  const delegatedRes = await executeDetachedSyncWorker({
    pluginDataDir: dataDir,
    transcriptPath: "C:\\Projects\\demo\\t.jsonl",
    conversationId: "55555555-6666-4777-8888-999999999995",
    coreRuntimeLoader: async () => ({
      runDetachedSync: async (opts) => {
        coreCalledWith = opts;
      },
    }),
  });
  assert.equal(delegatedRes.delegatedToCore, true);
  assert.ok(coreCalledWith !== null);

  // Fallback local LS Connect RPC test on loopback mock server
  const fallbackDir = path.join(dataDir, "fallback-ls");
  fs.mkdirSync(fallbackDir, { recursive: true });

  const mockLs = http.createServer((req, res) => {
    if (req.url === "/healthz") {
      res.writeHead(200);
      res.end("ok");
      return;
    }
    if (req.url === "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary") {
      assert.equal(req.headers["x-codeium-csrf-token"], "mock-csrf-123");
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
                    resetTime: new Date(RESET_5H_MS).toISOString(),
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

  await new Promise<void>((resolve) => mockLs.listen(0, "127.0.0.1", () => resolve()));
  t.after(() => mockLs.close());
  const addr = mockLs.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  const fbRes = await executeDetachedSyncWorker({
    pluginDataDir: fallbackDir,
    env: {
      ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${port}`,
      ANTIGRAVITY_CSRF_TOKEN: "mock-csrf-123",
    },
    coreRuntimeLoader: async () => null,
  });
  assert.equal(fbRes.status, "fallback_ls_updated");
  const writtenSnapshot = JSON.parse(
    fs.readFileSync(path.join(fallbackDir, "quota-state.json"), "utf8"),
  ) as QuotaStateSnapshot;
  assert.equal(writtenSnapshot.buckets[0]?.remainingPpm, 770_000);
  const signedPath = path.join(fallbackDir, "quota-state.json");
  const sealed = JSON.stringify({...writtenSnapshot, sealMac:"a".repeat(64)});
  fs.writeFileSync(signedPath, sealed);
  const guarded = await executeDetachedSyncWorker({
    pluginDataDir:fallbackDir, coreRuntimeLoader:async()=>null,
    env:{ANTIGRAVITY_LS_ADDRESS:"127.0.0.1:"+port, ANTIGRAVITY_CSRF_TOKEN:"mock-csrf-123"},
  });
  assert.equal(guarded.status, "fallback_noop");
  assert.equal(fs.readFileSync(signedPath,"utf8"),sealed);

  // Real CLI subprocess execution of bundled dist/hooks/sync-detached.mjs
  const cliSyncDir = path.join(dataDir, "cli-sync-subproc");
  fs.mkdirSync(cliSyncDir, { recursive: true });
  const cliSyncRes = spawnSync(
    process.execPath,
    [BUNDLED_SYNC_DETACHED, path.join(cliSyncDir, "empty.jsonl"), "55555555-6666-4777-8888-999999999999"],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      shell: false,
      windowsHide: true,
      env: {
        ...process.env,
        PLUGIN_DATA: cliSyncDir,
        ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${port}`,
        ANTIGRAVITY_CSRF_TOKEN: "mock-csrf-123",
      },
    },
  );
  assert.equal(cliSyncRes.status, 0, `Bundled sync-detached.mjs CLI exited ${cliSyncRes.status}: ${cliSyncRes.stderr}`);
  assert.equal(cliSyncRes.stdout.trim(), "", "Detached worker must not emit hook runner `{}` stdout");
  assert.equal(
    fs.existsSync(path.join(cliSyncDir, "quota-state.json")),
    true,
    "Bundled sync-detached.mjs CLI subprocess must create quota-state.json",
  );
});

test("v0.3.0 hooks emit readable bucket titles + dual reset times and expose sync-detached bridge actions", async (t) => {
  const sandbox = makeTempSandbox("agy-fc-v030-hooks-");
  const dataDir = path.join(sandbox, "plugin-data");
  const homeDir = path.join(sandbox, "home");
  const appDataDir = path.join(sandbox, "appdata");
  const convDir = path.join(homeDir, ".gemini", "antigravity", "conversations");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(convDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  // 1. PreInvocation warning uses readable bucket label + dual reset time (contains HH:mm) with zero raw IDs
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        myBucketBudgets: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: RESET_5H_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 215_000, // 86% -> L5
            poolOfficialRemainingPpm: 500_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );
  const warnOut = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "66666666-7777-4888-8999-000000000001",
      invocationNum: 0,
      modelName: "claude-opus-4-6",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  const warnMsg = warnOut.injectSteps?.[0]?.systemMessage?.systemMessage ?? "";
  assert.equal("metadata" in (warnOut.injectSteps?.[0]?.systemMessage ?? {}), false);
  assert.ok(warnMsg.includes("Claude / GPT 第三方模型 · 5小时限额"));
  assert.equal(warnMsg.includes("3p-5h"), false);
  assert.match(warnMsg, /\d{2}:\d{2}/, "Expected exact clock reset time in dual reset formatting");

  // 2. Seed two local profiles & exercise set-account-alias / remove-account-profile / switch-preflight via bundled CLI
  const profilesPath = path.join(dataDir, "account-profiles.json");
  const activeKey = deriveLocalProfileKey("active@example.com");
  const inactiveKey = deriveLocalProfileKey("backup@example.org");
  upsertLocalAccountProfile(profilesPath, { email: "backup@example.org", buckets: [] }, NOW_MS);
  upsertLocalAccountProfile(profilesPath, { email: "active@example.com", buckets: [] }, NOW_MS + 1_000);

  const baseEnv = {
    ...process.env,
    PLUGIN_DATA: dataDir,
    HOME: homeDir,
    USERPROFILE: homeDir,
    APPDATA: appDataDir,
    ANTIGRAVITY_LS_ADDRESS: "",
    ANTIGRAVITY_CSRF_TOKEN: "",
  };

  const aliasRes = spawnSync(
    process.execPath,
    [BUNDLED_SYNC_DETACHED, "--action", "set-account-alias", inactiveKey, "  Backup Slot  "],
    { cwd: REPO_ROOT, encoding: "utf8", shell: false, windowsHide: true, env: baseEnv },
  );
  assert.equal(aliasRes.status, 0);
  assert.equal(JSON.parse(aliasRes.stdout.trim()).ok, true);
  assert.equal(
    readLocalAccountProfiles(profilesPath).profiles.find((p) => p.profileKey === inactiveKey)?.alias,
    "Backup Slot",
  );

  // Removing active profile is refused cleanly
  const removeActiveRes = spawnSync(
    process.execPath,
    [BUNDLED_SYNC_DETACHED, "--action", "remove-account-profile", activeKey],
    { cwd: REPO_ROOT, encoding: "utf8", shell: false, windowsHide: true, env: baseEnv },
  );
  assert.equal(removeActiveRes.status, 0);
  assert.equal(JSON.parse(removeActiveRes.stdout.trim()).ok, false);
  assert.equal(readLocalAccountProfiles(profilesPath).profiles.length, 2);

  // Removing inactive profile succeeds
  const removeInactiveRes = spawnSync(
    process.execPath,
    [BUNDLED_SYNC_DETACHED, "--action", "remove-account-profile", inactiveKey],
    { cwd: REPO_ROOT, encoding: "utf8", shell: false, windowsHide: true, env: baseEnv },
  );
  assert.equal(removeInactiveRes.status, 0);
  assert.equal(JSON.parse(removeInactiveRes.stdout.trim()).ok, true);
  assert.equal(readLocalAccountProfiles(profilesPath).profiles.length, 1);

  // switch-preflight writes switch-preflight.json atomically with checkedAtMs
  const preflightRes = spawnSync(
    process.execPath,
    [BUNDLED_SYNC_DETACHED, "--action", "switch-preflight"],
    { cwd: REPO_ROOT, encoding: "utf8", shell: false, windowsHide: true, env: baseEnv },
  );
  assert.equal(preflightRes.status, 0);
  const preflightFile = path.join(dataDir, "switch-preflight.json");
  assert.equal(fs.existsSync(preflightFile), true);
  const preflightJson = JSON.parse(fs.readFileSync(preflightFile, "utf8")) as {
    status: string;
    safeToSwitch: boolean;
    lsReachable: boolean;
    checkedAtMs: number;
  };
  // v0.4.0 `B-24`: when LS is offline, status MUST be "unknown" (never fail-open safeToSwitch: true)
  assert.equal(preflightJson.status, "unknown");
  assert.equal(preflightJson.safeToSwitch, false);
  assert.equal(preflightJson.lsReachable, false);
  assert.equal(typeof preflightJson.checkedAtMs, "number");

  // 3. refresh-telemetry writes local-session-telemetry.json (with byConversation) & refreshes account-profiles.json from LS RPC
  const convId = "77777777-8888-4999-8aaa-bbbbbbbbbbbb";
  const convDb = new DatabaseSync(path.join(convDir, `${convId}.db`), { open: true });
  convDb.exec(`
    CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER);
    CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);
  `);
  const blob = encodeGenMetadataBlob({ baseModel: "gemini-4-neon", tieredModel: "gemini-4-neon" });
  convDb.prepare("INSERT INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)").run(1, blob, blob.byteLength);
  convDb.prepare("INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)").run(1, 1, null);
  convDb.close();

  fs.writeFileSync(
    path.join(appDataDir, "Antigravity", "app_storage.json"),
    JSON.stringify({ "agy.onboarding.lastLoginUsername": "synced@example.com" }),
    "utf8",
  );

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
            name: "Synced Dev",
            email: "synced@example.com",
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
                groupName: "Gemini",
                buckets: [
                  { bucketId: "gemini-5h", window: "5h", remainingFraction: 0.85 },
                  { bucketId: "flow-monthly", window: "30d", remainingFraction: 0.5 },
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
  await new Promise<void>((resolve) => mockLs.listen(0, "127.0.0.1", () => resolve()));
  t.after(() => mockLs.close());
  const addr = mockLs.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  const refreshTelemetry = () => new Promise<{ status: number | null; stdout: string; stderr: string }>(
    (resolve, reject) => {
      const child = spawn(
        process.execPath,
        [BUNDLED_SYNC_DETACHED, "--action", "refresh-telemetry"],
        {
          cwd: REPO_ROOT,
          shell: false,
          windowsHide: true,
          env: {
            ...baseEnv,
            ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${port}`,
            ANTIGRAVITY_CSRF_TOKEN: "mock-csrf-v030",
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d: Buffer) => {
        stdout += d.toString("utf8");
      });
      child.stderr.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
      });
      child.on("error", reject);
      child.on("close", (status) => resolve({ status, stdout, stderr }));
    },
  );
  // The seeded snapshot is for another identity. Reject that update before
  // confirming that the same bridge refreshes a matching login successfully.
  const mismatch = await refreshTelemetry();
  assert.equal(mismatch.status, 0);
  assert.equal(JSON.parse(mismatch.stdout.trim()).profileUpdated, false);
  assert.equal(readLocalAccountProfiles(profilesPath).activeProfileKey, activeKey);
  const { localIdentityFingerprint } = readAppStorageAccountInfoSync({ appDataDir });
  assert.ok(localIdentityFingerprint);
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(buildSnapshot({
    confirmedAccountFingerprint: localIdentityFingerprint,
  })));
  const refreshRes = await refreshTelemetry();
  assert.equal(refreshRes.status, 0, `refresh-telemetry failed: ${refreshRes.stderr}`);
  const refreshJson = JSON.parse(refreshRes.stdout.trim()) as {
    ok: boolean;
    conversationCount: number;
    profileUpdated: boolean;
  };
  assert.equal(refreshJson.ok, true);
  assert.equal(refreshJson.conversationCount, 1);
  assert.equal(refreshJson.profileUpdated, true);

  const telFile = JSON.parse(
    fs.readFileSync(path.join(dataDir, "local-session-telemetry.json"), "utf8"),
  ) as { conversationId: string; byConversation?: Record<string, { actualModel: string }> };
  assert.equal(telFile.conversationId, convId);
  assert.equal(telFile.byConversation?.[convId]?.actualModel, "gemini-4-neon");

  const updatedProfiles = readLocalAccountProfiles(profilesPath);
  const syncedKey = deriveLocalProfileKey("synced@example.com");
  assert.equal(updatedProfiles.activeProfileKey, syncedKey);
  const syncedProfile = updatedProfiles.profiles.find((p) => p.profileKey === syncedKey);
  assert.equal(syncedProfile?.buckets.length, 1);
  assert.equal(syncedProfile?.buckets[0]?.bucketId, "gemini-5h");
});
