import assert from "node:assert/strict";
import http from "node:http";
import { describe, it } from "node:test";
import { startNodeServer } from "../src/server.mjs";

describe("Node Hub lifecycle", () => {
  it("graceful shutdown is idempotent and closes idle keep-alive sockets promptly", async () => {
    const inst = await startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath: ":memory:",
      dashboardAdminToken: "keepalive-test-admin-token-32bytes",
      serverAccessPepper: "keepalive-test-pepper-32bytes-secret",
      disableBackgroundJobs: true,
    });

    const agent = new http.Agent({ keepAlive: true, maxSockets: 2 });
    const status = await new Promise((resolve, reject) => {
      const req = http.get(
        { host: "127.0.0.1", port: inst.port, path: "/health", agent },
        (res) => {
          res.resume();
          res.on("end", () => resolve(res.statusCode));
        },
      );
      req.on("error", reject);
    });
    assert.equal(status, 200);

    const start = Date.now();
    // Repeated concurrent close() calls must share the same closing promise
    const p1 = inst.close();
    const p2 = inst.close();
    assert.strictEqual(p1, p2);
    await Promise.all([p1, p2]);
    const elapsed = Date.now() - start;
    agent.destroy();
    assert.ok(elapsed < 2500, `Expected prompt idle keep-alive shutdown, took ${elapsed}ms`);
  });


  it("checks the migrated DB on authorized health endpoints and preserves host routing", async () => {
    const inst = await startNodeServer({
      port: 0, host: "127.0.0.1", dbPath: ":memory:",
      dashboardAdminToken: "health-fixture-admin-32byte-value",
      serverAccessPepper: "health-fixture-pepper-32byte-value",
      disableBackgroundJobs: true,
    });
    try {
      const health = () => fetch(`http://127.0.0.1:${inst.port}/healthz`);
      assert.equal((await health()).status, 200);
      const indexes = inst.d1.sqlite.prepare("PRAGMA index_list(devices)").all();
      assert.ok(indexes.some(row => row.name === "idx_devices_family_status"));
      inst.d1.sqlite.exec("DROP TABLE _agy_migrations");
      const res = await health();
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { ok: false, status: "db_error" });
    } finally {
      await inst.close();
    }
  });
});
