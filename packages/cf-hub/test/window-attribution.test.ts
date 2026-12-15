import {test} from "node:test";
import assert from "node:assert/strict";
import {reconcileWindowUsage} from "../src/family-hub-do.ts";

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
