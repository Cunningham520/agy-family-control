import assert from "node:assert/strict";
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

    // Persistent file-backed D1 adapter applies 0001..0006 once, and is idempotent on restart
    const tmpDir = mkdtempSync(join(tmpdir(), "agy-server-node-test-"));
    const dbPath = join(tmpDir, "hub.db");
    try {
      const d1First = await createD1SqliteAdapter({ dbPath });
      assert.ok(d1First.appliedMigrations.length >= 6);
      assert.ok(
        d1First.appliedMigrations.includes("0006_v7_hardening_forensics.sql"),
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
});
