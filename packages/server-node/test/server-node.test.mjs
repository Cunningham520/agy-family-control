import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  createD1SqliteAdapter,
  createSqliteAdapter,
} from "../src/db-sqlite.mjs";
import { startNodeServer } from "../src/server.mjs";

describe("packages/server-node Zero-Dep Node 22 SQLite & HTTP Self-Hosting Suite", () => {
  it("1. verifies 4-method SQLite adapter (all/get/run/batch + atomic rollback) and idempotent 0001..0006 D1 migrations", async () => {
    const adapter = await createSqliteAdapter(":memory:");
    try {
      await adapter.run(
        "CREATE TABLE kv_test (k TEXT PRIMARY KEY, v INTEGER NOT NULL)",
      );
      await adapter.batch([
        { sql: "INSERT INTO kv_test (k, v) VALUES (?, ?)", params: ["a", 1] },
        { sql: "INSERT INTO kv_test (k, v) VALUES (?, ?)", params: ["b", 2] },
      ]);
      assert.deepEqual(
        await adapter.get("SELECT k, v FROM kv_test WHERE k = ?", ["a"]),
        { k: "a", v: 1 },
      );
      assert.equal((await adapter.all("SELECT * FROM kv_test")).length, 2);

      // Atomic rollback when second statement violates PRIMARY KEY
      await assert.rejects(() =>
        adapter.batch([
          { sql: "INSERT INTO kv_test (k, v) VALUES (?, ?)", params: ["c", 3] },
          { sql: "INSERT INTO kv_test (k, v) VALUES (?, ?)", params: ["a", 99] },
        ]),
      );
      assert.equal(
        await adapter.get("SELECT * FROM kv_test WHERE k = ?", ["c"]),
        null,
      );
    } finally {
      adapter.close();
    }

    // Persistent file-backed D1 adapter applies 0001..0009 once, and is idempotent on restart
    const tmpDir = mkdtempSync(join(tmpdir(), "agy-server-node-test-"));
    const dbPath = join(tmpDir, "hub.db");
    try {
      const d1First = await createD1SqliteAdapter({ dbPath });
      assert.ok(d1First.appliedMigrations.length >= 9);
      assert.ok(
        d1First.appliedMigrations.includes("0006_v7_hardening_forensics.sql"),
      );
      assert.ok(
        d1First.appliedMigrations.includes("0009_forensics_watermark_dedup.sql"),
      );
      d1First.close();

      const d1Second = await createD1SqliteAdapter({ dbPath });
      assert.deepEqual(d1Second.appliedMigrations, []);
      const row = await d1Second
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'forensics_events'",
        )
        .first();
      assert.equal(row?.name, "forensics_events");
      const swCols = (await d1Second.prepare("PRAGMA table_info(session_watermarks)").all()).results.map((c) => c.name);
      assert.ok(swCols.includes("last_seen_tokens"), "0009 must add session_watermarks.last_seen_tokens");
      const hwCols = (await d1Second.prepare("PRAGMA table_info(usage_bucket_high_water)").all()).results.map((c) => c.name);
      assert.ok(hwCols.includes("last_seen_tokens"), "0009 must add usage_bucket_high_water.last_seen_tokens");
      assert.ok(hwCols.includes("last_seen_cost_micro_usd"), "0009 must add usage_bucket_high_water.last_seen_cost_micro_usd");
      d1Second.close();
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("2. runs full live HTTP self-hosted server end-to-end (/health, ETag 304, bootstrap, singleton 409, enrollment, Ed25519 pulse, alarm flush, member drill-down)", async () => {
    const inst = await startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath: ":memory:",
      dashboardAdminToken: "node-server-test-admin-token-32bytes",
      serverAccessPepper: "node-server-test-pepper-32bytes-secret",
      disableBackgroundJobs: true,
    });
    const baseUrl = `http://127.0.0.1:${inst.port}`;

    try {
      // 1) Health check
      const healthResp = await fetch(`${baseUrl}/health`);
      assert.equal(healthResp.status, 200);
      const healthJson = await healthResp.json();
      assert.equal(healthJson.ok, true);
      assert.equal(healthJson.version, (await import("../../cf-hub/src/security.ts")).HUB_VERSION);

      // 2) Static dashboard HTML + ETag 304 on /app.js
      const htmlResp = await fetch(`${baseUrl}/`);
      assert.equal(htmlResp.status, 200);
      assert.equal(htmlResp.headers.get("cache-control"), "no-store");

      const js1 = await fetch(`${baseUrl}/app.js`);
      assert.equal(js1.status, 200);
      const etag = js1.headers.get("etag");
      assert.ok(etag);
      const js304 = await fetch(`${baseUrl}/app.js`, {
        headers: { "If-None-Match": etag },
      });
      assert.equal(js304.status, 304);

      // 3) Bootstrap family via single-origin HTTP
      const familyId = "12121212-3434-4545-8686-787878787878";
      const alice = "a".repeat(64);
      const adminHeaders = {
        "Content-Type": "application/json",
        "X-Requested-With": "agy-fc-dashboard",
        "X-Agy-Admin-Token": inst.dashboardAdminToken,
        Origin: baseUrl,
      };
      const bootResp = await fetch(`${baseUrl}/api/v1/dashboard/bootstrap`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: alice,
          privacyMode: "e2ee_strict",
        }),
      });
      assert.equal(bootResp.status, 201);

      // Singleton guard rejects second bootstrap
      const bootDup = await fetch(`${baseUrl}/api/v1/dashboard/bootstrap`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          familyId: "23232323-3434-4545-8686-787878787878",
          adminAccountBlindId: "b".repeat(64),
        }),
      });
      assert.equal(bootDup.status, 409);

      // 4) Issue enrollment code & enroll Ed25519 device
      const codeResp = await fetch(`${baseUrl}/api/v1/dashboard/enroll-code`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ ttlSeconds: 3600, boundAccountBlindId: alice }),
      });
      assert.equal(codeResp.status, 200);
      const { enrollmentCode } = await codeResp.json();

      const kp = await crypto.subtle.generateKey("Ed25519", true, [
        "sign",
        "verify",
      ]);
      const spkiB64 = Buffer.from(
        await crypto.subtle.exportKey("spki", kp.publicKey),
      ).toString("base64");
      const deviceId = "34343434-5656-4747-8989-121212121212";
      const enrollResp = await fetch(`${baseUrl}/api/v1/agent/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentCode,
          deviceId,
          publicKeySpkiB64: spkiB64,
        }),
      });
      assert.equal(enrollResp.status, 200);

      // 5) Signed Ed25519 sync pulse + DO alarm flush into SQLite
      const nowMs = Date.now();
      const pulseBody = JSON.stringify({
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        eventsBatch: [
          {
            eventId: "7".repeat(64),
            accountBlindId: alice,
            bucketId: "3p-5h",
            occurredMinuteMs: nowMs,
            windowResetAtMs: nowMs + 5 * 3_600_000,
            totalTokens: 2500,
            costMicroUsd: 120_000,
            pricingStatus: "priced",
            payloadHash: "8".repeat(64),
          },
        ],
      });
      const bodySha = Buffer.from(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pulseBody)),
      ).toString("hex");
      const ts = String(nowMs);
      const nonce = "node-e2e-nonce-1";
      const canonical = [
        "agy-fc-sig-v1",
        "POST",
        "/api/v1/sync/pulse",
        deviceId.toLowerCase(),
        ts,
        nonce,
        bodySha,
      ].join("\n");
      const sigB64Url = Buffer.from(
        await crypto.subtle.sign(
          "Ed25519",
          kp.privateKey,
          new TextEncoder().encode(canonical),
        ),
      ).toString("base64url");

      const pulseResp = await fetch(`${baseUrl}/api/v1/sync/pulse`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Agy-Device-Id": deviceId,
          "X-Agy-Timestamp": ts,
          "X-Agy-Nonce": nonce,
          "X-Agy-Signature": sigB64Url,
        },
        body: pulseBody,
      });
      assert.equal(pulseResp.status, 200);
      const pulseJson = await pulseResp.json();
      assert.equal(pulseJson.ack.inserted, 1);

      // Trigger DO alarm -> flushes into Node SQLite daily + hourly rollups!
      await inst.runAlarmsNow(true);

      // 6) Member Detail Drill-Down API confirms flushed hourly24h & daily7d!
      const detailResp = await fetch(
        `${baseUrl}/api/v1/dashboard/members/${alice}/detail`,
        {
          headers: { "X-Agy-Admin-Token": inst.dashboardAdminToken },
        },
      );
      assert.equal(detailResp.status, 200);
      const detailJson = await detailResp.json();
      assert.equal(detailJson.hourly24h.length, 1);
      assert.equal(detailJson.daily7d.length, 1);
      assert.equal(detailJson.daily7d[0].totalTokens, 2500);
    } finally {
      await inst.close();
    }
  });

  it("3. persists scoped read-only grants across restarts, rotates and revokes them over HTTP", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "agy-node-views-"));
    const familyId = "12121212-3434-4545-8686-787878787878";
    const options = {
      host: "127.0.0.1", port: 0, dbPath: join(tmpDir, "hub.db"),
      allowInsecureHttp: "true", disableBackgroundJobs: true,
      dashboardAdminToken: "node-server-test-admin-token-32bytes",
      serverAccessPepper: "node-server-test-pepper-32bytes-secret",
      ephemeralRlSecret: "node-server-test-rl-32bytes-secret", webhookEncryptionKey: "",
    };
    let inst = await startNodeServer(options);
    const origin = () => `http://127.0.0.1:${inst.port}`;
    const endpoint = (name) => `${origin()}/api/v1/dashboard/${name}`;
    const post = (name, body) => fetch(endpoint(name), {
      method: "POST", body: JSON.stringify(body), headers: {
        "X-Requested-With": "agy-fc-dashboard", "Content-Type": "application/json",
        "X-Agy-Admin-Token": options.dashboardAdminToken, Origin: origin(),
      },
    });
    const preview = (code) => fetch(endpoint("usage-preview"), {
      headers: { "X-Agy-View-Code": code, "X-Agy-View-Family": familyId },
    });
    try {
      const boot = await post("bootstrap", { familyId, adminAccountBlindId: "a".repeat(64) });
      assert.equal(boot.status, 201);
      const info = await (await fetch(endpoint("family-info"))).json();
      assert.equal(info.realtimeAvailable, false);
      const issue = await post("view-access", { action: "issue" });
      assert.equal(issue.status, 200);
      const grant = await issue.json();
      assert.ok(grant.expiresAtMs > Date.now() && grant.expiresAtMs <= Date.now() + 900000);
      await inst.close();
      inst = await startNodeServer(options);
      const view = await preview(grant.code);
      assert.equal(view.status, 200);
      assert.equal(view.headers.get("cache-control"), "no-store");
      assert.deepEqual(Object.keys(await view.json()).sort(),
        ["buckets", "familyId", "online", "serverTimeMs", "steps", "todayKey", "tokens"]);
      const next = await (await post("view-access", { action: "issue" })).json();
      assert.equal((await preview(grant.code)).status, 403);
      assert.equal((await preview(next.code)).status, 200);
      assert.equal((await post("view-access", { action: "revoke" })).status, 200);
      assert.equal((await preview(next.code)).status, 403);
    } finally {
      await inst.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("4. verifies v0.8.1 dynamic elastic quota defaults, batch policy sync, manual pool USD calibration pin/reset, and dual-host Node routing", async () => {
    const inst = await startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath: ":memory:",
      dashboardHost: "agy.example.com",
      agentApiHost: "agy-api.example.com",
      trustProxy: "true",
      allowInsecureHttp: "true",
      dashboardAdminToken: "node-server-v081-admin-token-32bytes",
      serverAccessPepper: "node-server-v081-pepper-32bytes-secret",
      disableBackgroundJobs: true,
    });
    assert.equal(inst.env.SINGLE_ORIGIN_MODE, "false");
    assert.equal(inst.env.DASHBOARD_HOST, "agy.example.com");
    assert.equal(inst.env.AGENT_API_HOST, "agy-api.example.com");

    const baseUrl = `http://127.0.0.1:${inst.port}`;
    const dashHeaders = {
      "Content-Type": "application/json",
      "X-Requested-With": "agy-fc-dashboard",
      "X-Agy-Admin-Token": inst.dashboardAdminToken,
      "X-Forwarded-Host": "agy.example.com",
      "X-Forwarded-Proto": "https",
      Origin: "https://agy.example.com",
    };

    try {
      const familyId = "99999999-3434-4545-8686-787878787878";
      const alice = "a".repeat(64);
      const bob = "b".repeat(64);

      // 1) Bootstrap seeds all 4 canonical buckets with 25% / 35% (>=60%) / 40% (tail >50%)
      const bootResp = await fetch(`${baseUrl}/api/v1/dashboard/bootstrap`, {
        method: "POST",
        headers: dashHeaders,
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: alice,
          privacyMode: "e2ee_strict",
        }),
      });
      assert.equal(bootResp.status, 201);

      const aliceDetail1 = await (
        await fetch(`${baseUrl}/api/v1/dashboard/members/${alice}/detail`, {
          headers: dashHeaders,
        })
      ).json();
      assert.equal(aliceDetail1.buckets.length, 4);
      const p3p5h = aliceDetail1.buckets.find((b) => b.bucketId === "3p-5h");
      const p3pW = aliceDetail1.buckets.find((b) => b.bucketId === "3p-weekly");
      assert.equal(p3p5h.allocatedPpm, 250_000);
      assert.equal(p3p5h.burstMaxPpm, 350_000);
      assert.equal(p3p5h.elasticFreezeFloorPpm, 600_000);
      assert.equal(p3p5h.tailBurstMaxPpm, 400_000);
      assert.equal(p3p5h.tailPoolFloorPpm, 500_000);
      assert.equal(p3p5h.tailWindowMinutes, 45);
      assert.equal(p3pW.tailWindowMinutes, 1440);

      // 2) Add Bob and batch-apply custom dynamic elastic rules across all authorized seats
      const addBob = await fetch(`${baseUrl}/api/v1/dashboard/members`, {
        method: "POST",
        headers: dashHeaders,
        body: JSON.stringify({
          accountBlindId: bob,
          role: "member",
          accessPolicy: "authorized",
        }),
      });
      assert.equal(addBob.status, 200);

      const batchPolResp = await fetch(`${baseUrl}/api/v1/dashboard/policies`, {
        method: "PUT",
        headers: dashHeaders,
        body: JSON.stringify({
          applyToAllAuthorized: true,
          policies: [
            {
              accountBlindId: alice,
              bucketId: "3p-weekly",
              allocatedPpm: 250_000,
              burstMaxPpm: 420_000,
              elasticFreezeFloorPpm: 550_000,
              tailBurstMaxPpm: 480_000,
              tailPoolFloorPpm: 450_000,
              tailWindowMinutes: 720,
              hardBlockEnabled: true,
            },
          ],
        }),
      });
      assert.equal(batchPolResp.status, 200);

      const bobDetail = await (
        await fetch(`${baseUrl}/api/v1/dashboard/members/${bob}/detail`, {
          headers: dashHeaders,
        })
      ).json();
      const bobWeekly = bobDetail.buckets.find((b) => b.bucketId === "3p-weekly");
      assert.equal(bobWeekly.allocatedPpm, 250_000);
      assert.equal(bobWeekly.burstMaxPpm, 420_000);
      assert.equal(bobWeekly.elasticFreezeFloorPpm, 550_000);
      assert.equal(bobWeekly.tailBurstMaxPpm, 480_000);
      assert.equal(bobWeekly.tailPoolFloorPpm, 450_000);
      assert.equal(bobWeekly.tailWindowMinutes, 720);

      // 3) Admin manual pool USD calibration pin ($1,800 for Ultra 20x 3p-weekly) & reset back to auto ($800 default)
      const setCalResp = await fetch(`${baseUrl}/api/v1/dashboard/pool-calibration`, {
        method: "POST",
        headers: dashHeaders,
        body: JSON.stringify({
          op: "set",
          bucketId: "3p-weekly",
          fullPoolMicroUsd: 1_800_000_000,
        }),
      });
      assert.equal(setCalResp.status, 200);
      const setCalJson = await setCalResp.json();
      assert.equal(setCalJson.ok, true);
      assert.equal(setCalJson.manualOverride, true);
      assert.equal(setCalJson.medianFullPoolMicroUsd, 1_800_000_000);

      const summaryAfterPin = await (
        await fetch(`${baseUrl}/api/v1/dashboard/summary`, { headers: dashHeaders })
      ).json();
      const pinnedWeekly = summaryAfterPin.calibrations.find(
        (c) => c.bucketId === "3p-weekly",
      );
      assert.equal(pinnedWeekly.manualOverride, true);
      assert.equal(pinnedWeekly.medianFullPoolMicroUsd, 1_800_000_000);

      const resetCalResp = await fetch(`${baseUrl}/api/v1/dashboard/pool-calibration`, {
        method: "POST",
        headers: dashHeaders,
        body: JSON.stringify({
          op: "reset",
          bucketId: "3p-weekly",
        }),
      });
      assert.equal(resetCalResp.status, 200);
      const resetCalJson = await resetCalResp.json();
      assert.equal(resetCalJson.manualOverride, false);
      assert.equal(resetCalJson.medianFullPoolMicroUsd, 800_000_000);

      // 4) Dual-host isolation rejects browser Origin on agent API host (403) and dashboard routes without Origin (404)
      const wrongHostBrowserResp = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: {
          ...dashHeaders,
          "X-Forwarded-Host": "agy-api.example.com",
        },
      });
      assert.equal(wrongHostBrowserResp.status, 403);

      const { Origin: _omitOrigin, ...nonBrowserHeaders } = dashHeaders;
      const wrongHostNonBrowserResp = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: {
          ...nonBrowserHeaders,
          "X-Forwarded-Host": "agy-api.example.com",
        },
      });
      assert.equal(wrongHostNonBrowserResp.status, 404);
    } finally {
      await inst.close();
    }
  });

  it("5. verifies evaluateWebDynamicBucketPolicy fixed-share tail guard and 3-stage elastic parity", async () => {
    const { DASHBOARD_JS } = await import("../../cf-hub/src/web-assets.ts");
    const spaMod = await import(
      `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`
    );
    const nowMs = 1_800_000_000_000;

    // Fixed share (allocated = burst = tailBurst = 25%) inside tail window must NEVER mark tailReleaseActive
    const fixedExplicit = spaMod.evaluateWebDynamicBucketPolicy({
      bucketId: "3p-5h",
      allocatedPpm: 250_000,
      burstMaxPpm: 250_000,
      elasticFreezeFloorPpm: 600_000,
      tailBurstMaxPpm: 250_000,
      tailPoolFloorPpm: 500_000,
      tailWindowMinutes: 45,
      poolOfficialRemainingPpm: 750_000,
      windowResetAtMs: nowMs + 20 * 60_000,
      nowMs,
    });
    assert.equal(fixedExplicit.tailReleaseActive, false);
    assert.equal(fixedExplicit.burstMaxPpm, 250_000);

    // Fixed share (allocated = burst = 25%) with omitted tailBurstMaxPpm must also stay 25% with tailReleaseActive = false
    const fixedOmittedTail = spaMod.evaluateWebDynamicBucketPolicy({
      bucketId: "3p-5h",
      allocatedPpm: 250_000,
      burstMaxPpm: 250_000,
      elasticFreezeFloorPpm: 600_000,
      poolOfficialRemainingPpm: 750_000,
      windowResetAtMs: nowMs + 20 * 60_000,
      nowMs,
    });
    assert.equal(fixedOmittedTail.tailBurstMaxPpm, 250_000);
    assert.equal(fixedOmittedTail.tailReleaseActive, false);
    assert.equal(fixedOmittedTail.burstMaxPpm, 250_000);

    // Elastic tail-window release overrides 60% freeze floor when 50% < remaining < 60%
    const tailOverride = spaMod.evaluateWebDynamicBucketPolicy({
      bucketId: "3p-5h",
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      elasticFreezeFloorPpm: 600_000,
      tailBurstMaxPpm: 400_000,
      tailPoolFloorPpm: 500_000,
      tailWindowMinutes: 45,
      poolOfficialRemainingPpm: 550_000,
      windowResetAtMs: nowMs + 20 * 60_000,
      nowMs,
    });
    assert.equal(tailOverride.tailReleaseActive, true);
    assert.equal(tailOverride.elasticFrozen, false);
    assert.equal(tailOverride.burstMaxPpm, 400_000);
    assert.equal(tailOverride.effectiveCeilingPpm, 400_000);
  });

  it("6. verifies multi-device integrity attribution (other-device qualifier and older unknown -> Update Needed in zh-CN & en)", async () => {
    const { DASHBOARD_JS } = await import("../../cf-hub/src/web-assets.ts");
    const spaMod = await import(
      `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`
    );

    // Single older device with unknown status renders Update Needed (amber), never Files Modified
    const zhOld = spaMod.describeIntegrityBadge("unknown", "0.7.9", {
      lang: "zh-CN",
      hubVersion: "0.8.2",
    });
    assert.equal(zhOld.pillCls, "pill--warn");
    assert.equal(zhOld.text, "旧版待更新 · v0.7.9");

    const enOld = spaMod.describeIntegrityBadge("unknown", "0.7.9", {
      lang: "en",
      hubVersion: "0.8.2",
    });
    assert.equal(enOld.pillCls, "pill--warn");
    assert.equal(enOld.text, "Update Needed · v0.7.9");

    // Multi-device secondary older device carries explicit Other device (vX.Y.Z) qualifier
    const zhOther = spaMod.describeIntegrityBadge("unknown", "0.7.9", {
      lang: "zh-CN",
      hubVersion: "0.8.2",
      otherDevice: true,
    });
    assert.equal(zhOther.pillCls, "pill--warn");
    assert.equal(zhOther.text, "其他设备 (v0.7.9) · 旧版待更新");

    const enOther = spaMod.describeIntegrityBadge("unknown", "0.7.9", {
      lang: "en",
      hubVersion: "0.8.2",
      otherDevice: true,
    });
    assert.equal(enOther.pillCls, "pill--warn");
    assert.equal(enOther.text, "Other device (v0.7.9) · Update Needed");

    // Multi-device resolver infers 3 active devices + issueOnOtherDevice when primary PC is verified
    const alice = "a".repeat(64);
    const md = spaMod.resolveMemberMultiDeviceIntegrity(
      {
        accountBlindId: alice,
        integrityStatus: "unknown",
        clientVersion: "0.7.9",
      },
      [
        {
          deviceId: "dev-win-1",
          status: "active",
          boundAccountBlindIds: [alice],
          integrityStatus: "verified",
          clientVersion: "0.8.2",
          lastIntegrityAtMs: 3_000,
        },
        {
          deviceId: "dev-win-2",
          status: "active",
          boundAccountBlindIds: [alice],
          integrityStatus: "verified",
          clientVersion: "0.8.2",
          lastIntegrityAtMs: 2_000,
        },
        {
          deviceId: "dev-linux-3",
          status: "active",
          boundAccountBlindIds: [alice],
          integrityStatus: "unknown",
          clientVersion: "0.7.9",
          lastIntegrityAtMs: 1_000,
        },
      ],
    );
    assert.equal(md.activeDeviceCount, 3);
    assert.equal(md.latestClientVersion, "0.8.2");
    assert.equal(md.issueOnOtherDevice, true);
  });

  it("7. prefers matched Host header over outer relay X-Forwarded-Host behind Caddy while preserving upstream X-Forwarded-Host fallback", async () => {
    const inst = await startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath: ":memory:",
      dashboardHost: "agy.example.com",
      agentApiHost: "agy-api.example.com",
      trustProxy: "true",
      allowInsecureHttp: "true",
      dashboardAdminToken: "node-server-relay-admin-token-32bytes",
      serverAccessPepper: "node-server-relay-pepper-32bytes-secret",
      disableBackgroundJobs: true,
    });

    const rawHttpGet = (path, headers) =>
      new Promise((resolveReq, rejectReq) => {
        const req = http.request(
          { host: "127.0.0.1", port: inst.port, method: "GET", path, headers },
          (res) => {
            const chunks = [];
            res.on("data", (c) => chunks.push(c));
            res.on("end", () =>
              resolveReq({
                status: res.statusCode,
                body: Buffer.concat(chunks).toString("utf8"),
              }),
            );
          },
        );
        req.on("error", rejectReq);
        req.end();
      });

    try {
      // 1) Caddy relay sets `header_up Host agy.example.com` while carrying outer `X-Forwarded-Host: outer-relay.example.net`
      const dashRelay = await rawHttpGet("/", {
        Host: "agy.example.com",
        "X-Forwarded-Host": "outer-relay.example.net",
        "X-Forwarded-Proto": "https",
      });
      assert.equal(dashRelay.status, 200);
      assert.ok(dashRelay.body.includes("agy-family-control"));

      // 2) Caddy relay sets `header_up Host agy-api.example.com` with outer `X-Forwarded-Host` -> `/healthz` returns 200
      const apiRelay = await rawHttpGet("/healthz", {
        Host: "agy-api.example.com",
        "X-Forwarded-Host": "outer-relay.example.net",
        "X-Forwarded-Proto": "https",
      });
      assert.equal(apiRelay.status, 200);
      assert.equal(JSON.parse(apiRelay.body).ok, true);

      // 3) Nginx / upstream proxy sends internal loopback `Host` + configured `X-Forwarded-Host: agy.example.com` -> still routes 200
      const nginxUpstream = await rawHttpGet("/", {
        Host: `127.0.0.1:${inst.port}`,
        "X-Forwarded-Host": "agy.example.com",
        "X-Forwarded-Proto": "https",
      });
      assert.equal(nginxUpstream.status, 200);
      assert.ok(nginxUpstream.body.includes("agy-family-control"));

      // 4) Unconfigured `Host` + unconfigured `X-Forwarded-Host` still rejected (404)
      const unknownBoth = await rawHttpGet("/", {
        Host: "evil.example.net",
        "X-Forwarded-Host": "outer-relay.example.net",
        "X-Forwarded-Proto": "https",
      });
      assert.equal(unknownBoth.status, 404);
    } finally {
      await inst.close();
    }
  });
});
