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

async function createDoE2eFixture(
  familyId: string,
  fixtureOpts?: { sharedMultiAccount?: boolean; initialNowMs?: number },
) {
  const { sqlite, db } = createTestD1(ALL_MIGRATIONS_0009);
  let nowMs = fixtureOpts?.initialNowMs ?? 1_770_200_000_000;
  const aliceBlind = "d".repeat(64);
  const bobBlind = "b".repeat(64);
  const deviceId = "22222222-3333-4444-8555-666666669903";
  const sessDigest = "e".repeat(64);

  const doSql = new MockDoSqlStorage();
  const kv = new Map<string, unknown>();
  let txDepth = 0;
  let scheduledAlarmMs: number | null = null;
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
      void Promise.resolve(p).catch(() => {});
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

  const dashHeaders = {
    Host: "agy.example.com",
    Origin: "https://agy.example.com",
    "X-Requested-With": "agy-fc-dashboard",
    "X-Agy-Admin-Token": adminToken,
    "Content-Type": "application/json",
  };

  assert.equal(
    (
      await worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
          method: "POST",
          headers: dashHeaders,
          body: JSON.stringify({ familyId, adminAccountBlindId: aliceBlind }),
        }),
        env,
      )
    ).status,
    201,
  );

  if (fixtureOpts?.sharedMultiAccount) {
    assert.equal(
      (
        await worker.fetch(
          new Request("https://agy.example.com/api/v1/dashboard/members", {
            method: "POST",
            headers: dashHeaders,
            body: JSON.stringify({
              accountBlindId: bobBlind,
              role: "member",
              accessPolicy: "authorized",
            }),
          }),
          env,
        )
      ).status,
      200,
    );
  }

  const codeResp = await worker.fetch(
    new Request("https://agy.example.com/api/v1/dashboard/enroll-code", {
      method: "POST",
      headers: dashHeaders,
      body: JSON.stringify(
        fixtureOpts?.sharedMultiAccount
          ? { ttlSeconds: 3600 }
          : { ttlSeconds: 3600, boundAccountBlindId: aliceBlind },
      ),
    }),
    env,
  );
  const { enrollmentCode } = (await codeResp.json()) as {
    enrollmentCode: string;
  };
  const kp = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", kp.publicKey));
  assert.equal(
    (
      await worker.fetch(
        new Request("https://agy-api.example.com/api/v1/agent/enroll", {
          method: "POST",
          headers: { Host: "agy-api.example.com", "Content-Type": "application/json" },
          body: JSON.stringify({
            enrollmentCode,
            deviceId,
            publicKeySpkiB64: Buffer.from(spki).toString("base64"),
          }),
        }),
        env,
      )
    ).status,
    200,
  );
  if (fixtureOpts?.sharedMultiAccount) {
    // Bind both Alice and Bob to the same shared device in `device_bound_accounts`
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO device_bound_accounts (device_id, family_id, account_blind_id, bound_at_ms)
         VALUES (?, ?, ?, ?), (?, ?, ?, ?)`,
      )
      .run(deviceId, familyId, aliceBlind, nowMs, deviceId, familyId, bobBlind, nowMs);
  }

  let hookSeq = 0;
  let nonceSeq = 0;
  let attestNonce: string | undefined;
  const sendPulse = async (opts: {
    activeAccountBlindId?: string;
    eventsBatch?: Array<{
      eventId: string;
      accountBlindId?: string;
      bucketId?: string;
      occurredMinuteMs?: number;
      windowResetAtMs?: number;
      totalTokens: number;
      costMicroUsd: number;
      pricingStatus: "priced" | "provisional_priced";
    }>;
    watermarkTokens?: number;
    quotaSample?: {
      sampledAtMinuteMs: number;
      buckets: Array<{ bucketId: string; remainingPpm: number; resetAtMs: number }>;
    } | null;
    advanceByMs?: number;
  }) => {
    nowMs += opts.advanceByMs ?? 20_000;
    hookSeq += 1;
    nonceSeq += 1;
    const activeAccount = opts.activeAccountBlindId ?? aliceBlind;
    const defaultWinReset = 1_770_220_000_000;
    const formattedEvents = await Promise.all(
      (opts.eventsBatch ?? []).map(async (ev) => {
        const core = {
          eventId: ev.eventId,
          accountBlindId: ev.accountBlindId ?? activeAccount,
          bucketId: ev.bucketId ?? "3p-5h",
          occurredMinuteMs:
            ev.occurredMinuteMs ?? Math.floor(nowMs / 60_000) * 60_000,
          windowResetAtMs: ev.windowResetAtMs ?? defaultWinReset,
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
      activeAccountBlindId: activeAccount,
      knownPolicyRevision: 1,
      ...(opts.quotaSample !== undefined ? { quotaSample: opts.quotaSample } : {}),
      eventsBatch: formattedEvents,
      ...(opts.watermarkTokens !== undefined
        ? {
            sessionWatermarks: [
              { sessionDigest: sessDigest, totalTokens: opts.watermarkTokens },
            ],
          }
        : {}),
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
    return json;
  };

  return {
    sqlite,
    db,
    env,
    dashHeaders,
    familyId,
    aliceBlind,
    bobBlind,
    deviceId,
    getNowMs: () => nowMs,
    sendPulse,
  };
}

describe("Forensics Watermark Deduplication, P0-SEC Case-3 Rollback Guard & Drop-Snapshot Dedup", () => {
  it("1. deduplicates session.wipe on migrated 0009 (with backfill) and unmigrated 0008 cold restarts (without post-peak blinding)", async () => {
    const familyId = "00000000-0000-4000-8000-000000009901";
    const accountBlindId = "a".repeat(64);
    const deviceId = "11111111-2222-4333-8444-555555559901";
    const sessionDigest = "c".repeat(64);

    // 1a) Upgrade backfill 0008 -> 0009 populates last_seen_tokens & last_seen_cost_micro_usd
    {
      const { sqlite } = createTestD1(MIGRATIONS_PRE_0009);
      sqlite
        .prepare(
          `INSERT INTO session_watermarks (family_id, account_blind_id, session_digest, max_total_tokens, last_seen_at_ms)
           VALUES (?, ?, ?, 50000, 1770000000000)`,
        )
        .run(familyId, accountBlindId, sessionDigest);
      sqlite
        .prepare(
          `INSERT INTO usage_bucket_high_water (family_id, account_blind_id, bucket_id, window_reset_at_ms, max_total_tokens, max_cost_micro_usd, max_steps_count, updated_at_ms)
           VALUES (?, ?, '3p-5h', 1770020000000, 80000, 600000, 5, 1770000000000)`,
        )
        .run(familyId, accountBlindId);
      sqlite.exec(readFileSync(resolve(MIGRATIONS_DIR, "0009_forensics_watermark_dedup.sql"), "utf8"));
      const sw = sqlite
        .prepare("SELECT max_total_tokens, last_seen_tokens FROM session_watermarks WHERE session_digest = ?")
        .get(sessionDigest) as { max_total_tokens: number; last_seen_tokens: number };
      assert.equal(sw.last_seen_tokens, 50_000);
      const hw = sqlite
        .prepare("SELECT last_seen_tokens, last_seen_cost_micro_usd FROM usage_bucket_high_water WHERE bucket_id = '3p-5h'")
        .get() as { last_seen_tokens: number; last_seen_cost_micro_usd: number };
      assert.equal(hw.last_seen_tokens, 80_000);
      assert.equal(hw.last_seen_cost_micro_usd, 600_000);
      sqlite.close();
    }

    // 1b) Migrated D1 (0001..0009) full lifecycle: drop -> steady -> recover -> re-drop -> new peak -> drop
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

      assert.equal((await step(10_000)).length, 0);
      assert.equal((await step(1_000)).length, 1);
      assert.equal((await step(1_000)).length, 0);
      assert.equal((await step(2_500)).length, 0);
      assert.equal((await step(6_000)).length, 0);
      assert.equal((await step(2_000)).length, 1);
      assert.equal((await step(2_000)).length, 0);
      assert.equal((await step(15_000)).length, 0);
      assert.equal((await step(12_000)).length, 1);

      const events = sqlite
        .prepare("SELECT metric_num FROM forensics_events WHERE kind = 'session.wipe' ORDER BY occurred_at_ms ASC")
        .all() as Array<{ metric_num: number }>;
      assert.deepEqual(events.map((e) => e.metric_num), [9_000, 8_000, 3_000]);
      sqlite.close();
    }

    // 1c) Unmigrated D1 (0001..0008) + cold isolate restart on every pulse (Fix B-2):
    //     Long steady dedup (>10m) AND post-peak recovery -> new wipe MUST still fire!
    {
      const { sqlite } = createTestD1(MIGRATIONS_PRE_0009);
      let nowMs = 1_770_100_000_000;
      const coldPulse = async (tokens: number, advanceMs = 30_000) => {
        nowMs += advanceMs;
        const freshDb = wrapSqliteAsD1(sqlite);
        const wipes = await checkAndUpdateSessionWatermarks(freshDb, {
          familyId,
          accountBlindId,
          deviceId,
          watermarks: [{ sessionDigest, totalTokens: tokens }],
          nowMs,
        });
        for (const w of wipes) {
          await recordForensicsEvent(freshDb, {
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

      assert.equal((await coldPulse(100_000)).length, 0);
      assert.equal((await coldPulse(10_000)).length, 1); // metric 90_000
      assert.equal((await coldPulse(10_000, 10 * 60_000)).length, 0, "Steady below-peak must stay deduped even 10m later on cold restart");
      assert.equal((await coldPulse(25_000, 60_000)).length, 0);
      assert.equal((await coldPulse(4_000, 30_000)).length, 1); // further drop (< 10_000) -> metric 96_000
      assert.equal((await coldPulse(4_000, 30_000)).length, 0);
      // Recover EXACTLY to peak (100_000), then wipe to 50_000 -> MUST NOT stay blinded on unmigrated cold restart!
      assert.equal((await coldPulse(100_000, 30_000)).length, 0);
      const exactPeakRecoveryWipe = await coldPulse(50_000, 30_000);
      assert.equal(exactPeakRecoveryWipe.length, 1, "Wipe after exact-peak recovery must NOT be blinded on unmigrated cold restart");
      // Grow past peak (200_000), then wipe to 120_000 -> MUST NOT be blinded by old wipes!
      assert.equal((await coldPulse(200_000, 30_000)).length, 0);
      const postPeakWipe = await coldPulse(120_000, 30_000);
      assert.equal(postPeakWipe.length, 1, "Genuine 80k wipe after peak growth must NOT be blinded on unmigrated cold restart");

      const rows = sqlite
        .prepare("SELECT metric_num FROM forensics_events WHERE kind = 'session.wipe' ORDER BY occurred_at_ms ASC")
        .all() as Array<{ metric_num: number }>;
      assert.deepEqual(rows.map((r) => r.metric_num), [90_000, 96_000, 50_000, 80_000]);
      sqlite.close();
    }
  });

  it("2. Fix B-2: prevents cross-window poisoning and unmigrated dual-drop spurious cost_floor_breach", async () => {
    const familyId = "00000000-0000-4000-8000-000000009902";
    const member = "b".repeat(64);
    const { sqlite } = createTestD1(MIGRATIONS_PRE_0009);
    try {
      const oldWinTime = 1_770_000_000_000;
      const newWinTime = oldWinTime + 3 * 86_400_000; // 3 days later (brand-new 5h window)
      const newWinReset = newWinTime + 5 * 3_600_000;

      // Seed a 3-day-old monotonic_floor_breach of 500_000 in an old 5h window
      await recordForensicsEvent(wrapSqliteAsD1(sqlite), {
        familyId,
        accountBlindId: member,
        deviceId: "dev-old",
        kind: "bucket.rollback",
        severity: "high",
        bucketId: "3p-5h",
        detailCode: "monotonic_floor_breach",
        metricNum: 500_000,
        occurredAtMs: oldWinTime,
      });

      // Brand-new window reaches 100_000 tokens / $1.00, then attacker wipes to 1_000 / $0.01
      await upsertBucketHighWaterMonotonic(wrapSqliteAsD1(sqlite), {
        familyId,
        accountBlindId: member,
        bucketId: "3p-5h",
        windowResetAtMs: newWinReset,
        totalTokens: 100_000,
        costMicroUsd: 1_000_000,
        stepsCount: 4,
        nowMs: newWinTime,
      });

      const dropRes = await upsertBucketHighWaterMonotonic(wrapSqliteAsD1(sqlite), {
        familyId,
        accountBlindId: member,
        bucketId: "3p-5h",
        windowResetAtMs: newWinReset,
        totalTokens: 1_000,
        costMicroUsd: 10_000,
        stepsCount: 1,
        nowMs: newWinTime + 30_000,
      });
      assert.equal(dropRes.tokenRolledBack, true, "Old-window 500k breach must NEVER blind a new window's 100k->1k rollback");
      assert.equal(dropRes.costRolledBack, true);

      // Record only monotonic_floor_breach (just like FamilyHubDO's `else if`), then cold-restart on unchanged Pulse 2:
      await recordForensicsEvent(wrapSqliteAsD1(sqlite), {
        familyId,
        accountBlindId: member,
        deviceId: "dev-new",
        kind: "bucket.rollback",
        severity: "high",
        bucketId: "3p-5h",
        detailCode: "monotonic_floor_breach",
        metricNum: 99_000,
        occurredAtMs: newWinTime + 30_000,
      });

      const coldUnchanged = await upsertBucketHighWaterMonotonic(wrapSqliteAsD1(sqlite), {
        familyId,
        accountBlindId: member,
        bucketId: "3p-5h",
        windowResetAtMs: newWinReset,
        totalTokens: 1_000,
        costMicroUsd: 10_000,
        stepsCount: 1,
        nowMs: newWinTime + 60_000,
      });
      assert.equal(coldUnchanged.tokenRolledBack, false);
      assert.equal(coldUnchanged.costRolledBack, false, "Unmigrated cold restart on unchanged dual-drop must NOT emit spurious cost_floor_breach");
    } finally {
      sqlite.close();
    }
  });

  it("3. P0-SEC Fix B-1: catches Case-3-only cost tampering & cross-window laundering, and keeps provisional repricing free of metric_num=0", async () => {
    const h = await createDoE2eFixture("00000000-0000-4000-8000-000000009903");
    try {
      const evProv = "1".repeat(64);
      const evPriced = "2".repeat(64);
      const evLaunder = "3".repeat(64);
      const winReset = 1_770_220_000_000;

      // (a) Provisional high-cost event -> Case-3-ONLY downward revaluation (NO Case-1 event!)
      await h.sendPulse({
        eventsBatch: [
          {
            eventId: evProv,
            windowResetAtMs: winReset,
            totalTokens: 50_000,
            costMicroUsd: 500_000,
            pricingStatus: "provisional_priced",
          },
        ],
        watermarkTokens: 50_000,
      });

      await h.sendPulse({
        eventsBatch: [
          {
            eventId: evProv,
            windowResetAtMs: winReset,
            totalTokens: 50_000,
            costMicroUsd: 150_000,
            pricingStatus: "priced",
          },
        ],
        watermarkTokens: 12_000,
      });

      // Unchanged/recovering pulses must stay silent
      await h.sendPulse({ eventsBatch: [], watermarkTokens: 12_000 });
      await h.sendPulse({ eventsBatch: [], watermarkTokens: 18_000 });

      let rollbacks = h.sqlite
        .prepare("SELECT detail_code, metric_num FROM forensics_events WHERE family_id = ? AND kind = 'bucket.rollback' ORDER BY occurred_at_ms ASC")
        .all(h.familyId) as Array<{ detail_code: string | null; metric_num: number | null }>;
      assert.equal(rollbacks.some((r) => (r.metric_num ?? 0) <= 0), false, "Must NEVER emit metric_num <= 0");
      assert.equal(rollbacks.some((r) => r.detail_code === "monotonic_floor_breach"), false);
      assert.equal(rollbacks.some((r) => r.detail_code === "event_tokens_shrunk"), false);
      assert.equal(rollbacks.length, 1, "Case-3-only provisional repricing must emit cost_floor_breach ONCE");
      assert.equal(rollbacks[0]!.detail_code, "cost_floor_breach");
      assert.equal(rollbacks[0]!.metric_num, 350_000);

      const wipes = h.sqlite
        .prepare("SELECT metric_num FROM forensics_events WHERE family_id = ? AND kind = 'session.wipe'")
        .all(h.familyId) as Array<{ metric_num: number }>;
      assert.equal(wipes.length, 1);
      assert.equal(wipes[0]!.metric_num, 38_000);

      // (b) P0-SEC: Tampered client slashes cost on an ALREADY-`priced` event in a Case-3-ONLY pulse
      //     (keeping totalTokens identical!) -> MUST trigger event_cost_shrunk + cost_floor_breach!
      await h.sendPulse({
        eventsBatch: [
          {
            eventId: evPriced,
            windowResetAtMs: winReset,
            totalTokens: 40_000,
            costMicroUsd: 5_000_000,
            pricingStatus: "priced",
          },
        ],
      });
      await h.sendPulse({
        eventsBatch: [
          {
            eventId: evPriced,
            windowResetAtMs: winReset,
            totalTokens: 40_000,
            costMicroUsd: 10_000,
            pricingStatus: "priced",
          },
        ],
      });
      rollbacks = h.sqlite
        .prepare("SELECT detail_code, metric_num FROM forensics_events WHERE family_id = ? AND kind = 'bucket.rollback' ORDER BY occurred_at_ms ASC")
        .all(h.familyId) as Array<{ detail_code: string | null; metric_num: number | null }>;
      assert.ok(
        rollbacks.some((r) => r.detail_code === "event_cost_shrunk" && r.metric_num === 4_990_000),
        "Case-3-only cost tampering on a priced event must emit event_cost_shrunk",
      );
      assert.ok(
        rollbacks.some((r) => r.detail_code === "cost_floor_breach" && r.metric_num === 4_990_000),
        "Case-3-only cost tampering must update high-water and emit cost_floor_breach",
      );

      // (c) P0-SEC: Tampered client moves a `gemini-5h` event to an older window (`rollupKeyChanged`,
      //     equal tokens & equal cost, NO Case-1 events) -> MUST trigger monotonic_floor_breach on vacated bucket!
      await h.sendPulse({
        eventsBatch: [
          {
            eventId: evLaunder,
            bucketId: "gemini-5h",
            windowResetAtMs: winReset,
            totalTokens: 60_000,
            costMicroUsd: 400_000,
            pricingStatus: "priced",
          },
        ],
      });
      await h.sendPulse({
        eventsBatch: [
          {
            eventId: evLaunder,
            bucketId: "gemini-5h",
            windowResetAtMs: winReset - 5 * 3_600_000,
            totalTokens: 60_000,
            costMicroUsd: 400_000,
            pricingStatus: "priced",
          },
        ],
      });
      const launderBreaches = h.sqlite
        .prepare(
          `SELECT detail_code, metric_num FROM forensics_events
           WHERE family_id = ? AND kind = 'bucket.rollback' AND bucket_id = 'gemini-5h'`,
        )
        .all(h.familyId) as Array<{ detail_code: string | null; metric_num: number | null }>;
      assert.ok(
        launderBreaches.some((r) => r.detail_code === "monotonic_floor_breach" && r.metric_num === 60_000),
        "Moving an event out of a window via rollupKeyChanged must trigger monotonic_floor_breach on the vacated bucket",
      );
    } finally {
      h.sqlite.close();
    }
  });

  it("4. deduplicates forensics_drop_snapshots on unchanged/oscillating cooldown pulses and never writes drop=0%, while recording genuine >=2% drops past floor", async () => {
    const h = await createDoE2eFixture("00000000-0000-4000-8000-000000009904");
    try {
      const winReset = h.getNowMs() + 5 * 3_600_000;
      const sendSample = (remainingPpm: number, advanceByMs = 60_000) =>
        h.sendPulse({
          advanceByMs,
          quotaSample: {
            sampledAtMinuteMs: Math.floor((h.getNowMs() + advanceByMs) / 60_000) * 60_000,
            buckets: [{ bucketId: "3p-5h", remainingPpm, resetAtMs: winReset }],
          },
        });

      const listSnapshots = () =>
        h.sqlite
          .prepare(
            `SELECT drop_pct, remaining_pct, unattributed_pct FROM forensics_drop_snapshots
             WHERE family_id = ? ORDER BY detected_at_ms ASC`,
          )
          .all(h.familyId) as Array<{
          drop_pct: number;
          remaining_pct: number;
          unattributed_pct: number;
        }>;

      // Baseline 100%
      await sendSample(1_000_000, 60_000);
      // Unexplained 25% drop (pulse 1 in backfill grace)
      await sendSample(750_000, 60_000);
      // Grace pulse 2 -> enters `alert_ghost_drop` (stateTransition!) -> records 1 snapshot (drop=25%)
      await sendSample(750_000, 60_000);
      assert.equal(listSnapshots().length, 1);
      assert.equal(listSnapshots()[0]!.drop_pct, 25);

      // 16m later (cooldown expired): remaining UNCHANGED at 75% -> 0 new snapshots!
      await sendSample(750_000, 16 * 60_000);
      assert.equal(listSnapshots().length, 1, "Unchanged cooldown pulse must NOT spam forensics_drop_snapshots");

      // 16m later: stale-cache oscillation 77% -> 75% (not below floor 75% - 2% = 73%) -> 0 new snapshots!
      await sendSample(770_000, 16 * 60_000);
      await sendSample(750_000, 16 * 60_000);
      assert.equal(listSnapshots().length, 1, "Oscillation above floor must NOT re-trigger forensics_drop_snapshots");

      // 16m later: genuine new 5% drop past floor (75% -> 70% <= 73%) -> MUST record 2nd snapshot (drop=5%)!
      await sendSample(700_000, 16 * 60_000);
      const snaps = listSnapshots();
      assert.equal(snaps.length, 2, "Genuine >=2% drop past window floor must record new drop snapshot");
      assert.equal(snaps[1]!.drop_pct, 5);
      assert.equal(snaps.some((s) => s.drop_pct <= 0), false, "Must NEVER write drop_pct <= 0 snapshots");
    } finally {
      h.sqlite.close();
    }
  });

  it("5. catches cross-account laundering on shared devices and avoids solo-sample inflation across UTC midnight day_key changes", async () => {
    // 5a) Cross-account laundering on a multi-account shared device (Alice -> Bob on same event_id & window)
    {
      const h = await createDoE2eFixture(
        "00000000-0000-4000-8000-000000009905",
        { sharedMultiAccount: true },
      );
      try {
        const evCross = "4".repeat(64);
        const winReset = 1_770_220_000_000;

        // Alice ingests 100k tokens / $1.00
        await h.sendPulse({
          activeAccountBlindId: h.aliceBlind,
          eventsBatch: [
            {
              eventId: evCross,
              accountBlindId: h.aliceBlind,
              bucketId: "3p-5h",
              windowResetAtMs: winReset,
              totalTokens: 100_000,
              costMicroUsd: 1_000_000,
              pricingStatus: "priced",
            },
          ],
        });

        // Bob's pulse amends the SAME event_id to Bob's account in the SAME bucket & window
        await h.sendPulse({
          activeAccountBlindId: h.bobBlind,
          eventsBatch: [
            {
              eventId: evCross,
              accountBlindId: h.bobBlind,
              bucketId: "3p-5h",
              windowResetAtMs: winReset,
              totalTokens: 100_000,
              costMicroUsd: 1_000_000,
              pricingStatus: "priced",
            },
          ],
        });

        const aliceBreaches = h.sqlite
          .prepare(
            `SELECT detail_code, metric_num FROM forensics_events
             WHERE family_id = ? AND account_blind_id = ? AND kind = 'bucket.rollback'`,
          )
          .all(h.familyId, h.aliceBlind) as Array<{
          detail_code: string | null;
          metric_num: number | null;
        }>;
        assert.ok(
          aliceBreaches.some(
            (r) =>
              r.detail_code === "monotonic_floor_breach" &&
              r.metric_num === 100_000,
          ),
          "Cross-account event laundering must trigger monotonic_floor_breach for the vacated account (Alice)",
        );

        const bobBreaches = h.sqlite
          .prepare(
            `SELECT detail_code FROM forensics_events
             WHERE family_id = ? AND account_blind_id = ? AND kind = 'bucket.rollback'`,
          )
          .all(h.familyId, h.bobBlind) as Array<{ detail_code: string | null }>;
        assert.equal(bobBreaches.length, 0, "Receiving account (Bob) must not get a false rollback");
      } finally {
        h.sqlite.close();
      }
    }

    // 5b) UTC midnight day_key-only Case-3 amendment must NOT inflate solo-window liveDeltaCost
    {
      const startMs = Date.UTC(2026, 2, 10, 23, 57, 0);
      const winReset = Date.UTC(2026, 2, 11, 4, 0, 0);
      const h = await createDoE2eFixture(
        "00000000-0000-4000-8000-000000009906",
        { initialNowMs: startMs },
      );
      try {
        const evMidnight = "5".repeat(64);
        const listSolo = () =>
          h.sqlite
            .prepare(
              `SELECT drop_pct, delta_micro_usd, delta_tokens, usd_per_pct
               FROM forensics_solo_samples WHERE family_id = ? ORDER BY detected_at_ms ASC`,
            )
            .all(h.familyId) as Array<{
            drop_pct: number;
            delta_micro_usd: number;
            delta_tokens: number;
            usd_per_pct: number;
          }>;

        // Pulse 1 at 23:58 UTC (day 2026-03-10): baseline 100% + $0.50 provisional event
        await h.sendPulse({
          advanceByMs: 60_000,
          quotaSample: {
            sampledAtMinuteMs: Date.UTC(2026, 2, 10, 23, 58, 0),
            buckets: [{ bucketId: "3p-5h", remainingPpm: 1_000_000, resetAtMs: winReset }],
          },
          eventsBatch: [
            {
              eventId: evMidnight,
              bucketId: "3p-5h",
              occurredMinuteMs: Date.UTC(2026, 2, 10, 23, 58, 0),
              windowResetAtMs: winReset,
              totalTokens: 50_000,
              costMicroUsd: 500_000,
              pricingStatus: "provisional_priced",
            },
          ],
        });
        assert.equal(listSolo().length, 0);

        // Pulse 2 at 00:02 UTC (day 2026-03-11): 10% official drop, ONLY day_key changes (0 cost/token delta)
        await h.sendPulse({
          advanceByMs: 4 * 60_000,
          quotaSample: {
            sampledAtMinuteMs: Date.UTC(2026, 2, 11, 0, 2, 0),
            buckets: [{ bucketId: "3p-5h", remainingPpm: 900_000, resetAtMs: winReset }],
          },
          eventsBatch: [
            {
              eventId: evMidnight,
              bucketId: "3p-5h",
              occurredMinuteMs: Date.UTC(2026, 2, 11, 0, 1, 0),
              windowResetAtMs: winReset,
              totalTokens: 50_000,
              costMicroUsd: 500_000,
              pricingStatus: "priced",
            },
          ],
        });
        assert.equal(
          listSolo().length,
          0,
          "Zero-delta UTC-midnight day_key amendment must NOT record a bogus inflated solo sample",
        );

        // Pulse 3 at 00:03 UTC: another 10% drop + genuine +$0.10 / +10k net delta while crossing day_key again
        await h.sendPulse({
          advanceByMs: 60_000,
          quotaSample: {
            sampledAtMinuteMs: Date.UTC(2026, 2, 11, 0, 3, 0),
            buckets: [{ bucketId: "3p-5h", remainingPpm: 800_000, resetAtMs: winReset }],
          },
          eventsBatch: [
            {
              eventId: evMidnight,
              bucketId: "3p-5h",
              occurredMinuteMs: Date.UTC(2026, 2, 10, 23, 59, 0),
              windowResetAtMs: winReset,
              totalTokens: 60_000,
              costMicroUsd: 600_000,
              pricingStatus: "priced",
            },
          ],
        });
        const solo = listSolo();
        assert.equal(solo.length, 1);
        assert.equal(solo[0]!.delta_micro_usd, 100_000, "Must use net delta (+$0.10), not full $0.60");
        assert.equal(solo[0]!.delta_tokens, 10_000, "Must use net token delta (+10k), not full 60k");
        assert.equal(solo[0]!.usd_per_pct, 0.01);
      } finally {
        h.sqlite.close();
      }
    }
  });
});
