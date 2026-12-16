import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeMemberIntegrity, MEMBER_IDLE_WINDOW_MS } from "../src/d1-storage.ts";

test("member integrity uses the status and version of one current active device",()=>{
  const now=Date.now();
  const current={status:"active",integrityStatus:"verified" as const,clientVersion:"0.8.0",lastIntegrityAtMs:now};
  const previous={...current,integrityStatus:"state_tampered" as const,clientVersion:"0.7.4",lastIntegrityAtMs:now-1000};
  const stale={...previous,lastIntegrityAtMs:now-MEMBER_IDLE_WINDOW_MS-1};
  assert.deepEqual(summarizeMemberIntegrity([current,previous],now),{integrityStatus:"state_tampered",clientVersion:"0.7.4"});
  assert.deepEqual(summarizeMemberIntegrity([current,stale],now),{integrityStatus:"verified",clientVersion:"0.8.0"});
  assert.equal(summarizeMemberIntegrity([stale],now).integrityStatus,"unknown");
  assert.equal(summarizeMemberIntegrity([current,{...previous,status:"revoked"}],now).integrityStatus,"verified");
  assert.equal(summarizeMemberIntegrity([{...current,integrityStatus:"mismatch"}],now).integrityStatus,"mismatch");
});
