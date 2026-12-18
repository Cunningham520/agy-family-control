import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import {zipSync} from "fflate";
import {APP_VERSION} from "../src/types.ts";
import {compareStableVersions, newer, prepareRelease, PluginUpdater, releaseBuild} from "../src/updater.ts";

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
