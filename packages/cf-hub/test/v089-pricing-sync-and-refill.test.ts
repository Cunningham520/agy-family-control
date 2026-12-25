import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { FamilyHubDO } from "../src/family-hub-do.ts";
import { syncPricingCatalogWithD1 } from "../src/pricing-sync.ts";
import { DashboardPoolCalibrationSchema, type Env } from "../src/types.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = resolve(__dirname, "..", "migrations");
const ALL_MIGRATIONS = [
  "0001_init.sql",
  "0002_v2_family_upgrade.sql",
  "0003_v4_family_upgrade.sql",
  "0004_v5_roster_integrity_fairness.sql",
  "0005_key_continuity.sql",
  "0006_v7_hardening_forensics.sql",
  "0007_v8_dynamic_elastic_quota_calibration.sql",
  "0008_v082_experience_reliability.sql",
  "0009_forensics_watermark_dedup.sql",
] as const;

function normParam(v: unknown): SQLInputValue {
  if (v === undefined) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  return v as SQLInputValue;
}

function createTypedD1() {
  const sqlite = new DatabaseSync(":memory:");
  for (const fn of ALL_MIGRATIONS) {
    sqlite.exec(readFileSync(resolve(MIGRATIONS_DIR, fn), "utf8"));
  }
  const makeStmt = (query: string, bound: SQLInputValue[] = []) => ({
    query,
    bound,
    bind(...values: unknown[]) {
      return makeStmt(query, values.map(normParam));
    },
    async first<T = Record<string, unknown>>() {
      const row = sqlite.prepare(query).get(...bound);
      return (row ? { ...row } : null) as T | null;
    },
    async all<T = Record<string, unknown>>() {
      const rows = sqlite.prepare(query).all(...bound);
      return { success: true, results: rows.map((r) => ({ ...r })) as T[] };
    },
    async run() {
      const info = sqlite.prepare(query).run(...bound);
      return { success: true, meta: { changes: Number(info.changes ?? 0) } };
    },
  });
  const db = {
    prepare: (query: string) => makeStmt(query),
    async batch(stmts: Array<{ run: () => Promise<unknown> }>) {
      const out: unknown[] = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  };
  return { sqlite, db };
}

function createTypedDo(env: Env) {
  const sqlite = new DatabaseSync(":memory:");
  const kv = new Map<string, unknown>();
  let alarmMs: number | null = null;
  let txDepth = 0;
  const sql = {
    exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]) {
      const norm = bindings.map(normParam);
      const upper = query.trim().toUpperCase();
      const isQuery =
        upper.startsWith("SELECT") ||
        upper.startsWith("PRAGMA") ||
        /\bRETURNING\b/i.test(query);
      const stmt = sqlite.prepare(query);
      const rows = (isQuery
        ? stmt.all(...norm).map((r) => ({ ...r }))
        : (stmt.run(...norm), [])) as T[];
      return {
        toArray: () => rows,
        one: () => rows[0],
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
  };
  const storage = {
    sql,
    get: async (k: string) => kv.get(k),
    put: async (k: string, v: unknown) => {
      kv.set(k, v);
    },
    delete: async (k: string) => kv.delete(k),
    setAlarm: async (t: number | Date) => {
      alarmMs = typeof t === "number" ? t : t.getTime();
    },
    getAlarm: async () => alarmMs,
    transactionSync: <T>(fn: () => T): T => {
      txDepth += 1;
      const sp = `sp_${txDepth}`;
      sqlite.exec(`SAVEPOINT ${sp}`);
      try {
        const res = fn();
        sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
        return res;
      } catch (err) {
        sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
        sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
        throw err;
      } finally {
        txDepth -= 1;
      }
    },
  };
  const state = {
    id: { toString: () => "test-do" },
    storage,
    waitUntil: (p: Promise<unknown>) => {
      void Promise.resolve(p).catch(() => {});
    },
    setWebSocketAutoResponse: () => {},
    acceptWebSocket: () => {},
    getWebSockets: () => [],
    getTags: () => [],
  };
  const hub = new FamilyHubDO(state as unknown as DurableObjectState, env);
  return { sqlite, hub };
}

function makeModelsDevPayload(gemini4NeonInUsd: number) {
  return {
    google: {
      models: {
        "gemini-4-neon": {
          cost: { input: gemini4NeonInUsd, output: 15, cache_read: 0.15 },
        },
        "gemini-4-carbon": {
          cost: { input: 4, output: 20, cache_read: 0.2 },
        },
        "gemini-helium": {
          cost: { input: 1.5, output: 7.5, cache_read: 0.075 },
        },
      },
    },
    anthropic: {
      models: {
        "claude-sonnet-5-5": {
          cost: { input: 2, output: 10, cache_read: 0.1 },
        },
      },
    },
  };
}

describe("Hub no-op pricing sync guard, small ceiling refill isolation & preserveSamples reset", () => {
  it("1. syncPricingCatalogWithD1 does NOT bump price_catalog_version on ETag change when Antigravity rates are unchanged, and DOES bump on real price change", async () => {
    const { sqlite, db } = createTypedD1();
    const familyId = "00000000-0000-4000-8000-000000009101";
    let nowMs = Date.UTC(2026, 11, 25, 0, 0, 0);
    sqlite
      .prepare("INSERT INTO families (family_id, created_at_ms, price_catalog_version, policy_revision) VALUES (?, ?, 1, 1)")
      .run(familyId, nowMs);

    const env = {
      DB: db,
      __TEST_NOW_MS: () => nowMs,
    } as unknown as Env;

    const origFetch = globalThis.fetch;
    let currentEtag = '"etag-day-1"';
    let currentPayload = makeModelsDevPayload(3.0);
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(currentPayload), {
        status: 200,
        headers: {
          "content-type": "application/json",
          etag: currentEtag,
        },
      })) as typeof fetch;

    try {
      const r1 = await syncPricingCatalogWithD1(env, { force: true, familyId });
      assert.equal(r1.ok, true);
      assert.equal(r1.updated, true);
      assert.equal(r1.priceCatalogVersion, 2);

      // Day 2: ETag changes for unrelated models, extracted Antigravity rates are identical
      nowMs += 25 * 3_600_000;
      currentEtag = '"etag-day-2-unrelated-change"';
      const r2 = await syncPricingCatalogWithD1(env, { force: false, familyId });
      assert.equal(r2.ok, true);
      assert.equal(r2.updated, false, "Identical rates must NOT flag updated=true");
      assert.equal(
        r2.priceCatalogVersion,
        2,
        "Unchanged rates must NOT bump price_catalog_version and wipe calibration_samples_buffer",
      );

      // Day 3: actual rate changes ($3.0 -> $3.5) -> version MUST bump 2 -> 3
      nowMs += 25 * 3_600_000;
      currentEtag = '"etag-day-3-rate-change"';
      currentPayload = makeModelsDevPayload(3.5);
      const r3 = await syncPricingCatalogWithD1(env, { force: false, familyId });
      assert.equal(r3.ok, true);
      assert.equal(r3.updated, true);
      assert.equal(r3.priceCatalogVersion, 3);
    } finally {
      globalThis.fetch = origFetch;
      sqlite.close();
    }
  });

  it("2. isolates small (>=2%) sustained same-reset ceiling refills to 100% while rejecting transient spikes and <2% rolling rebounds", async () => {
    const familyId = "00000000-0000-4000-8000-000000009102";
    const alice = "a".repeat(64);
    const deviceId = "11111111-1111-4111-8111-000000009102";
    const bucketId = "gemini-weekly";

    function runScenario() {
      const { sqlite: d1Sql, db } = createTypedD1();
      let nowMs = Date.UTC(2026, 11, 24, 12, 0, 0);
      d1Sql
        .prepare("INSERT INTO families (family_id, created_at_ms, price_catalog_version, policy_revision) VALUES (?, ?, 1, 1)")
        .run(familyId, nowMs);
      d1Sql
        .prepare("INSERT INTO family_accounts (family_id, account_blind_id, role, access_policy, updated_at_ms) VALUES (?, ?, 'admin', 'authorized', ?)")
        .run(familyId, alice, nowMs);
      d1Sql
        .prepare("INSERT INTO devices (device_id, family_id, public_key_spki_b64, status, created_at_ms, last_flushed_at_ms) VALUES (?, ?, 'mock-pk', 'active', ?, 0)")
        .run(deviceId, familyId, nowMs);
      const env = { DB: db, __TEST_NOW_MS: () => nowMs } as unknown as Env;
      const { sqlite: doSql, hub } = createTypedDo(env);
      let seq = 0;

      const sendPulse = async (remPpm: number, resetAtMs: number, costMicroUsd = 0) => {
        const n = ++seq;
        const res = await hub.handlePulse(
          {
            familyId,
            deviceId,
            deviceLastFlushedAtMs: 0,
            nonce: `n-${n}`,
            pulse: {
              schemaVersion: 2,
              familyId,
              activeAccountBlindId: alice,
              knownPolicyRevision: 1,
              quotaSample: {
                sampledAtMinuteMs: Math.floor(nowMs / 60_000) * 60_000,
                buckets: [{ bucketId, remainingPpm: remPpm, resetAtMs }],
              },
              syncCoverage: {
                scanCompleted: true,
                batchComplete: true,
                usageThroughAtMs: nowMs,
              },
              eventsBatch: costMicroUsd
                ? [
                    {
                      eventId: n.toString(16).padStart(64, "0"),
                      accountBlindId: alice,
                      bucketId,
                      occurredMinuteMs: Math.floor(nowMs / 60_000) * 60_000,
                      windowResetAtMs: resetAtMs,
                      totalTokens: 50_000,
                      costMicroUsd,
                      pricingStatus: "priced",
                      payloadHash: n.toString(16).padStart(64, "0"),
                    },
                  ]
                : [],
              leaseAction: { op: "none" },
              reportingPaused: false,
            },
          },
          nowMs,
        );
        assert.equal(res.status, 200);
        return res.body;
      };

      return {
        doSql,
        sendPulse,
        advanceMs: (ms: number) => {
          nowMs += ms;
        },
        getNowMs: () => nowMs,
        close: () => {
          doSql.close();
          d1Sql.close();
        },
      };
    }

    // Scenario A: Genuine +3.39% refill (966_062 -> 1_000_000) sustained on next minute isolates pre-refill $70.65
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(966_062, resetAt, 70_650_000);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);

        const row = s.doSql
          .prepare("SELECT used_cost_micro_usd FROM window_ledger_live WHERE bucket_id=? AND account_blind_id=?")
          .get(bucketId, alice) as { used_cost_micro_usd: number };
        assert.equal(row.used_cost_micro_usd, 0, "Pre-refill $70.65 must be isolated after sustained 100% refill");

        s.advanceMs(2 * 60_000);
        await s.sendPulse(990_000, resetAt, 10_000_000);
        const postRow = s.doSql
          .prepare("SELECT used_cost_micro_usd FROM window_ledger_live WHERE bucket_id=? AND account_blind_id=?")
          .get(bucketId, alice) as { used_cost_micro_usd: number };
        assert.equal(postRow.used_cost_micro_usd, 10_000_000);
      } finally {
        s.close();
      }
    }

    // Scenario B: Transient 1-minute 100% spike snapping back to 972_000 MUST NOT wipe pre-refill cost
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(970_000, resetAt, 40_000_000);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(972_000, resetAt, 0);

        const row = s.doSql
          .prepare("SELECT used_cost_micro_usd FROM window_ledger_live WHERE bucket_id=? AND account_blind_id=?")
          .get(bucketId, alice) as { used_cost_micro_usd: number };
        assert.equal(row.used_cost_micro_usd, 40_000_000, "Transient spike must NOT trigger refill cutoff");
      } finally {
        s.close();
      }
    }

    // Scenario C: Gradual <2% rolling aging (985_000 -> 1_000_000 = +1.5%) MUST NOT trigger refill cutoff
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(985_000, resetAt, 20_000_000);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);

        const row = s.doSql
          .prepare("SELECT used_cost_micro_usd FROM window_ledger_live WHERE bucket_id=? AND account_blind_id=?")
          .get(bucketId, alice) as { used_cost_micro_usd: number };
        assert.equal(row.used_cost_micro_usd, 20_000_000, "<2% rolling recovery must NOT wipe ledger");
      } finally {
        s.close();
      }
    }
  });

  it("3. pool-calibration reset with preserveSamples=true promotes verified buffer median immediately while default reset wipes to default", async () => {
    assert.equal(
      DashboardPoolCalibrationSchema.safeParse({
        op: "reset",
        bucketId: "3p-weekly",
        preserveSamples: true,
      }).success,
      true,
    );

    const { sqlite: d1Sql, db } = createTypedD1();
    const familyId = "00000000-0000-4000-8000-000000009103";
    const alice = "a".repeat(64);
    const nowMs = Date.UTC(2026, 11, 25, 12, 0, 0);
    d1Sql
      .prepare("INSERT INTO families (family_id, created_at_ms, price_catalog_version, policy_revision) VALUES (?, ?, 2, 1)")
      .run(familyId, nowMs);
    d1Sql
      .prepare("INSERT INTO family_accounts (family_id, account_blind_id, role, access_policy, updated_at_ms) VALUES (?, ?, 'admin', 'authorized', ?)")
      .run(familyId, alice, nowMs);
    const env = { DB: db, __TEST_NOW_MS: () => nowMs } as unknown as Env;
    const { sqlite: doSql, hub } = createTypedDo(env);

    try {
      const setRes = await hub.fetch(
        new Request("https://do.internal/internal/calibrate-pool", {
          method: "POST",
          body: JSON.stringify({
            familyId,
            op: "set",
            bucketId: "3p-weekly",
            fullPoolMicroUsd: 90_000_000,
            actorBlindId: alice,
          }),
        }),
      );
      assert.equal(setRes.status, 200);

      const ins = doSql.prepare(
        `INSERT INTO calibration_samples_buffer
          (sample_id, bucket_id, device_id, implied_full_micro_usd, sampled_at_ms, sample_source, price_catalog_version, interval_start_ms, interval_end_ms)
         VALUES (?, '3p-weekly', 'dev-1', ?, ?, 'full_coverage_verified', 2, ?, ?)`,
      );
      for (let i = 0; i < 5; i++) {
        ins.run(`s-${i}`, 48_000_000 + i * 100_000, nowMs - (5 - i) * 60_000, nowMs - 600_000, nowMs - 60_000);
      }

      // Reset with preserveSamples=true -> immediately adopts $48.2M median without wiping buffer
      const preserveRes = await hub.fetch(
        new Request("https://do.internal/internal/calibrate-pool", {
          method: "POST",
          body: JSON.stringify({
            familyId,
            op: "reset",
            bucketId: "3p-weekly",
            preserveSamples: true,
            actorBlindId: alice,
          }),
        }),
      );
      assert.equal(preserveRes.status, 200);
      const preserveJson = (await preserveRes.json()) as {
        medianFullPoolMicroUsd: number;
        manualOverride: boolean;
        calibrated: boolean;
        sampleCount: number;
      };
      assert.equal(preserveJson.manualOverride, false);
      assert.equal(preserveJson.calibrated, true);
      assert.equal(preserveJson.medianFullPoolMicroUsd, 48_200_000);
      assert.equal(preserveJson.sampleCount, 5);

      // Default reset (preserveSamples omitted) -> wipes buffer back to $800 default
      const hardRes = await hub.fetch(
        new Request("https://do.internal/internal/calibrate-pool", {
          method: "POST",
          body: JSON.stringify({
            familyId,
            op: "reset",
            bucketId: "3p-weekly",
            actorBlindId: alice,
          }),
        }),
      );
      assert.equal(hardRes.status, 200);
      const hardJson = (await hardRes.json()) as {
        medianFullPoolMicroUsd: number;
        manualOverride: boolean;
        calibrated: boolean;
        sampleCount: number;
      };
      assert.equal(hardJson.manualOverride, false);
      assert.equal(hardJson.calibrated, false);
      assert.equal(hardJson.medianFullPoolMicroUsd, 800_000_000);
      assert.equal(hardJson.sampleCount, 0);
    } finally {
      doSql.close();
      d1Sql.close();
    }
  });
});
