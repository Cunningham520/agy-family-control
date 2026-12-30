import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { APP_VERSION } from "../src/types.ts";
import { PluginUpdater, safeToSwitch } from "../src/updater.ts";

test("idle detection accepts empty ProtoJSON, blocks failed RPC, live locks and unknown states", async () => {
  const probe = (body: unknown, locks: string[] = []) => safeToSwitch({
    discover: async () => ({baseUrl: "http://127.0.0.1:41234", csrfToken: "test", pid: 1234, lsVersion: null, source: "daemon_hub" as const}),
    inspect: async () => ({
      lsReachable: true, activeTopConversationIds: [], activeChildConversationIds: [],
      activePresenceLockFiles: locks, rootByConversationId: new Map(),
    }),
    rpc: async () => { if (body instanceof Error) throw body; return body as never; },
  });
  assert.equal(await probe({}), true);
  assert.equal(await probe({}, ["active.lock"]), false);
  for (const bad of [null, {error:"failed"}, {conversations:null}, new Error("HTTP 404"), new Error("HTTP 500")]) {
    assert.equal(await probe(bad), false);
  }
  for (const state of ["IDLE", "ERROR", "CANCELED", "RUNNING", "CANCELLING", "UNSPECIFIED", "NEW_UNKNOWN"]) {
    const body = {conversations:[{state:{runState:"RUN_STATE_"+state}}]};
    assert.equal(await probe(body), ["IDLE", "ERROR", "CANCELED"].includes(state));
  }
});

test("PluginUpdater.claim recovers 0-byte, corrupt JSON, and stale-mtime lock files and supports symlinked $HOME", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fc-lock-sym-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 4 }));

  const realHome = path.join(tmp, "real-home");
  const pluginDir = path.join(realHome, ".gemini", "config", "plugins", "agy-family-control");
  const stateDir = path.join(tmp, "state");
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, "plugin.json"), JSON.stringify({ name: "agy-family-control", version: APP_VERSION }));

  // Symlinked $HOME ancestor (plugin dir itself is NOT a symlink)
  const linkHome = path.join(tmp, "link-home");
  let symlinkInstallRoot = pluginDir;
  try {
    fs.symlinkSync(realHome, linkHome, process.platform === "win32" ? "junction" : "dir");
    symlinkInstallRoot = path.join(linkHome, ".gemini", "config", "plugins", "agy-family-control");
  } catch {
    // Skip symlink sub-check if OS denies symlink creation
  }

  let checks = 0;
  const makeUpdater = () =>
    new PluginUpdater(pluginDir, stateDir, {
      latestVersion: async () => { checks++; return APP_VERSION; },
    }, symlinkInstallRoot);


  const lockPath = path.join(stateDir, "release-check.json.lock");
  for (const content of ["", "{broken", JSON.stringify({note: "partial"})]) {
    fs.writeFileSync(lockPath, content);
    assert.deepEqual(await makeUpdater().check(true), { phase: "failed", reason: "busy" });
    const old = (Date.now() - 15_000) / 1000;
    fs.utimesSync(lockPath, old, old);
    assert.equal((await makeUpdater().check(true)).phase, "current");
  }
  assert.equal(checks, 3);
  fs.writeFileSync(lockPath, JSON.stringify({pid:process.pid}));
  fs.utimesSync(lockPath, 1, 1);
  assert.deepEqual(await makeUpdater().check(true), { phase: "failed", reason: "busy" });
  assert.equal(checks, 3);
});
