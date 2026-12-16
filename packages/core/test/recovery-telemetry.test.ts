import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {encodeGenMetadataBlob,encodeStepDirectUsageMetadataBlob} from '../src/protobuf-lite.ts';
import {saveLocalSessionTelemetry,readLocalSessionTelemetry} from '../src/local-session-telemetry.ts';
import {LocalStateDatabase, PERSONAL_BYPASS_ACCOUNT, resolveStepWindowResetAtMs, collectLocalSessionTelemetry} from '../src/index.ts';

test('recovery keeps proven history, isolates gaps across accounts and a return to the same seat', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fc-recovery-'));
  const a = 'a'.repeat(64), b = 'b'.repeat(64);
  let db = new LocalStateDatabase(dir);
  t.after(() => { db.close(); fs.rmSync(dir,{recursive:true,force:true}); });
  db.recordAccountTimelineTransition(a,1000,500);
  db.recordAccountTimelineTransition(a,2000,500);
  db.close();
  db = new LocalStateDatabase(dir);
  db.recordAccountTimelineTransition(a,1_000_000,500);
  assert.equal(db.resolveAccountAtTimestamp(800_000,a),a);
  db.recordAccountTimelineTransition(b,2_000_000,1_750_000);
  assert.equal(db.resolveAccountAtTimestamp(1_000_000,b),a);
  assert.equal(db.resolveAccountAtTimestamp(1_500_000,b),PERSONAL_BYPASS_ACCOUNT);
  assert.equal(db.resolveAccountAtTimestamp(2_000_000,b),b);
  db.recordAccountTimelineTransition(b,3_000_000,2_500_000);
  assert.equal(db.resolveAccountAtTimestamp(2_800_000,b),PERSONAL_BYPASS_ACCOUNT);
  assert.equal(db.resolveAccountAtTimestamp(3_000_000,b),b);
});

test('step at a non-minute reset belongs only to the new short window and the same week', () => {
  const reset = Date.UTC(2026,11,16,2,5,23), hour = 3_600_000;
  const resolve = (at:number, end:number, length:number) => resolveStepWindowResetAtMs(
    Math.floor(at / 60_000) * 60_000,at,end,length);
  for (const delta of [-1,0,1]) {
    assert.equal(resolve(reset+delta, reset+5*hour,5*hour),delta<0 ? reset : reset+5*hour);
    assert.equal(resolve(reset+delta, reset,5*hour),delta<0 ? reset : reset+5*hour);
    assert.equal(resolve(reset+delta, reset+hour,168*hour), reset+hour);
  }
});

test('visible CLI and IDE turns survive the twelve conversation cap before first generation', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(),'fc-visible-'));
  t.after(() => fs.rmSync(home,{recursive:true,force:true}));
  for (let i=0;i<15;i++) {
    const root = ['antigravity-cli','antigravity-ide'][i] ?? 'antigravity';
    const dir = path.join(home,'.gemini',root,'conversations');
    fs.mkdirSync(dir,{recursive:true});
    const file = path.join(dir,`conversation-${i}.db`);
    const db = new DatabaseSync(file);
    db.exec('CREATE TABLE steps(step_type INTEGER); INSERT INTO steps VALUES(1),(2),(3)');
    db.close();
    fs.utimesSync(file,1000+i,1000+i);
  }
  const result = collectLocalSessionTelemetry({userHomeDir:home, visibleConversationIds:['conversation-0','conversation-1']});
  assert.equal(Object.keys(result?.byConversation ?? {}).length,12);
  for (const id of ['conversation-0','conversation-1']) {
    const turn = result?.byConversation?.[id];
    assert.equal(turn?.stepsCount,3);
    assert.equal(turn?.turnsCount,1);
    assert.equal(turn?.generationCount,0);
    assert.equal(turn?.latestSpeedTps,null);
    assert.equal(turn?.contextWindow,null);
  }
});


test('desktop turns, timed tools, checkpoints, weighted stream rates and scoped descendants', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-agents-'));
  t.after(() => fs.rmSync(home, {recursive:true,force:true}));
  const root = path.join(home,'.gemini','antigravity');
  const folder = path.join(root,'conversations');
  fs.mkdirSync(folder,{recursive:true});
  const [main,child,nested,unrelated,missing] = ['1','2','3','4','5'].map(d => d.repeat(8)+'-1111-4111-8111-111111111111');
  const summaries = new DatabaseSync(path.join(root,'conversation_summaries.db'));
  summaries.exec('CREATE TABLE conversation_summaries(conversation_id TEXT,parent_conversation_id TEXT); CREATE TABLE conversation_parents(conversation_id TEXT,parent_id TEXT)');
  const link = summaries.prepare('INSERT INTO conversation_summaries VALUES(?,?)');
  link.run(child,main);link.run(nested,child);link.run(missing,main);link.run(unrelated,null);
  summaries.prepare('INSERT INTO conversation_parents VALUES(?,?)').run(child,main);
  summaries.close();
  for (const [i,id] of [main,child,nested,unrelated].entries()) {
    const db = new DatabaseSync(path.join(folder,id+'.db'));
    db.exec('CREATE TABLE steps(step_type INTEGER,metadata BLOB); CREATE TABLE gen_metadata(idx INTEGER,data BLOB)');
    const step = db.prepare('INSERT INTO steps VALUES (?,?)');
    const gen = db.prepare('INSERT INTO gen_metadata VALUES (?,?)');
    if (id === main) {
      step.run(14,null);step.run(14,null);
      step.run(132,Buffer.from([130,2,2,8,10,66,2,8,13])); // execution 10s to 13s
      step.run(132,Buffer.from([66,2,8,11])); // no start time
      step.run(23,encodeStepDirectUsageMetadataBlob({inputTokens:2,cacheReadTokens:10,outputTokens:3}));
    }
    for (let j=0;j<(i===0?17:1);j++) {
      const count = j===0 ? 80 : 20;
      const usage = {inputTokens:10+i,cacheReadTokens:30,outputTokens:count+10};
      step.run(15,encodeStepDirectUsageMetadataBlob(usage));
      const raw = encodeGenMetadataBlob({...usage,baseModel:'gemini-4-carbon',thinkingTokens:10,responseTokens:count});
      const times = [90,2,8,j===0?3:1,98,2,8,j===0?1:2];
      gen.run(j,Buffer.from([10,raw[1]+times.length,...raw.slice(2),...times]));
    }
    db.close();
  }
  const read = (conversationId:string, nowMs=100) => collectLocalSessionTelemetry({userHomeDir:home,conversationId,visibleOnly:true,nowMs})!;
  const tel = read(main);
  assert.equal(tel.turnsCount,2);assert.equal(tel.stepsCount,22);
  assert.equal(tel.toolTimeMs,3000);assert.equal(tel.timedToolCount,1);assert.equal(tel.toolCount,2);
  assert.equal(tel.cumulativeTokens,130+16*70+15);assert.equal(tel.checkpointTokens,15);
  assert.equal(tel.promptTokens,692);assert.equal(tel.cacheReadTokens,520);assert.equal(tel.cacheHitPct,75.1);
  assert.equal(tel.latestOutputTokens,20);assert.equal(tel.latestSpeedTps,10);assert.equal(tel.peakSpeedTps,80);
  assert.equal(tel.avgSpeedTps,12.1);assert.equal(tel.recentAvgSpeedTps,10);assert.equal(tel.recentSeries.length,16);
  assert.equal(tel.firstTokenLatencyMs,3000);assert.equal(tel.latestTtftMs,1000);assert.equal(tel.modelTimeMs,52000);
  assert.equal(tel.agentStats?.linked,3);assert.equal(tel.agentStats?.missing,1);
  assert.deepEqual(tel.agentStats?.agents.map(a=>a.cumulativeTokens),[131,132]);
  assert.equal(tel.agentStats?.agents[0].turnsCount,0);
  assert.equal(JSON.stringify(tel).includes(unrelated),false);
  const sub = read(child);assert.equal(sub.agentStats?.linked,1);assert.equal(sub.agentStats?.agents[0].cumulativeTokens,132);
  assert.equal(sub.toolTimeMs,null);assert.equal(Object.keys(sub.byConversation!).length,1);
  saveLocalSessionTelemetry(home,tel);saveLocalSessionTelemetry(home,sub);
  saveLocalSessionTelemetry(home,read(main,50));
  const saved=readLocalSessionTelemetry(home)!;
  assert.equal(saved.updatedAtMs,100);assert.equal(saved.byConversation![child].cumulativeTokens,131);
});
