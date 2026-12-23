import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import {
  computeClientBuildHashFromMap, TRACKED_INTEGRITY_FILES, verifyPluginIntegrity,
  readBoundedUtf8FileSync, readLocalSealKeySync, readLocalTamperStateSync,
  resolveCanonicalPluginDataDir, FamilyControlRuntime, InMemoryVaultProvider,
  ensureLocalSealKeySync, extractQuotaStateSecurityFields, verifyStateSealMac,
} from "../src/index.ts";

for (const platform of ["linux","darwin","win32"] as const) {
  test(platform+" integrity tolerates EOL conversion, detects replacement and missing core files",async t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fc-check-"));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const files:Record<string,string>={};
    for (const name of TRACKED_INTEGRITY_FILES) {
      fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});
      const src=name.endsWith(".json")?'{"v":1}\n':'export default 1;\n';
      files[name]=createHash("sha256").update(src).digest("hex");
      fs.writeFileSync(path.join(dir,name),src.replaceAll("\n","\r\n"));
    }
    const clientBuildHash=computeClientBuildHashFromMap(files);
    fs.writeFileSync(path.join(dir,"integrity-manifest.json"),"\uFEFF"+JSON.stringify({
      version:"0.8.0",generatedAtMs:0,files,clientBuildHash,
    }));
    const check=()=>verifyPluginIntegrity(dir,platform);
    const clean=await check();
    assert.equal(clean.status,"verified");
    assert.equal(clean.manifestHash,clientBuildHash);
    assert.equal(clean.hooksConfigHash,files["hooks.json"]);
    const name="dist/hooks/hook-runner.mjs", target=path.join(dir,name);
    const restored=new Date(1730000000000);
    fs.utimesSync(target,restored,restored);
    await check();
    const replacement=target+".new";
    fs.writeFileSync(replacement,"export default 2;\r\n");
    fs.utimesSync(replacement,restored,restored);
    fs.renameSync(replacement,target);
    assert.deepEqual((await check()).modifiedFiles,[name]);
    fs.unlinkSync(target);
    assert.deepEqual((await check()).missingFiles,[name]);
    assert.equal((await check()).status,"mismatch");
  });
}

test("state directories respect the OS home and reject relative XDG state paths",()=>{
  const home=path.resolve("fixture");
  const env={HOME:home,USERPROFILE:path.resolve("profile"),XDG_STATE_HOME:"relative"};
  assert.equal(resolveCanonicalPluginDataDir({env,platform:"linux"}),path.join(home,".local/state/agy-family-control"));
  assert.equal(resolveCanonicalPluginDataDir({env,platform:"darwin"}),path.join(home,"Library/Application Support/agy-family-control/state"));
  assert.equal(resolveCanonicalPluginDataDir({env,platform:"win32"}),path.join(env.USERPROFILE,"AppData/Local/agy-family-control/state"));
});

test("concurrent local-only workers share one seal key and a build check never re-signs altered quota",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fc-seal-"));
  const rt=new FamilyControlRuntime({pluginDataDir:dir,pluginRootDir:dir,vaultProvider:new InMemoryVaultProvider(),env:{}});
  t.after(()=>{rt.close();fs.rmSync(dir,{recursive:true,force:true});});
  const snapshot=await rt.getSnapshot();
  const url=new URL("../src/integrity.ts",import.meta.url).href;
  const workers=Array.from({length:4},()=>new Worker(`
    const {parentPort,workerData}=require('node:worker_threads');
    import(workerData.url).then(({ensureLocalSealKeySync})=>{
      const key=ensureLocalSealKeySync(workerData.dir);
      parentPort.postMessage(require('node:crypto').createHash('sha256').update(key).digest('hex'));
    });`,{eval:true,workerData:{url,dir}}));
  const results=await Promise.all(workers.map(w=>new Promise((resolve,reject)=>{
    w.once("message",resolve);w.once("error",reject);
  })));
  assert.equal(new Set(results).size,1);
  const key=ensureLocalSealKeySync(dir);
  const current=await rt.getSnapshot();
  assert.ok(verifyStateSealMac(key,"quota-state",extractQuotaStateSecurityFields(current),current.sealMac));
  const file=path.join(dir,"quota-state.json");
  const altered=JSON.stringify({...current,zeroCreditBurnEnabled:!snapshot.zeroCreditBurnEnabled});
  fs.writeFileSync(file,altered);
  await rt.verifyLocalIntegrity();
  assert.equal(fs.readFileSync(file,"utf8"),altered);
  fs.writeFileSync(file,"{broken");
  await rt.verifyLocalIntegrity();
  assert.equal((await rt.clearRecoveredTamperState()).cleared,false);
  assert.equal(fs.readFileSync(file,"utf8"),"{broken");
  const keyPath=path.join(dir,"local-seal.key"), stamp=new Date(1720000000000);
  fs.utimesSync(keyPath,stamp,stamp);
  readLocalSealKeySync(dir);
  fs.writeFileSync(keyPath,"aa".repeat(32)+"\n");
  fs.utimesSync(keyPath,stamp,stamp);
  assert.ok(readLocalSealKeySync(dir)?.equals(Buffer.alloc(32,0xaa)));
});

test("readLocalSealKeySync and readLocalTamperStateSync ignore inflated statSync filter headers and still enforce fstatSync size caps", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-dlp-header-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const expectedKey = Buffer.alloc(32, 0xab);
  const keyPath = path.join(dir, "local-seal.key");
  fs.writeFileSync(keyPath, expectedKey.toString("hex") + "\n", "utf8");

  const tamperPath = path.join(dir, "tamper-state.json");
  fs.writeFileSync(tamperPath, JSON.stringify({ stateTamperCount: 3, lastTamperAtMs: 123456, lastDetailCode: null }), "utf8");

  const realStatSync = fs.statSync.bind(fs);
  mock.method(fs, "statSync", ((p: fs.PathLike, opts?: fs.StatOptions) => {
    const st = realStatSync(p, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 4096 });
  }) as typeof fs.statSync);
  t.after(() => mock.restoreAll());

  assert.ok(readLocalSealKeySync(dir)?.equals(expectedKey));
  assert.equal(readLocalTamperStateSync(dir).stateTamperCount, 3);

  const exactPath = path.join(dir, "exact.txt");
  fs.writeFileSync(exactPath, "a".repeat(256), "utf8");
  assert.equal(readBoundedUtf8FileSync(exactPath, 256)?.length, 256);

  const oversizedPath = path.join(dir, "oversized.txt");
  fs.writeFileSync(oversizedPath, "x".repeat(257), "utf8");
  assert.equal(readBoundedUtf8FileSync(oversizedPath, 256), null);
});
