import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  cleanupStaleUpgradeTempDirs,
  clearUpdateTransactionStateSync,
  computeClientBuildHashFromMap,
  ensureLocalSealKeySync,
  evaluateIncompleteUpdate,
  readUpdateTransactionStateSync,
  runRelaunchWorkerJob,
  TRACKED_INTEGRITY_FILES,
  verifyPluginIntegrity,
  writeUpdateTransactionStateSync,
} from "../src/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

function createSyntheticBundle(
  rootDir: string,
  version: string,
  salt: string,
): { files: Record<string, string>; clientBuildHash: string } {
  const files: Record<string, string> = {};
  for (const rel of TRACKED_INTEGRITY_FILES) {
    const abs = path.join(rootDir, ...rel.split("/"));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    let content: string;
    if (rel === "plugin.json") {
      content = JSON.stringify({ name: "agy-family-control", version }, null, 2) + "\n";
    } else if (rel.endsWith(".json")) {
      content = JSON.stringify({ version, salt, file: rel }) + "\n";
    } else if (rel.endsWith(".html")) {
      content = `<!doctype html><html><body>${version}:${salt}</body></html>\n`;
    } else {
      content = `// ${rel} ${version} ${salt}\nexport const v = ${JSON.stringify(version)};\n`;
    }
    fs.writeFileSync(abs, content, "utf8");
    files[rel] = createHash("sha256").update(content, "utf8").digest("hex");
  }
  const clientBuildHash = computeClientBuildHashFromMap(files);
  fs.writeFileSync(
    path.join(rootDir, "integrity-manifest.json"),
    JSON.stringify({ version, generatedAtMs: 1_797_800_000_000, files, clientBuildHash }, null, 2) + "\n",
    "utf8",
  );
  // Extra static files required by install.ps1
  for (const [rel, body] of [
    ["uninstall.ps1", "# stub\n"],
    ["LICENSE", "MIT\n"],
    ["PRIVACY.md", "# Privacy\n"],
    ["README.md", "# Readme\n"],
    ["assets/logo.svg", "<svg/>"],
    ["rules/AGENTS.md", "# Rules\n"],
    ["skills/family-control/SKILL.md", "# Skill\n"],
    ["sidecars/monitor/relaunch-antigravity.cmd", "@echo off\n"],
  ] as const) {
    const abs = path.join(rootDir, ...rel.split("/"));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body, "utf8");
  }
  return { files, clientBuildHash };
}

describe("v0.8.5 Issue #3 — Relaunch HUD Lock Cleanup, Incomplete Update Verification & Atomic Rollback", () => {
  it("runRelaunchWorkerJob clears stale composer-hud.lock across Windows, Linux, and macOS after draining Antigravity", async (t) => {
    for (const platform of ["win32", "linux", "darwin"] as const) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `agy-relaunch-hud-${platform}-`));
      t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

      const fakeExe = path.join(
        tmp,
        platform === "win32" ? "Antigravity.exe" : platform === "darwin" ? "Antigravity.app" : "antigravity-app",
      );
      fs.writeFileSync(fakeExe, "", "utf8");
      const hudLockPath = path.join(tmp, "composer-hud.lock");
      fs.writeFileSync(hudLockPath, JSON.stringify({ pid: 3236, startedAtMs: Date.now() - 5000 }), "utf8");

      const jobPath = path.join(tmp, "relaunch-job.json");
      const ackPath = path.join(tmp, "relaunch-ack.json");
      const logPath = path.join(tmp, "relaunch-worker.log");
      fs.writeFileSync(
        jobPath,
        JSON.stringify({
          format: 1,
          nonce: "12345678-1234-4123-8123-123456789abc",
          requestedAt: Date.now(),
          target: fakeExe,
          args: ["--remote-debugging-port=0"],
          credentialSwitch: null,
          profileDir: tmp,
          appStoragePath: "",
          clearScopePath: "",
          clearDictationToken: false,
          pluginDataDir: tmp,
          userHomeDir: tmp,
          ackPath,
          logPath,
        }),
        "utf8",
      );

      let launched = false;
      const res = await runRelaunchWorkerJob(jobPath, {
        platform,
        settleMs: 0,
        gracefulTimeoutMs: 50,
        forceTimeoutMs: 50,
        postExitSettleMs: 0,
        pollMs: 10,
        listTargetPids: () => [],
        listLanguageServerPids: () => [],
        spawnProcess: (() => {
          launched = true;
          return { pid: 55555, on: () => {}, unref: () => {} };
        }) as unknown as typeof spawn,
      });

      assert.equal(res.ok, true, `${platform} relaunch should succeed`);
      assert.equal(launched, true, `${platform} relaunch should launch target`);
      assert.equal(fs.existsSync(hudLockPath), false, `${platform} relaunch must remove stale composer-hud.lock`);
    }
  });

  it("cryptographically distinguishes verified interrupted updates from real file tampering and forged markers", async (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agy-incomplete-upd-"));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const oldDir = path.join(tmp, "v083");
    const newDir = path.join(tmp, "v084");
    const liveDir = path.join(tmp, "live");
    const stateDir = path.join(tmp, "state");

    const oldMeta = createSyntheticBundle(oldDir, "0.8.3", "old-release");
    const newMeta = createSyntheticBundle(newDir, "0.8.4", "new-release");
    // Start liveDir with newDir (0.8.4), then overwrite the exact 4 files from Issue #3 with old 0.8.3 versions
    fs.cpSync(newDir, liveDir, { recursive: true });
    for (const rel of [
      "dist/mcp-app/server.mjs",
      "sidecars/monitor/composer-hud-client.js",
      "sidecars/monitor/main.mjs",
      "sidecars/monitor/sidecar.json",
    ]) {
      fs.copyFileSync(path.join(oldDir, ...rel.split("/")), path.join(liveDir, ...rel.split("/")));
    }

    ensureLocalSealKeySync(stateDir);
    const mixedIntegrity = await verifyPluginIntegrity(liveDir);
    assert.equal(mixedIntegrity.status, "mismatch");
    assert.deepEqual(mixedIntegrity.modifiedFiles, [
      "dist/mcp-app/server.mjs",
      "sidecars/monitor/composer-hud-client.js",
      "sidecars/monitor/main.mjs",
      "sidecars/monitor/sidecar.json",
    ]);

    // Without update-state.json -> genuine mismatch (not incomplete update)
    assert.equal(evaluateIncompleteUpdate(stateDir, mixedIntegrity, liveDir).isIncompleteUpdate, false);

    // Write properly HMAC-sealed update-state.json
    writeUpdateTransactionStateSync(stateDir, {
      status: "incomplete",
      fromVersion: "0.8.3",
      fromBuildHash: oldMeta.clientBuildHash,
      fromFiles: oldMeta.files,
      targetVersion: "0.8.4",
      targetBuildHash: newMeta.clientBuildHash,
      targetFiles: newMeta.files,
      startedAtMs: Date.now() - 5000,
      updatedAtMs: Date.now(),
      attempts: 1,
      lastErrorCode: "partial_replace",
    });

    const evalIncomplete = evaluateIncompleteUpdate(stateDir, mixedIntegrity, liveDir);
    assert.equal(evalIncomplete.isIncompleteUpdate, true);
    assert.equal(evalIncomplete.targetVersion, "0.8.4");
    assert.equal(evalIncomplete.fromVersion, "0.8.3");

    // Anti-tamper invariant: modifying ANY file to an unrecognized hash STILL fails incomplete-update check!
    const serverPath = path.join(liveDir, "dist", "mcp-app", "server.mjs");
    const origOldServer = fs.readFileSync(serverPath, "utf8");
    fs.writeFileSync(serverPath, "// TAMPERED PAYLOAD\n", "utf8");
    const tamperedIntegrity = await verifyPluginIntegrity(liveDir);
    assert.equal(tamperedIntegrity.status, "mismatch");
    assert.equal(
      evaluateIncompleteUpdate(stateDir, tamperedIntegrity, liveDir).isIncompleteUpdate,
      false,
      "Unrecognized file modification must remain flagged as tampering even when update-state.json exists",
    );
    fs.writeFileSync(serverPath, origOldServer, "utf8");

    // Forged/unsealed update-state.json when local-seal.key exists MUST be rejected!
    const txPath = path.join(stateDir, "update-state.json");
    const txRaw = JSON.parse(fs.readFileSync(txPath, "utf8")) as Record<string, unknown>;
    delete txRaw.sealMac;
    fs.writeFileSync(txPath, JSON.stringify(txRaw), "utf8");
    assert.equal(readUpdateTransactionStateSync(stateDir), null);
    assert.equal(evaluateIncompleteUpdate(stateDir, mixedIntegrity, liveDir).isIncompleteUpdate, false);

    clearUpdateTransactionStateSync(stateDir);
    assert.equal(fs.existsSync(txPath), false);
  });

  it("cleanupStaleUpgradeTempDirs cleans empty and stale/forced plugin .agy-stage/.agy-previous/.agy-prev dirs while preserving non-plugin dirs", (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agy-clean-temp-"));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const configDir = path.join(tmp, "config");
    const pluginsDir = path.join(configDir, "plugins");
    const liveRoot = path.join(pluginsDir, "agy-family-control");
    fs.mkdirSync(liveRoot, { recursive: true });

    const emptyPrev = path.join(configDir, ".agy-previous-empty");
    const freshPluginStage = path.join(configDir, ".agy-stage-fresh");
    const stalePluginPrev = path.join(configDir, ".agy-previous-stale");
    const nonPluginStage = path.join(configDir, ".agy-stage-userkeep");

    fs.mkdirSync(emptyPrev, { recursive: true });
    fs.mkdirSync(freshPluginStage, { recursive: true });
    fs.writeFileSync(path.join(freshPluginStage, "plugin.json"), '{"name":"agy-family-control"}');
    fs.mkdirSync(stalePluginPrev, { recursive: true });
    fs.writeFileSync(path.join(stalePluginPrev, "plugin.json"), '{"name":"agy-family-control"}');
    const thirtyMinAgo = new Date(Date.now() - 30 * 60_000);
    fs.utimesSync(stalePluginPrev, thirtyMinAgo, thirtyMinAgo);
    fs.mkdirSync(nonPluginStage, { recursive: true });
    fs.writeFileSync(path.join(nonPluginStage, "keep.txt"), "keep");
    fs.utimesSync(nonPluginStage, thirtyMinAgo, thirtyMinAgo);

    // Without forceCleanPluginDirs: cleans empty & >15m plugin dirs, preserves fresh plugin dir & non-plugin dir
    cleanupStaleUpgradeTempDirs(liveRoot);
    assert.equal(fs.existsSync(emptyPrev), false);
    assert.equal(fs.existsSync(stalePluginPrev), false);
    assert.equal(fs.existsSync(freshPluginStage), true);
    assert.equal(fs.existsSync(nonPluginStage), true);

    // With forceCleanPluginDirs: cleans fresh plugin stage too, still preserves non-plugin dir
    cleanupStaleUpgradeTempDirs(liveRoot, { forceCleanPluginDirs: true });
    assert.equal(fs.existsSync(freshPluginStage), false);
    assert.equal(fs.existsSync(nonPluginStage), true);
  });

  it("Windows install.ps1 rolls back completely and cleans .agy-stage-* & .agy-previous-* when a target file is exclusively locked", async (t) => {
    if (process.platform !== "win32") {
      t.skip("Windows exclusive file lock rollback test runs on Windows");
      return;
    }
    const psExe = path.join(
      process.env.SystemRoot || "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agy-ps-rollback-"));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 15, retryDelay: 50 }));

    const oldSrc = path.join(tmp, "src-old");
    const newSrc = path.join(tmp, "src-new");
    const configDir = path.join(tmp, "config");
    const targetDir = path.join(configDir, "plugins", "agy-family-control");
    const dataDir = path.join(tmp, "state");

    createSyntheticBundle(oldSrc, "0.8.3", "old-bundle");
    createSyntheticBundle(newSrc, "0.8.4", "new-bundle");

    const cleanEnv = {
      ...process.env,
      LOCALAPPDATA: path.join(tmp, "empty-localappdata"),
      PATH: path.dirname(process.execPath),
    };

    // 1. Install v0.8.3 cleanly
    const initRes = spawnSync(
      psExe,
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(REPO_ROOT, "install.ps1"), "-SourceDir", oldSrc, "-TargetDir", targetDir, "-DataDir", dataDir, "-SkipHotReload"],
      { encoding: "utf8", windowsHide: true, env: cleanEnv },
    );
    assert.equal(initRes.status, 0, `Initial install failed:\n${initRes.stdout}\n${initRes.stderr}`);
    assert.equal((await verifyPluginIntegrity(targetDir)).status, "verified");

    // 2. Hold an exclusive Win32 FileShare.None lock on dist/mcp-app/server.mjs in a helper PowerShell process
    //    (which ALSO holds CWD inside sidecars/monitor so Directory.Move falls back to file-by-file replacement!)
    const lockedFile = path.join(targetDir, "dist", "mcp-app", "server.mjs");
    const lockScript = [
      `$fs = [System.IO.File]::Open(${JSON.stringify(lockedFile)}, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)`,
      "Write-Output 'LOCKED'",
      "[Console]::Out.Flush()",
      "Start-Sleep -Seconds 30",
      "$fs.Close()",
    ].join("; ");
    const locker = spawn(psExe, ["-NoProfile", "-NonInteractive", "-Command", lockScript], {
      cwd: path.join(targetDir, "sidecars", "monitor"),
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    t.after(() => {
      try { locker.kill(); } catch {}
    });

    await new Promise<void>((resolveReady, rejectReady) => {
      let buf = "";
      const timer = setTimeout(() => rejectReady(new Error("Locker timed out")), 10_000);
      locker.stdout.on("data", (chunk: Buffer | string) => {
        buf += String(chunk);
        if (buf.includes("LOCKED")) {
          clearTimeout(timer);
          resolveReady();
        }
      });
      locker.once("exit", (code) => {
        clearTimeout(timer);
        rejectReady(new Error(`Locker exited early (${code})`));
      });
    });

    // 3. Attempt upgrade to v0.8.4 while server.mjs is exclusively locked
    const failedUpd = spawnSync(
      psExe,
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(REPO_ROOT, "install.ps1"), "-SourceDir", newSrc, "-TargetDir", targetDir, "-DataDir", dataDir, "-Force", "-SkipHotReload"],
      { encoding: "utf8", windowsHide: true, env: cleanEnv },
    );
    assert.notEqual(failedUpd.status, 0, "Upgrade must fail when dist/mcp-app/server.mjs is exclusively locked");

    // Release exclusive lock and wait for process handle exit
    await new Promise<void>((resolveExit) => {
      if (locker.exitCode !== null) {
        resolveExit();
        return;
      }
      locker.once("exit", () => resolveExit());
      try { locker.kill(); } catch { resolveExit(); }
    });
    await new Promise((r) => setTimeout(r, 100));

    // 4. Verify 100% clean rollback to v0.8.3 (ZERO half-replaced files, plugin.json & manifest still 0.8.3!)
    const afterFailIntegrity = await verifyPluginIntegrity(targetDir);
    assert.equal(afterFailIntegrity.status, "verified", `Expected full rollback to verified v0.8.3, got modified=${afterFailIntegrity.modifiedFiles.join(",")}`);
    assert.equal(afterFailIntegrity.version, "0.8.3");
    assert.equal(JSON.parse(fs.readFileSync(path.join(targetDir, "plugin.json"), "utf8")).version, "0.8.3");

    // 5. Verify ZERO leftover .agy-stage-* or .agy-previous-* directories in config/ or config/plugins/
    for (const checkRoot of [configDir, path.join(configDir, "plugins")]) {
      const leftovers = fs
        .readdirSync(checkRoot)
        .filter((name) => name.startsWith(".agy-stage-") || name.startsWith(".agy-previous-") || name.startsWith(".agy-prev-"));
      assert.deepEqual(leftovers, [], `Expected zero leftover upgrade temp dirs in ${checkRoot}, found: ${leftovers.join(", ")}`);
    }

    // 6. Now hold ONLY a CWD handle inside sidecars/monitor (real live sidecar scenario) and verify upgrade succeeds 100% cleanly!
    const cwdHolder = spawn(process.execPath, ["-e", "console.log('READY'); setInterval(() => {}, 5000)"], {
      cwd: path.join(targetDir, "sidecars", "monitor"),
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    t.after(() => {
      try { cwdHolder.kill(); } catch {}
    });
    await new Promise<void>((resolveReady, rejectReady) => {
      let buf = "";
      const timer = setTimeout(() => rejectReady(new Error("cwdHolder timed out")), 5000);
      cwdHolder.stdout.on("data", (chunk: Buffer | string) => {
        buf += String(chunk);
        if (buf.includes("READY")) {
          clearTimeout(timer);
          resolveReady();
        }
      });
    });

    const okUpd = spawnSync(
      psExe,
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(REPO_ROOT, "install.ps1"), "-SourceDir", newSrc, "-TargetDir", targetDir, "-DataDir", dataDir, "-Force", "-SkipHotReload"],
      { encoding: "utf8", windowsHide: true, env: cleanEnv },
    );
    await new Promise<void>((resolveExit) => {
      if (cwdHolder.exitCode !== null) {
        resolveExit();
        return;
      }
      cwdHolder.once("exit", () => resolveExit());
      try { cwdHolder.kill(); } catch { resolveExit(); }
    });
    assert.equal(okUpd.status, 0, `Fallback in-place upgrade failed:\n${okUpd.stdout}\n${okUpd.stderr}`);
    const afterOkIntegrity = await verifyPluginIntegrity(targetDir);
    assert.equal(afterOkIntegrity.status, "verified");
    assert.equal(afterOkIntegrity.version, "0.8.4");
    for (const checkRoot of [configDir, path.join(configDir, "plugins")]) {
      const leftovers = fs
        .readdirSync(checkRoot)
        .filter((name) => name.startsWith(".agy-stage-") || name.startsWith(".agy-previous-") || name.startsWith(".agy-prev-"));
      assert.deepEqual(leftovers, [], `Expected zero leftover temp dirs after fallback upgrade in ${checkRoot}`);
    }
  });
});
