import assert from "node:assert/strict";
import type { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { runRelaunchWorkerJob, scheduleAntigravityRelaunchJob } from "../src/local-account-switcher.ts";

function fixture(t: TestContext) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "agy 甲 & B-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 8 }));
  const target = path.join(root, "Antigravity.exe");
  const worker = path.join(root, "dist", "hooks", "sync-detached.mjs");
  const job = path.join(root, "relaunch-job.json");
  const ack = path.join(root, "relaunch-ack.json");
  const log = path.join(root, "relaunch-worker.log");
  const nonce = "12345678-1234-4123-8123-123456789abc";
  const claim = path.join(root, `.relaunch-job.json.${nonce}.claim`);
  fs.mkdirSync(path.dirname(worker), { recursive: true });
  fs.writeFileSync(worker, "");
  fs.writeFileSync(target, "");
  fs.writeFileSync(job, JSON.stringify({
    format: 1, nonce, requestedAt: Date.now(), target, args: [], credentialSwitch: null,
    userHomeDir: root, pluginDataDir: root, ackPath: ack, logPath: log,
  }));
  const deps = {
    expectedNonce: nonce, platform: "win32" as const, settleMs: 0, postExitSettleMs: 0,
    listTargetPids: () => [] as number[],
    spawnProcess: (() => ({ pid: 100, on() {}, unref() {} })) as unknown as typeof spawn,
  };
  return {root, target, worker, job, ack, log, nonce, claim, deps};
}

test("A06 a delayed desktop worker cannot claim a replacement request", async t => {
  const f = fixture(t);
  const r = await runRelaunchWorkerJob(f.job, { ...f.deps, expectedNonce: "aaaaaaaaaaaaaaaa" });
  assert.equal(r.reason, "job-superseded");
  assert.ok(fs.existsSync(f.job));
  assert.ok(!fs.existsSync(f.ack) && !fs.existsSync(f.claim));
});

test("A06 a live claim blocks a second switch and preserves the first request", async t => {
  const f = fixture(t);
  fs.mkdirSync(f.claim);
  fs.writeFileSync(f.ack, JSON.stringify({ state: "ready", pid: process.pid, nonce: f.nonce }));
  const r = await scheduleAntigravityRelaunchJob({
    pluginDataDir: f.root, pluginRootDir: f.root, userHomeDir: f.root,
    platform: "win32", targetOverride: f.target, credentialSwitch: null,
    spawnProcess: (() => { throw Error("unexpected launch"); }) as unknown as typeof spawn,
  });
  assert.equal(r.reason, "relaunch-in-progress");
  for (const file of [f.ack, f.job]) assert.equal(JSON.parse(fs.readFileSync(file,"utf8")).nonce, f.nonce);
  assert.equal((await runRelaunchWorkerJob(f.job, f.deps)).reason, "job-already-claimed");
  assert.ok(fs.existsSync(f.claim));
});

test("A06 missing desktop child PID is a failed launch, never a successful receipt", async t => {
  const f = fixture(t);
  const r = await runRelaunchWorkerJob(f.job, {
    ...f.deps, spawnProcess: (() => ({ on() {}, unref() {} })) as unknown as typeof spawn,
  });
  assert.equal(r.reason, "launch-failed");
  assert.equal(JSON.parse(fs.readFileSync(f.ack,"utf8")).state, "failed");
  assert.doesNotMatch(fs.readFileSync(f.log,"utf8"), /launched target/);
  assert.ok(!fs.existsSync(f.job) && !fs.existsSync(f.claim));
});

test("A06 a failed ready receipt never closes the desktop", async t => {
  const f = fixture(t);
  fs.mkdirSync(f.ack);
  let scanned = false;
  const r = await runRelaunchWorkerJob(f.job, {
    ...f.deps, listTargetPids() { scanned = true; return []; },
  });
  assert.equal(r.reason, "ready-ack-write");
  assert.equal(scanned, false);
});

test("A06 desktop handoff is silent and only a definite preflight rejection allows direct fallback",
  { skip: process.platform !== "win32" }, async t => {
    for (const status of [0, 43, null, 42]) {
      const f = fixture(t);
      let scans = 0, calls = 0;
      const r = await runRelaunchWorkerJob(f.job, {
        ...f.deps, desktopWorkerScript: f.worker,
        listTargetPids() { scans++; return []; },
        runCommand: ((exe: string, args: string[], opts: import("node:child_process").SpawnSyncOptions) => {
          calls++;
          assert.match(exe, /powershell\.exe$/i);
          assert.equal(opts.shell, false);
          assert.equal(opts.windowsHide, true);
          assert.equal(opts.stdio, "ignore");
          assert.equal("detached" in opts, false);
          assert.match(args.at(-1)!, /FindWindowSW/);
          assert.match(args.at(-1)!, /'open', 0\)/);
          assert.ok(!args.join(" ").includes(f.root));
          assert.equal(opts.env?.AGY_FC_ARGS, `"${f.worker}" --action relaunch-worker "${f.job}" ${f.nonce} desktop`);
          return { status, error: status === null ? { code: "ETIMEDOUT" } : undefined };
        }) as unknown as typeof spawnSync,
      });
      assert.equal(calls, 1);
      assert.equal(r.ok, status === 0 || status === 42);
      assert.equal(scans, status === 42 ? 1 : 0);
      assert.equal(fs.existsSync(f.ack), status === 42);
      assert.equal(fs.existsSync(f.job), status !== 42);
    }
  });
