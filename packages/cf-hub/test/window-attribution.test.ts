import {test} from "node:test";
import assert from "node:assert/strict";
import {canEnforceMemberEstimate, reconcileWindowUsage, settleWindowUsage} from "../src/family-hub-do.ts";

test("estimates are bounded by the official same-window meter without distributing unexplained drops", () => {
  const a = {account_blind_id:"a",window_reset_at_ms:1797342300000,used_estimated_ppm:482390,
    official_rem_ppm:831767, official_sampled_at_ms:1000, updated_at_ms:1001};
  const old = {...a,account_blind_id:"other",official_sampled_at_ms:2000,official_rem_ppm:0,window_reset_at_ms:1797324300000};
  assert.equal(reconcileWindowUsage([a,old]).used.get("a"),168233);
  const b = {...a,account_blind_id:"b",used_estimated_ppm:100000};
  const split = reconcileWindowUsage([{...a,used_estimated_ppm:300000,official_rem_ppm:800000}, {...b,official_rem_ppm:800000}]);
  assert.equal(split.used.get("a"),150000);
  assert.equal(split.used.get("b"),50000);
  assert.equal(reconcileWindowUsage([{...b,official_rem_ppm:50000}]).used.get("b"),100000);
  assert.equal(reconcileWindowUsage([{...a,official_rem_ppm:null}]).used.get("a"),0);
});


test("a delayed cost pulse never refreshes the official sample or creates a new 5h lock", () => {
  const now = 1797342300000;
  const reset = now + 90 * 60_000;
  const age = 3_722_000;
  const row = {account_blind_id:"a", window_reset_at_ms:reset, used_estimated_ppm:258489,
    official_rem_ppm:923876, official_sampled_at_ms:now-age, updated_at_ms:now-age};
  const costOnly = {...row,account_blind_id:"b",official_rem_ppm:600000,updated_at_ms:now,used_estimated_ppm:0};
  const result = reconcileWindowUsage([costOnly, row]);
  assert.equal(result.used.get("a"),76124);
  assert.equal(result.sampledAt,now-age);
  assert.equal(canEnforceMemberEstimate("gemini-5h",reset,result.sampledAt,now),false);
  assert.equal(canEnforceMemberEstimate("gemini-5h",reset,result.sampledAt,now,now-60000),false);
  assert.equal(canEnforceMemberEstimate("gemini-5h",reset,result.sampledAt,now,now-age),true);
  assert.equal(canEnforceMemberEstimate("gemini-5h",reset,result.sampledAt,now,now-5*3600000),false);
  assert.equal(canEnforceMemberEstimate("gemini-5h",reset,now,now),true);
});

const bucket = "gemini-weekly";
const start = 1_800_000_000_000;
const rows = (minute: number, used: number, costs: number[]) =>
  costs.map((cost, i) => ({
    account_blind_id: String(i),
    window_reset_at_ms: start + 5 * 86_400_000,
    used_cost_micro_usd: cost * 800,
    used_estimated_ppm: cost,
    official_rem_ppm: 1_000_000 - used,
    official_sampled_at_ms: start + minute * 60_000,
    updated_at_ms: start + minute * 60_000,
  }));

test("Q52 upgrades in place, preserves delayed personal work across a rebound and repeated reads", () => {
  const initial = rows(0, 290_000, [210_000, 400_000]);
  const seed = settleWindowUsage(initial, 0, bucket, null);
  assert.deepEqual(seed.used, reconcileWindowUsage(initial, 0, bucket).used);
  const flat = settleWindowUsage(rows(1, 290_000, [250_000, 400_000]), 0, bucket, seed.positions);
  assert.deepEqual(flat.used, seed.used);
  const rebound = rows(2, 280_003, [250_000, 400_000]);
  const lower = settleWindowUsage(rebound, 0, bucket, flat.positions);
  assert.equal(lower.reported, 280_003);
  assert.deepEqual(settleWindowUsage(rebound, 0, bucket, lower.positions).positions, lower.positions);
  const after = settleWindowUsage(rows(65, 320_003, [250_000, 400_000]), 0, bucket, lower.positions);
  assert.equal(after.used.get("0"), lower.used.get("0")! + 40_000);
  assert.equal(after.used.get("1"), lower.used.get("1"));
  const unknown = settleWindowUsage(rows(67, 370_003, [250_000, 400_000]), 0, bucket, after.positions);
  assert.deepEqual(unknown.used, after.used);
});

test("Q52 does not count a change to automatic pricing as a member action", () => {
  const initial = rows(0, 160_000, [100_000, 60_000]);
  const seed = settleWindowUsage(initial, 0, bucket, []);
  const repriced = rows(30, 300_000, [120_000, 60_000]).map(row =>
    ({ ...row, used_estimated_ppm: row.used_estimated_ppm * 2 }));
  const after = settleWindowUsage(repriced, 0, bucket, seed.positions, false, 400_000_000);
  assert.equal(after.used.get("0"), 140_000);
  assert.equal(after.used.get("1"), 60_000);
  assert.equal(after.reported, 200_000);
});
