import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { FamilyHubDO } from "../src/family-hub-do.ts";
import {
  extractModelsDevMicroRates,
  resolveCanonicalPricingPattern,
  syncPricingCatalogWithD1,
} from "../src/pricing-sync.ts";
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
  "0010_multi_family.sql",
  "0011_multi_family_isolation_and_indexes.sql",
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
        "helium-high": {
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

describe("v0.8.9 Hub Pricing Sync Guard, Multi-Device Safe Ceiling Refill, preserveSamples & Case-3/Window Hardening", () => {
  it("1. syncPricingCatalogWithD1 guards no-op ETag churn (with notModified=true), bumps on real diffs, and classifies helium/imagen to gemini", async () => {
    assert.equal(
      resolveCanonicalPricingPattern("Orchestrator (Helium)"),
      "gemini-helium",
    );
    assert.equal(
      resolveCanonicalPricingPattern("gemini-4-helium"),
      "gemini-helium",
    );
    assert.equal(
      resolveCanonicalPricingPattern("gemini-pro-orchestrator-carbon"),
      "gemini-4-carbon",
    );

    const extracted = extractModelsDevMicroRates(makeModelsDevPayload(3.0));
    const bareHelium = extracted.find((r) => r.modelPattern === "helium");
    const geminiHelium = extracted.find(
      (r) => r.modelPattern === "gemini-helium",
    );
    assert.equal(
      bareHelium?.bucketGroup,
      "gemini",
      "helium model pattern without gemini prefix must classify to gemini bucketGroup",
    );
    assert.equal(geminiHelium?.bucketGroup, "gemini");

    const { sqlite, db } = createTypedD1();
    const familyId = "00000000-0000-4000-8000-000000009101";
    let nowMs = Date.UTC(2026, 11, 25, 0, 0, 0);
    sqlite
      .prepare(
        "INSERT INTO families (family_id, created_at_ms, price_catalog_version, policy_revision) VALUES (?, ?, 1, 1)",
      )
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
      assert.equal(r1.notModified, false);
      assert.equal(r1.priceCatalogVersion, 2);

      // Day 2: ETag changes for unrelated models, extracted Antigravity rates are identical
      nowMs += 25 * 3_600_000;
      currentEtag = '"etag-day-2-unrelated-change"';
      const r2 = await syncPricingCatalogWithD1(env, { force: false, familyId });
      assert.equal(r2.ok, true);
      assert.equal(r2.updated, false, "Identical rates must NOT flag updated=true");
      assert.equal(
        r2.notModified,
        true,
        "Zero-diff HTTP 200 sync must report notModified=true so Dashboard shows up-to-date banner",
      );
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
      assert.equal(r3.notModified, false);
      assert.equal(r3.priceCatalogVersion, 3);
    } finally {
      globalThis.fetch = origFetch;
      sqlite.close();
    }
  });

  it("2. isolates small (>=2%) sustained same-reset ceiling refills safely across single-device and multi-device families", async () => {
    const familyId = "00000000-0000-4000-8000-000000009102";
    const alice = "a".repeat(64);
    const bob = "b".repeat(64);
    const devA = "11111111-1111-4111-8111-000000009102";
    const devB = "22222222-2222-4222-8222-000000009102";
    const bucketId = "gemini-weekly";

    function runScenario() {
      const { sqlite: d1Sql, db } = createTypedD1();
      let nowMs = Date.UTC(2026, 11, 24, 12, 0, 0);
      d1Sql
        .prepare(
          "INSERT INTO families (family_id, created_at_ms, price_catalog_version, policy_revision) VALUES (?, ?, 1, 1)",
        )
        .run(familyId, nowMs);
      d1Sql
        .prepare(
          "INSERT INTO family_accounts (family_id, account_blind_id, role, access_policy, updated_at_ms) VALUES (?, ?, 'admin', 'authorized', ?), (?, ?, 'member', 'authorized', ?)",
        )
        .run(familyId, alice, nowMs, familyId, bob, nowMs);
      d1Sql
        .prepare(
          "INSERT INTO devices (device_id, family_id, public_key_spki_b64, status, created_at_ms, last_flushed_at_ms) VALUES (?, ?, 'mock-pk-a', 'active', ?, 0), (?, ?, 'mock-pk-b', 'active', ?, 0)",
        )
        .run(devA, familyId, nowMs, devB, familyId, nowMs);
      const env = { DB: db, __TEST_NOW_MS: () => nowMs } as unknown as Env;
      const { sqlite: doSql, hub } = createTypedDo(env);
      let seq = 0;

      const sendPulse = async (
        remPpm: number,
        resetAtMs: number,
        costMicroUsd = 0,
        opts?: { deviceId?: string; accountBlindId?: string },
      ) => {
        const n = ++seq;
        const dev = opts?.deviceId ?? devA;
        const acct = opts?.accountBlindId ?? alice;
        const res = await hub.handlePulse(
          {
            familyId,
            deviceId: dev,
            deviceLastFlushedAtMs: 0,
            nonce: `n-${n}`,
            pulse: {
              schemaVersion: 2,
              familyId,
              activeAccountBlindId: acct,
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
                      accountBlindId: acct,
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

      const getAliceCost = () =>
        (
          doSql
            .prepare(
              "SELECT used_cost_micro_usd FROM window_ledger_live WHERE bucket_id=? AND account_blind_id=?",
            )
            .get(bucketId, alice) as { used_cost_micro_usd: number }
        ).used_cost_micro_usd;

      return {
        doSql,
        sendPulse,
        getAliceCost,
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

    // 2a: Single-device genuine +3.39% refill (966_062 -> 1_000_000 -> 1_000_000) isolates pre-refill $70.65
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(966_062, resetAt, 70_650_000);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);

        assert.equal(
          s.getAliceCost(),
          0,
          "Pre-refill $70.65 must be isolated after same-device sustained 100% refill",
        );

        s.advanceMs(2 * 60_000);
        await s.sendPulse(990_000, resetAt, 10_000_000);
        assert.equal(s.getAliceCost(), 10_000_000);
      } finally {
        s.close();
      }
    }

    // 2b: Transient 1-minute 100% spike snapping back to 972_000 MUST NOT wipe pre-refill cost
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(970_000, resetAt, 40_000_000);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(972_000, resetAt, 0);

        assert.equal(
          s.getAliceCost(),
          40_000_000,
          "Transient spike must NOT trigger refill cutoff",
        );
      } finally {
        s.close();
      }
    }

    // 2c: Gradual <2% rolling aging (985_000 -> 1_000_000 = +1.5%) MUST NOT trigger refill cutoff
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(985_000, resetAt, 20_000_000);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);

        assert.equal(
          s.getAliceCost(),
          20_000_000,
          "<2% rolling recovery must NOT wipe ledger",
        );
      } finally {
        s.close();
      }
    }

    // 2d: Multi-device stale peer (Bob on devB reporting cached 100% for 2m after Alice's 97% spend)
    //     MUST NOT falsely wipe Alice's $50 spend; Alice's next 97% sample cancels candidate cleanly!
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(970_000, resetAt, 50_000_000, {
          deviceId: devA,
          accountBlindId: alice,
        });
        s.advanceMs(60_000);
        await s.sendPulse(1_000_000, resetAt, 0, {
          deviceId: devB,
          accountBlindId: bob,
        });
        s.advanceMs(60_000);
        await s.sendPulse(1_000_000, resetAt, 0, {
          deviceId: devB,
          accountBlindId: bob,
        });
        assert.equal(
          s.getAliceCost(),
          50_000_000,
          "Stale peer devB reporting 100% for <5m MUST NOT wipe devA's real spend",
        );

        // Alice reports true 97% -> cancels stale candidate
        s.advanceMs(60_000);
        await s.sendPulse(970_000, resetAt, 0, {
          deviceId: devA,
          accountBlindId: alice,
        });
        assert.equal(s.getAliceCost(), 50_000_000);
      } finally {
        s.close();
      }
    }

    // 2e: Multi-device genuine refill:
    //     (i) devA corroborates devB's 100% on next minute -> confirms immediately
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(970_000, resetAt, 50_000_000, {
          deviceId: devA,
          accountBlindId: alice,
        });
        s.advanceMs(60_000);
        await s.sendPulse(1_000_000, resetAt, 0, {
          deviceId: devB,
          accountBlindId: bob,
        });
        s.advanceMs(60_000);
        await s.sendPulse(1_000_000, resetAt, 0, {
          deviceId: devA,
          accountBlindId: alice,
        });
        assert.equal(
          s.getAliceCost(),
          0,
          "Original device devA corroborating >=99.5% must confirm refill immediately",
        );
      } finally {
        s.close();
      }
    }
    //     (ii) devA goes offline; devB sustains >=99.5% for >= 5 min -> confirms safely
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(970_000, resetAt, 50_000_000, {
          deviceId: devA,
          accountBlindId: alice,
        });
        s.advanceMs(60_000);
        await s.sendPulse(1_000_000, resetAt, 0, {
          deviceId: devB,
          accountBlindId: bob,
        });
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0, {
          deviceId: devB,
          accountBlindId: bob,
        });
        assert.equal(s.getAliceCost(), 50_000_000, "Must still hold at +2m");
        s.advanceMs(3 * 60_000); // +5m since candidate
        await s.sendPulse(1_000_000, resetAt, 0, {
          deviceId: devB,
          accountBlindId: bob,
        });
        assert.equal(
          s.getAliceCost(),
          0,
          "Different device sustaining 100% for >=5m with no lower reports must confirm refill",
        );
      } finally {
        s.close();
      }
    }

    // 2f: Strict rem >= 995_000 sustain check rejects 85.1% -> 100% -> 92.6%
    {
      const s = runScenario();
      try {
        const resetAt = s.getNowMs() + 6 * 86_400_000;
        await s.sendPulse(851_000, resetAt, 80_000_000);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(1_000_000, resetAt, 0);
        s.advanceMs(2 * 60_000);
        await s.sendPulse(926_000, resetAt, 0);
        assert.equal(
          s.getAliceCost(),
          80_000_000,
          "92.6% on minute 2 must NOT confirm a small ceiling refill",
        );
      } finally {
        s.close();
      }
    }
  });

  it("3. pool-calibration reset with preserveSamples=true reports accurate filtered sampleCount and preserves last_verified_through_at_ms", async () => {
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
      .prepare(
        "INSERT INTO families (family_id, created_at_ms, price_catalog_version, policy_revision) VALUES (?, ?, 2, 1)",
      )
      .run(familyId, nowMs);
    d1Sql
      .prepare(
        "INSERT INTO family_accounts (family_id, account_blind_id, role, access_policy, updated_at_ms) VALUES (?, ?, 'admin', 'authorized', ?)",
      )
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
         VALUES (?, '3p-weekly', 'dev-1', ?, ?, ?, ?, ?, ?)`,
      );
      // 5 valid current-catalog (v2) samples
      for (let i = 0; i < 5; i++) {
        ins.run(
          `s-${i}`,
          48_000_000 + i * 100_000,
          nowMs - (5 - i) * 60_000,
          "full_coverage_verified",
          2,
          nowMs - 600_000,
          nowMs - (5 - i) * 60_000,
        );
      }
      // 1 extreme outlier (>55% from median) + 3 stale v1 samples (should NOT inflate sampleCount!)
      ins.run(
        "s-outlier",
        250_000_000,
        nowMs - 30_000,
        "full_coverage_verified",
        2,
        nowMs - 600_000,
        nowMs - 30_000,
      );
      for (let i = 0; i < 3; i++) {
        ins.run(
          `stale-v1-${i}`,
          60_000_000,
          nowMs - 120_000,
          "full_coverage_verified",
          1,
          nowMs - 600_000,
          nowMs - 120_000,
        );
      }

      // Reset with preserveSamples=true -> immediately adopts $48.2M median with accurate sampleCount=5 & non-zero last_verified_through_at_ms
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
      assert.equal(
        preserveJson.sampleCount,
        5,
        "sampleCount must equal clean promoted count (5), not raw unfiltered buffer rows (9)",
      );

      const d1Row = d1Sql
        .prepare(
          "SELECT sample_count, last_verified_through_at_ms FROM pool_calibrations WHERE family_id=? AND bucket_id='3p-weekly'",
        )
        .get(familyId) as {
        sample_count: number;
        last_verified_through_at_ms: number;
      };
      assert.equal(d1Row.sample_count, 5);
      assert.equal(
        d1Row.last_verified_through_at_ms,
        nowMs - 60_000,
        "last_verified_through_at_ms must derive from promoted rows instead of resetting to 0",
      );

      // When only stale v1 rows remain, preserveSamples=true must report calibrated=false & sampleCount=0
      doSql
        .prepare("DELETE FROM calibration_samples_buffer WHERE price_catalog_version = 2")
        .run();
      const staleOnlyRes = await hub.fetch(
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
      assert.equal(staleOnlyRes.status, 200);
      const staleJson = (await staleOnlyRes.json()) as {
        calibrated: boolean;
        sampleCount: number;
      };
      assert.equal(staleJson.calibrated, false);
      assert.equal(
        staleJson.sampleCount,
        0,
        "Unpromoted preserveSamples reset must NOT count stale catalog-version samples",
      );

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

  it("4. classifies provisional_priced -> priced cross-bucket migrations as info provisional_bucket_reclassified (keeping priced -> priced laundering high-severity) and scopes lateMinutesByBucket to matching window", async () => {
    const { sqlite: d1Sql, db } = createTypedD1();
    const familyId = "00000000-0000-4000-8000-000000009104";
    const alice = "a".repeat(64);
    const devA = "11111111-1111-4111-8111-000000009104";
    let nowMs = Date.UTC(2026, 11, 25, 10, 0, 0);
    d1Sql
      .prepare(
        "INSERT INTO families (family_id, created_at_ms, price_catalog_version, policy_revision) VALUES (?, ?, 1, 1)",
      )
      .run(familyId, nowMs);
    d1Sql
      .prepare(
        "INSERT INTO family_accounts (family_id, account_blind_id, role, access_policy, updated_at_ms) VALUES (?, ?, 'admin', 'authorized', ?)",
      )
      .run(familyId, alice, nowMs);
    d1Sql
      .prepare(
        "INSERT INTO devices (device_id, family_id, public_key_spki_b64, status, created_at_ms, last_flushed_at_ms) VALUES (?, ?, 'mock-pk', 'active', ?, 0)",
      )
      .run(devA, familyId, nowMs);
    const env = { DB: db, __TEST_NOW_MS: () => nowMs } as unknown as Env;
    const { sqlite: doSql, hub } = createTypedDo(env);

    try {
      const win1 = nowMs + 5 * 3_600_000;
      const win2 = win1 + 5 * 3_600_000;
      const evProv = "1".repeat(64);
      const evPriced = "2".repeat(64);
      const evLate = "3".repeat(64);
      const minute0 = Math.floor(nowMs / 60_000) * 60_000;

      // 4a: provisional_priced on 3p-5h -> priced on gemini-5h (same account, same occurredMinuteMs, >= tokens)
      assert.equal(
        (
          await hub.handlePulse(
            {
              familyId,
              deviceId: devA,
              deviceLastFlushedAtMs: 0,
              nonce: "p1",
              pulse: {
                schemaVersion: 2,
                familyId,
                activeAccountBlindId: alice,
                knownPolicyRevision: 1,
                eventsBatch: [
                  {
                    eventId: evProv,
                    accountBlindId: alice,
                    bucketId: "3p-5h",
                    occurredMinuteMs: minute0,
                    windowResetAtMs: win1,
                    totalTokens: 100_000,
                    costMicroUsd: 2_000_000,
                    pricingStatus: "provisional_priced",
                    payloadHash: "a".repeat(64),
                  },
                ],
                leaseAction: { op: "none" },
                reportingPaused: false,
              },
            },
            nowMs,
          )
        ).status,
        200,
      );

      nowMs += 30_000;
      assert.equal(
        (
          await hub.handlePulse(
            {
              familyId,
              deviceId: devA,
              deviceLastFlushedAtMs: 0,
              nonce: "p2",
              pulse: {
                schemaVersion: 2,
                familyId,
                activeAccountBlindId: alice,
                knownPolicyRevision: 1,
                eventsBatch: [
                  {
                    eventId: evProv,
                    accountBlindId: alice,
                    bucketId: "gemini-5h",
                    occurredMinuteMs: minute0,
                    windowResetAtMs: win1 - 600_000,
                    totalTokens: 100_000,
                    costMicroUsd: 500_000,
                    pricingStatus: "priced",
                    payloadHash: "b".repeat(64),
                  },
                ],
                leaseAction: { op: "none" },
                reportingPaused: false,
              },
            },
            nowMs,
          )
        ).status,
        200,
      );

      const provEvents = d1Sql
        .prepare(
          "SELECT severity, bucket_id, detail_code, metric_num FROM forensics_events WHERE family_id=? AND kind='bucket.rollback' ORDER BY occurred_at_ms ASC",
        )
        .all(familyId) as Array<{
        severity: string;
        bucket_id: string | null;
        detail_code: string | null;
        metric_num: number | null;
      }>;
      assert.equal(provEvents.length, 1);
      assert.equal(provEvents[0]!.severity, "info");
      assert.equal(provEvents[0]!.bucket_id, "3p-5h");
      assert.equal(provEvents[0]!.detail_code, "provisional_bucket_reclassified");
      assert.equal(provEvents[0]!.metric_num, 100_000);

      // 4a-neg: provisional_priced -> priced moving into an EXPIRED past window OR a FAR-FUTURE
      //         window MUST STILL fire high-severity monotonic_floor_breach (never downgraded to info)!
      const evProvPast = "6".repeat(64);
      const evProvFuture = "7".repeat(64);
      const winNegPast = win1 + 10 * 3_600_000;
      const winNegFuture = win1 + 20 * 3_600_000;
      nowMs += 30_000;
      await hub.handlePulse(
        {
          familyId,
          deviceId: devA,
          deviceLastFlushedAtMs: 0,
          nonce: "p2-past-1",
          pulse: {
            schemaVersion: 2,
            familyId,
            activeAccountBlindId: alice,
            knownPolicyRevision: 1,
            eventsBatch: [
              {
                eventId: evProvPast,
                accountBlindId: alice,
                bucketId: "3p-5h",
                occurredMinuteMs: minute0,
                windowResetAtMs: winNegPast,
                totalTokens: 70_000,
                costMicroUsd: 1_500_000,
                pricingStatus: "provisional_priced",
                payloadHash: "1a".repeat(32),
              },
              {
                eventId: evProvFuture,
                accountBlindId: alice,
                bucketId: "3p-5h",
                occurredMinuteMs: minute0,
                windowResetAtMs: winNegFuture,
                totalTokens: 65_000,
                costMicroUsd: 1_400_000,
                pricingStatus: "provisional_priced",
                payloadHash: "1b".repeat(32),
              },
            ],
            leaseAction: { op: "none" },
            reportingPaused: false,
          },
        },
        nowMs,
      );
      nowMs += 30_000;
      await hub.handlePulse(
        {
          familyId,
          deviceId: devA,
          deviceLastFlushedAtMs: 0,
          nonce: "p2-past-2",
          pulse: {
            schemaVersion: 2,
            familyId,
            activeAccountBlindId: alice,
            knownPolicyRevision: 1,
            eventsBatch: [
              {
                eventId: evProvPast,
                accountBlindId: alice,
                bucketId: "gemini-5h",
                occurredMinuteMs: minute0,
                windowResetAtMs: 1_000,
                totalTokens: 70_000,
                costMicroUsd: 300_000,
                pricingStatus: "priced",
                payloadHash: "2a".repeat(32),
              },
              {
                eventId: evProvFuture,
                accountBlindId: alice,
                bucketId: "gemini-5h",
                occurredMinuteMs: minute0,
                windowResetAtMs: minute0 + 10 * 3_600_000,
                totalTokens: 65_000,
                costMicroUsd: 300_000,
                pricingStatus: "priced",
                payloadHash: "2b".repeat(32),
              },
            ],
            leaseAction: { op: "none" },
            reportingPaused: false,
          },
        },
        nowMs,
      );
      const negBreaches = d1Sql
        .prepare(
          "SELECT severity, bucket_id, detail_code, metric_num FROM forensics_events WHERE family_id=? AND kind='bucket.rollback' AND detail_code='monotonic_floor_breach' ORDER BY metric_num ASC",
        )
        .all(familyId) as Array<{
        severity: string;
        bucket_id: string | null;
        detail_code: string | null;
        metric_num: number | null;
      }>;
      assert.ok(
        negBreaches.some(
          (r) => r.severity === "high" && r.bucket_id === "3p-5h" && r.metric_num === 70_000,
        ),
        "Provisional migration into expired past window must emit high-severity monotonic_floor_breach",
      );
      assert.ok(
        negBreaches.some(
          (r) => r.severity === "high" && r.bucket_id === "3p-5h" && r.metric_num === 65_000,
        ),
        "Provisional migration into far-future window must emit high-severity monotonic_floor_breach",
      );

      // 4b: priced -> priced cross-bucket laundering MUST STILL trigger high-severity monotonic_floor_breach!
      nowMs += 30_000;
      await hub.handlePulse(
        {
          familyId,
          deviceId: devA,
          deviceLastFlushedAtMs: 0,
          nonce: "p3",
          pulse: {
            schemaVersion: 2,
            familyId,
            activeAccountBlindId: alice,
            knownPolicyRevision: 1,
            eventsBatch: [
              {
                eventId: evPriced,
                accountBlindId: alice,
                bucketId: "3p-5h",
                occurredMinuteMs: minute0,
                windowResetAtMs: win2,
                totalTokens: 80_000,
                costMicroUsd: 1_000_000,
                pricingStatus: "priced",
                payloadHash: "c".repeat(64),
              },
            ],
            leaseAction: { op: "none" },
            reportingPaused: false,
          },
        },
        nowMs,
      );
      nowMs += 30_000;
      await hub.handlePulse(
        {
          familyId,
          deviceId: devA,
          deviceLastFlushedAtMs: 0,
          nonce: "p4",
          pulse: {
            schemaVersion: 2,
            familyId,
            activeAccountBlindId: alice,
            knownPolicyRevision: 1,
            eventsBatch: [
              {
                eventId: evPriced,
                accountBlindId: alice,
                bucketId: "gemini-5h",
                occurredMinuteMs: minute0,
                windowResetAtMs: win2,
                totalTokens: 80_000,
                costMicroUsd: 1_000_000,
                pricingStatus: "priced",
                payloadHash: "d".repeat(64),
              },
            ],
            leaseAction: { op: "none" },
            reportingPaused: false,
          },
        },
        nowMs,
      );

      const allRollbacks = d1Sql
        .prepare(
          "SELECT severity, bucket_id, detail_code, metric_num FROM forensics_events WHERE family_id=? AND kind='bucket.rollback' ORDER BY occurred_at_ms ASC",
        )
        .all(familyId) as Array<{
        severity: string;
        bucket_id: string | null;
        detail_code: string | null;
        metric_num: number | null;
      }>;
      assert.ok(
        allRollbacks.some(
          (r) =>
            r.severity === "high" &&
            r.bucket_id === "3p-5h" &&
            r.detail_code === "monotonic_floor_breach" &&
            r.metric_num === 80_000,
        ),
        "priced -> priced cross-bucket laundering must STILL emit high-severity monotonic_floor_breach",
      );

      // 4c: lateMinutesByBucket window scoping — a new-window (win2) step at boundary minute
      //     must NOT delete a closed full_coverage_verified sample belonging to win1!
      const boundaryMin = minute0 + 60_000;
      doSql
        .prepare(
          `INSERT INTO calibration_samples_buffer
            (sample_id, bucket_id, device_id, implied_full_micro_usd, sampled_at_ms, sample_source, price_catalog_version, interval_start_ms, interval_end_ms, window_reset_at_ms)
           VALUES ('fc-win1', 'gemini-5h', 'full_family', 200000000, ?, 'full_coverage_verified', 1, ?, ?, ?)`,
        )
        .run(nowMs, boundaryMin - 10 * 60_000, boundaryMin, win1);

      nowMs += 30_000;
      await hub.handlePulse(
        {
          familyId,
          deviceId: devA,
          deviceLastFlushedAtMs: 0,
          nonce: "p5",
          pulse: {
            schemaVersion: 2,
            familyId,
            activeAccountBlindId: alice,
            knownPolicyRevision: 1,
            eventsBatch: [
              {
                eventId: evLate,
                accountBlindId: alice,
                bucketId: "gemini-5h",
                occurredMinuteMs: boundaryMin,
                windowResetAtMs: win2,
                totalTokens: 20_000,
                costMicroUsd: 100_000,
                pricingStatus: "priced",
                payloadHash: "e".repeat(64),
              },
            ],
            leaseAction: { op: "none" },
            reportingPaused: false,
          },
        },
        nowMs,
      );

      const win1StillPresent = doSql
        .prepare("SELECT sample_id FROM calibration_samples_buffer WHERE sample_id='fc-win1'")
        .get();
      assert.ok(
        win1StillPresent,
        "New-window step touching boundary minute must NOT retract prior window's full_coverage_verified sample",
      );

      // Same-window (win1) late step inside [interval_start, interval_end] MUST still retract fc-win1!
      nowMs += 30_000;
      await hub.handlePulse(
        {
          familyId,
          deviceId: devA,
          deviceLastFlushedAtMs: 0,
          nonce: "p6",
          pulse: {
            schemaVersion: 2,
            familyId,
            activeAccountBlindId: alice,
            knownPolicyRevision: 1,
            eventsBatch: [
              {
                eventId: "4".repeat(64),
                accountBlindId: alice,
                bucketId: "gemini-5h",
                occurredMinuteMs: boundaryMin - 5 * 60_000,
                windowResetAtMs: win1,
                totalTokens: 20_000,
                costMicroUsd: 100_000,
                pricingStatus: "priced",
                payloadHash: "f".repeat(64),
              },
            ],
            leaseAction: { op: "none" },
            reportingPaused: false,
          },
        },
        nowMs,
      );

      const win1AfterSameWindowLate = doSql
        .prepare("SELECT sample_id FROM calibration_samples_buffer WHERE sample_id='fc-win1'")
        .get();
      assert.equal(
        win1AfterSameWindowLate,
        undefined,
        "Same-window late event inside interval MUST still retract tainted full_coverage_verified sample",
      );
    } finally {
      doSql.close();
      d1Sql.close();
    }
  });
});
