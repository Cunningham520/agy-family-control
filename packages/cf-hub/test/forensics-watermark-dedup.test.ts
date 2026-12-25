import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildCanonicalSignatureString,
  EMPTY_BODY_SHA256_HEX,
} from "../src/auth-ed25519.ts";
import { FamilyHubDO } from "../src/family-hub-do.ts";
import {
  checkAndUpdateSessionWatermarks,
  recordForensicsEvent,
  upsertBucketHighWaterMonotonic,
} from "../src/forensics.ts";
import worker from "../src/index.ts";
import { HUB_VERSION } from "../src/security.ts";
import {
  bytesToBase64Url,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
  type Env,
} from "../src/types.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = resolve(__dirname, "..", "migrations");

const MIGRATIONS_PRE_0009 = [
  "0001_init.sql",
  "0002_v2_family_upgrade.sql",
  "0003_v4_family_upgrade.sql",
  "0004_v5_roster_integrity_fairness.sql",
  "0005_key_continuity.sql",
  "0006_v7_hardening_forensics.sql",
  "0007_v8_dynamic_elastic_quota_calibration.sql",
  "0008_v082_experience_reliability.sql",
];

const ALL_MIGRATIONS_0009 = [
  ...MIGRATIONS_PRE_0009,
  "0009_forensics_watermark_dedup.sql",
];

function wrapSqliteAsD1(sqlite: DatabaseSync): D1Database {
  const makeStmt = (query: string, bound: unknown[] = []) => ({
    query,
    bound,
    bind(...values: unknown[]) {
      return makeStmt(
        query,
        values.map((v) =>
          v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v,
        ),
      );
    },
    async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
      const stmt = sqlite.prepare(query);
      const row = (
        bound.length > 0 ? stmt.get(...(bound as never[])) : stmt.get()
      ) as Record<string, unknown> | undefined;
      if (!row) return null;
      return (col ? row[col] : { ...row }) as T;
    },
    async all<T = Record<string, unknown>>() {
      const stmt = sqlite.prepare(query);
      const rows = (
        bound.length > 0 ? stmt.all(...(bound as never[])) : stmt.all()
      ) as Array<Record<string, unknown>>;
      return {
        success: true,
        results: rows.map((r) => ({ ...r }) as T),
        meta: {},
      };
    },
    async run() {
      const stmt = sqlite.prepare(query);
      const res =
        bound.length > 0 ? stmt.run(...(bound as never[])) : stmt.run();
      return {
        success: true,
        results: [],
        meta: { changes: Number(res.changes ?? 0) },
      };
    },
  });

  return {
    prepare(query: string) {
      return makeStmt(query);
    },
    async batch(stmts: Array<ReturnType<typeof makeStmt>>) {
      const out = [];
      sqlite.exec("SAVEPOINT d1_test_batch");
      try {
        for (const s of stmts) {
          const upper = s.query.trim().toUpperCase();
          if (upper.startsWith("SELECT") || /\bRETURNING\b/i.test(upper)) {
            out.push(await s.all());
          } else {
            out.push(await s.run());
          }
        }
        sqlite.exec("RELEASE SAVEPOINT d1_test_batch");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK TO SAVEPOINT d1_test_batch");
        sqlite.exec("RELEASE SAVEPOINT d1_test_batch");
        throw e;
      }
    },
    async exec(sqlText: string) {
      sqlite.exec(sqlText);
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;
}

function createTestD1(migrations: readonly string[]) {
  const sqlite = new DatabaseSync(":memory:");
  for (const fn of migrations) {
    sqlite.exec(readFileSync(resolve(MIGRATIONS_DIR, fn), "utf8"));
  }
  return { sqlite, db: wrapSqliteAsD1(sqlite) };
}

class MockDoSqlStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]) {
    const trimmed = query.trim();
    const isSelect = /^(SELECT|PRAGMA|WITH)\b/i.test(trimmed);
    const normalized = bindings.map((v) =>
      v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v,
    );
    if (!isSelect && normalized.length === 0) {
      this.sqlite.exec(query);
      const empty: T[] = [];
      return {
        toArray: () => empty,
        one: () => undefined,
        [Symbol.iterator]: () => empty[Symbol.iterator](),
      };
    }
    const stmt = this.sqlite.prepare(query);
    if (isSelect || /\bRETURNING\b/i.test(trimmed)) {
      const rows = (
        normalized.length > 0
          ? stmt.all(...(normalized as never[]))
          : stmt.all()
      ) as Array<Record<string, unknown>>;
      const mapped = rows.map((r) => ({ ...r }) as T);
      return {
        toArray: () => mapped,
        one: () => mapped[0],
        [Symbol.iterator]: () => mapped[Symbol.iterator](),
      };
    }
    if (normalized.length > 0) stmt.run(...(normalized as never[]));
    else stmt.run();
    const empty: T[] = [];
    return {
      toArray: () => empty,
      one: () => undefined,
      [Symbol.iterator]: () => empty[Symbol.iterator](),
    };
  }
}

describe("Forensics Watermark Deduplication & Zero-Metric Rollback Guard", () => {
  it("deduplicates session.wipe across unchanged/recovering pulses and re-alerts on further drops (migrated 0009 + unmigrated 0008 cold fallback)", async () => {
    const familyId = "00000000-0000-4000-8000-000000009901";
    const accountBlindId = "a".repeat(64);
    const deviceId = "11111111-2222-4333-8444-555555559901";
    const sessionDigest = "c".repeat(64);

    // 1) Migrated D1 (`0001..0009` with `session_watermarks.last_seen_tokens`)
    {
      const { sqlite, db } = createTestD1(ALL_MIGRATIONS_0009);
      let nowMs = 1_770_000_000_000;

      const step = async (tokens: number) => {
        nowMs += 30_000;
        const wipes = await checkAndUpdateSessionWatermarks(db, {
          familyId,
          accountBlindId,
          deviceId,
          watermarks: [{ sessionDigest, totalTokens: tokens }],
          nowMs,
        });
        for (const w of wipes) {
          await recordForensicsEvent(db, {
            familyId,
            accountBlindId,
            deviceId,
            kind: "session.wipe",
            severity: "high",
            detailCode: `digest:${w.sessionDigest.slice(0, 12)}`,
            metricNum: Math.max(0, w.priorTokens - w.incomingTokens),
            occurredAtMs: nowMs,
          });
        }
        return wipes;
      };

      // Initial baseline 10_000 -> no wipe
      assert.equal((await step(10_000)).length, 0);

      // First drop 10_000 -> 1_000 -> fires ONCE (metric = 9_000) and records last_seen_tokens = 1_000
      const w1 = await step(1_000);
      assert.equal(w1.length, 1);
      assert.equal(w1[0]!.priorTokens - w1[0]!.incomingTokens, 9_000);
      const wmRow1 = sqlite
        .prepare(
          "SELECT max_total_tokens, last_seen_tokens FROM session_watermarks WHERE session_digest = ?",
        )
        .get(sessionDigest) as {
        max_total_tokens: number;
        last_seen_tokens: number;
      };
      assert.equal(wmRow1.max_total_tokens, 10_000);
      assert.equal(wmRow1.last_seen_tokens, 1_000);

      // Unchanged pulses (1_000, 1_000) & recovering pulses (2_500, 6_000 < 10_000) -> 0 duplicate alerts!
      assert.equal((await step(1_000)).length, 0);
      assert.equal((await step(1_000)).length, 0);
      assert.equal((await step(2_500)).length, 0);
      assert.equal((await step(6_000)).length, 0);

      // Second drop (6_000 -> 2_000, even though 2_000 > first wipe's 1_000!) -> MUST fire new wipe!
      const w2 = await step(2_000);
      assert.equal(w2.length, 1);
      assert.equal(w2[0]!.incomingTokens, 2_000);

      // Unchanged at 2_000 -> 0 duplicate alerts
      assert.equal((await step(2_000)).length, 0);

      // Recover past peak (2_000 -> 15_000), then drop again (15_000 -> 12_000) -> MUST fire 3rd wipe (metric = 3_000)!
      assert.equal((await step(15_000)).length, 0);
      const w3 = await step(12_000);
      assert.equal(w3.length, 1);
      assert.equal(w3[0]!.priorTokens - w3[0]!.incomingTokens, 3_000);

      const events = sqlite
        .prepare(
          "SELECT metric_num FROM forensics_events WHERE kind = 'session.wipe' ORDER BY occurred_at_ms ASC",
        )
        .all() as Array<{ metric_num: number }>;
      assert.deepEqual(
        events.map((e) => e.metric_num),
        [9_000, 8_000, 3_000],
      );
      sqlite.close();
    }

    // 2) Unmigrated D1 (`0001..0008` without `last_seen_tokens` column) + cold isolate restarts (brand-new D1 wrapper per pulse)
    {
      const { sqlite } = createTestD1(MIGRATIONS_PRE_0009);
      let nowMs = 1_770_100_000_000;

      const coldPulse = async (tokens: number) => {
        nowMs += 30_000;
        // Construct a brand-new D1Database wrapper object on every pulse so WeakMap misses
        // and exercises the `forensics_events` query fallback on an unmigrated DB!
        const freshDbWrapper = wrapSqliteAsD1(sqlite);
        const wipes = await checkAndUpdateSessionWatermarks(freshDbWrapper, {
          familyId,
          accountBlindId,
          deviceId,
          watermarks: [{ sessionDigest, totalTokens: tokens }],
          nowMs,
        });
        for (const w of wipes) {
          await recordForensicsEvent(freshDbWrapper, {
            familyId,
            accountBlindId,
            deviceId,
            kind: "session.wipe",
            severity: "high",
            detailCode: `digest:${w.sessionDigest.slice(0, 12)}`,
            metricNum: Math.max(0, w.priorTokens - w.incomingTokens),
            occurredAtMs: nowMs,
          });
        }
        return wipes;
      };

      assert.equal((await coldPulse(10_000)).length, 0);
      assert.equal((await coldPulse(1_000)).length, 1); // First drop -> fires once
      assert.equal((await coldPulse(1_000)).length, 0); // Unchanged -> deduplicated via forensics_events
      assert.equal((await coldPulse(2_500)).length, 0); // Recovering -> deduplicated via forensics_events
      assert.equal((await coldPulse(400)).length, 1); // Further drop (< 1_000) -> fires second alert!
      assert.equal((await coldPulse(400)).length, 0); // Unchanged after second drop -> deduplicated!

      const rows = sqlite
        .prepare(
          "SELECT metric_num FROM forensics_events WHERE kind = 'session.wipe' ORDER BY occurred_at_ms ASC",
        )
        .all() as Array<{ metric_num: number }>;
      assert.deepEqual(
        rows.map((r) => r.metric_num),
        [9_000, 9_600],
      );
      sqlite.close();
    }
  });

  it("never logs metric_num = 0 on cost-only dips (emits cost_floor_breach) and deduplicates bucket.rollback + session.wipe end-to-end in FamilyHubDO", async () => {
    const { sqlite, db } = createTestD1(ALL_MIGRATIONS_0009);
    let nowMs = 1_770_200_000_000;

    // 1) Direct unit check on `upsertBucketHighWaterMonotonic` flags & deduplication
    const famUnit = "00000000-0000-4000-8000-000000009902";
    const memberUnit = "b".repeat(64);
    const resetMs = nowMs + 5 * 3_600_000;

    const u0 = await upsertBucketHighWaterMonotonic(db, {
      familyId: famUnit,
      accountBlindId: memberUnit,
      bucketId: "3p-5h",
      windowResetAtMs: resetMs,
      totalTokens: 50_000,
      costMicroUsd: 500_000,
      stepsCount: 4,
      nowMs,
    });
    assert.equal(u0.rolledBack, false);
    assert.equal(u0.tokenRolledBack, false);
    assert.equal(u0.costRolledBack, false);

    // Tokens GROW (50_000 -> 60_000) while cost DIPS (500_000 -> 250_000)
    const u1 = await upsertBucketHighWaterMonotonic(db, {
      familyId: famUnit,
      accountBlindId: memberUnit,
      bucketId: "3p-5h",
      windowResetAtMs: resetMs,
      totalTokens: 60_000,
      costMicroUsd: 250_000,
      stepsCount: 5,
      nowMs: nowMs + 30_000,
    });
    assert.equal(u1.tokenRolledBack, false);
    assert.equal(u1.costRolledBack, true);
    assert.equal(u1.priorCost - 250_000, 250_000);

    // Unchanged & recovering cost (< 500_000) -> NO duplicate rollback flags!
    const u2 = await upsertBucketHighWaterMonotonic(db, {
      familyId: famUnit,
      accountBlindId: memberUnit,
      bucketId: "3p-5h",
      windowResetAtMs: resetMs,
      totalTokens: 60_000,
      costMicroUsd: 250_000,
      stepsCount: 5,
      nowMs: nowMs + 60_000,
    });
    assert.equal(u2.rolledBack, false);
    assert.equal(u2.tokenRolledBack, false);
    assert.equal(u2.costRolledBack, false);

    const u3 = await upsertBucketHighWaterMonotonic(db, {
      familyId: famUnit,
      accountBlindId: memberUnit,
      bucketId: "3p-5h",
      windowResetAtMs: resetMs,
      totalTokens: 70_000,
      costMicroUsd: 350_000,
      stepsCount: 6,
      nowMs: nowMs + 90_000,
    });
    assert.equal(u3.rolledBack, false);

    // Further cost drop (350_000 -> 180_000) -> costRolledBack fires again!
    const u4 = await upsertBucketHighWaterMonotonic(db, {
      familyId: famUnit,
      accountBlindId: memberUnit,
      bucketId: "3p-5h",
      windowResetAtMs: resetMs,
      totalTokens: 80_000,
      costMicroUsd: 180_000,
      stepsCount: 7,
      nowMs: nowMs + 120_000,
    });
    assert.equal(u4.tokenRolledBack, false);
    assert.equal(u4.costRolledBack, true);

    // 2) Full `FamilyHubDO` `/api/v1/sync/pulse` E2E verification:
    //    Verify cost-only dip emits `cost_floor_breach` with positive metric_num (NEVER `monotonic_floor_breach` with 0),
    //    and repeated pulses with unchanged shrunk session watermark + dipped cost never spam duplicate forensics rows.
    const familyId = "00000000-0000-4000-8000-000000009903";
    const aliceBlind = "d".repeat(64);
    const deviceId = "22222222-3333-4444-8555-666666669903";
    const sessDigest = "e".repeat(64);

    const doSql = new MockDoSqlStorage();
    const kv = new Map<string, unknown>();
    let txDepth = 0;
    let scheduledAlarmMs: number | null = null;
    const waitUntils: Array<Promise<unknown>> = [];
    if (
      typeof (globalThis as Record<string, unknown>)
        .WebSocketRequestResponsePair === "undefined"
    ) {
      (
        globalThis as Record<string, unknown>
      ).WebSocketRequestResponsePair = class {
        public readonly request: string;
        public readonly response: string;
        constructor(req: string, resp: string) {
          this.request = req;
          this.response = resp;
        }
      };
    }
    const doState = {
      id: { name: familyId, toString: () => `do:${familyId}` },
      storage: {
        sql: doSql,
        get: async <T>(key: string) => kv.get(key) as T | undefined,
        put: async (key: string, val: unknown) => {
          kv.set(key, val);
        },
        delete: async (key: string) => kv.delete(key),
        getAlarm: async () => scheduledAlarmMs,
        setAlarm: async (ts: number | Date) => {
          scheduledAlarmMs = typeof ts === "number" ? ts : ts.getTime();
        },
        deleteAlarm: async () => {
          scheduledAlarmMs = null;
        },
        transactionSync: <T>(fn: () => T): T => {
          txDepth += 1;
          const sp = `do_sp_${txDepth}`;
          doSql.sqlite.exec(`SAVEPOINT ${sp}`);
          try {
            const res = fn();
            doSql.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
            return res;
          } catch (err) {
            doSql.sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
            doSql.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
            throw err;
          } finally {
            txDepth -= 1;
          }
        },
      },
      waitUntil: (p: Promise<unknown>) => {
        waitUntils.push(Promise.resolve(p).catch(() => {}));
      },
      setWebSocketAutoResponse: () => {},
      acceptWebSocket: () => {},
      getWebSockets: () => [],
      getTags: () => [],
      blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => await fn(),
    } as unknown as DurableObjectState;

    const adminToken = "forensics-dedup-admin-token-32bytes-secret";
    let doInstance: FamilyHubDO;
    const env: Env = {
      DB: db,
      FAMILY_HUB: {
        idFromName: (name: string) =>
          ({ name, toString: () => `do:${name}` }) as DurableObjectId,
        get: () => ({
          fetch: (input: RequestInfo | URL, init?: RequestInit) => {
            const req =
              input instanceof Request
                ? input
                : new Request(String(input), init);
            return doInstance.fetch(req);
          },
        }),
      } as unknown as DurableObjectNamespace,
      DASHBOARD_HOST: "agy.example.com",
      AGENT_API_HOST: "agy-api.example.com",
      SERVER_ACCESS_PEPPER: "forensics-test-pepper-high-entropy-32bytes",
      EPHEMERAL_RL_SECRET: "forensics-test-rl-secret-high-entropy-32b",
      WEBHOOK_ENCRYPTION_KEY: "forensics-test-webhook-enc-key-32bytes!!",
      DASHBOARD_ADMIN_TOKEN: adminToken,
      __TEST_NOW_MS: () => nowMs,
    };
    doInstance = new FamilyHubDO(doState, env);

    // Bootstrap family with aliceBlind as active authorized seat + enrolled Ed25519 device
    const initResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          Origin: "https://agy.example.com",
          "X-Requested-With": "agy-fc-dashboard",
          "X-Agy-Admin-Token": adminToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: aliceBlind,
        }),
      }),
      env,
    );
    assert.equal(initResp.status, 201);

    const codeResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/enroll-code", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          Origin: "https://agy.example.com",
          "X-Requested-With": "agy-fc-dashboard",
          "X-Agy-Admin-Token": adminToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ttlSeconds: 3600,
          boundAccountBlindId: aliceBlind,
        }),
      }),
      env,
    );
    assert.equal(codeResp.status, 200);
    const { enrollmentCode } = (await codeResp.json()) as {
      enrollmentCode: string;
    };

    const kp = (await crypto.subtle.generateKey("Ed25519", true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const spki = new Uint8Array(
      await crypto.subtle.exportKey("spki", kp.publicKey),
    );
    const enrollResp = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/agent/enroll", {
        method: "POST",
        headers: {
          Host: "agy-api.example.com",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enrollmentCode,
          deviceId,
          publicKeySpkiB64: Buffer.from(spki).toString("base64"),
        }),
      }),
      env,
    );
    assert.equal(enrollResp.status, 200);

    let hookSeq = 0;
    let nonceSeq = 0;
    let attestNonce: string | undefined;
    {
      const sendPulse = async (
        eventsBatch: Array<{
          eventId: string;
          totalTokens: number;
          costMicroUsd: number;
          pricingStatus: "priced" | "provisional_priced";
        }>,
        watermarkTokens: number,
      ) => {
        nowMs += 20_000;
        hookSeq += 1;
        nonceSeq += 1;
        const winReset = 1_770_220_000_000;
        const formattedEvents = await Promise.all(
          eventsBatch.map(async (ev) => {
            const core = {
              eventId: ev.eventId,
              accountBlindId: aliceBlind,
              bucketId: "3p-5h",
              occurredMinuteMs: Math.floor(nowMs / 60_000) * 60_000,
              windowResetAtMs: winReset,
              totalTokens: ev.totalTokens,
              costMicroUsd: ev.costMicroUsd,
              pricingStatus: ev.pricingStatus,
              e2eeDetailBlob: null,
            };
            const payloadHash = await sha256Hex(utf8Bytes(JSON.stringify(core)));
            return { ...core, payloadHash };
          }),
        );
        const bodyStr = JSON.stringify({
          schemaVersion: 2,
          familyId,
          activeAccountBlindId: aliceBlind,
          knownPolicyRevision: 1,
          eventsBatch: formattedEvents,
          sessionWatermarks: [
            { sessionDigest: sessDigest, totalTokens: watermarkTokens },
          ],
          clientIntegrity: {
            clientVersion: HUB_VERSION,
            manifestHash: "a".repeat(64),
            hookSeq,
            ...(attestNonce ? { attestReplyNonce: attestNonce } : {}),
          },
        });
        const bodyBytes = utf8Bytes(bodyStr);
        const bodySha =
          bodyBytes.byteLength > 0
            ? await sha256Hex(bodyBytes)
            : EMPTY_BODY_SHA256_HEX;
        const nonce = `dedup-nonce-${nonceSeq}-${nowMs}`;
        const ts = String(nowMs);
        const canonical = buildCanonicalSignatureString({
          method: "POST",
          pathAndQuery: "/api/v1/sync/pulse",
          deviceId,
          timestampMs: ts,
          nonce,
          bodySha256Hex: bodySha,
        });
        const sigBuf = await crypto.subtle.sign(
          "Ed25519",
          kp.privateKey,
          toArrayBuffer(utf8Bytes(canonical)),
        );
        const resp = await worker.fetch(
          new Request("https://agy-api.example.com/api/v1/sync/pulse", {
            method: "POST",
            headers: {
              Host: "agy-api.example.com",
              "Content-Type": "application/json",
              "X-Agy-Device-Id": deviceId,
              "X-Agy-Timestamp": ts,
              "X-Agy-Nonce": nonce,
              "X-Agy-Signature": bytesToBase64Url(new Uint8Array(sigBuf)),
            },
            body: bodyStr,
          }),
          env,
        );
        assert.equal(resp.status, 200);
        const json = (await resp.json()) as { nextAttestNonce?: string };
        if (json.nextAttestNonce) attestNonce = json.nextAttestNonce;
      };

      const ev1 = "1".repeat(64);
      const ev2 = "2".repeat(64);
      const ev3 = "3".repeat(64);

      // Pulse 1: provisional high-cost event 1 (50_000 tokens, $0.50 = 500_000 microUsd), session watermark = 50_000
      await sendPulse(
        [
          {
            eventId: ev1,
            totalTokens: 50_000,
            costMicroUsd: 500_000,
            pricingStatus: "provisional_priced",
          },
        ],
        50_000,
      );

      // Pulse 2: event 1 repriced downward ($0.50 -> $0.15, same 50_000 tokens!) + new event 2 (15_000 tokens, $0.05)
      // Total tokens GREW (50_000 -> 65_000) while total cost DIPPED (500_000 -> 200_000),
      // AND session watermark dropped (50_000 -> 12_000).
      await sendPulse(
        [
          {
            eventId: ev1,
            totalTokens: 50_000,
            costMicroUsd: 150_000,
            pricingStatus: "priced",
          },
          {
            eventId: ev2,
            totalTokens: 15_000,
            costMicroUsd: 50_000,
            pricingStatus: "priced",
          },
        ],
        12_000,
      );

      // Pulse 3 & Pulse 4: subsequent pulses where bucket totals remain < $0.50 (`ev3` adds 5_000 tokens / $0.02 -> $0.22 < $0.50)
      // and session watermark stays 12_000 then partially recovers to 18_000 (< 50_000).
      await sendPulse([], 12_000);
      await sendPulse(
        [
          {
            eventId: ev3,
            totalTokens: 5_000,
            costMicroUsd: 20_000,
            pricingStatus: "priced",
          },
        ],
        18_000,
      );

      const forensicsRows = sqlite
        .prepare(
          `SELECT kind, detail_code, metric_num
           FROM forensics_events
           WHERE family_id = ?
           ORDER BY occurred_at_ms ASC`,
        )
        .all(familyId) as Array<{
        kind: string;
        detail_code: string | null;
        metric_num: number | null;
      }>;

      const rollbacks = forensicsRows.filter((r) => r.kind === "bucket.rollback");
      const wipes = forensicsRows.filter((r) => r.kind === "session.wipe");

      assert.equal(
        rollbacks.some((r) => (r.metric_num ?? 0) <= 0),
        false,
        "bucket.rollback must NEVER record metric_num <= 0",
      );
      assert.equal(
        rollbacks.some((r) => r.detail_code === "monotonic_floor_breach"),
        false,
        "Cost-only dip with growing tokens must NOT emit monotonic_floor_breach",
      );
      assert.equal(rollbacks.length, 1, "Cost-only dip must emit cost_floor_breach ONCE without spamming");
      assert.equal(rollbacks[0]!.detail_code, "cost_floor_breach");
      assert.equal(rollbacks[0]!.metric_num, 300_000);

      assert.equal(wipes.length, 1, "session.wipe must fire ONCE and deduplicate unchanged/recovering pulses");
      assert.equal(wipes[0]!.metric_num, 38_000);
    }
    sqlite.close();
  });
});
