import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { FamilyHubDO } from "../src/family-hub-do.ts";
import type { Env } from "../src/types.ts";

const NOW = Date.UTC(2026, 11, 29, 12);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function fixture(t: TestContext, db?: unknown) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  const values = new Map<string, unknown>();
  let alarm: number | null = null;
  const storage = {
    sql: {
      exec(query: string, ...args: SQLInputValue[]) {
        const stmt = sql.prepare(query);
        const rows = /^\s*SELECT/i.test(query) ? stmt.all(...args) : (stmt.run(...args), []);
        return { toArray: () => rows };
      },
    },
    transactionSync: <T>(fn: () => T) => fn(),
    get: async (key: string) => values.get(key),
    put: async (key: string, value: unknown) => { values.set(key, value); },
    getAlarm: async () => alarm,
    setAlarm: async (value: number | null) => { alarm = value; },
  };
  const hub = new FamilyHubDO(
    { id: { name: "family" }, storage } as unknown as DurableObjectState,
    { DB: db, __TEST_NOW_MS: () => NOW } as unknown as Env,
  );
  hub["ensureSchema"]();
  return { sql, hub, storage };
}

function verify(hub: FamilyHubDO, bucketId = "gemini-weekly") {
  const policy: Parameters<FamilyHubDO["computeMyBucketBudgets"]>[2] = {
    familyId: "family", policyRevision: 1, priceCatalogVersion: 1, wirePriceCatalog: [],
    members: new Map(["a", "b"].map(accountBlindId => [accountBlindId, {
      accountBlindId, role: "member", status: "active", accessPolicy: "authorized", expiresAtMs: null,
    }] as const)),
    policies: new Map(), approvedGrants: [], pendingGrants: [], pendingGrantVotes: new Map(),
    poolFullMicroUsd: new Map(), poolCalibrationMeta: new Map(), manualPoolCalibrations: new Set(),
    activeDevices: [], adminPublicKeySpkiB64: null, expectedClientHashes: [], expectedHooksHashes: [],
    minClientVersion: null, installedAccountsFromD1: new Set(), recentViolations: [],
  };
  const ledger = [{
    account_blind_id: "b", bucket_id: bucketId,
    window_reset_at_ms: NOW + (bucketId.endsWith("-5h") ? 4 * HOUR : 6 * DAY),
    used_estimated_ppm: 700_000, official_rem_ppm: 300_000,
    official_sampled_at_ms: NOW, updated_at_ms: NOW,
  }];
  const result = hub["computePoolVerificationSummaries"](NOW, policy, ledger);
  const [budget] = hub["computeMyBucketBudgets"]("b", "authorized", policy, ledger, {
    nowMs: NOW, prevLockSinceByBucket: new Map(), poolVerifByBucket: result.byBucket,
    unverifiedAccountsByBucket: result.unverifiedAccountsByBucket,
  });
  return { summary: result.byBucket.get(bucketId)!, budget: budget! };
}

function devices(sql: DatabaseSync, lastActive: number) {
  sql.prepare(`INSERT INTO member_device_activity_live
    (account_blind_id, device_id, last_pulse_at_ms, usage_through_at_ms)
    VALUES ('a','spare',?,?), ('b','reporter',?,?)`).run(lastActive, lastActive, NOW, NOW);
}

test("a fully synced prior-window spare no longer defers verification or the personal limit", t => {
  const { sql, hub } = fixture(t);
  devices(sql, NOW - 2 * DAY);
  const { summary, budget } = verify(hub);
  assert.equal(summary.state, "verified");
  assert.equal(summary.expectedDeviceCount, 1);
  assert.equal(summary.coveredDeviceCount, 1);
  assert.equal(summary.verifiedThroughAtMs, NOW);
  assert.equal(budget.deferredPersonalLock, false);
  assert.ok(typeof budget.effectiveCeilingPpm === "number" && budget.myUsedPpm > budget.effectiveCeilingPpm);
  assert.notEqual(budget.limitStatus, "usable");

  sql.exec("UPDATE member_device_activity_live SET scan_incomplete=1 WHERE device_id='spare'");
  const incomplete = verify(hub);
  assert.equal(incomplete.summary.state, "pending_peer_sync");
  assert.equal(incomplete.budget.deferredPersonalLock, true);
  sql.exec("UPDATE member_device_activity_live SET scan_incomplete=0, usage_through_at_ms=0 WHERE device_id='spare'");
  assert.equal(verify(hub).summary.state, "pending_peer_sync");
});

test("the same spare can be dormant in 5h but active in weekly, and pool spend fences rollover", t => {
  const { sql, hub } = fixture(t);
  devices(sql, NOW - 7 * HOUR);
  assert.equal(verify(hub).budget.deferredPersonalLock, true);
  sql.prepare("UPDATE member_device_activity_live SET last_pulse_at_ms=? WHERE device_id='spare'")
    .run(NOW - 2 * HOUR);
  assert.equal(verify(hub, "gemini-5h").summary.state, "verified");
  sql.prepare(`INSERT INTO pool_device_spend_clock
    (pool_group,device_id,account_blind_id,last_spend_at_ms) VALUES ('gemini','spare','other',?)`)
    .run(NOW - HOUR);
  assert.equal(verify(hub, "gemini-5h").summary.state, "pending_peer_sync");
  assert.equal(verify(hub, "3p-5h").summary.state, "verified");
  // Even if the activity cache predates both 5h windows, spending at the
  // exact boundary of the current window keeps the spare in scope.
  sql.exec("UPDATE member_device_activity_live SET last_pulse_at_ms=usage_through_at_ms WHERE device_id='spare'");
  assert.equal(verify(hub, "gemini-5h").summary.state, "pending_peer_sync");
});

test("alarm expiry and retention queries use the open and closed queue indexes", t => {
  const { sql } = fixture(t);
  const plan = (query: string) => sql.prepare("EXPLAIN QUERY PLAN " + query)
    .all(NOW).map(row => row.detail).join(" ");
  assert.match(plan(`SELECT MIN(reserved_until_ms) FROM slot_queue
    WHERE status IN ('waiting','active','grace_requested') AND reserved_until_ms > ?`),
    /idx_slot_queue_open_expiry/);
  assert.match(plan(`DELETE FROM slot_queue WHERE status IN ('released','expired') AND updated_at_ms < ?`),
    /idx_slot_queue_closed_updated/);
});

test("a lost acknowledgement and multiple bounded alarms preserve exact hourly and daily totals", async t => {
  const d1 = new DatabaseSync(":memory:");
  t.after(() => d1.close());
  const migrations = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(migrations).filter(f => /^\d+.*\.sql$/.test(f)).sort()) {
    d1.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  let loseAck = true;
  const { sql, hub, storage } = fixture(t, {
    prepare(query: string) {
      const stmt = d1.prepare(query);
      return {
        first: async () => stmt.get(),
        bind: (...args: SQLInputValue[]) => () => stmt.run(...args),
      };
    },
    async batch(statements: Array<() => unknown>) {
      for (const execute of statements) execute();
      if (loseAck) {
        loseAck = false;
        throw new Error("lost batch acknowledgement");
      }
    },
  });
  const insert = sql.prepare(`INSERT INTO pending_d1_flush
    (device_id,event_id,account_blind_id,bucket_id,day_key,occurred_minute_ms,window_reset_at_ms,
     latest_total_tokens,latest_cost_micro_usd,latest_pricing_status,payload_hash,
     delta_steps_count,delta_total_tokens,delta_cost_micro_usd)
    VALUES ('reporter',?,'b','gemini-5h','2026-12-29',?,?,100,1000,'priced',?,1,100,1000)`);
  for (let i = 0; i < 140; i++) insert.run(String(i), NOW, NOW + HOUR, String(i));
  const pending = () => sql.prepare("SELECT COUNT(*) AS n FROM pending_d1_flush").get()!.n;
  await assert.rejects(hub.alarm(), /lost batch acknowledgement/);
  assert.equal(pending(), 140);
  await hub.alarm();
  assert.equal(pending(), 12);
  assert.equal(await storage.getAlarm(), NOW + 500);
  await storage.setAlarm(null);
  await hub.alarm();
  assert.equal(pending(), 0);
  assert.equal(await storage.getAlarm(), null);
  assert.equal(d1.prepare("SELECT COUNT(*) AS n FROM usage_events").get()!.n, 140);
  for (const table of ["usage_rollups_daily", "usage_rollups_hourly"]) {
    const row = d1.prepare(`SELECT steps_count, total_tokens, cost_micro_usd FROM ${table}`).get()!;
    assert.deepEqual([row.steps_count, row.total_tokens, row.cost_micro_usd], [140, 14_000, 140_000]);
  }
});
