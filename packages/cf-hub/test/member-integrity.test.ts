import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeMemberIntegrity, MEMBER_IDLE_WINDOW_MS } from "../src/d1-storage.ts";

test("member integrity uses the status and version of one current active device and flags issueOnOtherDevice", () => {
  const now = Date.now();
  const current = {
    status: "active",
    integrityStatus: "verified" as const,
    clientVersion: "0.8.0",
    lastIntegrityAtMs: now,
  };
  const previous = {
    ...current,
    integrityStatus: "state_tampered" as const,
    clientVersion: "0.7.4",
    lastIntegrityAtMs: now - 1000,
  };
  const stale = {
    ...previous,
    lastIntegrityAtMs: now - MEMBER_IDLE_WINDOW_MS - 1,
  };
  assert.deepEqual(summarizeMemberIntegrity([current, previous], now), {
    integrityStatus: "state_tampered",
    clientVersion: "0.7.4",
    activeDeviceCount: 2,
    latestClientVersion: "0.8.0",
    issueOnOtherDevice: true,
  });
  assert.deepEqual(summarizeMemberIntegrity([current, stale], now), {
    integrityStatus: "verified",
    clientVersion: "0.8.0",
    activeDeviceCount: 2,
    latestClientVersion: "0.8.0",
    issueOnOtherDevice: false,
  });
  assert.equal(summarizeMemberIntegrity([stale], now).integrityStatus, "unknown");
  assert.equal(
    summarizeMemberIntegrity([current, { ...previous, status: "revoked" }], now)
      .integrityStatus,
    "verified",
  );
  assert.equal(
    summarizeMemberIntegrity([current, { ...previous, status: "revoked" }], now)
      .activeDeviceCount,
    1,
  );
  const selfMismatch = summarizeMemberIntegrity(
    [{ ...current, integrityStatus: "mismatch" }],
    now,
  );
  assert.equal(selfMismatch.integrityStatus, "mismatch");
  assert.equal(selfMismatch.issueOnOtherDevice, false);
});
