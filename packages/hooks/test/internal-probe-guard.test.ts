import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CLI_PROBE_LOCK_FILENAME,
  CLI_PROBE_TOKEN_ENV,
  hashLocalIdentityFingerprintSync,
} from "@agy-family-control/core/app-storage-fast";
import {
  computeStateSealMac,
  extractQuotaStateSecurityFields,
} from "@agy-family-control/core/src/crypto-e2ee.ts";
import {
  executeHookEvent,
  type DetachedSpawnRequest,
} from "../src/hook-runner.ts";
import {
  identityProbeOnly,
  resolveSyncLockFilePath,
} from "../src/sync-detached.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOOK_RUNNER_SRC = path.resolve(__dirname, "..", "src", "hook-runner.ts");

function writeEnrolledConfig(dir: string): void {
  fs.writeFileSync(
    path.join(dir, "config.json"),
    JSON.stringify({
      schemaVersion: 2,
      deviceId: "11111111-2222-4333-8444-555555555551",
      familyId: "11111111-2222-4333-8444-555555555552",
      hubApiBaseUrl: "https://hub.example.test",
    }),
    "utf8",
  );
}

describe("Hardened CLI probe recursion guard & multi-ACP concurrency dedup", () => {
  it("REJECTS static AGY_FC_INTERNAL_PROBE=1 and forged AGY_FC_CLI_PROBE_TOKEN in enrolled family mode across all guardrails", async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-hook-sec-guard-"));
    try {
      const nowMs = Date.now();
      writeEnrolledConfig(tmpDataDir);

      // 1) Tampered seal + restricted_family + zeroCreditBurnLocked must STILL block & report tamper
      const sealKeyHex = "a".repeat(64);
      fs.writeFileSync(path.join(tmpDataDir, "local-seal.key"), sealKeyHex, "utf8");
      fs.writeFileSync(
        path.join(tmpDataDir, "quota-state.json"),
        JSON.stringify({
          schemaVersion: 2,
          locale: "en",
          updatedAtMs: nowMs,
          quotaUpdatedAtMs: nowMs,
          lsVersion: "2.43.1",
          mode: "restricted_family",
          activeAccountBlindId: "b".repeat(64),
          confirmedAccountFingerprint: "c".repeat(64),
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
          sealMac: "0".repeat(64), // Deliberately invalid MAC!
        }),
        "utf8",
      );

      // Plant even a syntactically valid active .cli-probe.lock to prove enrolled mode NEVER honors it
      const validToken = randomBytes(16).toString("hex");
      fs.writeFileSync(
        path.join(tmpDataDir, CLI_PROBE_LOCK_FILENAME),
        JSON.stringify({
          token: validToken,
          pid: process.pid,
          expiresAtMs: nowMs + 15_000,
        }),
        "utf8",
      );

      const hostileEnv: NodeJS.ProcessEnv = {
        ...process.env,
        AGY_FC_INTERNAL_PROBE: "1",
        [CLI_PROBE_TOKEN_ENV]: validToken,
        AGY_FC_APP_STORAGE_PATH: path.join(tmpDataDir, "missing-app-storage.json"),
      };

      const spawnsPre: DetachedSpawnRequest[] = [];
      const preOut = await executeHookEvent({
        eventName: "PreInvocation",
        input: {
          conversationId: "11111111-2222-4333-8444-555555555511",
          invocationNum: 0,
          modelName: "claude-opus-4-6",
          lastUserInput: "hello",
        },
        pluginDataDir: tmpDataDir,
        nowMs,
        env: hostileEnv,
        onSpawnDetached: (req) => spawnsPre.push(req),
      });
      assert.equal(preOut.terminationBehavior, "terminate");
      assert.ok(
        spawnsPre.some((s) => s.reason === "state_tamper_violation"),
        "Tampered sealMac must still trigger state_tamper_violation even with AGY_FC_INTERNAL_PROBE=1",
      );
      assert.ok(
        spawnsPre.some((s) => s.reason === "restricted_violation"),
        "restricted_family must still trigger restricted_violation even with AGY_FC_INTERNAL_PROBE=1",
      );
      assert.equal(
        fs.existsSync(path.join(tmpDataDir, "tamper-state.json")),
        true,
        "Tamper state must still be recorded",
      );

      const spawnsTool: DetachedSpawnRequest[] = [];
      const toolOut = await executeHookEvent({
        eventName: "PreToolUse",
        input: {
          conversationId: "11111111-2222-4333-8444-555555555511",
          modelName: "claude-opus-4-6",
          toolCall: { name: "swarm", args: { action: "add" } },
        },
        pluginDataDir: tmpDataDir,
        nowMs,
        env: hostileEnv,
        onSpawnDetached: (req) => spawnsTool.push(req),
      });
      assert.equal(toolOut.decision, "deny");

      // CLI entry point must ALSO enforce guardrails when AGY_FC_INTERNAL_PROBE=1 is set in env!
      const cliRes = spawnSync(process.execPath, [HOOK_RUNNER_SRC, "PreInvocation"], {
        input: JSON.stringify({
          conversationId: "11111111-2222-4333-8444-555555555512",
          invocationNum: 0,
          modelName: "claude-opus-4-6",
          lastUserInput: "run task",
        }),
        encoding: "utf8",
        windowsHide: true,
        timeout: 8000,
        env: {
          ...hostileEnv,
          AGY_FC_DATA_DIR_OVERRIDE: tmpDataDir,
          AGY_FC_DISABLE_DETACHED_SPAWN: "1",
        },
      });
      assert.equal(cliRes.status, 0);
      const parsedCli = JSON.parse(cliRes.stdout.trim()) as { terminationBehavior?: string };
      assert.equal(parsedCli.terminationBehavior, "terminate");
    } finally {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  it("suppresses recursive SessionStart sync ONLY in unenrolled local_only mode when ephemeral .cli-probe.lock matches live PID and TTL", async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-hook-local-probe-"));
    try {
      const nowMs = Date.now();
      const token = randomBytes(16).toString("hex");
      const lockPath = path.join(tmpDataDir, CLI_PROBE_LOCK_FILENAME);

      // 1) Valid ephemeral lock + matching env token in unenrolled mode -> suppresses SessionStart spawn
      fs.writeFileSync(
        lockPath,
        JSON.stringify({ token, pid: process.pid, expiresAtMs: nowMs + 15_000 }),
        { encoding: "utf8", mode: 0o600 },
      );
      const suppressedSpawns: DetachedSpawnRequest[] = [];
      await executeHookEvent({
        eventName: "SessionStart",
        input: { conversationId: "11111111-2222-4333-8444-555555555521" },
        pluginDataDir: tmpDataDir,
        nowMs,
        env: { ...process.env, [CLI_PROBE_TOKEN_ENV]: token },
        onSpawnDetached: (req) => suppressedSpawns.push(req),
      });
      assert.equal(suppressedSpawns.length, 0);

      // 2) Forged/mismatched token -> does NOT suppress SessionStart spawn
      const wrongSpawns: DetachedSpawnRequest[] = [];
      await executeHookEvent({
        eventName: "SessionStart",
        input: { conversationId: "11111111-2222-4333-8444-555555555522" },
        pluginDataDir: tmpDataDir,
        nowMs,
        env: { ...process.env, [CLI_PROBE_TOKEN_ENV]: "f".repeat(32) },
        onSpawnDetached: (req) => wrongSpawns.push(req),
      });
      assert.equal(wrongSpawns.length, 1);
      assert.equal(wrongSpawns[0]?.reason, "session_start");

      // 3) Expired lock (or far-future forged TTL > 20s) -> does NOT suppress
      fs.rmSync(path.join(tmpDataDir, ".quota-refresh"), { force: true });
      fs.writeFileSync(
        lockPath,
        JSON.stringify({ token, pid: process.pid, expiresAtMs: nowMs + 60_000 }),
        "utf8",
      );
      const farFutureSpawns: DetachedSpawnRequest[] = [];
      await executeHookEvent({
        eventName: "SessionStart",
        input: { conversationId: "11111111-2222-4333-8444-555555555523" },
        pluginDataDir: tmpDataDir,
        nowMs,
        env: { ...process.env, [CLI_PROBE_TOKEN_ENV]: token },
        onSpawnDetached: (req) => farFutureSpawns.push(req),
      });
      assert.equal(farFutureSpawns.length, 1);
    } finally {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  it("coalesces concurrent SessionStart & lease-less Stop hook storms across multiple ACP sessions, and preserves active CLI sessions on stale Desktop mtime", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-hook-acp-dedup-"));
    try {
      const nowMs = Date.now();
      writeEnrolledConfig(tmpDir);
      const sealKey = Buffer.from("d".repeat(64), "hex");
      fs.writeFileSync(path.join(tmpDir, "local-seal.key"), sealKey.toString("hex"), "utf8");

      const cliEmail = "cli.family@example.test";
      const staleDesktopEmail = "stale.desktop@example.test";
      const cliFp = hashLocalIdentityFingerprintSync(cliEmail)!;

      // Plant live cli-server.json + stale closed-Desktop app_storage.json
      const cliDaemonDir = path.join(tmpDir, ".gemini", "antigravity-cli", "daemon");
      fs.mkdirSync(cliDaemonDir, { recursive: true });
      const cliServerPath = path.join(cliDaemonDir, "cli-server.json");
      fs.writeFileSync(
        cliServerPath,
        JSON.stringify({ pid: process.pid, port: 49123, csrfToken: "tok" }),
        { encoding: "utf8", mode: 0o600 },
      );
      const staleAppStoragePath = path.join(tmpDir, "Antigravity", "app_storage.json");
      fs.mkdirSync(path.dirname(staleAppStoragePath), { recursive: true });
      fs.writeFileSync(
        staleAppStoragePath,
        JSON.stringify({ "agy.onboarding.lastLoginUsername": staleDesktopEmail }),
        "utf8",
      );

      const baseState = {
        schemaVersion: 2 as const,
        locale: "en" as const,
        updatedAtMs: nowMs - 120_000,
        quotaUpdatedAtMs: nowMs - 120_000,
        lsVersion: "1.6.4",
        mode: "authorized_family" as const,
        activeSurface: "cli" as const,
        activeAccountBlindId: "e".repeat(64),
        confirmedAccountFingerprint: cliFp,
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

      const testEnv: NodeJS.ProcessEnv = {
        ...process.env,
        USERPROFILE: tmpDir,
        HOME: tmpDir,
        AGY_FC_APP_STORAGE_PATH: staleAppStoragePath,
      };

      // 1) 3 simultaneous ACP SessionStart events coalesce into 1 detached sync spawn
      const sessionSpawns: DetachedSpawnRequest[] = [];
      for (let i = 0; i < 3; i++) {
        await executeHookEvent({
          eventName: "SessionStart",
          input: { conversationId: `11111111-2222-4333-8444-55555555553${i}` },
          pluginDataDir: tmpDir,
          nowMs,
          env: testEnv,
          onSpawnDetached: (req) => sessionSpawns.push(req),
        });
      }
      assert.equal(sessionSpawns.length, 1);
      assert.equal(sessionSpawns[0]?.reason, "session_start");

      // 2) 3 simultaneous ACP Stop (fullyIdle) events with NO active lease emit leaseOp:"none" and coalesce into 1 spawn
      const stopSpawns: DetachedSpawnRequest[] = [];
      for (let i = 0; i < 3; i++) {
        await executeHookEvent({
          eventName: "Stop",
          input: {
            conversationId: `11111111-2222-4333-8444-55555555554${i}`,
            fullyIdle: true,
          },
          pluginDataDir: tmpDir,
          nowMs: nowMs + 100,
          env: testEnv,
          onSpawnDetached: (req) => stopSpawns.push(req),
        });
      }
      const stopIdleSpawns = stopSpawns.filter((s) => s.reason === "stop_idle");
      assert.equal(stopIdleSpawns.length, 1, "Lease-less Stop events must coalesce within 3s");
      assert.equal(stopIdleSpawns[0]?.leaseOp, "none", "Lease-less Stop must not route to lease lock");

      // 3) Active CLI session must NOT falsely downgrade to personal_bypass when stale Desktop app_storage.json has newer mtime
      const preSpawns: DetachedSpawnRequest[] = [];
      const preOut = await executeHookEvent({
        eventName: "PreInvocation",
        input: {
          conversationId: "11111111-2222-4333-8444-555555555550",
          invocationNum: 0,
          modelName: "claude-opus-4-6",
          lastUserInput: "hello",
        },
        pluginDataDir: tmpDir,
        nowMs: nowMs + 500,
        env: testEnv,
        onSpawnDetached: (req) => preSpawns.push(req),
      });
      assert.equal(
        preOut.terminationBehavior,
        "terminate",
        "Active CLI session hard lock must NOT be bypassed by stale closed-Desktop app_storage.json",
      );
      assert.ok(
        preSpawns.some((s) => s.mode === "identity-probe"),
        "Advancing cli-server.json / app_storage.json mtime should still queue background identity-probe",
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("coordinates identityProbeOnly recovery sync with sync-detached.lock so concurrent full syncs do not race", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-probe-lock-coord-"));
    try {
      // Plant an active sync-detached.lock owned by a live PID
      const syncLockPath = resolveSyncLockFilePath(tmpDir, "sync", "none");
      fs.writeFileSync(
        syncLockPath,
        JSON.stringify({ pid: process.pid, mode: "sync", acquiredAtMs: Date.now(), token: "active-sync" }),
        "utf8",
      );
      // Even if identityProbeOnly runs while sync-detached.lock is held, it must not throw or remove the foreign lock
      const res = await identityProbeOnly({
        pluginDataDir: tmpDir,
        userHomeDir: tmpDir,
        appDataDir: tmpDir,
        localAppDataDir: tmpDir,
        env: {},
      });
      assert.equal(typeof res.mode, "string");
      assert.equal(
        fs.existsSync(syncLockPath),
        true,
        "identityProbeOnly must never clobber an active sync-detached.lock held by another worker",
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
