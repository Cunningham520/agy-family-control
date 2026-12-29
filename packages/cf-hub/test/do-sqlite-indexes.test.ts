import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { FamilyHubDO } from "../src/family-hub-do.ts";
import {
  type Env,
  INGESTED_RETENTION_MS,
  NONCE_TTL_MS,
} from "../src/types.ts";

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

interface QueryLogEntry {
  query: string;
  bindings: SQLInputValue[];
}

function createInstrumentedDo(
  env: Env,
  existingSqlite?: DatabaseSync,
) {
  const sqlite = existingSqlite ?? new DatabaseSync(":memory:");
  const kv = new Map<string, unknown>();
  let alarmMs: number | null = null;
  let txDepth = 0;
  const queryLog: QueryLogEntry[] = [];

  const sql = {
    exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]) {
      const norm = bindings.map(normParam);
      queryLog.push({ query, bindings: norm });
      const upper = query.trim().toUpperCase();
      const isQuery =
        upper.startsWith("SELECT") ||
        upper.startsWith("PRAGMA") ||
        /\bRETURNING\b/i.test(query);
      const stmt = sqlite.prepare(query);
      const rows = (isQuery
        ? norm.length > 0
          ? stmt.all(...norm).map((r) => ({ ...r }))
          : stmt.all().map((r) => ({ ...r }))
        : (norm.length > 0 ? stmt.run(...norm) : stmt.run(), [])) as T[];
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
      const sp = `do_tx_${txDepth}`;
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
    id: { name: "test-family", toString: () => "node-do:test-family" },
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
  return {
    sqlite,
    hub,
    queryLog,
    getAlarmMs: () => alarmMs,
    clearAlarm: () => {
      alarmMs = null;
    },
  };
}

function explainDetails(
  sqlite: DatabaseSync,
  query: string,
  params: SQLInputValue[] = [],
): string[] {
  const rows = sqlite
    .prepare(`EXPLAIN QUERY PLAN ${query}`)
    .all(...params) as Array<{ detail?: string }>;
  return rows.map((r) => String(r.detail ?? ""));
}

function makeEnv(
  db: ReturnType<typeof createTypedD1>["db"],
  getNow: () => number,
): Env {
  return {
    DB: db as unknown as D1Database,
    FAMILY_HUB: {} as DurableObjectNamespace,
    DASHBOARD_HOST: "dash.example.com",
    AGENT_API_HOST: "api.example.com",
    SERVER_ACCESS_PEPPER: "test-pepper-0123456789",
    __TEST_NOW_MS: getNow,
  };
}

describe("Issue #12: FamilyHubDO SQLite Indexes, EXPLAIN QUERY PLAN, Nonce Throttling & 30k-Row Upgrade Safety", () => {
  it("1. verifies EXPLAIN QUERY PLAN uses covering/secondary indexes (ZERO SCAN on hot tables) and drops redundant events_by_pool_reset", async () => {
    const { db } = createTypedD1();
    const nowMs = Date.UTC(2026, 11, 26, 12, 0, 0);
    const env = makeEnv(db, () => nowMs);
    const { sqlite, hub } = createInstrumentedDo(env);

    // Trigger ensureSchema() via a real DO fetch call
    const initResp = await hub.fetch(
      new Request("https://do.internal/internal/check-nonce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: "fam-eqp-1",
          deviceId: "dev-1",
          nonce: "n-init",
        }),
      }),
    );
    assert.equal(initResp.status, 200);

    // Check exact sqlite_master indexes on hot tables
    const indexes = sqlite
      .prepare(
        `SELECT name, tbl_name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_autoindex_%' ORDER BY tbl_name, name`,
      )
      .all() as Array<{ name: string; tbl_name: string }>;
    const indexNames = new Set(indexes.map((r) => r.name));
    assert.ok(indexNames.has("idx_ingested_events_window_cover"));
    assert.ok(indexNames.has("idx_ingested_events_ingested_at"));
    assert.ok(indexNames.has("idx_seen_nonces_expires_at"));
    assert.ok(indexNames.has("idx_calibration_samples_bucket_source_time"));
    assert.ok(indexNames.has("superseded_time"));
    assert.equal(
      indexNames.has("events_by_pool_reset"),
      false,
      "redundant events_by_pool_reset must be dropped to avoid +1 rows_written per event write",
    );

    // Populate realistic multi-member rows so SQLite planner sees real table shape
    sqlite.exec("BEGIN");
    const insEvt = sqlite.prepare(
      `INSERT INTO ingested_events (
         device_id, event_id, account_blind_id, bucket_id, day_key,
         window_reset_at_ms, total_tokens, cost_micro_usd, pricing_status,
         payload_hash, ingested_at_ms, occurred_minute_ms
       ) VALUES (?, ?, ?, ?, '2026-12-26', ?, 5000, 10000, 'priced', ?, ?, ?)`,
    );
    const buckets = ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"];
    const accts = ["a1", "a2", "a3", "a4", "a5", "a6"];
    for (let i = 0; i < 1200; i++) {
      const b = buckets[i % 4]!;
      const ts = nowMs - i * 60_000;
      const resetMs = ts + (b.endsWith("-5h") ? 5 * 3_600_000 : 7 * 86_400_000);
      insEvt.run(
        `dev-${i % 7}`,
        `ev-${i}`,
        accts[i % 6]!,
        b,
        resetMs,
        `hash-${i}`,
        ts,
        ts,
      );
    }
    const insNonce = sqlite.prepare(
      `INSERT OR REPLACE INTO seen_nonces (nonce_key, expires_at_ms) VALUES (?, ?)`,
    );
    for (let i = 0; i < 200; i++) {
      insNonce.run(`dev-${i % 7}:nonce-${i}`, nowMs + (i - 100) * 1_000);
    }
    const insCal = sqlite.prepare(
      `INSERT INTO calibration_samples_buffer (
         sample_id, bucket_id, device_id, implied_full_micro_usd, sampled_at_ms,
         sample_source, price_catalog_version, interval_start_ms, interval_end_ms, window_reset_at_ms
       ) VALUES (?, ?, ?, 50000000, ?, ?, 1, ?, ?, ?)`,
    );
    for (let i = 0; i < 120; i++) {
      insCal.run(
        `cal-${i}`,
        buckets[i % 4]!,
        `dev-${i % 7}`,
        nowMs - i * 60_000,
        i % 2 === 0 ? "solo_verified" : "full_coverage_verified",
        nowMs - i * 60_000 - 30_000,
        nowMs - i * 60_000,
        nowMs + 3_600_000,
      );
    }
    sqlite.exec("COMMIT");

    // 1. seen_nonces expired cleanup
    const nonceDelPlan = explainDetails(
      sqlite,
      `DELETE FROM seen_nonces WHERE expires_at_ms <= ?`,
      [nowMs],
    );
    assert.ok(
      nonceDelPlan.some((d) =>
        /SEARCH seen_nonces USING INDEX idx_seen_nonces_expires_at/i.test(d),
      ),
      `Expected indexed search on seen_nonces, got: ${JSON.stringify(nonceDelPlan)}`,
    );
    assert.ok(!nonceDelPlan.some((d) => /\bSCAN\b/i.test(d)));

    // 2. ingested_events 90-day retention cleanup
    const evtRetPlan = explainDetails(
      sqlite,
      `DELETE FROM ingested_events WHERE ingested_at_ms <= ?`,
      [nowMs - INGESTED_RETENTION_MS],
    );
    assert.ok(
      evtRetPlan.some((d) =>
        /SEARCH ingested_events USING INDEX idx_ingested_events_ingested_at/i.test(
          d,
        ),
      ),
      `Expected indexed search on ingested_events retention, got: ${JSON.stringify(evtRetPlan)}`,
    );
    assert.ok(!evtRetPlan.some((d) => /\bSCAN\b/i.test(d)));

    // 3. ingested_events per-pulse high-water SUM -> COVERING INDEX
    const highWaterPlan = explainDetails(
      sqlite,
      `SELECT COALESCE(SUM(total_tokens), 0) AS sum_tokens,
              COALESCE(SUM(cost_micro_usd), 0) AS sum_cost,
              COUNT(*) AS cnt_steps
       FROM ingested_events
       WHERE account_blind_id = ? AND bucket_id = ?
         AND window_reset_at_ms BETWEEN ? AND ?`,
      ["a1", "3p-weekly", nowMs, nowMs + 7 * 86_400_000],
    );
    assert.ok(
      highWaterPlan.some((d) =>
        /SEARCH ingested_events USING COVERING INDEX idx_ingested_events_window_cover/i.test(
          d,
        ),
      ),
      `Expected covering index on high-water SUM, got: ${JSON.stringify(highWaterPlan)}`,
    );

    // 4. ingested_events sumWindowCost refill/rollover rebuild -> COVERING INDEX
    const sumCostPlan = explainDetails(
      sqlite,
      `SELECT COALESCE(SUM(cost_micro_usd),0) AS cost
       FROM ingested_events
       WHERE bucket_id=? AND window_reset_at_ms BETWEEN ? AND ?
         AND account_blind_id=? AND occurred_minute_ms>=?`,
      ["3p-weekly", nowMs, nowMs + 7 * 86_400_000, "a1", nowMs - 3_600_000],
    );
    assert.ok(
      sumCostPlan.some((d) =>
        /SEARCH ingested_events USING COVERING INDEX idx_ingested_events_window_cover/i.test(
          d,
        ),
      ),
      `Expected covering index on sumWindowCost, got: ${JSON.stringify(sumCostPlan)}`,
    );

    // 5. calibration_samples_buffer hot queries (pulse retractions + top-30 + recompute)
    const calPeerPlan = explainDetails(
      sqlite,
      `DELETE FROM calibration_samples_buffer
       WHERE bucket_id = ?
         AND sample_source = 'solo_verified'
         AND device_id != ?
         AND sampled_at_ms BETWEEN ? AND ?`,
      ["3p-5h", "dev-1", nowMs - 300_000, nowMs + 300_000],
    );
    assert.ok(
      calPeerPlan.some((d) =>
        /SEARCH calibration_samples_buffer USING INDEX idx_calibration_samples_bucket_source_time/i.test(
          d,
        ),
      ),
      `Expected indexed search on peer overlap retract, got: ${JSON.stringify(calPeerPlan)}`,
    );

    const calLatePlan = explainDetails(
      sqlite,
      `DELETE FROM calibration_samples_buffer
       WHERE bucket_id = ?
         AND sample_source = 'full_coverage_verified'
         AND interval_end_ms > 0
         AND (interval_start_ms / 60000) * 60000 <= ?
         AND ? <= (interval_end_ms / 60000) * 60000
         AND (window_reset_at_ms = 0 OR ? <= 0 OR ABS(window_reset_at_ms - ?) <= ?)`,
      ["3p-5h", nowMs, nowMs, nowMs, nowMs, 150_000],
    );
    assert.ok(
      calLatePlan.some((d) =>
        /SEARCH calibration_samples_buffer USING INDEX idx_calibration_samples_bucket_source_time/i.test(
          d,
        ),
      ),
      `Expected indexed search on late event retract, got: ${JSON.stringify(calLatePlan)}`,
    );

    const calRecomputeFullCovPlan = explainDetails(
      sqlite,
      `SELECT device_id, implied_full_micro_usd, COALESCE(sample_source, 'legacy') AS sample_source,
              sampled_at_ms, COALESCE(interval_end_ms, 0) AS interval_end_ms
       FROM calibration_samples_buffer
       WHERE bucket_id = ?
         AND sample_source = 'full_coverage_verified'
         AND (price_catalog_version = 0 OR price_catalog_version = ?)
         AND sampled_at_ms >= ?
       ORDER BY sampled_at_ms DESC
       LIMIT 30`,
      ["3p-5h", 1, nowMs - 30 * 86_400_000],
    );
    assert.ok(
      calRecomputeFullCovPlan.some((d) =>
        /SEARCH calibration_samples_buffer USING INDEX idx_calibration_samples_bucket_source_time/i.test(
          d,
        ),
      ),
      `Expected indexed search on fullcov recompute, got: ${JSON.stringify(calRecomputeFullCovPlan)}`,
    );
    assert.ok(
      !calRecomputeFullCovPlan.some((d) => /USE TEMP B-TREE/i.test(d)),
      `Expected zero temp B-tree sort on fullcov recompute, got: ${JSON.stringify(calRecomputeFullCovPlan)}`,
    );

    // 6. superseded_payloads 90d retention cleanup
    const supPlan = explainDetails(
      sqlite,
      `DELETE FROM superseded_payloads WHERE superseded_at_ms <= ?`,
      [nowMs - INGESTED_RETENTION_MS],
    );
    assert.ok(
      supPlan.some((d) =>
        /SEARCH superseded_payloads USING INDEX superseded_time/i.test(d),
      ),
    );

    sqlite.close();
  });

  it("2. enforces strict 120s nonce anti-replay while throttling DELETE cleanup (60s), guarding replay floods & backwards test clocks", async () => {
    const { db } = createTypedD1();
    let nowMs = Date.UTC(2026, 11, 26, 12, 0, 0);
    const env = makeEnv(db, () => nowMs);
    const { sqlite, hub, queryLog } = createInstrumentedDo(env);

    const postNonce = (deviceId: string, nonce: string) =>
      hub.fetch(
        new Request("https://do.internal/internal/check-nonce", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ familyId: "fam-nonce-1", deviceId, nonce }),
        }),
      );

    const countNonceDeletes = () =>
      queryLog.filter((q) =>
        /DELETE\s+FROM\s+seen_nonces\s+WHERE\s+expires_at_ms/i.test(q.query),
      ).length;

    // First request runs initial cleanup once
    assert.equal((await postNonce("dev-1", "n-1")).status, 200);
    assert.equal(countNonceDeletes(), 1);

    // Replay within TTL returns 409 and does NOT run DELETE or write
    nowMs += 10_000;
    const beforeReplayLogLen = queryLog.length;
    assert.equal((await postNonce("dev-1", "n-1")).status, 409);
    const replayQueries = queryLog.slice(beforeReplayLogLen);
    assert.equal(
      replayQueries.some((q) => /^\s*(INSERT|DELETE|UPDATE)\b/i.test(q.query)),
      false,
      "replayed nonce must perform zero SQLite writes",
    );

    // 10 fresh nonces within 59s throttle window execute ZERO seen_nonces DELETEs
    for (let i = 2; i <= 11; i++) {
      nowMs += 4_000; // reaches +50s total
      assert.equal((await postNonce("dev-1", `n-${i}`)).status, 200);
    }
    assert.equal(
      countNonceDeletes(),
      1,
      "cleanup DELETE must be throttled during 60s warm window",
    );

    // Even after 60s, a replay flood MUST NOT trigger DELETE cleanup
    nowMs += 20_000; // +70s total, n-1 still expires at +120s
    assert.equal((await postNonce("dev-1", "n-1")).status, 409);
    assert.equal(
      countNonceDeletes(),
      1,
      "replayed nonce must never trigger DELETE cleanup even after throttle interval",
    );

    // Fresh request after >=60s triggers one indexed cleanup
    assert.equal((await postNonce("dev-1", "n-12")).status, 200);
    assert.equal(countNonceDeletes(), 2);

    // Test exact boundary reuse while cleanup is THROTTLED (last cleanup was at +70s):
    // n-1 expires at t0 + 120_000; at t0 + 119_999 (+49.999s after last cleanup) it MUST still be rejected!
    const t0 = Date.UTC(2026, 11, 26, 12, 0, 0);
    nowMs = t0 + NONCE_TTL_MS - 1;
    assert.equal((await postNonce("dev-1", "n-1")).status, 409);
    assert.equal(countNonceDeletes(), 2);

    // At exact expiry t0 + 120_000 (still <60s since cleanup at +70s -> cleanup skipped!),
    // n-1 MUST be accepted cleanly via PK expiry comparison!
    nowMs = t0 + NONCE_TTL_MS;
    assert.equal((await postNonce("dev-1", "n-1")).status, 200);
    assert.equal(countNonceDeletes(), 2);

    // Replaying newly accepted n-1 right after returns 409
    nowMs += 1_000;
    assert.equal((await postNonce("dev-1", "n-1")).status, 409);

    // Backwards synthetic test clock resets throttle and cleans safely
    nowMs = t0 - 10_000;
    assert.equal((await postNonce("dev-1", "n-backwards")).status, 200);
    assert.equal(countNonceDeletes(), 3);

    // alarm() always cleans expired nonces and updates throttle clock
    nowMs = t0 + 500_000;
    await hub.alarm();
    assert.equal(countNonceDeletes(), 4);
    const remainingNonces = (
      sqlite
        .prepare(`SELECT COUNT(*) AS cnt FROM seen_nonces`)
        .get() as { cnt: number }
    ).cnt;
    assert.equal(remainingNonces, 0);

    // Request 10s after alarm() skips redundant DELETE because alarm() just cleaned
    nowMs += 10_000;
    assert.equal((await postNonce("dev-1", "n-post-alarm")).status, 200);
    assert.equal(countNonceDeletes(), 4);

    sqlite.close();
  });

  it("3. preserves exact high-water SUM, Q43 refill sumWindowCost, 90d retention purge, and O(1) alarm scheduling", async () => {
    const { sqlite: d1, db } = createTypedD1();
    const familyId = "00000000-0000-4000-8000-000000001203";
    const acctA = "a".repeat(64);
    const acctB = "b".repeat(64);
    const devA = "11111111-1111-4111-8111-000000001201";
    const devB = "22222222-2222-4222-8222-000000001202";
    let nowMs = Date.UTC(2026, 11, 26, 10, 0, 0);
    const reset5h = nowMs + 4 * 3_600_000;

    d1.prepare(
      `INSERT INTO families (family_id, privacy_mode, policy_revision, created_at_ms) VALUES (?, 'e2ee_strict', 1, ?)`,
    ).run(familyId, nowMs);
    d1.prepare(
      `INSERT INTO family_accounts (account_blind_id, family_id, role, access_policy, updated_at_ms) VALUES (?, ?, 'admin', 'authorized', ?)`,
    ).run(acctA, familyId, nowMs);
    d1.prepare(
      `INSERT INTO family_accounts (account_blind_id, family_id, role, access_policy, updated_at_ms) VALUES (?, ?, 'member', 'authorized', ?)`,
    ).run(acctB, familyId, nowMs);
    d1.prepare(
      `INSERT INTO devices (device_id, family_id, public_key_spki_b64, status, created_at_ms, last_flushed_at_ms, bound_account_blind_id) VALUES (?, ?, 'pkA', 'active', ?, 0, ?)`,
    ).run(devA, familyId, nowMs, acctA);
    d1.prepare(
      `INSERT INTO devices (device_id, family_id, public_key_spki_b64, status, created_at_ms, last_flushed_at_ms, bound_account_blind_id) VALUES (?, ?, 'pkB', 'active', ?, 0, ?)`,
    ).run(devB, familyId, nowMs, acctB);

    const env = makeEnv(db, () => nowMs);
    const { sqlite: doSql, hub, queryLog, getAlarmMs, clearAlarm } = createInstrumentedDo(env);

    // Member A sends 2 events + official quotaSample (70% remaining)
    const pulseA1 = await hub.handlePulse(
      {
        familyId,
        deviceId: devA,
        nonce: "pa-1",
        deviceLastFlushedAtMs: 0,
        pulse: {
          familyId,
          schemaVersion: 2,
          activeAccountBlindId: acctA,
          knownPolicyRevision: 1,
          eventsBatch: [
            {
              eventId: "ev-a1",
              accountBlindId: acctA,
              bucketId: "3p-5h",
              occurredMinuteMs: nowMs - 120_000,
              windowResetAtMs: reset5h,
              totalTokens: 12_000,
              costMicroUsd: 2_500_000,
              pricingStatus: "priced",
              payloadHash: "1".repeat(64),
            },
            {
              eventId: "ev-a2",
              accountBlindId: acctA,
              bucketId: "3p-5h",
              occurredMinuteMs: nowMs - 60_000,
              windowResetAtMs: reset5h,
              totalTokens: 8_000,
              costMicroUsd: 1_500_000,
              pricingStatus: "priced",
              payloadHash: "2".repeat(64),
            },
          ],
          quotaSample: {
            sampledAtMinuteMs: nowMs,
            buckets: [
              { bucketId: "3p-5h", remainingPpm: 700_000, resetAtMs: reset5h },
            ],
          },
        },
      },
      nowMs,
    );
    assert.equal(pulseA1.status, 200);

    // Verify alarm was scheduled via O(1) LIMIT 1 (not COUNT(*) on pending_d1_flush!)
    assert.notEqual(getAlarmMs(), null);
    assert.equal(
      queryLog.some((q) =>
        /SELECT\s+COUNT\(\*\)\s+AS\s+cnt\s+FROM\s+pending_d1_flush/i.test(q.query),
      ),
      false,
      "scheduleNextAlarmIfNeeded must use SELECT 1 ... LIMIT 1 instead of COUNT(*)",
    );
    assert.ok(
      queryLog.some((q) =>
        /SELECT\s+1\s+FROM\s+pending_d1_flush\s+LIMIT\s+1/i.test(q.query),
      ),
    );

    // Member B sends 1 event in the SAME bucket & reset window -> must stay isolated from A in high-water!
    nowMs += 60_000;
    const pulseB1 = await hub.handlePulse(
      {
        familyId,
        deviceId: devB,
        nonce: "pb-1",
        deviceLastFlushedAtMs: 0,
        pulse: {
          familyId,
          schemaVersion: 2,
          activeAccountBlindId: acctB,
          knownPolicyRevision: 1,
          eventsBatch: [
            {
              eventId: "ev-b1",
              accountBlindId: acctB,
              bucketId: "3p-5h",
              occurredMinuteMs: nowMs - 60_000,
              windowResetAtMs: reset5h,
              totalTokens: 50_000,
              costMicroUsd: 9_000_000,
              pricingStatus: "priced",
              payloadHash: "3".repeat(64),
            },
          ],
        },
      },
      nowMs,
    );
    assert.equal(pulseB1.status, 200);

    const hwA = d1
      .prepare(
        `SELECT max_total_tokens, max_cost_micro_usd, max_steps_count
         FROM usage_bucket_high_water
         WHERE family_id = ? AND account_blind_id = ? AND bucket_id = '3p-5h'`,
      )
      .get(familyId, acctA) as
      | { max_total_tokens: number; max_cost_micro_usd: number; max_steps_count: number }
      | undefined;
    const hwB = d1
      .prepare(
        `SELECT max_total_tokens, max_cost_micro_usd, max_steps_count
         FROM usage_bucket_high_water
         WHERE family_id = ? AND account_blind_id = ? AND bucket_id = '3p-5h'`,
      )
      .get(familyId, acctB) as
      | { max_total_tokens: number; max_cost_micro_usd: number; max_steps_count: number }
      | undefined;

    assert.deepEqual(
      { ...hwA },
      {
        max_total_tokens: 20_000,
        max_cost_micro_usd: 4_000_000,
        max_steps_count: 2,
      },
    );
    assert.deepEqual(
      { ...hwB },
      {
        max_total_tokens: 50_000,
        max_cost_micro_usd: 9_000_000,
        max_steps_count: 1,
      },
    );

    // Trigger Q43 same-reset refill (70% -> 100% across two consecutive minutes) + post-refill event
    nowMs += 120_000;
    const refillAnchorMs = nowMs;
    const pulseRefill1 = await hub.handlePulse(
      {
        familyId,
        deviceId: devA,
        nonce: "pa-refill-1",
        deviceLastFlushedAtMs: 0,
        pulse: {
          familyId,
          schemaVersion: 2,
          activeAccountBlindId: acctA,
          knownPolicyRevision: 1,
          eventsBatch: [
            {
              eventId: "ev-a3-post-refill",
              accountBlindId: acctA,
              bucketId: "3p-5h",
              occurredMinuteMs: refillAnchorMs,
              windowResetAtMs: reset5h,
              totalTokens: 3_000,
              costMicroUsd: 750_000,
              pricingStatus: "priced",
              payloadHash: "4".repeat(64),
            },
          ],
          quotaSample: {
            sampledAtMinuteMs: refillAnchorMs,
            buckets: [
              { bucketId: "3p-5h", remainingPpm: 1_000_000, resetAtMs: reset5h },
            ],
          },
        },
      },
      nowMs,
    );
    assert.equal(pulseRefill1.status, 200);

    // Second minute sustains 100% -> confirms Q43 refill & calls sumWindowCost via covering index!
    nowMs += 60_000;
    const pulseRefill2 = await hub.handlePulse(
      {
        familyId,
        deviceId: devA,
        nonce: "pa-refill-2",
        deviceLastFlushedAtMs: 0,
        pulse: {
          familyId,
          schemaVersion: 2,
          activeAccountBlindId: acctA,
          knownPolicyRevision: 1,
          eventsBatch: [],
          quotaSample: {
            sampledAtMinuteMs: nowMs,
            buckets: [
              { bucketId: "3p-5h", remainingPpm: 990_000, resetAtMs: reset5h },
            ],
          },
        },
      },
      nowMs,
    );
    assert.equal(pulseRefill2.status, 200);

    // Live ledger for A must now hold ONLY post-refill event cost (750_000), and B must be 0!
    const liveA = doSql
      .prepare(
        `SELECT used_cost_micro_usd FROM window_ledger_live WHERE account_blind_id = ? AND bucket_id = '3p-5h'`,
      )
      .get(acctA) as { used_cost_micro_usd: number };
    const liveB = doSql
      .prepare(
        `SELECT used_cost_micro_usd FROM window_ledger_live WHERE account_blind_id = ? AND bucket_id = '3p-5h'`,
      )
      .get(acctB) as { used_cost_micro_usd: number };
    assert.equal(liveA.used_cost_micro_usd, 750_000);
    assert.equal(liveB.used_cost_micro_usd, 0);

    // 90-day retention purge via alarm() uses idx_ingested_events_ingested_at & purges ONLY >90d rows
    const oldIngestedMs = nowMs - INGESTED_RETENTION_MS - 10_000;
    doSql
      .prepare(
        `INSERT INTO ingested_events (
           device_id, event_id, account_blind_id, bucket_id, day_key,
           window_reset_at_ms, total_tokens, cost_micro_usd, pricing_status,
           payload_hash, ingested_at_ms, occurred_minute_ms
         ) VALUES (?, 'ev-expired-91d', ?, '3p-5h', '2026-09-01', ?, 100, 100, 'priced', ?, ?, ?)`,
      )
      .run(devA, acctA, oldIngestedMs + 3_600_000, "9".repeat(64), oldIngestedMs, oldIngestedMs);

    assert.equal(
      (doSql.prepare(`SELECT COUNT(*) AS cnt FROM ingested_events`).get() as { cnt: number }).cnt,
      5,
    );
    await hub.alarm();
    const afterAlarmIds = (
      doSql
        .prepare(`SELECT event_id FROM ingested_events ORDER BY event_id`)
        .all() as Array<{ event_id: string }>
    ).map((r) => r.event_id);
    assert.deepEqual(afterAlarmIds, [
      "ev-a1",
      "ev-a2",
      "ev-a3-post-refill",
      "ev-b1",
    ]);

    // Verify O(1) alarm scheduling when ONLY pending_rollup_breakdowns or pending_d1_rollup_adjustments has rows,
    // and stays idle when all pending tables + leases + slots are empty
    clearAlarm();
    await hub.alarm();
    assert.equal(getAlarmMs(), null, "idle DO with no pending work must not schedule alarm");

    doSql
      .prepare(
        `INSERT INTO pending_rollup_breakdowns (rollup_key, day_key, account_blind_id, bucket_id, e2ee_model_breakdown, updated_at_ms)
         VALUES ('2026-12-26|a|3p-5h', '2026-12-26', ?, '3p-5h', 'v1.aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb', ?)`,
      )
      .run(acctA, nowMs);
    clearAlarm();
    const idlePulseWithBreakdown = await hub.handlePulse(
      {
        familyId,
        deviceId: devA,
        nonce: "pa-breakdown-alarm",
        deviceLastFlushedAtMs: 0,
        pulse: {
          familyId,
          schemaVersion: 2,
          activeAccountBlindId: acctA,
          knownPolicyRevision: 1,
          eventsBatch: [],
        },
      },
      nowMs + 5_000,
    );
    assert.equal(idlePulseWithBreakdown.status, 200);
    assert.notEqual(
      getAlarmMs(),
      null,
      "O(1) pending_rollup_breakdowns check must schedule follow-up alarm",
    );

    doSql.prepare(`DELETE FROM pending_rollup_breakdowns`).run();
    doSql
      .prepare(
        `INSERT INTO pending_d1_rollup_adjustments (adj_id, day_key, account_blind_id, bucket_id, delta_steps, delta_tokens, delta_cost, delta_prov, created_at_ms)
         VALUES ('adj-1', '2026-12-26', ?, '3p-5h', -1, -100, -100, 0, ?)`,
      )
      .run(acctA, nowMs);
    clearAlarm();
    const idlePulseWithAdj = await hub.handlePulse(
      {
        familyId,
        deviceId: devA,
        nonce: "pa-adj-alarm",
        deviceLastFlushedAtMs: 0,
        pulse: {
          familyId,
          schemaVersion: 2,
          activeAccountBlindId: acctA,
          knownPolicyRevision: 1,
          eventsBatch: [],
        },
      },
      nowMs + 10_000,
    );
    assert.equal(idlePulseWithAdj.status, 200);
    assert.notEqual(
      getAlarmMs(),
      null,
      "O(1) pending_d1_rollup_adjustments check must schedule follow-up alarm",
    );

    doSql.close();
    d1.close();
  });

  it("4. safely & quickly upgrades an existing 30,000-row WAL SQLite database (v0.9.0 AND pre-v0.8.9 legacy schema) with zero data loss", async () => {
    const dir = mkdtempSync(join(tmpdir(), "agy-issue12-upgrade-"));
    try {
      const dbPath = join(dir, "do-family-30k.db");
      const sqlite = new DatabaseSync(dbPath);
      sqlite.exec(
        "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;",
      );

      // Seed exact pre-v0.8.9 / v0.9.0 legacy tables WITHOUT `occurred_minute_ms` on `ingested_events`
      // and WITHOUT `sample_source` on `calibration_samples_buffer`, WITH legacy `events_by_pool_reset`
      sqlite.exec(`
        CREATE TABLE ingested_events (
          device_id            TEXT NOT NULL,
          event_id             TEXT NOT NULL,
          account_blind_id     TEXT NOT NULL,
          bucket_id            TEXT NOT NULL,
          day_key              TEXT NOT NULL,
          window_reset_at_ms   INTEGER NOT NULL,
          total_tokens         INTEGER NOT NULL,
          cost_micro_usd       INTEGER NOT NULL,
          pricing_status       TEXT NOT NULL CHECK (pricing_status IN ('priced', 'provisional_priced')),
          payload_hash         TEXT NOT NULL,
          ingested_at_ms       INTEGER NOT NULL,
          PRIMARY KEY (device_id, event_id)
        );
        CREATE INDEX events_by_pool_reset
          ON ingested_events(bucket_id, window_reset_at_ms, account_blind_id);
        CREATE TABLE seen_nonces (
          nonce_key            TEXT PRIMARY KEY,
          expires_at_ms        INTEGER NOT NULL
        );
        CREATE TABLE calibration_samples_buffer (
          sample_id              TEXT PRIMARY KEY,
          bucket_id              TEXT NOT NULL,
          device_id              TEXT NOT NULL,
          implied_full_micro_usd INTEGER NOT NULL,
          sampled_at_ms          INTEGER NOT NULL
        );
        CREATE TABLE pool_device_spend_clock (
          pool_group TEXT NOT NULL, device_id TEXT NOT NULL, account_blind_id TEXT NOT NULL DEFAULT '',
          last_spend_at_ms INTEGER NOT NULL, PRIMARY KEY (pool_group, device_id, account_blind_id)
        );
      `);

      const nowMs = Date.UTC(2026, 11, 26, 12, 0, 0);
      const buckets = ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"];
      const accts = ["a1", "a2", "a3", "a4", "a5", "a6"];

      sqlite.exec("BEGIN");
      const insEvt = sqlite.prepare(
        `INSERT INTO ingested_events VALUES (?, ?, ?, ?, '2026-12-26', ?, 4000, 12000, 'priced', ?, ?)`,
      );
      for (let i = 0; i < 30_000; i++) {
        const b = buckets[i % 4]!;
        const ageMs = Math.floor((i / 30_000) * 89 * 86_400_000);
        const ts = nowMs - ageMs;
        const resetMs = ts + (b.endsWith("-5h") ? 5 * 3_600_000 : 7 * 86_400_000);
        insEvt.run(
          `dev-${i % 7}`,
          `ev-${i}`,
          accts[i % 6]!,
          b,
          resetMs,
          `ph-${i}`,
          ts,
        );
      }
      const insNonce = sqlite.prepare(`INSERT INTO seen_nonces VALUES (?, ?)`);
      for (let i = 0; i < 150; i++) {
        insNonce.run(`dev-${i % 7}:old-${i}`, nowMs - 5_000);
      }
      const insCal = sqlite.prepare(
        `INSERT INTO calibration_samples_buffer VALUES (?, ?, ?, 50000000, ?)`,
      );
      for (let i = 0; i < 80; i++) {
        insCal.run(`c-${i}`, buckets[i % 4]!, `dev-${i % 7}`, nowMs - i * 60_000);
      }
      sqlite
        .prepare(`INSERT INTO pool_device_spend_clock VALUES ('3p', 'dev-0', 'a1', ?)`)
        .run(nowMs);
      sqlite.exec("COMMIT");

      const { db } = createTypedD1();
      const env = makeEnv(db, () => nowMs);
      const { hub } = createInstrumentedDo(env, sqlite);

      // First startup on 30,000-row legacy WAL DB: ALTER TABLE + CREATE INDEX + DROP old index
      const t0 = performance.now();
      const resp1 = await hub.fetch(
        new Request("https://do.internal/internal/check-nonce", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            familyId: "fam-30k",
            deviceId: "dev-0",
            nonce: "upgrade-1",
          }),
        }),
      );
      const upgradeMs = performance.now() - t0;
      assert.equal(resp1.status, 200);
      assert.ok(
        upgradeMs < 3_000,
        `30,000-row WAL upgrade DDL should finish well under 3s, took ${upgradeMs.toFixed(1)}ms`,
      );

      // Verify zero data loss & all 150 expired nonces cleaned up via new index
      assert.equal(
        (sqlite.prepare(`SELECT COUNT(*) AS cnt FROM ingested_events`).get() as { cnt: number }).cnt,
        30_000,
      );
      assert.equal(
        (sqlite.prepare(`SELECT COUNT(*) AS cnt FROM seen_nonces`).get() as { cnt: number }).cnt,
        1,
      );

      // Verify planner on upgraded 30,000-row WAL DB
      const hwPlan = explainDetails(
        sqlite,
        `SELECT COALESCE(SUM(total_tokens), 0), COALESCE(SUM(cost_micro_usd), 0), COUNT(*)
         FROM ingested_events
         WHERE account_blind_id = ? AND bucket_id = ? AND window_reset_at_ms BETWEEN ? AND ?`,
        ["a1", "3p-weekly", nowMs, nowMs + 7 * 86_400_000],
      );
      assert.ok(
        hwPlan.some((d) =>
          /USING COVERING INDEX idx_ingested_events_window_cover/i.test(d),
        ),
        `Expected covering index after 30k upgrade, got: ${JSON.stringify(hwPlan)}`,
      );

      // Simulate cold restart / hibernation wake on same WAL DB (idempotent DDL must be instantaneous)
      const { hub: hub2 } = createInstrumentedDo(env, sqlite);
      const t1 = performance.now();
      const resp2 = await hub2.fetch(
        new Request("https://do.internal/internal/check-nonce", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            familyId: "fam-30k",
            deviceId: "dev-0",
            nonce: "upgrade-2",
          }),
        }),
      );
      const warmWakeMs = performance.now() - t1;
      assert.equal(resp2.status, 200);
      assert.ok(
        warmWakeMs < 500,
        `Idempotent warm wake DDL should be fast, took ${warmWakeMs.toFixed(1)}ms`,
      );

      sqlite.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
