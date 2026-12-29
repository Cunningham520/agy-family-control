import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  computeStateSealMac,
  extractQuotaStateSecurityFields,
} from "@agy-family-control/core/src/crypto-e2ee.ts";
import {
  claimDebouncedSyncMarker,
  executeHookEvent,
  type DetachedSpawnRequest,
} from "../src/hook-runner.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function makeFamilyState(overrides: Record<string, unknown> = {}) {
  const nowMs = Date.UTC(2026, 11, 30, 4, 0, 0);
  return {
    schemaVersion: 2,
    locale: "en",
    mode: "authorized_family",
    familyId: "11111111-1111-4111-8111-111111111111",
    activeAccountBlindId: "acct-blind-1",
    confirmedAccountFingerprint: "fp-test-1",
    zeroCreditBurnEnabled: true,
    zeroCreditBurnLocked: false,
    promptCreditsUnexpectedDrop: false,
    pendingSwitch: false,
    updatedAtMs: nowMs,
    quotaUpdatedAtMs: nowMs,
    buckets: [
      {
        bucketId: "claude-5h",
        displayName: "Claude 5h",
        window: "5h",
        remainingPpm: 800_000,
        resetAtMs: nowMs + 3 * 3600_000,
      },
      {
        bucketId: "claude-weekly",
        displayName: "Claude Weekly",
        window: "7d",
        remainingPpm: 800_000,
        resetAtMs: nowMs + 5 * 86_400_000,
      },
    ],
    ...overrides,
  };
}

function writeSealedState(dir: string, rawState: Record<string, unknown>) {
  const key = Buffer.alloc(32, 0x42);
  fs.writeFileSync(path.join(dir, "local-seal.key"), key.toString("hex"), "utf8");
  const sealMac = computeStateSealMac(
    key,
    "quota-state",
    extractQuotaStateSecurityFields(rawState as never),
  );
  const sealed = { ...rawState, sealMac };
  fs.writeFileSync(path.join(dir, "quota-state.json"), JSON.stringify(sealed), "utf8");
  fs.writeFileSync(
    path.join(dir, "config.json"),
    JSON.stringify({
      schemaVersion: 2,
      deviceId: "22222222-2222-4222-8222-222222222222",
      familyId: rawState.familyId ?? "11111111-1111-4111-8111-111111111111",
      hubApiBaseUrl: "https://hub.example.test",
      knownFamilyAccountBlindIds: [rawState.activeAccountBlindId ?? "acct-blind-1"],
    }),
    "utf8",
  );
  return sealed;
}

test("hook hot-path writes avoid atomicWriteFileSync / fsyncSync / Atomics.wait", () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, "packages/hooks/src/hook-runner.ts"), "utf8");
  assert.doesNotMatch(src, /\batomicWriteFileSync\b/);
  assert.doesNotMatch(src, /\bfs\.fsyncSync\s*\(/);
  assert.doesNotMatch(src, /\bAtomics\.wait\s*\(/);
  assert.match(
    src,
    /function writeHeartbeatFastNoFsync\(targetPath:\s*string,\s*jsonPayload:\s*string,\s*mode:\s*number\s*=\s*0o600\)/,
  );
  assert.match(src, /fs\.writeSync\(1,\s*out\)/);
});

test("handlePostToolUse resolves live account switch state and attaches Q50 hook-trigger proof", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-post-tool-q50-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const nowMs = Date.UTC(2026, 11, 30, 4, 0, 0);
  writeSealedState(dir, makeFamilyState({ updatedAtMs: nowMs, quotaUpdatedAtMs: nowMs }));

  const spawned: DetachedSpawnRequest[] = [];
  const res = await executeHookEvent({
    eventName: "PostToolUse",
    pluginDataDir: dir,
    pluginRootDir: dir,
    nowMs,
    env: { ...process.env, HOME: dir, USERPROFILE: dir, APPDATA: path.join(dir, "appdata") },
    input: {
      conversationId: "33333333-3333-4333-8333-333333333333",
      toolCall: { name: "invoke_subagent", args: { model: "claude-sonnet-4-6" } },
    },
    onSpawnDetached: (req) => spawned.push(req),
  });
  assert.deepEqual(res, {});
  const leaseReq = spawned.find((r) => r.reason === "post_tool_use_lease");
  assert.ok(leaseReq, "expected post_tool_use_lease spawn");
  assert.equal(leaseReq.triggeredAtMs, nowMs);
  assert.match(leaseReq.triggeredAtMac ?? "", /^[0-9a-f]{64}$/);
});

test("claimDebouncedSyncMarker reclaims dead-PID locks immediately and honors nowMs (not Date.now())", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-coalesce-lock-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const lockPath = path.join(dir, ".quota-refresh.lock");

  // 1. Dead PID -> reclaimed immediately even though `at` equals `nowMs`
  fs.writeFileSync(lockPath, JSON.stringify({ pid: 9999999, at: 1_700_000_000_000 }));
  assert.equal(claimDebouncedSyncMarker(dir, ".quota-refresh", 30_000, 1_700_000_000_500), true);
  assert.equal(fs.existsSync(lockPath), false);

  // 2. Live PID with age > 10_000ms relative to `nowMs` -> reclaimed
  fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, at: 1_700_000_000_000 }));
  assert.equal(claimDebouncedSyncMarker(dir, ".quota-refresh", 30_000, 1_700_000_045_000), true);

  // 3. Live PID with fresh `at` (< 10_000ms relative to `nowMs`) -> NOT reclaimed
  fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, at: 1_700_000_050_000 }));
  assert.equal(claimDebouncedSyncMarker(dir, ".quota-refresh", 30_000, 1_700_000_052_000), false);
});

test("PreToolUse with >256 KiB stdin still enforces restricted_family and zeroCreditBurnLocked", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-pretool-overflow-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const nowMs = Date.UTC(2026, 11, 30, 4, 0, 0);
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, APPDATA: path.join(dir, "appdata") };

  // 1. restricted_family -> deny
  writeSealedState(dir, makeFamilyState({ mode: "restricted_family", updatedAtMs: nowMs, quotaUpdatedAtMs: nowMs }));
  const restrictedRes = await executeHookEvent({
    eventName: "PreToolUse",
    pluginDataDir: dir,
    pluginRootDir: dir,
    nowMs,
    env,
    stdinOverflowed: true,
    input: {},
    onSpawnDetached: () => {},
  });
  assert.equal(restrictedRes.decision, "deny");

  // 2. zeroCreditBurnLocked -> deny
  writeSealedState(
    dir,
    makeFamilyState({ zeroCreditBurnLocked: true, updatedAtMs: nowMs, quotaUpdatedAtMs: nowMs }),
  );
  const lockedRes = await executeHookEvent({
    eventName: "PreToolUse",
    pluginDataDir: dir,
    pluginRootDir: dir,
    nowMs,
    env,
    stdinOverflowed: true,
    input: {},
  });
  assert.equal(lockedRes.decision, "deny");

  // 3. Normal authorized_family -> allow
  writeSealedState(dir, makeFamilyState({ updatedAtMs: nowMs, quotaUpdatedAtMs: nowMs }));
  const okRes = await executeHookEvent({
    eventName: "PreToolUse",
    pluginDataDir: dir,
    pluginRootDir: dir,
    nowMs,
    env,
    stdinOverflowed: true,
    input: {},
  });
  assert.equal(okRes.decision, "allow");

  // 4. End-to-end CLI subprocess with >256 KiB stdin flushes synchronous deny JSON via fs.writeSync(1, ...)
  writeSealedState(
    dir,
    makeFamilyState({ zeroCreditBurnLocked: true, updatedAtMs: nowMs, quotaUpdatedAtMs: nowMs }),
  );
  const runnerPath = path.join(REPO_ROOT, "packages/hooks/src/hook-runner.ts");
  const bigPayload = JSON.stringify({ pad: "x".repeat(270 * 1024) });
  const child = spawnSync(
    process.execPath,
    ["--experimental-strip-types", runnerPath, "PreToolUse"],
    {
      input: bigPayload,
      encoding: "utf8",
      env: { ...env, AGY_FC_DATA_DIR_OVERRIDE: dir },
      timeout: 5000,
    },
  );
  assert.equal(child.status, 0);
  const parsed = JSON.parse((child.stdout || "").trim()) as { decision?: string };
  assert.equal(parsed.decision, "deny");
});

test("sidecars/monitor honors POSIX HOME/APPDATA hygiene, Windows Insiders pattern, and zero quota-state.json RMW", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-sidecar-hygiene-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const bridgeMod = await import(pathToFileURL(path.join(REPO_ROOT, "sidecars/monitor/composer-hud-bridge.mjs")).href);
  const mainMod = await import(pathToFileURL(path.join(REPO_ROOT, "sidecars/monitor/main.mjs")).href);

  const toPosixSlash = (p: string) => p.replace(/\\/g, "/");

  // APPDATA must be ignored on non-win32 platforms
  const linuxUserData = bridgeMod.resolveAntigravityUserDataDir(
    { APPDATA: "C:\\Fake\\Roaming", XDG_CONFIG_HOME: "/tmp/xdg-cfg" },
    "linux",
    "/home/alice",
  );
  assert.equal(toPosixSlash(linuxUserData), "/tmp/xdg-cfg/Antigravity");

  const macHome = ["", "Users", "example"].join("/");
  const macUserData = bridgeMod.resolveAntigravityUserDataDir(
    { APPDATA: "C:\\Fake\\Roaming" },
    "darwin",
    macHome,
  );
  assert.equal(toPosixSlash(macUserData), `${macHome}/Library/Application Support/Antigravity`);

  // Windows verifyDesktopWorkbench accepts Antigravity - Insiders.exe & resources\app\bin\language_server*.exe
  const bridgeSrc = fs.readFileSync(path.join(REPO_ROOT, "sidecars/monitor/composer-hud-bridge.mjs"), "utf8");
  assert.match(bridgeSrc, /Antigravity\(\?: - Insiders\)\?\\\.exe/);
  assert.match(bridgeSrc, /resources\\app\\bin/);
  assert.match(bridgeSrc, /language_server\(\?:_\[a-z0-9\._-\]\+\)\?\\\.exe/);

  // resolveCanonicalStateDir prioritizes HOME over USERPROFILE on POSIX
  const posixState = mainMod.resolveCanonicalStateDir(
    { HOME: "/home/posix-user", USERPROFILE: "/mnt/c/Users/win-user", XDG_STATE_HOME: "" },
    "linux",
  );
  assert.equal(toPosixSlash(posixState), "/home/posix-user/.local/state/agy-family-control");

  // persistSettingsPatch never modifies quota-state.json
  const statePath = path.join(dir, "quota-state.json");
  const sentinelState = JSON.stringify({
    mode: "authorized_family",
    locale: "en",
    composerHudEnabled: true,
    updatedAtMs: 123456789,
    buckets: [],
  });
  fs.writeFileSync(statePath, sentinelState, "utf8");
  fs.writeFileSync(
    path.join(dir, "config.json"),
    JSON.stringify({ schemaVersion: 2, deviceId: "22222222-2222-4222-8222-222222222222", locale: "zh-CN" }),
    "utf8",
  );
  mainMod.persistSettingsPatch(statePath, { composerHudEnabled: false, privacyBlurEnabled: true });
  assert.equal(fs.readFileSync(statePath, "utf8"), sentinelState);
  const savedCfg = JSON.parse(fs.readFileSync(path.join(dir, "config.json"), "utf8")) as Record<string, unknown>;
  assert.equal(savedCfg.composerHudEnabled, false);
  assert.equal(savedCfg.privacyBlurEnabled, true);

  // readQuotaStateSummary prefers configLocale ('zh-CN') over stale parsed.locale ('en')
  const summary = mainMod.readQuotaStateSummary({ statePath });
  assert.equal(summary.locale, "zh-CN");
  assert.equal(summary.settings.composerHudEnabled, false);
});
