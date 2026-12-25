import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  defaultPassThroughOutput,
  executeHookEvent,
  type DetachedSpawnRequest,
  type SupportedHookEventName,
} from "../src/hook-runner.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOOK_RUNNER_SRC = path.resolve(__dirname, "..", "src", "hook-runner.ts");

describe("AGY_FC_INTERNAL_PROBE=1 hook recursion guard", () => {
  it("short-circuits executeHookEvent across all hook events with zero state reads, disk writes, or detached spawns", async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-hook-probe-guard-"));
    try {
      // Plant a corrupted/locked state + seal key that WOULD trigger tamper writes & detached spawns if read
      fs.writeFileSync(path.join(tmpDataDir, "local-seal.key"), "a".repeat(64), "utf8");
      fs.writeFileSync(
        path.join(tmpDataDir, "quota-state.json"),
        JSON.stringify({
          schemaVersion: 2,
          mode: "restricted_family",
          zeroCreditBurnEnabled: true,
          zeroCreditBurnLocked: true,
          sealMac: "0".repeat(64),
        }),
        "utf8",
      );

      let stateReads = 0;
      const detachedSpawns: DetachedSpawnRequest[] = [];
      const events: SupportedHookEventName[] = [
        "SessionStart",
        "PreInvocation",
        "PreToolUse",
        "PostToolUse",
        "PostInvocation",
        "Stop",
      ];

      for (const eventName of events) {
        const out = await executeHookEvent({
          eventName,
          input: {
            conversationId: "11111111-2222-4333-8444-555555555555",
            hookEventName: eventName,
            lastUserInput: "/swarm",
            fullyIdle: true,
            toolCall: { name: "swarm", args: { action: "add" } },
          },
          pluginDataDir: tmpDataDir,
          env: {
            ...process.env,
            AGY_FC_INTERNAL_PROBE: "1",
          },
          readStateFileAsync: async () => {
            stateReads += 1;
            return null;
          },
          onSpawnDetached: (req) => {
            detachedSpawns.push(req);
          },
        });
        assert.deepEqual(out, defaultPassThroughOutput(eventName));
      }

      assert.equal(stateReads, 0, "Internal probe must not read quota-state.json");
      assert.equal(detachedSpawns.length, 0, "Internal probe must not spawn detached sync workers");
      assert.equal(
        fs.existsSync(path.join(tmpDataDir, "hook-heartbeat.json")),
        false,
        "Internal probe must not write hook-heartbeat.json",
      );
      assert.equal(
        fs.existsSync(path.join(tmpDataDir, "tamper-state.json")),
        false,
        "Internal probe must not write tamper-state.json",
      );
    } finally {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  it("exits 0 immediately from CLI entry with pass-through JSON and zero disk writes when AGY_FC_INTERNAL_PROBE=1", () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-hook-cli-probe-"));
    try {
      for (const [argEvent, stdinPayload, expected] of [
        ["SessionStart", "{}", {}],
        ["PreToolUse", "{}", { decision: "allow" }],
        ["", JSON.stringify({ hookEventName: "Stop", fullyIdle: true }), { decision: "allow" }],
      ] as const) {
        const args = argEvent ? [HOOK_RUNNER_SRC, argEvent] : [HOOK_RUNNER_SRC];
        const res = spawnSync(process.execPath, args, {
          input: stdinPayload,
          encoding: "utf8",
          windowsHide: true,
          timeout: 8000,
          env: {
            ...process.env,
            AGY_FC_INTERNAL_PROBE: "1",
            AGY_FC_DATA_DIR_OVERRIDE: tmpDataDir,
          },
        });
        assert.equal(res.status, 0);
        assert.deepEqual(JSON.parse(res.stdout.trim()), expected);
      }

      assert.deepEqual(fs.readdirSync(tmpDataDir), []);
    } finally {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });
});
