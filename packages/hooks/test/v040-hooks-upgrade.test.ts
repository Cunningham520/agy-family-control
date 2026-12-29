/**
 * Comprehensive v0.4.0 Hooks, Detached Sync, Native Rule, Skill & Schedule Template Test Suite.
 * Covers:
 *   - 6-event `hooks.json` registration & relative path compliance (NO `${PLUGIN_ROOT}`)
 *   - `B-14c` immediate hard-lock & restricted enforcement at ANY `invocationNum` (`0/1/5/12`)
 *   - `B-08` & `B-18` `personal_bypass` automatic recovery via zero-telemetry `identity-probe`
 *   - `B-09` real 180s lease `acquire` / `renew` / `release` loop across `PreInvocation`, `PostToolUse`, `PostInvocation`, `Stop`
 *   - `B-29` & `N-02` `PreToolUse` dual 5h+weekly gate, `schedule` gate, `force_ask`, zero `overwrite.model`
 *   - `D-07` `sidecar://` heartbeat liveness gating & `hook-heartbeat.json` recording
 *   - `B-29` / `B-32` `.agy-fc-notified.json` debounce key isolation (`${convId}:${bucketId}` & `lease:${convId}`)
 *   - `sync-detached.ts` per-mode mutex lock (60s stale reclaim), `--mode list-grants`, `--lease-op`
 *   - `rules/AGENTS.md` (<500 bytes), `SKILL.md` (unified 6-tier, zero `秘钥`), `automation-weekly-report.template.json`
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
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
  HOOK_INTERNAL_TIMEOUT_MS,
  isSidecarHeartbeatFresh,
  LEASE_RENEW_INTERVAL_MS,
  SIDECAR_HEARTBEAT_STALE_MS,
} from "../src/hook-runner.ts";
import {
  buildRuntimeLeaseAction,
  executeDetachedSyncWorker,
  identityProbeOnly,
  parseDetachedCliArgs,
  resolveSyncLockFilePath,
  SYNC_DETACHED_LOCK_STALE_MS,
} from "../src/sync-detached.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const BUNDLED_HOOK_RUNNER = path.join(REPO_ROOT, "dist", "hooks", "hook-runner.mjs");
const BUNDLED_SYNC_DETACHED = path.join(REPO_ROOT, "dist", "hooks", "sync-detached.mjs");

const NOW_MS = 1_796_800_000_000;
const RESET_5H_MS = NOW_MS + 90 * 60_000;
const RESET_7D_MS = NOW_MS + 4 * 86_400_000;
const SAMPLE_BLIND_ID = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";
const SAMPLE_FAMILY_ID = "11111111-2222-4333-8444-555555555555";
const SAMPLE_DEVICE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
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
        displayName: "Claude & GPT 5h",
        groupName: "Claude and GPT",
        window: "5h",
        remainingFraction: 0.72,
        remainingPpm: 720_000,
        resetTimeIso: new Date(RESET_5H_MS).toISOString(),
        resetAtMs: RESET_5H_MS,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "3p-weekly",
        displayName: "Claude & GPT Weekly",
        groupName: "Claude and GPT",
        window: "7d",
        remainingFraction: 0.68,
        remainingPpm: 680_000,
        resetTimeIso: new Date(RESET_7D_MS).toISOString(),
        resetAtMs: RESET_7D_MS,
        untouched: false,
        likelyReset: false,
      },
      {
        bucketId: "gemini-5h",
        displayName: "Gemini 5h",
        groupName: "Gemini",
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
        groupName: "Gemini",
        window: "7d",
        remainingFraction: 0.85,
        remainingPpm: 850_000,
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

test("v0.4.0 packaging contracts: hooks.json 6 events, relative paths, package version, rules/AGENTS.md <500B, SKILL.md & schedule template", () => {
  // 1. packages/hooks/package.json version == "0.7.0"
  const pkgJson = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "packages", "hooks", "package.json"), "utf8"),
  ) as { version: string };
  assert.equal(pkgJson.version, "0.9.1");
  assert.equal(HOOK_INTERNAL_TIMEOUT_MS, 280);

  // 2. hooks.json registers all 6 native events using relative `./dist/hooks/hook-runner.mjs` (NEVER `${PLUGIN_ROOT}`)
  const hooksRaw = fs.readFileSync(path.join(REPO_ROOT, "hooks.json"), "utf8");
  assert.equal(hooksRaw.includes("${PLUGIN_ROOT}"), false, "hooks.json MUST keep relative paths per hooks.md:131-140");
  const hooksJson = JSON.parse(hooksRaw) as {
    "agy-family-control": Record<string, unknown>;
  };
  const cfg = hooksJson["agy-family-control"];
  for (const ev of [
    "SessionStart",
    "PreInvocation",
    "PreToolUse",
    "PostToolUse",
    "PostInvocation",
    "Stop",
  ]) {
    assert.ok(cfg[ev], `Missing native hook event '${ev}' in hooks.json`);
  }
  const preToolEntries = cfg.PreToolUse as Array<{ matcher: string; hooks: Array<{ command: string }> }>;
  assert.equal(preToolEntries[0]?.matcher, "swarm|invoke_subagent|run_workflow|schedule");
  assert.equal(preToolEntries[0]?.hooks[0]?.command, "node ./dist/hooks/hook-runner.mjs PreToolUse");

  const postToolEntries = cfg.PostToolUse as Array<{ matcher: string; hooks: Array<{ command: string }> }>;
  assert.equal(postToolEntries[0]?.matcher, "swarm|invoke_subagent|run_workflow");
  assert.equal(postToolEntries[0]?.hooks[0]?.command, "node ./dist/hooks/hook-runner.mjs PostToolUse");

  // 3. rules/AGENTS.md exists and is strictly < 500 UTF-8 bytes
  const rulePath = path.join(REPO_ROOT, "rules", "AGENTS.md");
  assert.equal(fs.existsSync(rulePath), true, "rules/AGENTS.md must exist");
  const ruleBytes = fs.readFileSync(rulePath);
  assert.ok(
    ruleBytes.byteLength > 0 && ruleBytes.byteLength < 500,
    `rules/AGENTS.md must be strictly < 500 UTF-8 bytes, got ${ruleBytes.byteLength}`,
  );
  const ruleText = ruleBytes.toString("utf8");
  assert.ok(ruleText.includes("mcp_agy-family-control_fc_quota_status"));
  assert.ok(ruleText.includes("budget_preflight"));
  assert.ok(ruleText.toLowerCase().includes("auto-downgrade"));

  // 4. skills/family-control/SKILL.md unified 6-tier labels, zero `秘钥` typo, tab routing, automation ref
  const skillText = fs.readFileSync(
    path.join(REPO_ROOT, "skills", "family-control", "SKILL.md"),
    "utf8",
  );
  assert.equal(skillText.includes("秘钥"), false, "SKILL.md must replace typo '秘钥' with '密钥'");
  for (const label of ["充裕", "正常", "注意", "预警", "危急", "已锁定"]) {
    assert.ok(skillText.includes(label), `SKILL.md missing unified tier label '${label}'`);
  }
  for (const tab of ['"quota"', '"guardrails"', '"chat"', '"switch"', '"privacy"']) {
    assert.ok(skillText.includes(tab), `SKILL.md missing fc_panel tab routing for ${tab}`);
  }
  assert.ok(skillText.includes("automation-weekly-report.template.json"));
  assert.ok(skillText.includes("[Open Automations Dashboard](sidecar://dashboard)"));
  assert.ok(skillText.includes("user_config.json"));

  // 5. skills/family-control/automation-weekly-report.template.json valid builtin schedule template
  const tplPath = path.join(
    REPO_ROOT,
    "skills",
    "family-control",
    "automation-weekly-report.template.json",
  );
  assert.equal(fs.existsSync(tplPath), true);
  const tpl = JSON.parse(fs.readFileSync(tplPath, "utf8")) as {
    builtin: string;
    args: string[];
    restart_policy: string;
    display_name: string;
    agent_permissions: { access_grants: string[] };
  };
  assert.equal(tpl.builtin, "schedule");
  assert.equal(tpl.restart_policy, "always");
  assert.ok(tpl.args[0]?.startsWith("CRON_TZ="), "args[0] must start with CRON_TZ=");
  assert.equal(tpl.args[1], "--reuse-conversation");
  assert.ok(tpl.args.includes("--"));
  assert.deepEqual(tpl.agent_permissions.access_grants, [
    "mcp(agy-family-control_fc/quota_status)",
    "mcp(agy-family-control_fc/swarm_cost_summary)",
    "mcp(agy-family-control_fc/privacy_audit)",
  ]);

  // 6. Bundled artifacts exist and PostToolUse CLI pass-through exits 0 with `{}`
  assert.equal(fs.existsSync(BUNDLED_HOOK_RUNNER), true);
  assert.equal(fs.existsSync(BUNDLED_SYNC_DETACHED), true);
  const postToolCli = spawnSync(process.execPath, [BUNDLED_HOOK_RUNNER, "PostToolUse"], {
    input: "{bad-json",
    encoding: "utf8",
    shell: false,
    windowsHide: true,
    env: { ...process.env, AGY_FC_DISABLE_DETACHED_SPAWN: "1" },
  });
  assert.equal(postToolCli.status, 0);
  assert.deepEqual(JSON.parse(postToolCli.stdout.trim()), {});
});

test("B-14c: ZERO_CREDIT_BURN_HARD_LOCK (<=1% OR Prompt Credits drop) & RESTRICTED block at ANY invocationNum (0, 1, 5, 12) in BOTH PreInvocation and PostInvocation", async (t) => {
  const dataDir = makeTempDir("agy-fc-v040-b14c-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  const scenarios: Array<{ name: string; snapshot: QuotaStateSnapshot }> = [
    {
      name: "free pool <= 1% (5h)",
      snapshot: makeSnapshot({
        buckets: [
          {
            bucketId: "3p-5h",
            displayName: "Claude 5h",
            groupName: "Claude",
            window: "5h",
            remainingFraction: 0.008,
            remainingPpm: 8_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
        ],
      }),
    },
    {
      name: "free pool <= 1% (weekly even while 5h is healthy)",
      snapshot: makeSnapshot({
        buckets: [
          {
            bucketId: "3p-5h",
            displayName: "Claude 5h",
            groupName: "Claude",
            window: "5h",
            remainingFraction: 0.8,
            remainingPpm: 800_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
          {
            bucketId: "3p-weekly",
            displayName: "Claude Weekly",
            groupName: "Claude",
            window: "7d",
            remainingFraction: 0.005,
            remainingPpm: 5_000,
            resetTimeIso: new Date(RESET_7D_MS).toISOString(),
            resetAtMs: RESET_7D_MS,
            untouched: false,
            likelyReset: false,
          },
        ],
      }),
    },
    {
      name: "unexpected Prompt Credits drop",
      snapshot: makeSnapshot({
        promptCreditsUnexpectedDrop: true,
      }),
    },
    {
      name: "restricted_family 0-quota account",
      snapshot: makeSnapshot({
        mode: "restricted_family",
      }),
    },
  ];

  for (const sc of scenarios) {
    fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(sc.snapshot), "utf8");
    for (const invNum of [0, 1, 5, 12]) {
      for (const ev of ["PreInvocation", "PostInvocation"] as const) {
        const res = await executeHookEvent({
          eventName: ev,
          input: {
            conversationId: "11111111-1111-4111-8111-111111111111",
            invocationNum: invNum,
            modelName: "claude-opus-5-5",
          },
          pluginDataDir: dataDir,
          nowMs: NOW_MS,
          onSpawnDetached: () => {},
        });
        assert.equal(
          res.terminationBehavior,
          "terminate",
          `${sc.name} must terminate on ${ev} invocationNum=${invNum}`,
        );
        if (sc.snapshot.mode === "restricted_family" || (invNum === 0 && ev === "PreInvocation")) {
          assert.ok((res.injectSteps?.[0]?.errorMessage?.userMessage ?? "").length > 10, sc.name);
        } else {
          assert.equal(res.injectSteps, undefined, "retries must stop without duplicate errors");
        }
      }
    }
  }

  // Meanwhile, normal personal soft budget (100.8%) preserves mid-turn grace for invocationNum 1..9!
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        myBucketBudgets: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: RESET_5H_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 252_000, // 100.8% (<105% runaway fuse)
            poolOfficialRemainingPpm: 600_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );
  const startBlock = await executeHookEvent({
    eventName: "PreInvocation",
    input: { conversationId: "22222222-1111-4111-8111-111111111111", invocationNum: 0, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(startBlock.terminationBehavior, "terminate");

  for (const midInv of [1, 5]) {
    const midPre = await executeHookEvent({
      eventName: "PreInvocation",
      input: { conversationId: "22222222-1111-4111-8111-111111111111", invocationNum: midInv, modelName: "claude-opus-5-5" },
      pluginDataDir: dataDir,
      nowMs: NOW_MS,
    });
    assert.deepEqual(midPre, {}, `Soft personal budget keeps mid-turn grace on PreInvocation invocationNum=${midInv}`);
  }
});

test("B-09: Real 180s lease lifecycle across PreInvocation (/goal), PostToolUse (swarm/subagent/workflow), PostInvocation renew (~50s), and Stop release", async (t) => {
  const dataDir = makeTempDir("agy-fc-v040-lease-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(makeSnapshot()), "utf8");
  const convId = "33333333-4444-4555-8666-777777777777";
  const spawned: DetachedSpawnRequest[] = [];

  // 1. PostToolUse (`swarm` action:"add") -> acquires heavy_swarm lease & returns `{}`
  const postAdd = await executeHookEvent({
    eventName: "PostToolUse",
    input: {
      conversationId: convId,
      modelName: "claude-opus-5-5",
      toolCall: {
        id: "toolu_swarm_1",
        name: "swarm",
        args: { action: "add", name: "worker", n: 2 },
      },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.deepEqual(postAdd, {});
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]?.leaseOp, "acquire");
  assert.equal(spawned[0]?.workload, "heavy_swarm");
  assert.equal(spawned[0]?.bucketId, "3p-5h");
  const acquiredLeaseId = spawned[0]?.leaseId;
  assert.ok(acquiredLeaseId, "Expected generated leaseId");

  // 2. PostToolUse with tool error -> does NOT acquire lease
  spawned.length = 0;
  const postErr = await executeHookEvent({
    eventName: "PostToolUse",
    input: {
      conversationId: convId,
      error: "permission denied",
      toolCall: { id: "toolu_err", name: "invoke_subagent", args: { name: "helper" } },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 1_000,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.deepEqual(postErr, {});
  assert.equal(spawned.length, 0);

  // 3. PostToolUse (`swarm` action:"kill") -> keeps lease active until Stop (no release yet)
  const postKill = await executeHookEvent({
    eventName: "PostToolUse",
    input: {
      conversationId: convId,
      toolCall: { id: "toolu_kill", name: "swarm", args: { action: "kill", name: "worker-1" } },
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 5_000,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.deepEqual(postKill, {});
  assert.equal(spawned.length, 0);
  assert.equal(fs.existsSync(path.join(dataDir, "active-lease-state.json")), true);

  // 4. PostInvocation after >= LEASE_RENEW_INTERVAL_MS (50s) -> renews SAME leaseId
  await executeHookEvent({
    eventName: "PostInvocation",
    input: { conversationId: convId, invocationNum: 3, modelName: "claude-opus-5-5" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + LEASE_RENEW_INTERVAL_MS + 1_000,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]?.leaseOp, "renew");
  assert.equal(spawned[0]?.leaseId, acquiredLeaseId);
  assert.equal(spawned[0]?.workload, "heavy_swarm");

  // 5. Stop (`fullyIdle: true`) -> releases SAME leaseId and cleans up local lease state
  spawned.length = 0;
  const stopOut = await executeHookEvent({
    eventName: "Stop",
    input: { conversationId: convId, fullyIdle: true },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + LEASE_RENEW_INTERVAL_MS + 10_000,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.deepEqual(stopOut, { decision: "allow" });
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]?.leaseOp, "release");
  assert.equal(spawned[0]?.leaseId, acquiredLeaseId);
  assert.equal(fs.existsSync(path.join(dataDir, "active-lease-state.json")), false);

  // 6. PreInvocation with `/goal` intent -> acquires `heavy_goal` lease asynchronously
  spawned.length = 0;
  await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: "44444444-4444-4555-8666-777777777777",
      invocationNum: 0,
      modelName: "gemini-4-neon",
      lastUserInput: "/goal migrate database safely overnight",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]?.leaseOp, "acquire");
  assert.equal(spawned[0]?.workload, "heavy_goal");
  assert.equal(spawned[0]?.bucketId, "gemini-5h");
});

test("PreToolUse v0.4.0 complete gate: BOTH 5h+weekly checks, schedule gate, force_ask (L5, peer lease !isOwnOtherDevice, fanOut>=4 <50%, schedule <50%), NEVER overwrite.model", async (t) => {
  const dataDir = makeTempDir("agy-fc-v040-pretool-");
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  // 1. Weekly <=1% hard lock DENIES even when 5h is 85%
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        buckets: [
          {
            bucketId: "3p-5h",
            displayName: "Claude 5h",
            groupName: "Claude",
            window: "5h",
            remainingFraction: 0.85,
            remainingPpm: 850_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
          {
            bucketId: "3p-weekly",
            displayName: "Claude Weekly",
            groupName: "Claude",
            window: "7d",
            remainingFraction: 0.009,
            remainingPpm: 9_000,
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
  const weeklyHardDeny = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      toolCall: { id: "t1", name: "invoke_subagent", args: { name: "helper" } },
      modelName: "claude-sonnet-5-5",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(weeklyHardDeny.decision, "deny");
  assert.equal(weeklyHardDeny.overwrite, undefined);
  assert.ok((weeklyHardDeny.reason ?? "").includes("周限额"));

  // 2. Personal weekly budget 100% exhausted (effectiveRemaining === 0) DENIES even while 5h is healthy
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        myBucketBudgets: [
          {
            bucketId: "3p-weekly",
            windowResetAtMs: RESET_7D_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 250_000,
            poolOfficialRemainingPpm: 680_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );
  const weeklyBudgetDeny = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      toolCall: { id: "t2", name: "run_workflow", args: {} },
      modelName: "claude-sonnet-5-5",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(weeklyBudgetDeny.decision, "deny");
  assert.equal(weeklyBudgetDeny.overwrite, undefined);

  // 3. `schedule` tool while weekly pool < 50% (40%) -> `force_ask`! When >= 50% -> `allow`!
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        buckets: [
          {
            bucketId: "3p-5h",
            displayName: "Claude 5h",
            groupName: "Claude",
            window: "5h",
            remainingFraction: 0.78,
            remainingPpm: 780_000,
            resetTimeIso: new Date(RESET_5H_MS).toISOString(),
            resetAtMs: RESET_5H_MS,
            untouched: false,
            likelyReset: false,
          },
          {
            bucketId: "3p-weekly",
            displayName: "Claude Weekly",
            groupName: "Claude",
            window: "7d",
            remainingFraction: 0.4,
            remainingPpm: 400_000,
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
  const scheduleForceAsk = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      toolCall: {
        id: "t3",
        name: "schedule",
        args: { CronExpression: "*/5 * * * *", Prompt: "poll CI" },
      },
      modelName: "claude-sonnet-5-5",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(scheduleForceAsk.decision, "force_ask");
  assert.equal(scheduleForceAsk.overwrite, undefined);
  assert.ok((scheduleForceAsk.reason ?? "").includes("schedule"));

  // `swarm` with tasks.length === 4 at 40% weekly -> `force_ask`
  const tasksFanOutForceAsk = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      toolCall: {
        id: "t4",
        name: "swarm",
        args: { action: "add", name: "shard", tasks: ["a", "b", "c", "d"] },
      },
      modelName: "claude-sonnet-5-5",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(tasksFanOutForceAsk.decision, "force_ask");
  assert.equal(tasksFanOutForceAsk.overwrite, undefined);

  // Healthy pools (>=50%) + own other device lease (`isOwnOtherDevice: true`) -> `allow`!
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        peerActiveLeases: [
          {
            leaseId: "11111111-2222-4333-8444-555555555551",
            bucketId: "3p-5h",
            workloadKind: "heavy_swarm",
            estBurnPpmPerMin: 5_000,
            expiresAtMs: NOW_MS + 120_000,
            e2eeHintBlob: null,
            isOwnOtherDevice: true,
          },
        ],
      }),
    ),
    "utf8",
  );
  const ownDeviceAllow = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      toolCall: { id: "t5", name: "schedule", args: { DurationSeconds: 60, Prompt: "check" } },
      modelName: "claude-sonnet-5-5",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.deepEqual(ownDeviceAllow, { decision: "allow" });

  // Non-own peer active heavy lease (`isOwnOtherDevice: false`) even when pools are healthy -> `force_ask`!
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        peerActiveLeases: [
          {
            leaseId: "11111111-2222-4333-8444-555555555552",
            bucketId: "3p-5h",
            workloadKind: "heavy_goal",
            estBurnPpmPerMin: 8_000,
            expiresAtMs: NOW_MS + 120_000,
            e2eeHintBlob: null,
            isOwnOtherDevice: false,
          },
        ],
      }),
    ),
    "utf8",
  );
  const peerLeaseForceAsk = await executeHookEvent({
    eventName: "PreToolUse",
    input: {
      toolCall: { id: "t6", name: "invoke_subagent", args: { name: "helper" } },
      modelName: "claude-sonnet-5-5",
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
  });
  assert.equal(peerLeaseForceAsk.decision, "force_ask");
  assert.equal(peerLeaseForceAsk.overwrite, undefined);
});

test("D-07 sidecar:// heartbeat liveness gate, hook-heartbeat.json, and B-29/B-32 debounce key isolation", async (t) => {
  const sandbox = makeTempDir("agy-fc-v040-hb-");
  const dataDir = path.join(sandbox, "data");
  const artifactDir = path.join(sandbox, "brain", "conv-iso");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(artifactDir, { recursive: true });
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  const peerLeaseSnap = makeSnapshot({
    peerActiveLeases: [
      {
        leaseId: "22222222-2222-4333-8444-555555555555",
        bucketId: "3p-5h",
        workloadKind: "heavy_swarm",
        estBurnPpmPerMin: 7_500,
        expiresAtMs: NOW_MS + 120_000,
        e2eeHintBlob: null,
        isOwnOtherDevice: false,
      },
    ],
  });
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(peerLeaseSnap), "utf8");

  // 1. No sidecar-heartbeat.json -> omit dead sidecar:// link, mention fc_panel
  assert.equal(isSidecarHeartbeatFresh(dataDir, NOW_MS), false);
  const noHbSession = await executeHookEvent({
    eventName: "SessionStart",
    input: { conversationId: "conv-no-hb" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  const noHbMsg = noHbSession.injectSteps?.[0]?.systemMessage?.systemMessage ?? "";
  assert.equal("metadata" in (noHbSession.injectSteps?.[0]?.systemMessage ?? {}), false);
  assert.equal(noHbMsg.includes("sidecar://"), false, "Must NOT emit dead sidecar:// link when heartbeat missing");
  assert.ok(noHbMsg.includes("fc_panel"), "Must recommend fc_panel when sidecar is offline");

  // Verify hook-heartbeat.json was written cleanly!
  const hookHbPath = path.join(dataDir, "hook-heartbeat.json");
  assert.equal(fs.existsSync(hookHbPath), true, "Expected hook-heartbeat.json to be written");
  const hookHb = JSON.parse(fs.readFileSync(hookHbPath, "utf8")) as {
    version: string;
    lastTriggeredAtMs: number;
    lastEvent: string;
  };
  assert.equal(hookHb.version, "0.9.1");
  assert.equal(hookHb.lastTriggeredAtMs, NOW_MS);
  assert.equal(hookHb.lastEvent, "SessionStart");

  // 2. Dead PID + stale sidecar-heartbeat.json (>= 90s old) -> omit sidecar://
  fs.writeFileSync(
    path.join(dataDir, "sidecar-heartbeat.json"),
    JSON.stringify({ pid: 999_999_999, version: "0.7.0", heartbeatMs: NOW_MS - SIDECAR_HEARTBEAT_STALE_MS - 1_000 }),
    "utf8",
  );
  assert.equal(isSidecarHeartbeatFresh(dataDir, NOW_MS), false);
  const staleHbSession = await executeHookEvent({
    eventName: "SessionStart",
    input: { conversationId: "conv-stale-hb" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  const staleMsg = staleHbSession.injectSteps?.[0]?.systemMessage?.systemMessage ?? "";
  assert.equal("metadata" in (staleHbSession.injectSteps?.[0]?.systemMessage ?? {}), false);
  assert.equal(staleMsg.includes("sidecar://"), false);
  assert.ok(staleMsg.includes("fc_panel"));

  // 3. Fresh sidecar-heartbeat.json (< 90s old) -> emit sidecar:// pill!
  fs.writeFileSync(
    path.join(dataDir, "sidecar-heartbeat.json"),
    JSON.stringify({ pid: process.pid, version: "0.7.0", heartbeatMs: NOW_MS - 15_000 }),
    "utf8",
  );
  assert.equal(isSidecarHeartbeatFresh(dataDir, NOW_MS), true);
  const freshConv = "conv-fresh-iso";
  const freshHbSession = await executeHookEvent({
    eventName: "SessionStart",
    input: { conversationId: freshConv, artifactDirectoryPath: artifactDir },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: () => {},
  });
  const freshMsg = freshHbSession.injectSteps?.[0]?.systemMessage?.systemMessage ?? "";
  assert.equal("metadata" in (freshHbSession.injectSteps?.[0]?.systemMessage ?? {}), false);
  assert.ok(
    freshMsg.includes("[家庭配额面板](sidecar://agy-family-control/monitor/)"),
    `Expected live sidecar:// pill when heartbeat is fresh, got: ${freshMsg}`,
  );

  // 4. Debounce key isolation: SessionStart wrote `lease:${freshConv}`; PreInvocation L4 on 3p-5h writes `${freshConv}:3p-5h`;
  //    then clearing 3p-5h MUST NOT clobber `lease:${freshConv}`!
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(
      makeSnapshot({
        peerActiveLeases: peerLeaseSnap.peerActiveLeases,
        myBucketBudgets: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: RESET_5H_MS,
            allocatedPpm: 250_000,
            burstMaxPpm: 250_000,
            approvedExtraPpm: 0,
            myUsedPpm: 220_000, // 88% -> L4 Warning
            poolOfficialRemainingPpm: 500_000,
            elasticFrozen: false,
            hardBlockEnabled: true,
          },
        ],
      }),
    ),
    "utf8",
  );
  const preWarn = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: freshConv,
      invocationNum: 0,
      modelName: "claude-opus-5-5",
      artifactDirectoryPath: artifactDir,
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 1_000,
  });
  // L4 fires while peer_lease is already debounced by SessionStart!
  const preWarnMsg = preWarn.injectSteps?.[0]?.systemMessage?.systemMessage ?? "";
  assert.equal("metadata" in (preWarn.injectSteps?.[0]?.systemMessage ?? {}), false);
  assert.ok(preWarnMsg.includes("88.0%"));
  assert.equal(preWarnMsg.includes("协同租约防撞车"), false, "Already notified via SessionStart lease key");

  const notifiedPath = path.join(artifactDir, "scratch", ".agy-fc-notified.json");
  const storeAfterWarn = JSON.parse(fs.readFileSync(notifiedPath, "utf8")) as Record<string, unknown>;
  assert.ok(storeAfterWarn[`lease:${freshConv}`], "Expected isolated lease:<convId> key");
  assert.ok(storeAfterWarn[`${freshConv}:3p-5h`], "Expected isolated <convId>:3p-5h key");

  // Recover 3p-5h to healthy while peer lease remains active -> clears ONLY `<convId>:3p-5h`, preserving `lease:<convId>`!
  fs.writeFileSync(path.join(dataDir, "quota-state.json"), JSON.stringify(peerLeaseSnap), "utf8");
  const preHealthy = await executeHookEvent({
    eventName: "PreInvocation",
    input: {
      conversationId: freshConv,
      invocationNum: 0,
      modelName: "claude-opus-5-5",
      artifactDirectoryPath: artifactDir,
    },
    pluginDataDir: dataDir,
    nowMs: NOW_MS + 2_000,
  });
  assert.deepEqual(preHealthy, {});
  const storeAfterRecover = JSON.parse(fs.readFileSync(notifiedPath, "utf8")) as Record<string, unknown>;
  assert.equal(storeAfterRecover[`${freshConv}:3p-5h`], undefined);
  assert.ok(storeAfterRecover[`lease:${freshConv}`], "Clearing 3p-5h MUST NOT clobber lease:<convId>");
});

test("B-08, B-18 & sync-detached upgrades: CLI flag parsing, per-mode 60s mutex lock, personal_bypass identity-probe recovery, and --mode list-grants", async (t) => {
  const sandbox = makeTempDir("agy-fc-v040-sync-");
  const dataDir = path.join(sandbox, "data");
  const appDataDir = path.join(sandbox, "appdata");
  const homeDir = path.join(sandbox, "home");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  // 1. CLI flag parsing + default `--lease-op none`
  const defaultParsed = parseDetachedCliArgs([]);
  assert.equal(defaultParsed.kind, "worker");
  assert.equal(defaultParsed.mode, "sync");
  assert.equal(defaultParsed.leaseOp, "none");
  assert.deepEqual(buildRuntimeLeaseAction({ leaseOp: defaultParsed.leaseOp }), { op: "none" });

  const leaseParsed = parseDetachedCliArgs([
    "--lease-op",
    "acquire",
    "--workload",
    "heavy_swarm",
    "--lease-id",
    SAMPLE_FAMILY_ID,
    "--bucket-id",
    "3p-5h",
    "--conversation-id",
    "conv-1",
  ]);
  assert.equal(leaseParsed.leaseOp, "acquire");
  assert.equal(leaseParsed.workload, "heavy_swarm");
  assert.deepEqual(
    buildRuntimeLeaseAction({
      leaseOp: leaseParsed.leaseOp,
      workload: leaseParsed.workload,
      leaseId: leaseParsed.leaseId,
      bucketId: leaseParsed.bucketId,
    }),
    {
      op: "acquire",
      workloadKind: "heavy_swarm",
      leaseId: SAMPLE_FAMILY_ID,
      bucketId: "3p-5h",
    },
  );
  assert.deepEqual(
    buildRuntimeLeaseAction({ leaseOp: "acquire", workload: "standard" }),
    { op: "acquire", workloadKind: "interactive" },
  );

  // 2. Per-mode mutex lock (`sync-detached.lock`, stale after 60s)
  const syncLockPath = resolveSyncLockFilePath(dataDir, "sync", "none");
  assert.equal(path.basename(syncLockPath), "sync-detached.lock");

  // Write a fresh active lock (current PID, age 5s) -> concurrent sync skips cleanly
  fs.writeFileSync(
    syncLockPath,
    JSON.stringify({ pid: process.pid, mode: "sync", acquiredAtMs: NOW_MS - 5_000 }),
    "utf8",
  );
  let calledCore = false;
  const lockedRes = await executeDetachedSyncWorker({
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    coreRuntimeLoader: async () => ({
      runDetachedSync: async () => {
        calledCore = true;
      },
    }),
  });
  assert.equal(lockedRes.status, "skipped_locked");
  assert.equal(calledCore, false);

  // Explicit lease op coordinates on the primary `sync-detached.lock` with bounded retry:
  // when an in-flight sync holds it and releases mid-retry, the lease op waits and runs sequentially!
  let capturedLeaseAction: unknown = null;
  let releaseTimerCalled = false;
  const releaseTimer = setTimeout(() => {
    releaseTimerCalled = true;
    try { fs.unlinkSync(syncLockPath); } catch {}
  }, 80);
  const leaseRun = await executeDetachedSyncWorker({
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    leaseOp: "acquire",
    workload: "heavy_goal",
    leaseId: SAMPLE_FAMILY_ID,
    syncLockWaitMs: 500,
    coreRuntimeLoader: async () => ({
      runDetachedSync: async (opts) => {
        capturedLeaseAction = opts.leaseAction;
      },
    }),
  });
  clearTimeout(releaseTimer);
  assert.equal(releaseTimerCalled, true, "lease op must wait for active sync-detached.lock to release");
  assert.equal(leaseRun.status, "core_sync_completed");
  assert.deepEqual(capturedLeaseAction, {
    op: "acquire",
    workloadKind: "heavy_goal",
    leaseId: SAMPLE_FAMILY_ID,
  });

  // When sync-detached.lock remains held past the bounded retry window, lease op skips cleanly instead of racing!
  fs.writeFileSync(
    syncLockPath,
    JSON.stringify({ pid: process.pid, mode: "sync", acquiredAtMs: NOW_MS - 5_000 }),
    "utf8",
  );
  const timedOutLeaseRun = await executeDetachedSyncWorker({
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    leaseOp: "acquire",
    workload: "heavy_goal",
    leaseId: SAMPLE_FAMILY_ID,
    syncLockWaitMs: 80,
    coreRuntimeLoader: async () => ({
      runDetachedSync: async () => {
        assert.fail("must not run while primary sync-detached.lock is still held");
      },
    }),
  });
  assert.equal(timedOutLeaseRun.status, "skipped_locked");

  // Stale lock (> 60s old) is automatically reclaimed!
  fs.writeFileSync(
    syncLockPath,
    JSON.stringify({ pid: process.pid, mode: "sync", acquiredAtMs: NOW_MS - SYNC_DETACHED_LOCK_STALE_MS - 5_000 }),
    "utf8",
  );
  const reclaimedRes = await executeDetachedSyncWorker({
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    coreRuntimeLoader: async () => ({
      runDetachedSync: async (opts) => {
        capturedLeaseAction = opts.leaseAction;
      },
    }),
  });
  assert.equal(reclaimedRes.status, "core_sync_completed");
  assert.deepEqual(capturedLeaseAction, { op: "none" }, "Default sync MUST pass leaseAction { op: 'none' }");
  assert.equal(fs.existsSync(syncLockPath), false, "Lock file must be cleaned up after completion");

  // 3. `B-08`: SessionStart in `personal_bypass` spawns `--mode identity-probe`
  fs.writeFileSync(
    path.join(dataDir, "quota-state.json"),
    JSON.stringify(makeSnapshot({ mode: "personal_bypass", activeAccountBlindId: null })),
    "utf8",
  );
  const bypassSpawns: DetachedSpawnRequest[] = [];
  const bypassSessionOut = await executeHookEvent({
    eventName: "SessionStart",
    input: { conversationId: "conv-bypass" },
    pluginDataDir: dataDir,
    nowMs: NOW_MS,
    onSpawnDetached: (req) => bypassSpawns.push(req),
  });
  assert.deepEqual(bypassSessionOut, {});
  assert.equal(bypassSpawns.length, 1);
  assert.equal(bypassSpawns[0]?.mode, "identity-probe");
  assert.equal(bypassSpawns[0]?.leaseOp, "none");

  // 4. End-to-end `identityProbeOnly()` zero-telemetry personal bypass + recovery back to `authorized_family`!
  const derived = await deriveFamilyKeys("test-family-passkey-v040", SAMPLE_FAMILY_ID);
  const edKp = await generateDeviceEd25519KeyPair();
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
      fid === SAMPLE_FAMILY_ID
        ? {
            kMasterRaw: new Uint8Array(vaultSecrets.kMasterRaw),
            ed25519PrivateKeyPkcs8: new Uint8Array(vaultSecrets.ed25519PrivateKeyPkcs8),
            createdAtMs: vaultSecrets.createdAtMs,
          }
        : null,
    deleteFamilyVault: () => true,
  };

  const personalEmail = "private.personal@example.com";
  const familyEmail = "member.family@example.com";
  const familyBlindId = await computeAccountBlindId(derived.kBlind, familyEmail);
  let activeEmail = personalEmail;
  const hubPathsHit: string[] = [];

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
            name: "Test User",
            email: activeEmail,
            userTier: { id: "pro", name: "Pro" },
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
      hubPathsHit.push(req.url ?? "");
      if (req.url === "/api/v1/agent/identity-probe") {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { accountBlindId: string };
        // Assert ZERO telemetry keys in identity-probe payload (`B-18`)!
        assert.equal("quotaSample" in body, false);
        assert.equal("eventsBatch" in body, false);
        const matched = body.accountBlindId === familyBlindId;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            accountMatched: matched,
            accessPolicy: matched ? "authorized" : null,
            serverTimeMs: NOW_MS,
          }),
        );
        return;
      }
      if (req.url?.startsWith("/api/v1/agent/grants")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ grants: [] }));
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
  });
  const lsPort = (mockLs.address() as { port: number }).port;
  const hubPort = (mockHub.address() as { port: number }).port;

  fs.writeFileSync(
    path.join(dataDir, "config.json"),
    JSON.stringify(
      LocalConfigSchema.parse({
        schemaVersion: 2,
        deviceId: SAMPLE_DEVICE_ID,
        familyId: SAMPLE_FAMILY_ID,
        hubApiBaseUrl: `http://127.0.0.1:${hubPort}`,
      }),
      null,
      2,
    ),
    "utf8",
  );
  fs.writeFileSync(
    path.join(appDataDir, "Antigravity", "app_storage.json"),
    JSON.stringify({ "agy.onboarding.lastLoginUsername": personalEmail }),
    "utf8",
  );

  const probeEnv = {
    ...process.env,
    HOME: homeDir,
    USERPROFILE: homeDir,
    APPDATA: appDataDir,
    LOCALAPPDATA: path.join(sandbox, "localappdata"),
    ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${lsPort}`,
    ANTIGRAVITY_CSRF_TOKEN: "csrf-probe-test",
  };

  // Pass 1: Unknown personal account -> probes ONLY `/api/v1/agent/identity-probe` (0 pulse!), caches as personal_bypass
  const probePersonal1 = await identityProbeOnly({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir: path.join(sandbox, "localappdata"),
    env: probeEnv,
    vaultProvider: mockVault,
    allowLocalhostHttp: true,
    nowMs: NOW_MS,
    triggerSyncOnRecover: false,
  });
  assert.equal(probePersonal1.mode, "personal_bypass");
  assert.equal(probePersonal1.networkProbed, true);
  assert.deepEqual(hubPathsHit, ["/api/v1/agent/identity-probe"]);

  // Pass 2: Same personal account now cached -> ZERO network calls!
  hubPathsHit.length = 0;
  const probePersonal2 = await identityProbeOnly({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir: path.join(sandbox, "localappdata"),
    env: probeEnv,
    vaultProvider: mockVault,
    allowLocalhostHttp: true,
    nowMs: NOW_MS + 1_000,
    triggerSyncOnRecover: false,
  });
  assert.equal(probePersonal2.mode, "personal_bypass");
  assert.equal(probePersonal2.networkProbed, false);
  assert.equal(hubPathsHit.length, 0);

  // Pass 3: User switches back to family account -> recovers immediately from `personal_bypass` to `authorized_family`!
  activeEmail = familyEmail;
  fs.writeFileSync(
    path.join(appDataDir, "Antigravity", "app_storage.json"),
    JSON.stringify({ "agy.onboarding.lastLoginUsername": familyEmail }),
    "utf8",
  );
  const probeRecover = await identityProbeOnly({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir: path.join(sandbox, "localappdata"),
    env: probeEnv,
    vaultProvider: mockVault,
    allowLocalhostHttp: true,
    nowMs: NOW_MS + 2_000,
    triggerSyncOnRecover: false,
  });
  assert.equal(probeRecover.mode, "authorized_family");
  assert.equal(probeRecover.recovered, true);
  assert.equal(probeRecover.accountMatched, true);
  const recoveredSnap = JSON.parse(
    fs.readFileSync(path.join(dataDir, "quota-state.json"), "utf8"),
  ) as QuotaStateSnapshot;
  assert.equal(recoveredSnap.mode, "authorized_family");
  assert.equal(recoveredSnap.activeAccountBlindId, familyBlindId);

  // 5. `--mode list-grants` updates `local-grants-view.json` & `grantsUpdatedAtMs` WITHOUT touching `quotaUpdatedAtMs`!
  const originalQuotaUpdatedAt = recoveredSnap.quotaUpdatedAtMs;
  const grantsRes = await executeDetachedSyncWorker({
    pluginDataDir: dataDir,
    userHomeDir: homeDir,
    appDataDir,
    localAppDataDir: path.join(sandbox, "localappdata"),
    env: probeEnv,
    vaultProvider: mockVault,
    allowLocalhostHttp: true,
    mode: "list-grants",
    nowMs: NOW_MS + 10_000,
  });
  assert.equal(grantsRes.status, "list_grants_completed");
  assert.equal(fs.existsSync(path.join(dataDir, "local-grants-view.json")), true);
  const afterGrantsSnap = JSON.parse(
    fs.readFileSync(path.join(dataDir, "quota-state.json"), "utf8"),
  ) as QuotaStateSnapshot;
  assert.equal(
    afterGrantsSnap.quotaUpdatedAtMs,
    originalQuotaUpdatedAt,
    "--mode list-grants MUST NOT overwrite quotaUpdatedAtMs!",
  );
  assert.equal(typeof afterGrantsSnap.grantsUpdatedAtMs, "number");
});
