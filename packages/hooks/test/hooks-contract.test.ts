/**
 * Lifecycle Hooks ProtoJSON Contract, `<150ms` Fail-Open Deadline, `lsVersion >= 2.38` Gate,
 * Per-Conversation Debounce, and Detached Background Sync Test Suite (`docs/03` §2 & §6.2 Test 4).
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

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
      availableFlowCredits: 250,
      monthlyPromptCredits: 500,
      monthlyFlowCredits: 250,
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

  // 3. Simulated 500ms hung disk read -> internal 120ms deadline trips in < 150ms!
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
      await new Promise((resolve) => setTimeout(resolve, 500));
      return JSON.stringify(buildSnapshot());
    },
  });
  const elapsedMs = performance.now() - t0;
  assert.deepEqual(hungOut, {});
  assert.ok(
    elapsedMs < 150,
    `Expected 120ms internal circuit breaker to finish in <150ms, took ${elapsedMs.toFixed(1)}ms`,
  );

  // Also verify subprocess CLI level 500ms hang preemption exits 0 cleanly without waiting 500ms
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
        AGY_FC_SIMULATE_HANG_MS: "500",
        AGY_FC_DISABLE_DETACHED_SPAWN: "1",
      },
    },
  );
  const subElapsed = performance.now() - subStart;
  assert.equal(hungCli.status, 0);
  assert.deepEqual(JSON.parse(hungCli.stdout.trim()), {});
  assert.ok(
    subElapsed < 350,
    `Expected CLI subprocess to preempt 500ms hang early (took ${subElapsed.toFixed(1)}ms)`,
  );

  // 4. Hot-path latency benchmark (<20ms per evaluation reading real disk quota-state.json)
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(buildSnapshot()), "utf8");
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
  const p99 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.99))]!;
  assert.ok(p99 < 20, `Expected hot-path PreInvocation P99 < 20ms, got ${p99.toFixed(2)}ms`);
});

test("lsVersion >= 2.38 gating: 2.35.0 never emits metadata.user_markdown or additionalContext", async (t) => {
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

  // Case A: lsVersion 2.35.0 without economy steering -> `{}` (zero metadata, zero additionalContext)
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
  assert.deepEqual(oldNoEco, {});

  // Case B: lsVersion 2.35.0 with economy steering active -> plain systemMessage WITHOUT metadata
  fs.writeFileSync(
    path.join(sandbox, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        lsVersion: "2.35.0",
        economyAutopilotEnabled: true,
        myBucketBudgets: sprintBudget,
      }),
    ),
    "utf8",
  );
  const oldWithEco = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "22222222-3333-4444-8555-666666666662",
      invocationNum: 0,
      modelName: "claude-opus-4-6",
    },
    pluginDataDir: sandbox,
    nowMs: NOW_MS,
  });
  assertStrictProtoJsonKeys(oldWithEco);
  assert.equal(oldWithEco.injectSteps?.length, 1);
  assert.equal(oldWithEco.injectSteps?.[0]?.systemMessage?.metadata, undefined);
  assert.ok((oldWithEco.injectSteps?.[0]?.systemMessage?.systemMessage ?? "").includes("Quota Guard"));

  // Case C: lsVersion 2.38.0 -> emits metadata.user_markdown (with empty systemMessage when economy off)
  fs.writeFileSync(
    path.join(sandbox, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        lsVersion: "2.38.0",
        economyAutopilotEnabled: false,
        myBucketBudgets: [
          {
            ...sprintBudget[0]!,
            myUsedPpm: 210_000, // 84% -> warn_80_advisory (no forced sprint steering)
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
  assert.equal(modernOut.injectSteps?.[0]?.systemMessage?.systemMessage, "");
  assert.ok(
    modernOut.injectSteps?.[0]?.systemMessage?.metadata?.user_markdown.includes("84.0%"),
    "Expected zero-context user_markdown banner on lsVersion >= 2.38",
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
  assert.ok(creditLockOut.injectSteps?.[0]?.errorMessage?.userMessage.includes("Zero-Credit-Burn"));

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

  // 3. Per-conversation debounce in `<artifactDirectoryPath>/scratch/.agy-fc-notified.json`
  const convId = "33333333-4444-4555-8666-777777777774";
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        economyAutopilotEnabled: false,
        myBucketBudgets: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: RESET_5H_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 210_000, // 84% -> warn_80
            poolOfficialRemainingPpm: 500_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );

  const firstWarn80 = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: convId, invocationNum: 0, modelName: "claude-opus-4-6", artifactDirectoryPath: artifactDir },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(firstWarn80.injectSteps?.length, 1);

  const notifiedFile = path.join(artifactDir, "scratch", ".agy-fc-notified.json");
  assert.equal(fs.existsSync(notifiedFile), true, "Expected scratch/.agy-fc-notified.json to be written");

  const secondWarn80 = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: convId, invocationNum: 0, modelName: "claude-opus-4-6", artifactDirectoryPath: artifactDir },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 1_000,
  });
  assert.deepEqual(secondWarn80, {}, "Same threshold band in same conversation must be debounced");

  // Escalate to 96% -> warn_95 fires ONCE
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        economyAutopilotEnabled: false,
        myBucketBudgets: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: RESET_5H_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 242_000, // 96.8% -> warn_95
            poolOfficialRemainingPpm: 500_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );
  const firstWarn95 = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: convId, invocationNum: 0, modelName: "claude-opus-4-6", artifactDirectoryPath: artifactDir },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 2_000,
  });
  assert.ok(
    firstWarn95.injectSteps?.[0]?.systemMessage?.metadata?.user_markdown.includes("96.8%"),
    "Escalating from 80% band to 95% band must fire sprint warning once",
  );

  // Drop back to healthy 20% -> clears debounce record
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

test("PreToolUse (`swarm|invoke_subagent|run_workflow`) `overwrite` auto-downgrade & `ask` fan-out confirmation", async (t) => {
  const dataDir = makeTempSandbox("agy-fc-hook-pretool-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  // 1. Economy Autopilot `overwrite` downgrade when 3p-5h <= 15% and gemini-5h is abundant (92%)
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      buildSnapshot({
        economyAutopilotEnabled: true,
        economyAutoActivateBelowPpm: 150_000,
        economyTargetModel: "gemini-2.5-pro",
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

  const overwriteOut = await executeHookEvent({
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
  assertStrictProtoJsonKeys(overwriteOut);
  assert.deepEqual(overwriteOut, {
    decision: "allow",
    overwrite: {
      model: "gemini-2.5-pro",
    },
  });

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

  const askOut = await executeHookEvent({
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
  assertStrictProtoJsonKeys(askOut);
  assert.equal(askOut.decision, "ask");
  assert.ok(askOut.reason?.includes("22%"));
  assert.ok(askOut.reason?.includes("4"));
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
  assert.ok(
    sessionOut.injectSteps?.[0]?.systemMessage?.metadata?.user_markdown.includes("3p-5h"),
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
