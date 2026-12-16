import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {DatabaseSync} from 'node:sqlite';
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
