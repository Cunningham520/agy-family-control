import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";

import { backupNodeSqlite } from "../../../scripts/backup-node-sqlite.mjs";
import { createD1SqliteAdapter } from "../src/db-sqlite.mjs";
import {
  canonicalizeDoName,
  createNodeFamilyHubNamespace,
  sanitizeFamilyFilename,
} from "../src/do-sqlite.mjs";
import { extractLastValidIp, startNodeServer } from "../src/server.mjs";

describe("node-ops-ci hardening regressions", () => {
  it("Task 1: graceful shutdown is idempotent and closes idle keep-alive sockets promptly", async () => {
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

  it("Task 2: mints per-process internalRlToken, strips spoofed headers, and extracts accurate client IP per trustProxy mode", async () => {
    const instDirect = await startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath: ":memory:",
      dashboardAdminToken: "ip-test-admin-token-direct-32bytes",
      serverAccessPepper: "ip-test-pepper-direct-32bytes-secret",
      trustProxy: "",
      disableBackgroundJobs: true,
    });
    const instStdProxy = await startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath: ":memory:",
      dashboardAdminToken: "ip-test-admin-token-proxy-32bytes",
      serverAccessPepper: "ip-test-pepper-proxy-32bytes-secret",
      trustProxy: "true",
      disableBackgroundJobs: true,
    });
    const instCfProxy = await startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath: ":memory:",
      dashboardAdminToken: "ip-test-admin-token-cf-32bytes-ok",
      serverAccessPepper: "ip-test-pepper-cf-32bytes-secret-ok",
      trustProxy: "cloudflare",
      disableBackgroundJobs: true,
    });

    try {
      assert.match(instDirect.env.__AGY_NODE_INTERNAL_RL_TOKEN, /^[0-9a-f]{64}$/);
      assert.match(instStdProxy.env.__AGY_NODE_INTERNAL_RL_TOKEN, /^[0-9a-f]{64}$/);
      assert.notEqual(
        instDirect.env.__AGY_NODE_INTERNAL_RL_TOKEN,
        instStdProxy.env.__AGY_NODE_INTERNAL_RL_TOKEN,
      );

      // Verify direct mode strips spoofed CF-Connecting-IP, XFF, and internal RL headers
      const rDirect = await fetch(`http://127.0.0.1:${instDirect.port}/health`, {
        headers: {
          "CF-Connecting-IP": "198.51.100.77",
          "X-Forwarded-For": "203.0.113.5",
          "X-Real-IP": "203.0.113.6",
          "X-Agy-Internal-Client-Ip": "192.0.2.1",
          "X-Agy-Internal-Rl-Token": "00".repeat(32),
        },
      });
      assert.equal(rDirect.status, 200);

      // Verify std proxy & cloudflare modes stay healthy with proxy headers
      const rProxy = await fetch(`http://127.0.0.1:${instStdProxy.port}/health`, {
        headers: {
          "CF-Connecting-IP": "198.51.100.88",
          "X-Forwarded-For": "203.0.113.10, 10.0.0.1",
        },
      });
      assert.equal(rProxy.status, 200);

      const rCf = await fetch(`http://127.0.0.1:${instCfProxy.port}/health`, {
        headers: {
          "CF-Connecting-IP": "198.51.100.99",
        },
      });
      assert.equal(rCf.status, 200);

      // Verify rightmost valid IP is extracted from X-Forwarded-For (prevents leftmost spoofing)
      assert.equal(extractLastValidIp("1.2.3.4, 203.0.113.9"), "203.0.113.9");
      assert.equal(extractLastValidIp("1.2.3.4, not-an-ip, 203.0.113.9, garbage"), "203.0.113.9");
      assert.equal(extractLastValidIp("::ffff:198.51.100.7"), "198.51.100.7");
      assert.equal(extractLastValidIp("   , invalid "), "");

      // Live E2E proof: rotating spoofed leftmost XFF IP still shares rightmost 203.0.113.9 RL bucket
      for (let i = 1; i <= 10; i++) {
        const res = await fetch(`http://127.0.0.1:${instStdProxy.port}/api/v1/agent/enroll`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "CF-Connecting-IP": `198.51.100.${i}`,
            "X-Forwarded-For": `1.2.3.${i}, 203.0.113.9`,
          },
          body: "{}",
        });
        assert.notEqual(res.status, 429, `Attempt ${i} should not be rate-limited yet`);
      }
      const blocked = await fetch(`http://127.0.0.1:${instStdProxy.port}/api/v1/agent/enroll`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "198.51.100.250",
          "X-Forwarded-For": "9.9.9.9, 203.0.113.9",
        },
        body: "{}",
      });
      assert.equal(blocked.status, 429, "11th request sharing rightmost XFF IP 203.0.113.9 MUST return 429");

      const otherClient = await fetch(`http://127.0.0.1:${instStdProxy.port}/api/v1/agent/enroll`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": "1.2.3.1, 198.51.100.42",
        },
        body: "{}",
      });
      assert.notEqual(otherClient.status, 429, "Distinct rightmost XFF IP 198.51.100.42 must have its own bucket");

      // Inspect server.mjs source contract to verify exact stripping/injection behavior
      const serverSrc = readFileSync(
        join(import.meta.dirname, "..", "src", "server.mjs"),
        "utf8",
      );
      assert.ok(serverSrc.includes('"x-agy-internal-client-ip"'));
      assert.ok(serverSrc.includes('"x-agy-internal-rl-token"'));
      assert.ok(serverSrc.includes('headers.delete("cf-connecting-ip")'));
      assert.ok(serverSrc.includes('headers.set("X-Agy-Internal-Client-Ip", clientIp)'));
      assert.ok(serverSrc.includes('headers.set("X-Agy-Internal-Rl-Token", internalRlToken)'));
      assert.ok(serverSrc.includes("extractLastValidIp"));
    } finally {
      await Promise.all([instDirect.close(), instStdProxy.close(), instCfProxy.close()]);
    }
  });

  it("Task 4: canonicalizes DO names, avoids filename collisions across case/punctuation, closes quiescent handles at startup, and evicts idle entries", async () => {
    assert.equal(canonicalizeDoName("  fam-1  "), "fam-1");
    assert.equal(canonicalizeDoName(""), "default");

    // Existing canonical lowercase UUIDs keep exact filenames (zero breaking migration)
    const uuid = "c8fc09ce-8c07-4edf-88e8-952a76e95827";
    assert.equal(sanitizeFamilyFilename(uuid), uuid);

    // Distinct names differing only in case or punctuation get distinct hashed filenames
    const fUpper = sanitizeFamilyFilename("FamAlpha");
    const fLower = sanitizeFamilyFilename("famalpha");
    const fDot = sanitizeFamilyFilename("fam.alpha");
    const fColon = sanitizeFamilyFilename("fam:alpha");
    assert.equal(new Set([fUpper, fLower, fDot, fColon]).size, 4);
    assert.equal(fLower, "famalpha");
    assert.match(fUpper, /^famalpha-[0-9a-f]{12}$/);

    const tmpDir = mkdtempSync(join(tmpdir(), "agy-do-evict-test-"));
    try {
      class TestDO {
        constructor(state) {
          this.state = state;
          this.state.storage.sql.exec(
            "CREATE TABLE IF NOT EXISTS pending_d1_flush (id INTEGER PRIMARY KEY)",
          );
        }
        async fetch(req) {
          const u = new URL(req.url);
          const fid = u.searchParams.get("fid");
          if (fid) await this.state.storage.put("meta:family_id", fid);
          if (u.searchParams.get("alarm") === "1") {
            await this.state.storage.setAlarm(Date.now() + 60_000);
          }
          if (u.searchParams.get("ws") === "1") {
            this.state.acceptWebSocket({ closed: false, readyState: 1, close() {} }, []);
          }
          return Response.json({ ok: true });
        }
        async alarm() {}
      }

      const ns1 = await createNodeFamilyHubNamespace({
        dataDir: tmpDir,
        FamilyHubDOClass: TestDO,
      });
      await ns1.get(ns1.idFromName("  quiet-fam  ")).fetch("https://do.internal/?fid=quiet-fam");
      await ns1.get(ns1.idFromName("alarm-fam")).fetch("https://do.internal/?fid=alarm-fam&alarm=1");
      await ns1.get(ns1.idFromName("ws-fam")).fetch("https://do.internal/?fid=ws-fam&ws=1");
      assert.equal(ns1.entries.size, 3);

      // Eviction must NOT drop alarm-fam or ws-fam even when aged past idleMs
      const future = Date.now() + 60 * 60 * 1000;
      const evicted = ns1.evictIdleEntries({ nowMs: future, idleMs: 30 * 60 * 1000 });
      assert.equal(evicted, 1);
      assert.equal(ns1.entries.has("quiet-fam"), false);
      assert.equal(ns1.entries.has("alarm-fam"), true);
      assert.equal(ns1.entries.has("ws-fam"), true);

      // Verify PASSIVE checkpoint runs without throwing
      ns1.checkpointAll("PASSIVE");
      ns1.close();

      // Restart: bindEnv must ONLY keep open alarm-fam (ws-fam & quiet-fam are quiescent on disk)
      const ns2 = await createNodeFamilyHubNamespace({
        dataDir: tmpDir,
        FamilyHubDOClass: TestDO,
      });
      ns2.bindEnv({});
      assert.equal(ns2.entries.has("alarm-fam"), true);
      assert.equal(ns2.entries.has("quiet-fam"), false);
      assert.equal(ns2.entries.has("ws-fam"), false);
      ns2.close();
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("Task 5: /health returns 503 db_error when DB fails, and backup-node-sqlite.mjs creates verified online snapshots + SHA256SUMS.txt", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "agy-backup-test-"));
    const dbPath = join(tmpDir, "agy-family-control.db");
    const doDir = join(tmpDir, "do-state");
    const backupDir = join(tmpDir, "backup-out");

    try {
      const inst = await startNodeServer({
        port: 0,
        host: "127.0.0.1",
        dbPath,
        dashboardAdminToken: "health-backup-test-admin-token-32b",
        serverAccessPepper: "health-backup-test-pepper-32bytes-ok",
        disableBackgroundJobs: true,
      });

      try {
        // Healthy probe returns 200
        const okRes = await fetch(`http://127.0.0.1:${inst.port}/health`);
        assert.equal(okRes.status, 200);

        // Create a real DO file inside do-state while server is running
        const stub = inst.doNs.get(inst.doNs.idFromName("backup-fam-1"));
        await stub.fetch("https://do.internal/ping");

        // Perform live ONLINE backup without closing server
        const result = await backupNodeSqlite({ dbPath, outDir: backupDir, doStateDir: doDir });
        assert.equal(result.ok, true);
        assert.ok(result.files.length >= 2, `Expected main DB + DO DB, got ${result.files.length}`);
        assert.equal(existsSync(result.checksumsPath), true);

        const sumsText = readFileSync(result.checksumsPath, "utf8");
        for (const f of result.files) {
          const snapPath = join(backupDir, f.relPath);
          assert.equal(existsSync(snapPath), true);
          const actualHash = createHash("sha256").update(readFileSync(snapPath)).digest("hex");
          assert.equal(actualHash, f.sha256);
          assert.ok(sumsText.includes(`${actualHash}  ${f.relPath}`));
          const ro = new DatabaseSync(snapPath, { readOnly: true });
          try {
            assert.equal(ro.prepare("PRAGMA integrity_check;").get().integrity_check, "ok");
          } finally {
            ro.close();
          }
        }

        // Simulate DB failure -> /health and /healthz must return 503 { ok: false, status: "db_error" }
        const origPrepare = inst.d1.sqlite.prepare.bind(inst.d1.sqlite);
        inst.d1.sqlite.prepare = () => {
          throw new Error("simulated_db_failure");
        };
        try {
          const failRes = await fetch(`http://127.0.0.1:${inst.port}/health`);
          assert.equal(failRes.status, 503);
          assert.deepEqual(await failRes.json(), { ok: false, status: "db_error" });
          const failResZ = await fetch(`http://127.0.0.1:${inst.port}/healthz`);
          assert.equal(failResZ.status, 503);
        } finally {
          inst.d1.sqlite.prepare = origPrepare;
        }
      } finally {
        await inst.close();
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
