import {test} from "node:test";
import assert from "node:assert/strict";
import {canEnforceMemberEstimate, reconcileWindowUsage} from "../src/family-hub-do.ts";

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
