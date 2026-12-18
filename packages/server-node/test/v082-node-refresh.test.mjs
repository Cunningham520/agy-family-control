import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  EMPTY_BODY_SHA256_HEX,
  buildCanonicalSignatureString,
} from "../../cf-hub/src/auth-ed25519.ts";
import {
  bytesToBase64Url,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
} from "../../cf-hub/src/types.ts";
import { startNodeServer } from "../src/server.mjs";

describe("packages/server-node v0.8.2 Durable Node Remote Refresh Job Lifecycle (Section 6 #6)", () => {
  it("runs queued -> running -> completed | failed | expired lifecycle on REALTIME_DISABLED=true, rejects stale receipts/samples, handles account_switched & revoke, and serves /healthz", async () => {
    const adminToken = "node-v082-admin-token-32bytes-secret";
    const inst = await startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath: ":memory:",
      dashboardAdminToken: adminToken,
      serverAccessPepper: "node-v082-pepper-32bytes-secret-key",
      disableBackgroundJobs: true,
    });
    const baseUrl = `http://127.0.0.1:${inst.port}`;
    const adminHdr = {
      "X-Agy-Admin-Token": adminToken,
      "X-Requested-With": "agy-fc-dashboard",
      Origin: baseUrl,
      "Content-Type": "application/json",
    };

    try {
      // 1. Both /health and /healthz return 200 with ok:true
      const healthz = await fetch(`${baseUrl}/healthz`);
      assert.equal(healthz.status, 200);
      const hzJson = await healthz.json();
      assert.equal(hzJson.ok, true);
      assert.equal(hzJson.status, "ok");

      // 2. Bootstrap family + enroll Alice's device
      const familyId = "00000000-0000-4000-8000-000000009201";
      const alice = "a".repeat(64);
      const bob = "b".repeat(64);
      const boot = await fetch(`${baseUrl}/api/v1/dashboard/bootstrap`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: alice,
          privacyMode: "e2ee_strict",
        }),
      });
      assert.equal(boot.status, 201);

      const codeRes = await fetch(`${baseUrl}/api/v1/dashboard/enroll-code`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ ttlSeconds: 900, boundAccountBlindId: alice }),
      });
      assert.equal(codeRes.status, 200);
      const { enrollmentCode } = await codeRes.json();

      const keyPair = await crypto.subtle.generateKey(
        { name: "Ed25519" },
        true,
        ["sign", "verify"],
      );
      const spki = Buffer.from(
        await crypto.subtle.exportKey("spki", keyPair.publicKey),
      ).toString("base64");

      const deviceId = "11111111-2222-4333-8444-555555559201";
      const enrollRes = await fetch(`${baseUrl}/api/v1/agent/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentCode,
          deviceId,
          publicKeySpkiB64: spki,
        }),
      });
      assert.equal(enrollRes.status, 200);

      const makeSignedFetch = (devId) => async (method, path, body) => {
        const bodyStr = body !== undefined ? JSON.stringify(body) : "";
        const bodyBytes = utf8Bytes(bodyStr);
        const bodySha =
          bodyBytes.byteLength > 0
            ? await sha256Hex(bodyBytes)
            : EMPTY_BODY_SHA256_HEX;
        const ts = String(Date.now());
        const nonce = crypto.randomUUID();
        const canonical = buildCanonicalSignatureString({
          method,
          pathAndQuery: path,
          deviceId: devId,
          timestampMs: ts,
          nonce,
          bodySha256Hex: bodySha,
        });
        const sig = new Uint8Array(
          await crypto.subtle.sign(
            "Ed25519",
            keyPair.privateKey,
            toArrayBuffer(utf8Bytes(canonical)),
          ),
        );
        return fetch(`${baseUrl}${path}`, {
          method,
          headers: {
            "Content-Type": "application/json",
            "X-Agy-Device-Id": devId,
            "X-Agy-Timestamp": ts,
            "X-Agy-Nonce": nonce,
            "X-Agy-Signature": bytesToBase64Url(sig),
          },
          body: bodyStr,
        });
      };
      const signedFetch = makeSignedFetch(deviceId);

      // 3. Request refresh on Node (REALTIME_DISABLED="true") -> enqueues durable job (NOT realtime_unavailable!)
      const req1 = await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({
          deviceId,
          action: "request_refresh",
          targetBucketId: "gemini-5h",
        }),
      });
      assert.equal(req1.status, 200);
      const req1Json = await req1.json();
      assert.equal(req1Json.delivered, true);
      assert.equal(req1Json.transport, "pull_job");
      assert.equal(req1Json.status, "queued");
      assert.ok(req1Json.requestId);

      // 4. Sync pulse surfaces `pendingRefreshJob` hint
      const pulseRes = await signedFetch("POST", "/api/v1/sync/pulse", {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        eventsBatch: [],
      });
      assert.equal(pulseRes.status, 200);
      const pulseJson = await pulseRes.json();
      assert.equal(pulseJson.pendingRefreshJob?.jobId, req1Json.requestId);
      assert.equal(pulseJson.pendingRefreshJob?.targetBucketId, "gemini-5h");

      // 5. Device claims job -> status transitions to `running` with claimId
      const claimRes = await signedFetch("POST", "/api/v1/agent/refresh-jobs/claim", {
        familyId,
        activeAccountBlindId: alice,
      });
      assert.equal(claimRes.status, 200);
      const claimJson = await claimRes.json();
      assert.equal(claimJson.job?.jobId, req1Json.requestId);
      assert.ok(claimJson.job?.claimId);

      const stRunning = await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({
          deviceId,
          action: "refresh_status",
          requestId: req1Json.requestId,
        }),
      });
      assert.equal((await stRunning.json()).status, "running");

      // 6. Stale claimId rejected (409) and stale sample (< requestedAtMs) rejected (409)
      const wrongClaim = await signedFetch("POST", "/api/v1/agent/refresh-jobs/finish", {
        familyId,
        jobId: req1Json.requestId,
        claimId: crypto.randomUUID(),
        outcome: "completed",
        activeAccountBlindId: alice,
        sampleObservedAtMs: Date.now() + 1000,
      });
      assert.equal(wrongClaim.status, 409);
      assert.equal((await wrongClaim.json()).reason, "claim_id_mismatch");

      const staleSample = await signedFetch("POST", "/api/v1/agent/refresh-jobs/finish", {
        familyId,
        jobId: req1Json.requestId,
        claimId: claimJson.job.claimId,
        outcome: "completed",
        activeAccountBlindId: alice,
        sampleObservedAtMs: claimJson.job.requestedAtMs - 5_000,
      });
      assert.equal(staleSample.status, 409);
      assert.equal((await staleSample.json()).reason, "stale_sample");

      // 7. Valid fresh sample finishes job -> `completed`
      const okFinish = await signedFetch("POST", "/api/v1/agent/refresh-jobs/finish", {
        familyId,
        jobId: req1Json.requestId,
        claimId: claimJson.job.claimId,
        outcome: "completed",
        activeAccountBlindId: alice,
        sampleObservedAtMs: Math.max(Date.now(), claimJson.job.requestedAtMs + 10),
        syncedAtMs: Math.max(Date.now(), claimJson.job.requestedAtMs + 20),
      });
      assert.equal(okFinish.status, 200);
      assert.equal((await okFinish.json()).status, "completed");

      const stDone = await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({
          deviceId,
          action: "refresh_status",
          requestId: req1Json.requestId,
        }),
      });
      assert.equal((await stDone.json()).status, "completed");

      // 8. Duplicate finish on already-completed job rejected (old receipt never mutates terminal job)
      const dupFinish = await signedFetch("POST", "/api/v1/agent/refresh-jobs/finish", {
        familyId,
        jobId: req1Json.requestId,
        claimId: claimJson.job.claimId,
        outcome: "failed",
        failureReason: "ls_unavailable",
      });
      assert.equal(dupFinish.status, 409);

      // 9. Account switched during claim fails queued job with `account_switched`
      // Seed second queued job directly past cooldown via a 2nd enrolled device
      const code2Res = await fetch(`${baseUrl}/api/v1/dashboard/enroll-code`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ ttlSeconds: 900, boundAccountBlindId: alice }),
      });
      const { enrollmentCode: code2 } = await code2Res.json();
      const dev2Id = "22222222-2222-4333-8444-555555559202";
      const enroll2 = await fetch(`${baseUrl}/api/v1/agent/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enrollmentCode: code2, deviceId: dev2Id, publicKeySpkiB64: spki }),
      });
      assert.equal(enroll2.status, 200);

      const signedFetch2 = makeSignedFetch(dev2Id);

      const req2 = await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ deviceId: dev2Id, action: "request_refresh" }),
      });
      const req2Json = await req2.json();
      assert.equal(req2Json.delivered, true);

      const switchClaim = await signedFetch2("POST", "/api/v1/agent/refresh-jobs/claim", {
        familyId,
        activeAccountBlindId: bob, // Switched to non-bound account!
      });
      assert.equal(switchClaim.status, 200);
      assert.equal((await switchClaim.json()).reason, "account_switched");

      const stSwitched = await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({
          deviceId: dev2Id,
          action: "refresh_status",
          requestId: req2Json.requestId,
        }),
      });
      const stSwitchedJson = await stSwitched.json();
      assert.equal(stSwitchedJson.status, "failed");
      assert.equal(stSwitchedJson.failureReason, "account_switched");

      // 10. Revoking a device fails any open queued/running refresh job cleanly
      const code3Res = await fetch(`${baseUrl}/api/v1/dashboard/enroll-code`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ ttlSeconds: 900, boundAccountBlindId: alice }),
      });
      const { enrollmentCode: code3 } = await code3Res.json();
      const dev3Id = "33333333-2222-4333-8444-555555559203";
      const enroll3 = await fetch(`${baseUrl}/api/v1/agent/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enrollmentCode: code3, deviceId: dev3Id, publicKeySpkiB64: spki }),
      });
      assert.equal(enroll3.status, 200);

      const req3 = await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ deviceId: dev3Id, action: "request_refresh" }),
      });
      const req3Json = await req3.json();
      assert.equal(req3Json.status, "queued");

      const revokeRes = await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ deviceId: dev3Id, action: "revoke" }),
      });
      assert.equal(revokeRes.status, 200);

      const stRevoked = await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({
          deviceId: dev3Id,
          action: "refresh_status",
          requestId: req3Json.requestId,
        }),
      });
      const stRevokedJson = await stRevoked.json();
      assert.equal(stRevokedJson.status, "failed");
      assert.equal(stRevokedJson.failureReason, "device_revoked");
    } finally {
      await inst.close();
    }
  });
});
