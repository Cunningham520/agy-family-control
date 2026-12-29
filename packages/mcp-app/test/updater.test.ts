import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {zipSync} from "fflate";
import {APP_VERSION} from "../src/types.ts";
import {applyRelease, compareStableVersions, newer, prepareRelease, PluginUpdater, releaseBuild, safeToSwitch} from "../src/updater.ts";

test("stable releases are compared numerically; no downgrade, prerelease, or invalid-version coercion",()=>{
  assert.ok(newer("0.10.0","0.9.9"));
  assert.equal(compareStableVersions("0.10.0","0.9.9"),1);
  assert.equal(compareStableVersions("0.8.3","0.8.3"),0);
  assert.equal(compareStableVersions("0.8.2","0.8.3"),-1);
  for(const version of ["0.7.1","0.7.2","1.0.0-beta","01.0.0","../9.0.0","dev",""])
    assert.equal(newer(version,"0.7.2"),false);
  for(const invalid of ["dev","1.0.0-beta","01.0.0","../9.0.0",""]) {
    assert.equal(compareStableVersions(invalid,"0.8.3"),null);
    assert.equal(compareStableVersions("0.8.3",invalid),null);
    assert.equal(newer("0.8.3",invalid),false);
  }
});

test("rejects modified archives and escaping archive paths",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fc-zip-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const bytes=Buffer.from(zipSync({"../invalid":new Uint8Array([1])}));
  await assert.rejects(prepareRelease(dir,"1.2.3","",bytes),/SHA-256/);
  const sums=createHash("sha256").update(bytes).digest("hex")+"  agy-family-control-win-x64.zip";
  await assert.rejects(prepareRelease(dir,"1.2.3",sums,bytes),/Invalid archive/);
  assert.deepEqual(fs.readdirSync(dir),[]);
});

test("check cache survives restart, notify once, wait for idle, never auto-install or accept arbitrary tags",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fc-up-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=path.join(dir,"plugin"), state=path.join(dir,"state");
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root,"plugin.json"),JSON.stringify({name:"agy-family-control",version:APP_VERSION}));
  let checks=0, alerts=0, downloads=0, installs=0, probes=0;
  let resolve!:()=>void;
  const blocked=new Promise<void>(r=>resolve=r);
  const ops={
    latestVersion:async()=>{checks++;return "1.20.0";},
    notify:async()=>{alerts++;return true;},
    downloadRelease:async()=>{downloads++;return {checks:"",bytes:Buffer.alloc(0)};},
    prepareRelease:async()=>{},
    safeToSwitch:async()=>++probes>1,
    sleep:async()=>blocked,
    applyRelease:async()=>{installs++;throw Error("staging failed");},
  };
  const first=new PluginUpdater(root,state,ops,root);
  await first.check();
  const second=new PluginUpdater(root,state,ops,root);
  await second.check();
  second.install("9.0.0");
  assert.deepEqual([checks,alerts,downloads,installs],[1,1,0,0]);
  second.install("1.20.0");
  second.install("1.20.0");
  await new Promise(r=>setImmediate(r));
  assert.equal(second.get().phase,"waiting");
  first.install("1.20.0");
  assert.equal(first.get().reason,"busy");
  assert.deepEqual([downloads,installs],[1,0]);
  resolve();
  await new Promise(r=>setImmediate(r));
  assert.equal(second.get().phase,"failed");
  assert.deepEqual([installs,probes],[1,3]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,"plugin.json"),"utf8")).version,APP_VERSION);
});


test("a sync hint bypasses the six hour cache, verifies GitHub and never auto-installs", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fc-release-hint-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let checks = 0;
  const notices: string[] = [];
  const updater = new PluginUpdater(root, root, {
    latestVersion: async () => ++checks === 1 ? APP_VERSION : "1.2.3",
    notify: async (_r, _s, version) => { notices.push(version); return true; },
  }, root);
  await updater.check();
  const send = (version: string) => fs.writeFileSync(path.join(root,"release-hint.json"),JSON.stringify({version}));
  send("https://invalid.example/release");
  await updater.check();
  assert.equal(checks, 1);
  send("9.9.9");
  await updater.check();
  await updater.check();
  assert.equal(checks, 2);
  assert.deepEqual(notices, ["1.2.3"]);
  assert.equal(updater.get().phase, "available");
});

test("a suppressed desktop toast is retried, and a successful one is deduplicated", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-notice-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const sidecar = path.join(dir,"sidecars","monitor");
  fs.mkdirSync(sidecar,{recursive:true});
  fs.writeFileSync(path.join(sidecar,"win32-toast.mjs"), `let attempts=0;
    export function showWin32Toast(){return ++attempts===1 ? {shown:false,reason:"disabled_or_focus_assist"} : {shown:true,reason:"shown"};}`);
  const updater = new PluginUpdater(dir,dir,{latestVersion:async()=>"1.2.3"},dir);
  const cache = () => JSON.parse(fs.readFileSync(path.join(dir,"release-check.json"),"utf8"));
  assert.equal((await updater.check()).phase,"available");
  assert.equal(cache().notified,undefined);
  await updater.check();
  assert.equal(cache().notified,"1.2.3");
});

test("checks and downloads use the configured proxy without storing credentials in release metadata",async t=>{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"fc-check-proxy-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const {ProxyAuthenticationError} = await import("@agy-family-control/core");
  const proxyUrl = "http://demo:pw%401@localhost:8888";
  fs.writeFileSync(path.join(dir,"config.json"),JSON.stringify({proxyUrl}));
  const seen: Array<string|undefined> = [];
  const updater = new PluginUpdater(dir,dir,{
    latestVersion: async proxy => {seen.push(proxy); if(seen.length===1) throw new ProxyAuthenticationError(); return "1.2.3";},
    downloadRelease: async (_v,proxy) => {seen.push(proxy); throw new ProxyAuthenticationError();},
    notify:async()=>true,
  },dir);
  assert.equal((await updater.check()).reason,"proxy");
  assert.equal((await updater.check(true)).phase,"available");
  updater.install("1.2.3");
  await new Promise(r=>setImmediate(r));
  assert.equal(updater.get().reason,"proxy");
  assert.deepEqual(seen,[proxyUrl,proxyUrl,proxyUrl]);
  assert.doesNotMatch(fs.readFileSync(path.join(dir,"release-check.json"),"utf8"), /demo|pw%40/);
});

test("a stale MCP session verifies and reloads the newer disk build without reinstalling or downgrading", async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fc-stale-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(path.join(dir,"plugin.json"),JSON.stringify({name:"agy-family-control",version:"1.2.3"}));
  let reloads=0, downloads=0, verified=true;
  const updater=new PluginUpdater(dir,dir,{
    verifyPluginIntegrity:async()=>({status:verified?"verified":"mismatch",version:"1.2.3",manifestHash:"c".repeat(64)} as any),
    downloadRelease:async()=>{downloads++;throw Error("unexpected download");},
    latestVersion:async()=>"1.1.0",safeToSwitch:async()=>true,sleep:async()=>{},
    reloadPlugin:async()=>{if (++reloads<=3) throw Error("host busy");},
  },dir);
  assert.deepEqual(await updater.check(true),{phase:"reload_pending",version:"1.2.3"});
  assert.equal(reloads,0);
  assert.deepEqual(await updater.check(),{phase:"reload_pending",version:"1.2.3"});
  assert.equal(reloads,3);
  assert.equal(fs.existsSync(path.join(dir,"sidecar-reload.json")), false);
  await updater.check();
  assert.equal(reloads,3);
  updater.install("1.2.3");
  await new Promise(r=>setImmediate(r));
  assert.deepEqual([updater.get().phase,reloads,downloads],["installed",4,0]);
  verified=false;
  assert.equal((await updater.check(true)).reason,"integrity");
});

test("background recovery waits for two idle observations and rechecks disk before reloading", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"fc-auto-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(path.join(dir,"plugin.json"), JSON.stringify({name:"agy-family-control",version:"1.2.3"}));
  const events: string[] = [];
  const updater = new PluginUpdater(dir,dir,{
    verifyPluginIntegrity:async()=>{events.push("verify"); return {status:"verified",version:"1.2.3",manifestHash:"c".repeat(64)} as any;},
    safeToSwitch:async()=>{events.push("idle?"); return events.length > 2;},
    sleep:async()=>{}, reloadPlugin:async()=>{events.push("reload");},
  },dir);
  assert.deepEqual(await updater.check(),{phase:"installed",version:"1.2.3"});
  await updater.check();
  const signal = JSON.parse(fs.readFileSync(path.join(dir,"sidecar-reload.json"),"utf8"));
  assert.deepEqual([signal.version,signal.build],["1.2.3","c".repeat(64)]);
  assert.deepEqual(events,["verify","idle?","idle?","idle?","verify","reload"]);
});

test("same-tag revisions require a newer distinct build and pinned release metadata, then reload once",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fc-revision-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const write=(root:string,ms:number,hash:string)=>fs.writeFileSync(path.join(root,"integrity-manifest.json"),
    JSON.stringify({version:APP_VERSION,generatedAtMs:ms,clientBuildHash:hash}));
  fs.writeFileSync(path.join(dir,"plugin.json"),JSON.stringify({name:"agy-family-control",version:APP_VERSION}));
  const a="a".repeat(64), b="b".repeat(64);
  write(dir,10,a);
  let checks="# agy-build 9 "+b, notices=0, installs=0, reloads=0, mismatch=true;
  assert.equal(releaseBuild(checks+"\n"+checks),undefined);
  const ops={
    latestVersion:async()=>APP_VERSION,latestBuild:async()=>releaseBuild(checks),
    notify:async()=>{notices++;return true;},
    downloadRelease:async()=>({checks,bytes:Buffer.alloc(0)}),
    prepareRelease:async(stage:string)=>write(stage,11,mismatch?a:b),
    applyRelease:async()=>{installs++;write(dir,11,b);},
    verifyPluginIntegrity:async()=>({status:"verified",version:APP_VERSION,manifestHash:b} as any),
    safeToSwitch:async()=>true,sleep:async()=>{},reloadPlugin:async()=>{reloads++;},
  };
  const updater=new PluginUpdater(dir,dir,ops,dir);
  assert.equal((await updater.check(true)).phase,"current");
  checks="# agy-build 11 "+a;
  assert.equal((await updater.check(true)).phase,"current");
  checks="# agy-build 11 "+b;
  assert.equal((await updater.check(true)).phase,"available");
  const second=new PluginUpdater(dir,dir,ops,dir);
  assert.equal((await second.check()).phase,"available");
  updater.install(APP_VERSION);
  await new Promise(r=>setImmediate(r));
  assert.equal(updater.get().reason,"integrity");
  assert.equal(installs,0);
  mismatch=false;
  second.install(APP_VERSION);
  await new Promise(r=>setImmediate(r));
  assert.equal(second.get().phase,"installed");
  assert.equal((await updater.check(true)).phase,"reload_pending");
  assert.equal((await new PluginUpdater(dir,dir,ops,dir).check(true)).phase,"current");
  assert.deepEqual([notices,installs,reloads],[1,1,1]);
});

test("interrupted update reports incomplete (not tampering), cleans leftover temp dirs, and supports retry & auto-recovery", async t => {
  const {
    TRACKED_INTEGRITY_FILES,
    computeClientBuildHashFromMap,
    ensureLocalSealKeySync,
    readUpdateTransactionStateSync,
  } = await import("@agy-family-control/core");
  const { readLocalPluginIntegrity } = await import("../src/runtime-adapter.ts");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fc-incomplete-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const configDir = path.join(tmp, "config");
  const root = path.join(configDir, "plugins", "agy-family-control");
  const state = path.join(tmp, "state");
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(state, { recursive: true });
  ensureLocalSealKeySync(state);

  const writeBundle = (dest: string, version: string, salt: string) => {
    const files: Record<string, string> = {};
    for (const rel of TRACKED_INTEGRITY_FILES) {
      const abs = path.join(dest, ...rel.split("/"));
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      const content = rel === "plugin.json"
        ? JSON.stringify({ name: "agy-family-control", version })
        : `// ${rel} ${version} ${salt}\n`;
      fs.writeFileSync(abs, content, "utf8");
      files[rel] = createHash("sha256").update(content, "utf8").digest("hex");
    }
    const clientBuildHash = computeClientBuildHashFromMap(files);
    fs.writeFileSync(
      path.join(dest, "integrity-manifest.json"),
      JSON.stringify({ version, generatedAtMs: 1_797_800_000_000, files, clientBuildHash }),
      "utf8",
    );
    return { files, clientBuildHash };
  };

  const oldVer = APP_VERSION;
  const newVer = "9.9.9";
  const oldBackup = path.join(tmp, "old-ref");
  writeBundle(root, oldVer, "old");
  fs.cpSync(root, oldBackup, { recursive: true });

  // Simulate leftover stage/previous dirs from an interrupted upgrade
  const leftoverStage = path.join(configDir, ".agy-stage-deadbeef");
  const leftoverPrev = path.join(configDir, ".agy-previous-deadbeef");
  fs.mkdirSync(leftoverStage, { recursive: true });
  fs.writeFileSync(path.join(leftoverStage, "plugin.json"), '{"name":"agy-family-control"}');
  fs.mkdirSync(leftoverPrev, { recursive: true });
  fs.writeFileSync(path.join(leftoverPrev, "plugin.json"), '{"name":"agy-family-control"}');

  let applyCount = 0;
  let reloads = 0;
  const ops = {
    latestVersion: async () => newVer,
    notify: async () => true,
    downloadRelease: async () => ({ checks: "", bytes: Buffer.alloc(0) }),
    prepareRelease: async (stage: string, version: string) => {
      writeBundle(stage, version, "new");
    },
    applyRelease: async (stage: string, target: string) => {
      applyCount++;
      if (applyCount === 1) {
        // First attempt simulates partial replacement (only plugin.json & integrity-manifest.json updated, server.mjs & sidecars still old!)
        fs.copyFileSync(path.join(stage, "plugin.json"), path.join(target, "plugin.json"));
        fs.copyFileSync(path.join(stage, "integrity-manifest.json"), path.join(target, "integrity-manifest.json"));
        throw new Error("Simulated mid-install interruption");
      }
      // Second attempt completes cleanly
      fs.cpSync(stage, target, { recursive: true, force: true });
    },
    safeToSwitch: async () => true,
    sleep: async () => {},
    reloadPlugin: async () => { reloads++; },
  };

  const updater = new PluginUpdater(root, state, ops, root);
  assert.equal((await updater.check(true)).phase, "available");
  updater.install(newVer);
  for (let i = 0; i < 40 && !["failed", "installed"].includes(updater.get().phase); i++) {
    await new Promise(r => setTimeout(r, 20));
  }
  assert.deepEqual(updater.get(), { phase: "failed", reason: "incomplete", version: newVer });
  assert.equal(fs.existsSync(leftoverStage), false, "Leftover .agy-stage-* must be cleaned");
  assert.equal(fs.existsSync(leftoverPrev), false, "Leftover .agy-previous-* must be cleaned");

  // Panel integrity view reports `updateIncomplete: true` and `status: "unknown"`, NOT `"mismatch"`!
  const integrityView = await readLocalPluginIntegrity(root, { stateTamperDetected: false } as any, state);
  assert.equal(integrityView?.updateIncomplete, true);
  assert.equal(integrityView?.incompleteUpdateTargetVersion, newVer);
  assert.equal(integrityView?.status, "unknown");
  assert.equal(integrityView?.stateTamperDetected, false);

  // Manual check returns `failed / incomplete` promptly so UI displays Retry button
  const afterRestart = new PluginUpdater(root, state, ops, root);
  assert.deepEqual(await afterRestart.check(true), { phase: "failed", reason: "incomplete", version: newVer });

  // Clicking Retry (`install(newVer)`) from `failed / incomplete` succeeds cleanly and clears update-state.json!
  afterRestart.install(newVer);
  for (let i = 0; i < 40 && !["installed", "reload_pending"].includes(afterRestart.get().phase); i++) {
    await new Promise(r => setTimeout(r, 20));
  }
  assert.equal(afterRestart.get().phase, "installed");
  assert.equal(reloads, 1);
  assert.equal(readUpdateTransactionStateSync(state), null);
  const cleanView = await readLocalPluginIntegrity(root, { stateTamperDetected: false } as any, state);
  assert.equal(cleanView?.status, "verified");
  assert.equal(cleanView?.updateIncomplete, undefined);
});

test("U30: no-op installer exiting 0 without changing plugin.json reports retryable install failure instead of integrity", async t => {
  const {
    TRACKED_INTEGRITY_FILES,
    computeClientBuildHashFromMap,
  } = await import("@agy-family-control/core");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fc-noop-apply-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, "plugin");
  const state = path.join(tmp, "state");
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(state, { recursive: true });

  const writeBundle = (dest: string, version: string) => {
    const files: Record<string, string> = {};
    for (const rel of TRACKED_INTEGRITY_FILES) {
      const abs = path.join(dest, ...rel.split("/"));
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      const content = rel === "plugin.json"
        ? JSON.stringify({ name: "agy-family-control", version })
        : `// ${rel} ${version}\n`;
      fs.writeFileSync(abs, content, "utf8");
      files[rel] = createHash("sha256").update(content, "utf8").digest("hex");
    }
    const clientBuildHash = computeClientBuildHashFromMap(files);
    fs.writeFileSync(
      path.join(dest, "integrity-manifest.json"),
      JSON.stringify({ version, generatedAtMs: 1_798_000_000_000, files, clientBuildHash }),
      "utf8",
    );
  };

  writeBundle(root, APP_VERSION);
  const updater = new PluginUpdater(root, state, {
    latestVersion: async () => "9.9.9",
    notify: async () => true,
    downloadRelease: async () => ({ checks: "", bytes: Buffer.alloc(0) }),
    prepareRelease: async (stage, version) => { writeBundle(stage, version); },
    applyRelease: async () => { /* Simulates silent exit-0 no-op without modifying root */ },
    safeToSwitch: async () => true,
    sleep: async () => {},
  }, root);

  assert.equal((await updater.check(true)).phase, "available");
  updater.install("9.9.9");
  for (let i = 0; i < 40 && !["failed", "installed"].includes(updater.get().phase); i++) {
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.deepEqual(updater.get(), { phase: "failed", reason: "install", version: "9.9.9" });
});

test("U30: real applyRelease upgrades an existing installation on Windows (detached Node->PowerShell) and POSIX", async t => {
  const { verifyPluginIntegrity } = await import("@agy-family-control/core");
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
  if (!fs.existsSync(path.join(repoRoot, "integrity-manifest.json")) || !fs.existsSync(path.join(repoRoot, "dist/mcp-app/server.mjs"))) {
    t.skip("Built repository artifacts required for real applyRelease integration test");
    return;
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fc-real-apply-"));
  const holders: Array<ReturnType<typeof spawn>> = [];
  t.after(async () => {
    for (const h of holders) {
      if (h.exitCode === null && h.signalCode === null) {
        const exited = new Promise<void>((resolve) => h.once("exit", () => resolve()));
        try { h.kill(); } catch {}
        await Promise.race([exited, new Promise((r) => setTimeout(r, 1500))]);
      }
    }
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 15, retryDelay: 60 });
  });

  const stage = path.join(tmp, "stage");
  const configDir = path.join(tmp, ".gemini", "config");
  const root = path.join(configDir, "plugins", "agy-family-control");
  const state = path.join(tmp, "state");
  fs.mkdirSync(stage, { recursive: true });
  fs.mkdirSync(state, { recursive: true });

  const copyRuntimeFiles = (dest: string) => {
    fs.mkdirSync(dest, { recursive: true });
    for (const f of ["plugin.json", "hooks.json", "mcp_config.json", "integrity-manifest.json", "LICENSE", "PRIVACY.md", "README.md", "install.ps1", "uninstall.ps1"]) {
      const src = path.join(repoRoot, f);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, f));
    }
    if (fs.existsSync(path.join(repoRoot, "scripts/install.sh"))) {
      fs.copyFileSync(path.join(repoRoot, "scripts/install.sh"), path.join(dest, "install.sh"));
    }
    for (const d of ["assets", "dist", "rules", "sidecars", "skills"]) {
      const srcDir = path.join(repoRoot, d);
      if (fs.existsSync(srcDir)) {
        fs.cpSync(srcDir, path.join(dest, d), {
          recursive: true,
          filter: (p) => !path.basename(p).startsWith("preview-") && !p.endsWith(".map"),
        });
      }
    }
  };

  // Stage contains the current built release (APP_VERSION)
  copyRuntimeFiles(stage);

  // Target simulates an existing v0.8.5 installation
  copyRuntimeFiles(root);
  const oldPkg = JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8"));
  oldPkg.version = "0.8.5";
  fs.writeFileSync(path.join(root, "plugin.json"), JSON.stringify(oldPkg, null, 2) + "\n", "utf8");

  // 1. Atomic directory swap upgrade via real applyRelease
  await applyRelease(stage, root, state);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8")).version, APP_VERSION);
  const v1 = await verifyPluginIntegrity(root);
  assert.equal(v1.status, "verified");
  assert.equal(v1.version, APP_VERSION);
  assert.equal(fs.readdirSync(configDir).some((n) => n.startsWith(".agy-stage-") || n.startsWith(".agy-previous-") || n.startsWith(".agy-prev-")), false);

  // 2. On Windows, also verify in-place fallback path when a child process holds root as CWD
  if (process.platform === "win32") {
    const oldPkg2 = JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8"));
    oldPkg2.version = "0.8.5";
    fs.writeFileSync(path.join(root, "plugin.json"), JSON.stringify(oldPkg2, null, 2) + "\n", "utf8");
    const holder = spawn(process.execPath, ["-e", "setInterval(()=>{}, 1000)"], { cwd: root, windowsHide: true });
    holders.push(holder);
    await new Promise((r) => setTimeout(r, 250));

    await applyRelease(stage, root, state);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8")).version, APP_VERSION);
    const v2 = await verifyPluginIntegrity(root);
    assert.equal(v2.status, "verified");
    assert.equal(v2.version, APP_VERSION);
  }
});

test("safeToSwitch treats missing ProtoJSON conversations and non-running states as idle, blocks RUNNING/CANCELLING, and handles 404/405/501", async () => {
  const conn = { baseUrl: "http://127.0.0.1:41234", csrfToken: "tok", pid: 1234, lsVersion: null, source: "daemon_hub" as const };
  const idleActivity = {
    lsReachable: true,
    activeTopConversationIds: [],
    activeChildConversationIds: [],
    activePresenceLockFiles: [],
    busyConversationIds: [],
    rootByConversationId: {},
  } as never;
  const discover = async () => conn;

  // Missing `conversations` field (ProtoJSON omits empty repeated fields) -> true
  assert.equal(
    await safeToSwitch({
      discover,
      inspect: async () => idleActivity,
      rpc: async () => ({}) as never,
    }),
    true,
  );

  // Non-running states (ERROR/CANCELED/UNSPECIFIED/IDLE) must NOT hang updater for 3h
  assert.equal(
    await safeToSwitch({
      discover,
      inspect: async () => idleActivity,
      rpc: async () => ({
        conversations: [
          { state: { runState: "RUN_STATE_IDLE" } },
          { state: { runState: "RUN_STATE_ERROR" } },
          { state: { runState: "RUN_STATE_CANCELED" } },
          { state: { runState: "RUN_STATE_UNSPECIFIED" } },
        ],
      }) as never,
    }),
    true,
  );

  // RUNNING and CANCELLING must block switch
  for (const rs of ["RUN_STATE_RUNNING", "RUN_STATE_CANCELLING"]) {
    assert.equal(
      await safeToSwitch({
        discover,
        inspect: async () => idleActivity,
        rpc: async () => ({ conversations: [{ state: { runState: rs } }] }) as never,
      }),
      false,
    );
  }

  // HTTP 404/405/501 with empty presence locks -> true (LS v2.39+/CLI/IDE)
  for (const code of [404, 405, 501]) {
    assert.equal(
      await safeToSwitch({
        discover,
        inspect: async () => idleActivity,
        rpc: async () => { throw new Error(`Connect RPC /product.v1.ConversationService/ListConversations returned HTTP ${code}`); },
      }),
      true,
    );
  }

  // HTTP 404 with active presence lock file -> false
  assert.equal(
    await safeToSwitch({
      discover,
      inspect: async () => ({
        lsReachable: true,
        activeTopConversationIds: [],
        activeChildConversationIds: [],
        activePresenceLockFiles: ["conv-1.lock"],
      } as never),
      rpc: async () => { throw new Error("Connect RPC returned HTTP 404"); },
    }),
    false,
  );

  // HTTP 500 -> false
  assert.equal(
    await safeToSwitch({
      discover,
      inspect: async () => idleActivity,
      rpc: async () => { throw new Error("Connect RPC returned HTTP 500"); },
    }),
    false,
  );
});

test("PluginUpdater.claim recovers 0-byte, corrupt JSON, and stale-mtime lock files and supports symlinked $HOME", async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fc-lock-sym-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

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

  // 1. 0-byte lock file -> recovered
  const lockPath = path.join(stateDir, "release-check.json.lock");
  fs.writeFileSync(lockPath, "");
  assert.equal((await makeUpdater().check(true)).phase, "current");
  assert.equal(checks, 1);

  // 2. Corrupt JSON lock file -> recovered
  fs.writeFileSync(lockPath, "{broken");
  assert.equal((await makeUpdater().check(true)).phase, "current");
  assert.equal(checks, 2);

  // 3. Valid JSON without pid, older than 10s -> recovered
  fs.writeFileSync(lockPath, JSON.stringify({ note: "stale" }));
  const oldTime = (Date.now() - 15_000) / 1000;
  fs.utimesSync(lockPath, oldTime, oldTime);
  assert.equal((await makeUpdater().check(true)).phase, "current");
  assert.equal(checks, 3);

  // 4. Valid JSON without pid, fresh (<10s, non-empty) -> busy
  fs.writeFileSync(lockPath, JSON.stringify({ note: "fresh" }));
  assert.deepEqual(await makeUpdater().check(true), { phase: "failed", reason: "busy" });
  assert.equal(checks, 3);
  fs.unlinkSync(lockPath);

  // 5. server.ts registers SIGINT and SIGTERM handlers calling cleanupAll and process.exit(0)
  const serverSrc = fs.readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/server.ts"),
    "utf8",
  );
  assert.match(serverSrc, /process\.once\("exit",\s*cleanupAll\)/);
  assert.match(serverSrc, /process\.once\("SIGINT",\s*exitOnSignal\)/);
  assert.match(serverSrc, /process\.once\("SIGTERM",\s*exitOnSignal\)/);
  assert.match(serverSrc, /cleanupAll\(\);\s*\n\s*process\.exit\(0\);/);
});
