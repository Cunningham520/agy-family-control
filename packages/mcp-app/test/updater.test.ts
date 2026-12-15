import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import {zipSync} from "fflate";
import {APP_VERSION} from "../src/types.ts";
import {newer, prepareRelease, PluginUpdater} from "../src/updater.ts";

test("stable releases are compared numerically; no downgrade or prerelease",()=>{
  assert.ok(newer("0.10.0","0.9.9"));
  for(const version of ["0.7.1","0.7.2","1.0.0-beta","01.0.0","../9.0.0"])
    assert.equal(newer(version,"0.7.2"),false);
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
