import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createD1SqliteAdapter } from '../src/db-sqlite.mjs';
import { createNodeFamilyHubNamespace } from '../src/do-sqlite.mjs';
import { FamilyHubDO } from '../../cf-hub/src/family-hub-do.ts';
import { createMajorityGrant, castMajorityGrantVote, listGrantsWithVotes, eraseDeviceFromD1 } from '../../cf-hub/src/d1-storage.ts';
import { normalizeOfficialQuotaBuckets } from '../../core/src/quota-engine.ts';
import { sendStatelessSyncPulse } from '../../core/src/sync-client.ts';

const now = Date.UTC(2026, 11, 16, 4);
const reset = now + 3_600_000;
const familyId = 'home';
const bucketId = 'gemini-5h';

function temporaryFolder(t, beforeRemove = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'agy-regression-'));
  t.after(() => {
    beforeRemove();
    for (const item of readdirSync(dir, {withFileTypes:true})) {
      if (item.isFile()) unlinkSync(join(dir, item.name));
    }
    rmdirSync(dir);
  });
  return dir;
}

async function fixture(t, onDisk = false) {
  let ns;
  const close = () => { ns?.close(); db.adapter.close(); };
  const dataDir = onDisk ? temporaryFolder(t, close) : ':memory:';
  const db = await createD1SqliteAdapter();
  db.sqlite.prepare('INSERT INTO families(family_id,created_at_ms) VALUES(?,?)').run(familyId, now);
  for (const member of ['a','b','c']) {
    db.sqlite.prepare('INSERT INTO family_accounts(family_id,account_blind_id,updated_at_ms) VALUES(?,?,?)').run(familyId,member,now);
  }
  async function connect() {
    const ns = await createNodeFamilyHubNamespace({dataDir, FamilyHubDOClass:FamilyHubDO});
    ns.bindEnv({DB:db, __TEST_NOW_MS:() => now});
    return ns;
  }
  ns = await connect();
  if (!onDisk) t.after(close);
  ns.get(ns.idFromName(familyId));
  const hub = ns.entries.get(familyId).instance;
  let serial = 0;
  async function emit(totalTokens, hash, changes = {}) {
    const event = {eventId:'7'.repeat(64),accountBlindId:'a',bucketId,occurredMinuteMs:now,windowResetAtMs:reset,
      totalTokens,costMicroUsd:totalTokens*10,pricingStatus:'priced',payloadHash:hash.repeat(64),...changes};
    const pulse = {schemaVersion:2,familyId,activeAccountBlindId:'a',knownPolicyRevision:0,eventsBatch:[event],
      leaseAction:{op:'none'},reportingPaused:false,quotaSample:null};
    const result = await hub.handlePulse({familyId,deviceId:'dev',deviceLastFlushedAtMs:0,nonce:`pulse-${++serial}`,pulse},now);
    assert.equal(result.status,200);
    return result.body.ack;
  }
  const totals = () => ['usage_events','usage_rollups_daily','usage_rollups_hourly'].map(table =>
    db.sqlite.prepare(`SELECT COALESCE(SUM(total_tokens),0) AS n FROM ${table}`).get().n);
  return {db,hub,emit,totals, restart:async () => { ns.close(); ns = await connect(); return ns; }};
}

test('Q09/Q10/Q20/Q21 lost commit acknowledgement, moves, replay and device erasure', async t => {
  const {db,hub,emit,totals} = await fixture(t);
  await emit(100,'a');
  const batch = db.batch.bind(db);
  db.batch = async statements => { await batch(statements); throw new Error('lost acknowledgement'); };
  await assert.rejects(hub.alarm(), /lost acknowledgement/);
  db.batch = batch;
  await Promise.all([hub.alarm(), hub.alarm()]);
  assert.deepEqual(totals(), [100,100,100]);
  await emit(160,'b',{bucketId:'3p-5h'});
  await hub.alarm();
  assert.equal((await emit(100,'a')).unchanged, 1);
  await hub.alarm();
  assert.deepEqual(totals(), [160,160,160]);
  await emit(80,'c');
  await hub.alarm();
  assert.deepEqual(totals(), [80,80,80]);
  await hub.eraseDevice('dev',undefined,now+1);
  await eraseDeviceFromD1(db,familyId,'dev',now+1);
  assert.deepEqual(totals(), [0,0,0]);
});

test('U07/U08 persisted alarm wakes before first request and retries after failure', async t => {
  const {db,emit,restart,totals} = await fixture(t, true);
  await emit(100,'a');
  const ns = await restart();
  const batch = db.batch.bind(db);
  db.batch = async () => { throw new Error('temporary'); };
  await assert.rejects(ns.runDueAlarms(now+600_000), /temporary/);
  db.batch = batch;
  assert.equal(await ns.runDueAlarms(now+660_000), 1);
  assert.deepEqual(totals(), [100,100,100]);
});

test('V01/V02 one pending vote per window and exclusive expiration boundary', async t => {
  const {db} = await fixture(t);
  const request = (grantId,nowMs) => createMajorityGrant(db,{grantId,familyId,nowMs,accountBlindId:'a',
    bucketId:'gemini-weekly',windowResetAtMs:reset,extraPpm:50_000,e2eeReasonBlob:null});
  const grants = await Promise.all([request('one',now), request('two',now)]);
  assert.equal(grants.filter(g=>g.ok).length, 1);
  const {grantId, expiresAtMs} = grants.find(g=>g.ok).grant;
  assert.equal((await request('early',expiresAtMs-1)).ok,false);
  assert.equal((await request('next',expiresAtMs)).ok,true);
  const pending = await listGrantsWithVotes(db,{familyId,nowMs:expiresAtMs,pendingOnly:true});
  assert.deepEqual(pending.map(g=>g.grantId), ['next']);
  const stale = await castMajorityGrantVote(db,{familyId,grantId,voterAccountBlindId:'b',vote:'approve',nowMs:expiresAtMs});
  assert.equal(stale.errorCode,'grant_expired');
});

test('Q22 duplicate meter order and 7d alias', () => {
  for (const values of [[0,1],[1,0]]) {
    const buckets = values.map(remainingFraction => ({bucketId,remainingFraction,resetTime:new Date(reset).toISOString()}));
    buckets.push({...buckets[0],bucketId:'gemini-7d'});
    const result = normalizeOfficialQuotaBuckets({response:{groups:[{buckets}]}},now);
    assert.equal(result.length,2);
    assert.equal(result.find(b=>b.bucketId===bucketId).remainingPpm,0);
    assert.equal(result.find(b=>b.bucketId==='gemini-7d').window,'7d');
  }
});

test('P11/P12 large optional reports and HTTP 413 cannot quarantine healthy events', async t => {
  const {privateKey} = await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
  const account = 'a'.repeat(64);
  const rows = [1,2,3].map(id => {
    const eventId = String(id).repeat(64);
    return {eventId,event:{eventId,accountBlindId:account,bucketId,occurredMinuteMs:now,windowResetAtMs:reset,
      totalTokens:100,costMicroUsd:10,pricingStatus:'priced',payloadHash:'8'.repeat(64),e2eeDetailBlob:null}};
  });
  const counts = [];
  const ctx = {familyId:crypto.randomUUID(),deviceId:crypto.randomUUID(),ed25519PrivateKey:privateKey,
    auditFilePath:join(temporaryFolder(t),'audit.jsonl'),detectSystemProxy:false,hubApiBaseUrl:'https://sample.invalid',
    fetchImpl:async (_,opt) => {
      assert.ok(Buffer.byteLength(opt.body) < 52_000);
      const n = JSON.parse(opt.body).eventsBatch.length;
      counts.push(n);
      if (n>1) return Response.json({error:'too_large'},{status:413});
      return Response.json({accountMatched:true,accessPolicy:'authorized',policyRevision:1,serverTimeMs:now,
        myBucketBudgets:[],peerActiveLeases:[],ack:{inserted:n,updated:0,unchanged:0}});
    }};
  const stateDb = {dequeuePendingOutboundEvents:({limit})=>rows.slice(0,limit),
    markEventIdsDeadLetter:()=>assert.fail('quarantined'), markBatchSynced:batch=>rows.splice(0,batch.length)};
  const ownerSealedModelBlobs = [bucketId,'3p-5h'].map(bucketId=>({bucketId,scopeKey:'2026-12-16',scopeType:'daily',
    sealedModelBlob:'s1.'+'a'.repeat(100)+'.'+'b'.repeat(16)+'.'+'c'.repeat(31500)}));
  const result = await sendStatelessSyncPulse({ctx,mode:'authorized_family',activeAccountBlindId:account,
    knownPolicyRevision:0,buckets:[],stateDb,nowMs:now,ownerSealedModelBlobs});
  assert.deepEqual(counts,[3,2,1,1,1]);
  assert.equal(result.syncedEventsCount,3);
  assert.equal(rows.length,0);
});
