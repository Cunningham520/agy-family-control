import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { DatabaseSync } from "node:sqlite";

import {
  EMPTY_BODY_SHA256_HEX,
  buildCanonicalSignatureString,
} from "../src/auth-ed25519.ts";
import {
  queryDashboardSummary,
  summarizeMemberIntegrity,
  MEMBER_IDLE_WINDOW_MS,
} from "../src/d1-storage.ts";
import { FamilyHubDO } from "../src/family-hub-do.ts";
import {
  classifySessionWipeSeverity,
  upsertBucketHighWaterMonotonic,
} from "../src/forensics.ts";
import worker from "../src/index.ts";
import { HUB_VERSION } from "../src/security.ts";
import {
  resolveDefaultUnconfiguredAllocatedPpm,
  resolveSeatAllocationsPpm,
} from "../src/seat-allocation.ts";
import {
  type Env,
  bytesToBase64Url,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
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
];

function createD1Sqlite(migrations: string[] = ALL_MIGRATIONS) {
  const sqlite = new DatabaseSync(":memory:");
  for (const fn of migrations) {
    sqlite.exec(readFileSync(resolve(MIGRATIONS_DIR, fn), "utf8"));
  }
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
      const row = (bound.length > 0 ? stmt.get(...(bound as never[])) : stmt.get()) as
        | Record<string, unknown>
        | undefined;
      if (!row) return null;
      return (col ? row[col] : { ...row }) as T;
    },
    async all<T = Record<string, unknown>>() {
      const stmt = sqlite.prepare(query);
      const rows = (bound.length > 0 ? stmt.all(...(bound as never[])) : stmt.all()) as Array<
        Record<string, unknown>
      >;
      return { success: true, results: rows.map((r) => ({ ...r }) as T), meta: {} };
    },
    async run() {
      const stmt = sqlite.prepare(query);
      const res = bound.length > 0 ? stmt.run(...(bound as never[])) : stmt.run();
      return {
        success: true,
        results: [],
        meta: { changes: Number(res.changes ?? 0) },
      };
    },
  });
  const db = {
    sqlite,
    prepare(query: string) {
      return makeStmt(query, []);
    },
    async batch(stmts: Array<ReturnType<typeof makeStmt>>) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const out = [];
        for (const s of stmts) {
          out.push(await s.run());
        }
        sqlite.exec("COMMIT");
        return out;
      } catch (err) {
        try {
          sqlite.exec("ROLLBACK");
        } catch {
          // ignore
        }
        throw err;
      }
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  };
  return db as unknown as D1Database & { sqlite: DatabaseSync };
}

function createDoNamespace() {
  const entries = new Map<string, { instance: FamilyHubDO; sqlite: DatabaseSync }>();
  let boundEnv: Env | null = null;
  const ns = {
    bindEnv(env: Env) {
      boundEnv = env;
    },
    getEntry(familyId: string) {
      return entries.get(familyId);
    },
    idFromName(name: string) {
      return { toString: () => name } as unknown as DurableObjectId;
    },
    get(id: DurableObjectId) {
      const key = id.toString();
      let entry = entries.get(key);
      if (!entry) {
        const sqlite = new DatabaseSync(":memory:");
        const kv = new Map<string, unknown>();
        const state = {
          id: { name: key, toString: () => key },
          storage: {
            sql: {
              exec<T = Record<string, unknown>>(query: string, ...params: unknown[]) {
                const norm = params.map((v) =>
                  v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v,
                );
                const upper = query.trim().toUpperCase();
                const stmt = sqlite.prepare(query);
                if (upper.startsWith("SELECT") || upper.startsWith("WITH") || upper.startsWith("PRAGMA")) {
                  const rows = (norm.length > 0 ? stmt.all(...(norm as never[])) : stmt.all()) as T[];
                  return { toArray: () => rows.map((r) => ({ ...r })) };
                }
                if (norm.length > 0) stmt.run(...(norm as never[]));
                else stmt.run();
                return { toArray: () => [] as T[] };
              },
            },
            transactionSync<T>(fn: () => T): T {
              sqlite.exec("SAVEPOINT do_tx");
              try {
                const r = fn();
                sqlite.exec("RELEASE SAVEPOINT do_tx");
                return r;
              } catch (err) {
                try {
                  sqlite.exec("ROLLBACK TO SAVEPOINT do_tx");
                  sqlite.exec("RELEASE SAVEPOINT do_tx");
                } catch {
                  // ignore
                }
                throw err;
              }
            },
            async get<T>(k: string): Promise<T | undefined> {
              return kv.get(k) as T | undefined;
            },
            async put(k: string, v: unknown): Promise<void> {
              kv.set(k, v);
            },
            async delete(k: string): Promise<boolean> {
              return kv.delete(k);
            },
            async getAlarm(): Promise<number | null> {
              return null;
            },
            async setAlarm(): Promise<void> {},
          },
          getWebSockets() {
            return [];
          },
          getTags() {
            return [];
          },
          acceptWebSocket() {},
          waitUntil(p: Promise<unknown>) {
            void p;
          },
        } as unknown as DurableObjectState;
        entry = { instance: new FamilyHubDO(state, boundEnv!), sqlite };
        entries.set(key, entry);
      }
      return {
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          entry!.instance.fetch(input instanceof Request ? input : new Request(input, init)),
      } as unknown as DurableObjectStub;
    },
  };
  return ns as unknown as DurableObjectNamespace & {
    bindEnv(env: Env): void;
    getEntry(familyId: string): { instance: FamilyHubDO; sqlite: DatabaseSync } | undefined;
  };
}

async function createV082Harness(opts?: {
  singleOrigin?: boolean;
  realtimeDisabled?: boolean;
}) {
  let nowMs = 1_798_100_000_000;
  const d1 = createD1Sqlite();
  const doNs = createDoNamespace();
  const adminToken = "v082-test-admin-token-32bytes-secret";
  const env: Env = {
    DB: d1,
    FAMILY_HUB: doNs,
    DASHBOARD_HOST: "dash.v082.test",
    AGENT_API_HOST: "api.v082.test",
    SERVER_ACCESS_PEPPER: "v082-test-pepper-32bytes-secret-key",
    DASHBOARD_ADMIN_TOKEN: adminToken,
    SINGLE_ORIGIN_MODE: opts?.singleOrigin ? "true" : "false",
    REALTIME_DISABLED: opts?.realtimeDisabled ? "true" : "false",
    __TEST_NOW_MS: () => nowMs,
  };
  doNs.bindEnv(env);
  const adminHdr = { "X-Agy-Admin-Token": adminToken };

  const dashFetch = (
    method: string,
    path: string,
    init?: { headers?: Record<string, string>; body?: unknown },
  ) => {
    const isMut = method !== "GET" && method !== "HEAD";
    return worker.fetch(
      new Request(`https://dash.v082.test${path}`, {
        method,
        headers: {
          Host: "dash.v082.test",
          ...(isMut
            ? {
                "X-Requested-With": "agy-fc-dashboard",
                "Content-Type": "application/json",
                Origin: "https://dash.v082.test",
              }
            : {}),
          ...(init?.headers ?? {}),
        },
        ...(isMut && init?.body !== undefined
          ? { body: JSON.stringify(init.body) }
          : {}),
      }),
      env,
    );
  };

  const enrollDevice = async (params: {
    deviceId: string;
    boundAccountBlindId?: string;
  }) => {
    const codeResp = await dashFetch("POST", "/api/v1/dashboard/enroll-code", {
      headers: adminHdr,
      body: {
        ttlSeconds: 900,
        ...(params.boundAccountBlindId
          ? { boundAccountBlindId: params.boundAccountBlindId }
          : {}),
      },
    });
    assert.equal(codeResp.status, 200);
    const { enrollmentCode } = (await codeResp.json()) as {
      enrollmentCode: string;
    };
    const keyPair = (await crypto.subtle.generateKey(
      "Ed25519",
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const spki = Buffer.from(
      await crypto.subtle.exportKey("spki", keyPair.publicKey),
    ).toString("base64");

    const enrollResp = await worker.fetch(
      new Request("https://api.v082.test/api/v1/agent/enroll", {
        method: "POST",
        headers: {
          Host: "api.v082.test",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: params.deviceId,
          publicKeySpkiB64: spki,
        }),
      }),
      env,
    );
    assert.equal(enrollResp.status, 200);

    let nonceSeq = 0;
    const signedFetch = async (req: {
      method: string;
      path: string;
      body?: unknown;
    }) => {
      nonceSeq += 1;
      const bodyStr = req.body !== undefined ? JSON.stringify(req.body) : "";
      const bodyBytes = utf8Bytes(bodyStr);
      const bodySha =
        bodyBytes.byteLength > 0
          ? await sha256Hex(bodyBytes)
          : EMPTY_BODY_SHA256_HEX;
      const ts = String(nowMs);
      const nonce = `v082-${params.deviceId.slice(0, 8)}-${nonceSeq}-${nowMs}`;
      const canonical = buildCanonicalSignatureString({
        method: req.method,
        pathAndQuery: req.path,
        deviceId: params.deviceId,
        timestampMs: ts,
        nonce,
        bodySha256Hex: bodySha,
      });
      const sig = new Uint8Array(
        await crypto.subtle.sign(
          "Ed25519",
          keyPair.privateKey,
          toArrayBuffer(utf8Bytes(canonical)),
        ),
      );
      return worker.fetch(
        new Request(`https://api.v082.test${req.path}`, {
          method: req.method,
          headers: {
            Host: "api.v082.test",
            "Content-Type": "application/json",
            "X-Agy-Device-Id": params.deviceId,
            "X-Agy-Timestamp": ts,
            "X-Agy-Nonce": nonce,
            "X-Agy-Signature": bytesToBase64Url(sig),
          },
          ...(req.method === "GET" || req.method === "DELETE"
            ? {}
            : { body: bodyStr }),
        }),
        env,
      );
    };

    return { deviceId: params.deviceId, signedFetch };
  };

  return {
    env,
    d1,
    doNs,
    adminHdr,
    dashFetch,
    enrollDevice,
    getNowMs: () => nowMs,
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
  };
}

async function quotaFixture(cfg?: { members?: number; extraDeviceForFirst?: boolean }) {
  const h = await createV082Harness();
  const familyId = "00000000-0000-4000-8000-000000008601";
  const memberCount = cfg?.members ?? 2;
  const accounts = ["a".repeat(64), "b".repeat(64)].slice(0, memberCount);
  await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
    headers: h.adminHdr, body: { familyId, adminAccountBlindId: accounts[0], privacyMode: "e2ee_strict" },
  });
  for (let i = 1; i < accounts.length; i++) {
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: h.adminHdr, body: { accountBlindId: accounts[i], role: "member", accessPolicy: "authorized" },
    });
  }
  const devices: Array<{ dev: Awaited<ReturnType<typeof h.enrollDevice>>; account: string }> = [];
  for (const [i, id] of accounts.entries()) {
    devices.push({
      dev: await h.enrollDevice({
        deviceId: "11111111-1111-4111-8111-00000000861" + i, boundAccountBlindId: id,
      }),
      account: id,
    });
  }
  if (cfg?.extraDeviceForFirst) {
    devices.push({
      dev: await h.enrollDevice({
        deviceId: "11111111-1111-4111-8111-000000008620", boundAccountBlindId: accounts[0]!,
      }),
      account: accounts[0]!,
    });
  }
  const db = () => h.doNs.getEntry(familyId)!.sqlite;
  let seq = 0;
  const pulseFull = async (
    i: number,
    bucketId: string,
    reset: number | null,
    rem: number | null,
    cost = 0,
    opt: {
      event?: number;
      hash?: number;
      pricingStatus?: "priced" | "provisional_priced";
      at?: number;
      sample?: number;
      heavy?: string;
      lag?: number;
      eventReset?: number;
      tokens?: number;
      scanCompleted?: boolean;
      batchComplete?: boolean;
      reportingPaused?: boolean;
      calibrationSamples?: Array<{
        bucketId: string;
        windowResetAtMs: number;
        deltaRemainingPpm: number;
        deltaCostMicroUsd: number;
        sampledAtMinuteMs: number;
      }>;
    } = {},
  ) => {
    const now = h.getNowMs();
    const n = ++seq;
    const target = devices[i]!;
    const res = await target.dev.signedFetch({
      method: "POST", path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2, familyId, activeAccountBlindId: target.account, knownPolicyRevision: 1,
        quotaSample: rem !== null
          ? { sampledAtMinuteMs: opt.sample ?? now, buckets: [{bucketId, remainingPpm: rem, resetAtMs: reset}] }
          : null,
        syncCoverage: {
          scanCompleted: opt.scanCompleted ?? true,
          batchComplete: opt.batchComplete ?? true,
          usageThroughAtMs: now - (opt.lag ?? 0),
        },
        ...(opt.heavy ? {leaseAction: {op: "acquire", bucketId: opt.heavy, workloadKind: "heavy_swarm",
          leaseId: "44444444-2222-4333-8444-555555555555", estBurnPpmPerMin: 9000, ttlMs: 60000}} : {}),
        ...(opt.calibrationSamples ? { calibrationSamples: opt.calibrationSamples } : {}),
        ...(opt.reportingPaused !== undefined ? { reportingPaused: opt.reportingPaused } : {}),
        eventsBatch: cost ? [{
          accountBlindId: target.account, bucketId,
          occurredMinuteMs: opt.at ?? now,
          windowResetAtMs: opt.eventReset ?? reset ?? now + 5 * 3_600_000,
          costMicroUsd: cost, totalTokens: opt.tokens ?? 1000, pricingStatus: opt.pricingStatus ?? "priced",
          eventId: (opt.event ?? n).toString(16).padStart(64,"0"), payloadHash: (opt.hash ?? n).toString(16).padStart(64,"0"),
        }] : [],
      },
    });
    assert.equal(res.status, 200);
    return await res.json() as {
      ack: { inserted: number; updated: number; unchanged: number };
      lockedBuckets?: string[];
      myBucketBudgets: Array<{ bucketId: string; myUsedPpm: number; poolOfficialRemainingPpm: number | null; windowResetAtMs: number; limitStatus?: string; effectiveCeilingPpm: number; hardBlockEnabled: boolean }>;
    };
  };
  const pulse = async (
    i: number,
    bucketId: string,
    reset: number,
    rem: number,
    cost = 0,
    opt: Parameters<typeof pulseFull>[5] = {},
  ) => {
    const data = await pulseFull(i, bucketId, reset, rem, cost, opt);
    return data.myBucketBudgets.find(b=>b.bucketId===bucketId)?.myUsedPpm;
  };
  return {h, db, pulse, pulseFull, accounts, familyId};
}

describe("Quota accounting across refills, stale resets and calibration", () => {
  const week = "gemini-weekly", short = "gemini-5h";

  it("Q51 keeps a far-future weekly event and its repricing on the verified reset", async () => {
    const { h, db, pulse, pulseFull } = await quotaFixture({ members: 1 });
    const end = h.getNowMs() + 5 * 86_400_000;
    await pulse(0, week, end, 900_000, 1_000_000);
    h.advanceMs(60_000);
    const at = h.getNowMs();
    const invalid = at + 7 * 86_400_000 + 3 * 3_600_000;
    const provisional = () => pulseFull(0, week, invalid, 650_000, 500_000, {
      at, event: 5101, hash: 5101, pricingStatus: "provisional_priced",
    });
    const corrected = () => pulseFull(0, week, null, null, 400_000, {
      at, event: 5101, hash: 5102, eventReset: invalid,
    });
    const checkWindow = (cost: number) => {
      const row = db().prepare(
        "SELECT window_reset_at_ms, used_cost_micro_usd, official_rem_ppm FROM window_ledger_live WHERE bucket_id=?",
      ).get(week);
      assert.equal(row?.window_reset_at_ms, end);
      assert.equal(row?.used_cost_micro_usd, cost);
      assert.equal(row?.official_rem_ppm, 900_000);
      const history = db().prepare(
        "SELECT COUNT(*) n, SUM(cost_micro_usd) cost FROM ingested_events WHERE bucket_id=? AND window_reset_at_ms=?",
      ).get(week, end);
      assert.equal(history?.n, 2);
      assert.equal(history?.cost, cost);
    };
    assert.equal((await provisional()).ack.inserted, 1);
    checkWindow(1_500_000);
    h.advanceMs(60_000);
    assert.equal((await corrected()).ack.updated, 1);
    checkWindow(1_400_000);
    assert.equal((await corrected()).ack.unchanged, 1);
    assert.equal((await provisional()).ack.unchanged, 1);
    checkWindow(1_400_000);
  });

  it("Q51 keeps unanchored costs in history and attaches a later revision to a valid peer sample only once", async () => {
    const { h, db, pulse, pulseFull, accounts } = await quotaFixture();
    const at = h.getNowMs();
    const invalid = at + 7 * 86_400_000 + 3 * 3_600_000;
    const end = at + 5 * 86_400_000;
    const provisional = () => pulseFull(1, week, invalid, 600_000, 500_000, {
      at, event: 5111, hash: 5111, pricingStatus: "provisional_priced",
    });
    assert.equal((await provisional()).ack.inserted, 1);
    assert.equal((await provisional()).ack.unchanged, 1);
    assert.equal(db().prepare("SELECT COUNT(*) n FROM window_ledger_live WHERE bucket_id=?").get(week)?.n, 0);
    assert.equal(db().prepare("SELECT SUM(cost_micro_usd) cost FROM ingested_events WHERE bucket_id=?").get(week)?.cost, 500_000);
    h.advanceMs(60_000);
    await pulse(0, week, end, 900_000);
    const corrected = () => pulseFull(1, week, null, null, 400_000, {
      at, event: 5111, hash: 5112, eventReset: invalid,
    });
    assert.equal((await corrected()).ack.updated, 1);
    assert.equal((await corrected()).ack.unchanged, 1);
    const live = db().prepare(
      "SELECT window_reset_at_ms, used_cost_micro_usd FROM window_ledger_live WHERE bucket_id=? AND account_blind_id=?",
    ).get(week, accounts[1]);
    assert.equal(live?.window_reset_at_ms, end);
    assert.equal(live?.used_cost_micro_usd, 400_000);
    const history = db().prepare("SELECT window_reset_at_ms, cost_micro_usd FROM ingested_events WHERE bucket_id=?").all(week);
    assert.equal(history.length, 1);
    assert.equal(history[0].window_reset_at_ms, end);
    assert.equal(history[0].cost_micro_usd, 400_000);
  });

  it("Q52 attributes new work after the cumulative raw estimate reaches one full pool", async () => {
    const { h, db, pulse } = await quotaFixture({ members: 1 });
    const end = h.getNowMs() + 4 * 3_600_000;
    await pulse(0, short, end, 1_000_000);
    h.advanceMs(60_000);
    const before = await pulse(0, short, end, 850_000, 200_000_000);
    assert.equal(before, 150_000);
    assert.equal(db().prepare("SELECT used_estimated_ppm ppm FROM window_ledger_live WHERE bucket_id=?").get(short)?.ppm, 1_000_000);
    h.advanceMs(60_000);
    const after = await pulse(0, short, end, 800_000, 10_000_000);
    assert.equal(after, 200_000);
    assert.equal(await pulse(0, short, end, 800_000), after);
  });

  it("Q52 counts a second device's new work immediately after erasing the first device for the same member", async () => {
    const { h, db, familyId, pulse } = await quotaFixture({ members: 1, extraDeviceForFirst: true });
    const end = h.getNowMs() + 4 * 3_600_000;
    await pulse(0, short, end, 1_000_000);
    await pulse(1, short, end, 1_000_000);
    h.advanceMs(60_000);
    assert.equal(await pulse(0, short, end, 980_000, 80_000_000), 20_000);
    const stub = h.env.FAMILY_HUB.get(h.env.FAMILY_HUB.idFromName(familyId));
    const erase = await stub.fetch("https://do.internal/internal/erase-device", {
      method: "POST",
      body: JSON.stringify({ familyId, deviceId: "11111111-1111-4111-8111-000000008610" }),
    });
    assert.equal(erase.status, 200);
    assert.equal(db().prepare("SELECT COUNT(*) n FROM ingested_events").get()?.n, 0);
    h.advanceMs(60_000);
    // No intervening heartbeat to repair the old device's cost or position.
    assert.equal(await pulse(1, short, end, 930_000, 10_000_000), 50_000);
    assert.equal(await pulse(1, short, end, 930_000), 50_000);
    assert.equal(db().prepare("SELECT used_cost_micro_usd cost FROM window_ledger_live WHERE bucket_id=?").get(short)?.cost, 10_000_000);
  });

  async function fixedPair() {
    const fixture = await quotaFixture({ members: 2 });
    const { h, accounts, db } = fixture;
    const response = await h.dashFetch("POST", "/api/v1/dashboard/policies", {
      headers: h.adminHdr,
      body: {
        effectiveMode: "immediate",
        policies: accounts.map((accountBlindId, i) => ({
          accountBlindId, bucketId: short, allocationMode: "fixed",
          allocatedPpm: i ? 200_000 : 800_000, burstMaxPpm: i ? 200_000 : 800_000,
          hardBlockEnabled: true,
        })),
      },
    });
    assert.equal(response.status, 200);
    const hasLockB = () => Boolean(db().prepare(
      "SELECT 1 FROM member_locked_buckets WHERE account_blind_id=? AND bucket_id=?",
    ).get(accounts[1]!, short));
    return { ...fixture, hasLockB };
  }

  it("Q52 converges to the same personal shares when the same meter sample arrives in reverse order", async () => {
    const settle = async (order: number[]) => {
      const { h, pulse, pulseFull, hasLockB } = await fixedPair();
      const end = h.getNowMs() + 4 * 3_600_000;
      await pulse(0, short, end, 1_000_000);
      await pulse(1, short, end, 1_000_000);
      h.advanceMs(60_000);
      for (const i of order) await pulse(i, short, end, 710_000, i ? 80_000_000 : 42_000_000);
      const a = await pulse(0, short, end, 710_000);
      const b = await pulseFull(1, short, end, 710_000);
      const usedB = b.myBucketBudgets.find(row => row.bucketId === short)!.myUsedPpm;
      assert.ok(a && a > 0 && usedB > 0 && usedB < 200_000);
      assert.ok(!b.lockedBuckets?.includes(short));
      assert.equal(hasLockB(), false);
      return [a, usedB];
    };
    assert.deepEqual(await settle([0, 1]), await settle([1, 0]));
  });

  for (const timing of ["immediate", "delayed", "flat"] as const) {
    it(`Q52 keeps B's settled share unchanged when only A spends (official meter: ${timing})`, async () => {
      const { h, db, accounts, pulseFull, hasLockB } = await fixedPair();
      const end = h.getNowMs() + 4 * 3_600_000;
      const minute = () => Math.floor(h.getNowMs() / 60_000) * 60_000;
      const sample = (i: number, rem: number, cost = 0, event?: number) =>
        pulseFull(i, short, end, rem, cost, { sample: minute(), at: minute(), event, hash: event });
      const readPair = async (rem: number) => {
        const a = (await sample(0, rem)).myBucketBudgets.find(b => b.bucketId === short)!;
        const response = await sample(1, rem);
        const b = response.myBucketBudgets.find(b => b.bucketId === short)!;
        assert.equal(b.poolOfficialRemainingPpm, rem);
        assert.equal(b.effectiveCeilingPpm, 200_000);
        assert.ok(b.hardBlockEnabled);
        assert.ok(b.myUsedPpm > 0 && b.myUsedPpm < b.effectiveCeilingPpm);
        assert.ok(!response.lockedBuckets?.includes(short));
        assert.equal(hasLockB(), false);
        assert.ok(a.myUsedPpm + b.myUsedPpm <= 1_000_000 - rem);
        return { a: a.myUsedPpm, b: b.myUsedPpm };
      };
      await sample(0, 1_000_000);
      await sample(1, 1_000_000);
      h.advanceMs(60_000);
      await sample(0, 710_000, 42_000_000);
      await sample(1, 710_000, 80_000_000);
      const before = await readPair(710_000);
      assert.ok(before.a > 0);

      h.advanceMs(60_000);
      const first = timing === "immediate" ? 670_000 : 710_000;
      await sample(0, first, 8_000_000, 5201);
      assert.equal((await sample(0, first, 8_000_000, 5201)).ack.unchanged, 1);
      const after = await readPair(first);
      assert.equal(after.b, before.b);
      if (timing === "immediate") assert.ok(after.a > before.a);
      else assert.equal(after.a, before.a);

      h.advanceMs(4 * 60_000);
      const last = timing === "flat" ? 710_000 : 670_000;
      const settled = await readPair(last);
      assert.equal(settled.b, before.b);
      if (timing === "delayed") assert.ok(settled.a > after.a);
      else assert.equal(settled.a, after.a);
      assert.deepEqual(await readPair(last), settled);
      const rawB = db().prepare(
        "SELECT COUNT(*) n, SUM(cost_micro_usd) cost FROM ingested_events WHERE account_blind_id=? AND bucket_id=?",
      ).get(accounts[1]!, short);
      assert.equal(rawB?.n, 1);
      assert.equal(rawB?.cost, 80_000_000);
      const summary = await h.dashFetch("GET", "/api/v1/dashboard/summary", { headers: h.adminHdr });
      assert.equal(summary.status, 200);
      const { liveState } = await summary.json() as {
        liveState: { liveLedger: Array<{ accountBlindId: string; bucketId: string; usedEstimatedPpm: number }> };
      };
      for (const [i, used] of [settled.a, settled.b].entries()) {
        const row = liveState.liveLedger.find(r => r.bucketId === short && r.accountBlindId === accounts[i]);
        assert.equal(row?.usedEstimatedPpm, used);
      }
    });
  }

  it("Q52 keeps a genuine personal lock through peer activity and clears only the rolled window", async () => {
    const { h, pulse, pulseFull, hasLockB } = await fixedPair();
    const end = h.getNowMs() + 4 * 3_600_000;
    const weekEnd = h.getNowMs() + 6 * 86_400_000;
    for (const i of [0, 1]) {
      await pulse(i, short, end, 1_000_000);
      await pulse(i, week, weekEnd, 1_000_000);
    }
    h.advanceMs(60_000);
    await pulse(0, week, weekEnd, 950_000);
    const weeklyB = await pulse(1, week, weekEnd, 950_000, 40_000_000);
    assert.ok(weeklyB && weeklyB > 0);
    await pulse(0, short, end, 750_000);
    await pulse(1, short, end, 750_000, 50_000_000);
    const locked = await pulseFull(1, short, end, 750_000);
    const usedB = locked.myBucketBudgets.find(b => b.bucketId === short)!.myUsedPpm;
    assert.ok(usedB >= 200_000 && locked.lockedBuckets?.includes(short));
    assert.ok(hasLockB());

    h.advanceMs(60_000);
    await pulse(0, short, end, 750_000, 40_000_000);
    const peer = await pulseFull(1, short, end, 750_000);
    assert.equal(peer.myBucketBudgets.find(b => b.bucketId === short)?.myUsedPpm, usedB);
    assert.ok(peer.lockedBuckets?.includes(short));
    assert.ok(hasLockB());

    h.advanceMs(end - h.getNowMs() + 60_000);
    const next = end + 5 * 3_600_000;
    await pulse(0, short, next, 1_000_000);
    const fresh = await pulseFull(1, short, next, 1_000_000);
    assert.equal(fresh.myBucketBudgets.find(b => b.bucketId === short)?.myUsedPpm, 0);
    assert.ok(!fresh.lockedBuckets?.includes(short));
    assert.equal(hasLockB(), false);
    assert.equal(await pulse(1, week, weekEnd, 950_000), weeklyB);
  });

  it("Q37 rejects lagging and late costs, retracts tainted closed samples, and resumes cleanly", async () => {
    const {h,db,pulse} = await quotaFixture();
    const t0 = h.getNowMs();
    const end = t0 + 4 * 86400000;
    const count = () => db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer").get()?.n;
    await pulse(0,week,end,1000000);
    h.advanceMs(120000);
    await pulse(0,week,end,990000,8000000,{lag:40000});
    assert.equal(count(),0);
    await pulse(0,week,end,990000);
    assert.equal(count(),1);
    // Late cost whose timestamp falls inside [t0, t0+2m] retracts the tainted closed sample and resets watermark
    h.advanceMs(120000);
    await pulse(0,week,end,980000,12000000,{at:t0});
    assert.equal(count(),0);
    // Next clean interval [t0+4m, t0+6m] records cleanly
    h.advanceMs(120000);
    await pulse(0,week,end,970000,8000000);
    assert.equal(count(),1);
    // Late cost strictly predating [t0+4m, t0+6m] preserves the clean sample while resetting the open watermark
    h.advanceMs(120000);
    await pulse(0,week,end,960000,2000000,{at:t0});
    assert.equal(count(),1);
    // Same-minute in-flight event (at == floor(verified_through_at_ms)) also resets the open watermark
    h.advanceMs(120000);
    await pulse(0,week,end,950000,8000000);
    assert.equal(count(),2);
    const closedMinute = Math.floor(h.getNowMs() / 60_000) * 60_000;
    h.advanceMs(90000);
    await pulse(0,week,end,940000,20000000,{at:closedMinute});
    assert.equal(count(),1);
  });

  it("Q43 confirms refills after >10m idle or >2% immediate spend, survives peer cache skew, and avoids spike calibration poisoning", async () => {
    // 1) Idle > 10 minutes after first 100% reading
    {
      const {h,pulse} = await quotaFixture();
      const end = h.getNowMs() + 5 * 86400000;
      await pulse(0,week,end,600000,120000000);
      await pulse(1,week,end,600000,160000000);
      h.advanceMs(120000);
      await pulse(0,week,end,1000000);
      h.advanceMs(11 * 60000);
      await pulse(0,week,end,1000000);
      h.advanceMs(120000);
      await pulse(1,week,end,990000,8000000);
      assert.equal(await pulse(0,week,end,990000), 0);
    }
    // 2) >2% post-refill spend before 2nd pulse
    {
      const {h,pulse} = await quotaFixture();
      const end = h.getNowMs() + 5 * 86400000;
      await pulse(0,week,end,600000,120000000);
      await pulse(1,week,end,600000,160000000);
      h.advanceMs(120000);
      await pulse(0,week,end,1000000);
      h.advanceMs(120000);
      await pulse(1,week,end,975000,20000000);
      assert.equal(await pulse(0,week,end,975000), 0);
    }
    // 3) Transient 100% spike does not poison full_coverage_verified calibration buffer on snap-back
    {
      const {h,db,pulse} = await quotaFixture();
      const end = h.getNowMs() + 4 * 3600000;
      await pulse(0,short,end,600000,40000000);
      await pulse(1,short,end,600000,40000000);
      h.advanceMs(120000);
      await pulse(0,short,end,1000000);
      await pulse(1,short,end,1000000);
      h.advanceMs(120000);
      await pulse(0,short,end,580000,4000000);
      await pulse(1,short,end,580000);
      assert.equal(db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer").get()?.n, 0);
    }
    // 4) Interleaved stale peer reading preserves earlier post-refill $8 spend
    {
      const {h,db,pulse,accounts} = await quotaFixture();
      const end = h.getNowMs() + 5 * 86400000;
      await pulse(0,week,end,600000,120000000);
      await pulse(1,week,end,600000,160000000);
      h.advanceMs(120000);
      await pulse(0,week,end,1000000,8000000);
      h.advanceMs(60000);
      await pulse(1,week,end,600000);
      h.advanceMs(60000);
      await pulse(0,week,end,990000);
      h.advanceMs(60000);
      await pulse(1,week,end,990000);
      assert.equal(
        db().prepare("SELECT used_cost_micro_usd c FROM window_ledger_live WHERE bucket_id=? AND account_blind_id=?").get(week, accounts[0])?.c,
        8000000,
      );
    }
  });

  it("Q44 recovers untouched 100% null-reset, cost-only displaced rows, and 5m-rounded resets without undercounting", async () => {
    // 1) Poisoned rem=0 far-future 5h row recovers cleanly on untouched 100% (resetAtMs: null)
    {
      const {h,db,pulse,pulseFull} = await quotaFixture({ members: 1 });
      const t0 = h.getNowMs();
      await pulse(0,short,t0 + 4 * 3600000,0,4000000);
      db().prepare(
        `UPDATE window_ledger_live SET window_reset_at_ms=?, used_cost_micro_usd=0, used_estimated_ppm=0,
         official_rem_ppm=0, official_sampled_at_ms=? WHERE bucket_id=?`
      ).run(t0 + 34 * 3600000, t0, short);
      h.advanceMs(6 * 3600000);
      const res = await pulseFull(0,short,null,1000000);
      const b = res.myBucketBudgets.find((x) => x.bucketId === short);
      assert.equal(b?.poolOfficialRemainingPpm, 1000000);
      assert.equal(b?.limitStatus, "usable");
    }
    // 2) Cost-only displaced row (official_sampled_at_ms = 0) does not block family-wide Q44 repair
    {
      const {h,db,pulse,pulseFull,accounts} = await quotaFixture();
      const t0 = h.getNowMs();
      const poisonedReset = t0 + 10 * 3600000;
      await pulse(0,short,t0 + 4 * 3600000,890000,4000000);
      await pulse(1,short,t0 + 4 * 3600000,890000,2000000);
      db().prepare(
        `UPDATE window_ledger_live SET window_reset_at_ms=?, used_cost_micro_usd=0, used_estimated_ppm=0,
         official_rem_ppm=42000, official_sampled_at_ms=? WHERE account_blind_id=?`
      ).run(poisonedReset, t0, accounts[0]);
      db().prepare(
        `UPDATE window_ledger_live SET window_reset_at_ms=?, used_cost_micro_usd=0, used_estimated_ppm=0,
         official_rem_ppm=NULL, official_sampled_at_ms=0 WHERE account_blind_id=?`
      ).run(poisonedReset, accounts[1]);
      h.advanceMs(6 * 3600000);
      const realEnd = h.getNowMs() + 3 * 3600000;
      const res = await pulseFull(0,short,realEnd,880000,1000000);
      const b = res.myBucketBudgets.find((x) => x.bucketId === short);
      assert.equal(b?.windowResetAtMs, realEnd);
      assert.equal(b?.poolOfficialRemainingPpm, 880000);
      assert.equal(b?.myUsedPpm, 5000);
    }
    // 3) Minute-floored fresh 5h sample & 5-minute rounded reset are accepted without live undercounting
    {
      const {h,db,pulseFull} = await quotaFixture({ members: 1 });
      // Advance so sampledAtMinuteMs trails nowMs by 55s
      const remSec = h.getNowMs() % 60_000;
      h.advanceMs((55_000 - remSec + 60_000) % 60_000);
      const flooredSample = Math.floor(h.getNowMs() / 60_000) * 60_000;
      const roundedReset = Math.ceil((h.getNowMs() + 5 * 3600000) / 300_000) * 300_000;
      const r1 = await pulseFull(0,short,roundedReset,900000,20000000,{sample:flooredSample,at:flooredSample});
      assert.equal(r1.ack.inserted, 1);
      const b1 = r1.myBucketBudgets.find((x) => x.bucketId === short);
      assert.equal(b1?.poolOfficialRemainingPpm, 900000);
      assert.equal(b1?.myUsedPpm, 100000);
      assert.equal(db().prepare("SELECT used_cost_micro_usd c FROM window_ledger_live WHERE bucket_id=?").get(short)?.c, 20000000);
    }
  });

  it("Q37 blocks same-member multi-device halving, stale solo overwrite, incomplete/bridging solo samples, deferred clobbering, and buffer cross-eviction", async () => {
    // 1) Same-member 2-device concurrency never halves $800 to $400
    {
      const {h,db,pulse} = await quotaFixture({ members: 1, extraDeviceForFirst: true });
      const end = h.getNowMs() + 5 * 86400000;
      await pulse(0,week,end,1000000);
      await pulse(1,week,end,1000000);
      for (let round = 1; round <= 2; round++) {
        h.advanceMs(120000);
        const rem = 1000000 - round * 10000;
        const s = { bucketId: week, windowResetAtMs: end, deltaRemainingPpm: 10000, deltaCostMicroUsd: 4000000, sampledAtMinuteMs: h.getNowMs() };
        await pulse(0,week,end,rem,4000000,{calibrationSamples:[s]});
        await pulse(1,week,end,rem,4000000,{calibrationSamples:[s]});
      }
      assert.equal(db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer WHERE sample_source='solo_verified'").get()?.n, 0);
      assert.equal(db().prepare("SELECT * FROM deferred_calibrations WHERE bucket_id=?").get(week), undefined);
    }
    // 2) Stale solo_verified buffer cannot revive old $600 over newer $400 full_coverage_verified
    {
      const {h,pulse} = await quotaFixture({ members: 2 });
      const full = () => h.d1.sqlite.prepare("SELECT median_full_pool_micro_usd v FROM pool_calibrations WHERE bucket_id=?").get(week)?.v;
      const end1 = h.getNowMs() + 7 * 86400000;
      for (let i = 1; i <= 4; i++) {
        h.advanceMs(120000);
        await pulse(0,week,end1,1000000 - i * 10000,6000000,{
          calibrationSamples:[{ bucketId: week, windowResetAtMs: end1, deltaRemainingPpm: 10000, deltaCostMicroUsd: 6000000, sampledAtMinuteMs: h.getNowMs() }],
        });
      }
      h.advanceMs(7 * 86400000);
      const end2 = h.getNowMs() + 7 * 86400000;
      await pulse(0,week,end2,1000000);
      await pulse(1,week,end2,1000000);
      for (let i = 1; i <= 6; i++) {
        h.advanceMs(120000);
        const rem = 1000000 - i * 10000;
        await pulse(0,week,end2,rem,2000000);
        await pulse(1,week,end2,rem,2000000);
      }
      h.advanceMs(7 * 86400000);
      const end3 = h.getNowMs() + 7 * 86400000;
      await pulse(0,week,end3,1000000);
      assert.equal(full(), 400000000);
      h.advanceMs(35 * 60000);
      await pulse(0,week,end3,990000,5000000,{
        calibrationSamples:[{ bucketId: week, windowResetAtMs: end3, deltaRemainingPpm: 10000, deltaCostMicroUsd: 5000000, sampledAtMinuteMs: h.getNowMs() }],
      });
      assert.equal(full(), 400000000);
    }
    // 3) Deferred calibration adopts before solo ingestion on rollover (even after event-only first pulse in R2)
    {
      const {h,db,pulse,pulseFull} = await quotaFixture({ members: 1 });
      const full = () => h.d1.sqlite.prepare("SELECT median_full_pool_micro_usd v FROM pool_calibrations WHERE bucket_id=?").get(short)?.v;
      const r1 = h.getNowMs() + 4 * 3600000;
      await pulse(0,short,r1,1000000);
      for (let i = 1; i <= 4; i++) {
        h.advanceMs(120000);
        await pulse(0,short,r1,1000000 - i * 20000,8000000,{
          calibrationSamples:[{ bucketId: short, windowResetAtMs: r1, deltaRemainingPpm: 20000, deltaCostMicroUsd: 8000000, sampledAtMinuteMs: h.getNowMs() }],
        });
      }
      for (let i = 5; i <= 10; i++) {
        h.advanceMs(120000);
        await pulse(0,short,r1,1000000 - i * 20000,4000000,{
          calibrationSamples:[{ bucketId: short, windowResetAtMs: r1, deltaRemainingPpm: 20000, deltaCostMicroUsd: 4000000, sampledAtMinuteMs: h.getNowMs() }],
        });
      }
      assert.equal(full(), 400000000);
      h.advanceMs(4 * 3600000);
      const r2 = h.getNowMs() + 5 * 3600000;
      await pulseFull(0,short,r2,null,4000000,{eventReset:r2});
      h.advanceMs(120000);
      await pulse(0,short,r2,960000,4000000,{
        calibrationSamples:[{ bucketId: short, windowResetAtMs: r2, deltaRemainingPpm: 20000, deltaCostMicroUsd: 4000000, sampledAtMinuteMs: h.getNowMs() }],
      });
      assert.equal(full(), 200000000);
      assert.equal(db().prepare("SELECT * FROM deferred_calibrations WHERE bucket_id=?").get(short), undefined);
    }
    // 4) Solo path rejects incomplete scans and first post-heavy-hold bridging sample, then accepts next clean sample
    {
      const {h,db,pulse} = await quotaFixture({ members: 1 });
      const end = h.getNowMs() + 5 * 86400000;
      const soloCnt = () => db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer WHERE sample_source='solo_verified'").get()?.n;
      await pulse(0,week,end,1000000);
      h.advanceMs(60000);
      await pulse(0,week,end,995000,0,{heavy:short});
      h.advanceMs(4 * 60000);
      await pulse(0,week,end,980000,4000000,{
        scanCompleted:false, batchComplete:false,
        calibrationSamples:[{ bucketId: week, windowResetAtMs: end, deltaRemainingPpm: 20000, deltaCostMicroUsd: 4000000, sampledAtMinuteMs: h.getNowMs() }],
      });
      assert.equal(soloCnt(), 0);
      // First complete post-hold solo sample may bridge the heavy interval -> skipped to advance client checkpoint
      await pulse(0,week,end,970000,8000000,{
        calibrationSamples:[{ bucketId: week, windowResetAtMs: end, deltaRemainingPpm: 10000, deltaCostMicroUsd: 8000000, sampledAtMinuteMs: h.getNowMs() }],
      });
      assert.equal(soloCnt(), 0);
      // Next clean post-hold solo sample is accepted
      h.advanceMs(120000);
      await pulse(0,week,end,960000,8000000,{
        calibrationSamples:[{ bucketId: week, windowResetAtMs: end, deltaRemainingPpm: 10000, deltaCostMicroUsd: 8000000, sampledAtMinuteMs: h.getNowMs() }],
      });
      assert.equal(soloCnt(), 1);
    }
    // 5) Buffer pruning is bounded at 30 per sample_source without cross-source eviction, and live-state exposes deferredCalibrations
    {
      const {h,db,pulse,familyId} = await quotaFixture({ members: 2 });
      const end = h.getNowMs() + 7 * 86400000;
      await pulse(0,week,end,1000000);
      await pulse(1,week,end,1000000);
      for (let i = 1; i <= 35; i++) {
        h.advanceMs(120000);
        const rem = 1000000 - i * 10000;
        await pulse(0,week,end,rem,1000000);
        await pulse(1,week,end,rem,1000000);
      }
      assert.equal(db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer WHERE sample_source='full_coverage_verified'").get()?.n, 30);
      h.advanceMs(35 * 60000);
      await pulse(0,week,end,640000,8000000,{
        calibrationSamples:[{ bucketId: week, windowResetAtMs: end, deltaRemainingPpm: 10000, deltaCostMicroUsd: 8000000, sampledAtMinuteMs: h.getNowMs() }],
      });
      assert.equal(db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer WHERE sample_source='full_coverage_verified'").get()?.n, 30);
      const stub = h.env.FAMILY_HUB.get(h.env.FAMILY_HUB.idFromName(familyId));
      const liveResp = await stub.fetch("https://do.internal/internal/live-state");
      const liveJson = await liveResp.json() as { deferredCalibrations?: Array<{ bucketId: string; fullPoolMicroUsd: number; isFromProvisionalDefault: boolean }> };
      const def = liveJson.deferredCalibrations?.find((d) => d.bucketId === week);
      assert.equal(def?.fullPoolMicroUsd, 200000000);
      assert.equal(def?.isFromProvisionalDefault, true);
    }
  });

  it("Q37/Q43/Q44 protects concurrent admin override during deferred adoption, isolates pre-refill late events, and clears watermarks on eraseDevice", async () => {
    // 1) Concurrent admin manual override wins over suspended deferred rollover adoption (#15)
    {
      const {h,db,pulse,pulseFull,accounts} = await quotaFixture({ members: 2 });
      const end1 = h.getNowMs() + 4 * 3600000;
      await pulse(0,short,end1,1000000);
      await pulse(1,short,end1,1000000);
      for (let i = 1; i <= 4; i++) {
        h.advanceMs(120000);
        const rem = 1000000 - i * 20000;
        await pulse(0,short,end1,rem,8000000);
        await pulse(1,short,end1,rem);
      }
      for (let i = 5; i <= 10; i++) {
        h.advanceMs(120000);
        const rem = 1000000 - i * 20000;
        await pulse(0,short,end1,rem);
        await pulse(1,short,end1,rem,4000000);
      }
      h.advanceMs(4 * 3600000);
      const end2 = h.getNowMs() + 5 * 3600000;
      let releaseDelay: (() => void) | null = null;
      let interceptOnce = true;
      const origPrepare = h.env.DB.prepare.bind(h.env.DB);
      (h.env.DB as unknown as { prepare: typeof origPrepare }).prepare = ((query: string) => {
        const stmt = origPrepare(query);
        if (interceptOnce && /INSERT INTO pool_calibrations/i.test(query)) {
          const origBind = stmt.bind.bind(stmt);
          stmt.bind = (...args: unknown[]) => {
            const bound = origBind(...args);
            const origRun = bound.run.bind(bound);
            bound.run = async () => {
              if (interceptOnce) {
                interceptOnce = false;
                await new Promise<void>((res) => { releaseDelay = res; });
              }
              return origRun();
            };
            return bound;
          };
        }
        return stmt;
      }) as typeof origPrepare;

      const pA = pulseFull(0,short,end2,960000,8000000);
      for (let k = 0; k < 20 && !releaseDelay; k++) await new Promise((r) => setTimeout(r, 5));
      assert.ok(releaseDelay, "expected deferred adoption to suspend on upsertPoolCalibration");
      const adminResp = await h.dashFetch("POST", "/api/v1/dashboard/pool-calibration", {
        headers: h.adminHdr,
        body: { op: "set", bucketId: short, fullPoolMicroUsd: 1_000_000_000 },
      });
      assert.equal(adminResp.status, 200);
      releaseDelay!();
      const resA = await pA;
      assert.equal(resA.myBucketBudgets.find((b) => b.bucketId === short)?.myUsedPpm, 8000);
      const liveRow = db().prepare("SELECT used_estimated_ppm FROM window_ledger_live WHERE bucket_id=? AND account_blind_id=?").get(short, accounts[0]) as { used_estimated_ppm: number };
      assert.equal(liveRow.used_estimated_ppm, 8000);
    }
    // 2) Pre-refill late event does not wipe post-refill coverage watermark (#4), and eraseDevice cleans watermarks & legacy poisoned 5h rows (#16)
    {
      const {h,db,pulse,accounts,familyId} = await quotaFixture({ members: 1 });
      const old = h.getNowMs(), end = old + 5 * 86400000;
      await pulse(0,week,end,600000,120000000);
      h.advanceMs(120000);
      await pulse(0,week,end,1000000);
      h.advanceMs(120000);
      await pulse(0,week,end,995000,4000000);
      assert.ok(db().prepare("SELECT 1 FROM pool_coverage_watermarks WHERE bucket_id=?").get(week));
      h.advanceMs(120000);
      await pulse(0,week,end,990000,1000000,{at:old});
      // Pre-refill late event did NOT clear the post-refill watermark
      assert.ok(db().prepare("SELECT 1 FROM pool_coverage_watermarks WHERE bucket_id=?").get(week));
      // Seed legacy poisoned 5h cost + eraseDevice -> must subtract poisoned 5h cost and clear watermarks
      const poisonedReset = h.getNowMs() + 20 * 3600000;
      db().prepare(`INSERT OR REPLACE INTO window_ledger_live (account_blind_id, bucket_id, window_reset_at_ms, used_cost_micro_usd, used_estimated_ppm, official_rem_ppm, official_sampled_at_ms, updated_at_ms) VALUES (?, ?, ?, 5000000, 25000, 500000, ?, ?)`)
        .run(accounts[0], short, poisonedReset, h.getNowMs(), h.getNowMs());
      db().prepare(`INSERT INTO ingested_events VALUES ('11111111-1111-4111-8111-000000008610', ?, ?, ?, '2026-12-25', ?, 1000, 5000000, 'priced', ?, ?, ?)`)
        .run("f".repeat(64), accounts[0], short, poisonedReset, "f".repeat(64), h.getNowMs(), h.getNowMs());
      const stub = h.env.FAMILY_HUB.get(h.env.FAMILY_HUB.idFromName(familyId));
      const eraseRes = await stub.fetch("https://do.internal/internal/erase-device", {
        method: "POST",
        body: JSON.stringify({ familyId, deviceId: "11111111-1111-4111-8111-000000008610" }),
      });
      assert.equal(eraseRes.status, 200);
      assert.equal(db().prepare("SELECT used_cost_micro_usd c FROM window_ledger_live WHERE bucket_id=? AND account_blind_id=?").get(short, accounts[0])?.c, 0);
      assert.equal(db().prepare("SELECT COUNT(*) n FROM pool_coverage_watermarks WHERE bucket_id=?").get(week)?.n, 0);
    }
  });

  it("Q45/F1/Q43/Q37 fixes live VPS findings: weekly 14m41s reset drift, 52s jitter false bucket.rollback, refill quota_reset webhook, and cross-peer solo checkpoint fence", async () => {
    // 1) Q45: 3p-weekly 14m41s cross-member reset drift stays in one weekly window without dropping member spend,
    //    while 5h still enforces strict ±150s rollover and genuine 7-day rollover still resets cleanly.
    {
      const { h, pulseFull } = await quotaFixture({ members: 2 });
      const baseWeek = h.getNowMs() + 4 * 86_400_000;
      const driftedWeek = baseWeek - (14 * 60_000 + 41_000); // 14m41s (881s) earlier, matching live VPS 3p-weekly
      // Establish both members online first so unattributed gap isolation is 0, then verify full $17.05 attribution
      await pulseFull(0, "3p-weekly", baseWeek, 214_156, 0);
      await pulseFull(1, "3p-weekly", driftedWeek, 214_156, 0);
      h.advanceMs(60_000);
      const resB = (await pulseFull(1, "3p-weekly", driftedWeek, 194_687, 17_050_000)) as {
        myBucketBudgets: Array<{ bucketId: string; myUsedPpm: number }>;
        reconciliation?: Array<{ bucketId: string; reportedTotalUsedPct: number }>;
      };
      const b3p = resB.myBucketBudgets.find((b) => b.bucketId === "3p-weekly");
      assert.equal(b3p?.myUsedPpm, 19_469, "member B $17.05 spend must remain attributed in drifted 3p-weekly window");
      const r3p = resB.reconciliation?.find((r) => r.bucketId === "3p-weekly");
      assert.ok(r3p && r3p.reportedTotalUsedPct >= 1.9, "reconciliation must count member B spend across 14m41s weekly drift");

      // Also verify clean 0-unattributed attribution on drifted weekly resets (full $17.05 / $800 = 21_313 ppm)
      const h2 = await quotaFixture({ members: 2 });
      const w2 = h2.h.getNowMs() + 4 * 86_400_000;
      await h2.pulseFull(0, "3p-weekly", w2, 1_000_000, 0);
      await h2.pulseFull(1, "3p-weekly", w2 - (14 * 60_000 + 41_000), 1_000_000, 0);
      h2.h.advanceMs(60_000);
      const resClean = (await h2.pulseFull(1, "3p-weekly", w2 - (14 * 60_000 + 41_000), 900_000, 17_050_000)) as {
        myBucketBudgets: Array<{ bucketId: string; myUsedPpm: number }>;
        reconciliation?: Array<{ bucketId: string; reportedTotalUsedPct: number }>;
      };
      assert.equal(resClean.myBucketBudgets.find((b) => b.bucketId === "3p-weekly")?.myUsedPpm, 21_313);
      assert.equal(resClean.reconciliation?.find((r) => r.bucketId === "3p-weekly")?.reportedTotalUsedPct, 2.1);

      // Genuine +7d rollover still resets weekly ledger cleanly
      h.advanceMs(4 * 86_400_000 + 60_000);
      const nextWeek = baseWeek + 7 * 86_400_000;
      const resNext = await pulseFull(1, "3p-weekly", nextWeek, 1_000_000, 0);
      assert.equal(resNext.myBucketBudgets.find((b) => b.bucketId === "3p-weekly")?.myUsedPpm, 0);

      // 5h window keeps strict ±150s hysteresis: +10m IS treated as a new 5h window
      const r5h = h.getNowMs() + 4 * 3_600_000;
      await pulseFull(0, short, r5h, 900_000, 10_000_000);
      h.advanceMs(60_000);
      const r5hShift = await pulseFull(0, short, r5h + 10 * 60_000, 1_000_000, 0);
      assert.equal(r5hShift.myBucketBudgets.find((b) => b.bucketId === short)?.myUsedPpm, 0);
    }

    // 2) F1: 52s official reset jitter within ±150s must NEVER trigger false `bucket.rollback (monotonic_floor_breach)`,
    //    while genuine event token shrinkage STILL triggers `bucket.rollback (event_tokens_shrunk)`.
    {
      const { h, pulseFull } = await quotaFixture({ members: 1 });
      const resetA = h.getNowMs() + 4 * 3_600_000;
      const resetB = resetA + 52_000; // +52s provider jitter (live VPS 04:29:45 -> 04:30:37)
      await pulseFull(0, short, resetA, 990_000, 1_240_000, { event: 901, tokens: 709_249 });
      h.advanceMs(60_000);
      await pulseFull(0, short, resetB, 985_000, 320_000, { event: 902, tokens: 97_369 });
      const falseRollbacks = h.d1.sqlite
        .prepare("SELECT * FROM forensics_events WHERE kind = 'bucket.rollback'")
        .all();
      assert.equal(falseRollbacks.length, 0, "52s reset jitter must never record false monotonic_floor_breach");
      const hw = h.d1.sqlite
        .prepare("SELECT max_total_tokens FROM usage_bucket_high_water WHERE bucket_id = ?")
        .get(short) as { max_total_tokens: number } | undefined;
      assert.equal(hw?.max_total_tokens, 709_249 + 97_369);

      // Genuine shrink amendment on event 902 MUST still trigger bucket.rollback (event_tokens_shrunk)
      h.advanceMs(60_000);
      await pulseFull(0, short, resetB, 985_000, 100_000, { event: 902, tokens: 10_000 });
      const realRollbacks = h.d1.sqlite
        .prepare("SELECT detail_code FROM forensics_events WHERE kind = 'bucket.rollback'")
        .all() as Array<{ detail_code: string }>;
      assert.ok(realRollbacks.some((r) => r.detail_code === "event_tokens_shrunk"));
    }

    // 3) Q43 + quotaRebounded alignment: 60.36% -> 100% same-reset refill emits `quota_reset` webhook
    //    ONLY on confirmation (never on unconfirmed pulse 1) and resets reconciliation state cleanly.
    {
      const { h, pulseFull } = await quotaFixture({ members: 2 });
      const webhookCalls: Array<{ url: string; body: string }> = [];
      const origFetch = globalThis.fetch;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        webhookCalls.push({ url: String(input), body: String(init?.body ?? "") });
        return new Response("ok", { status: 200 });
      }) as typeof fetch;
      try {
        const whCreate = await h.dashFetch("POST", "/api/v1/dashboard/webhooks", {
          headers: h.adminHdr,
          body: {
            channelType: "generic",
            label: "Refill Watch",
            targetUrl: "https://hooks.example.com/refill-check",
            events: ["quota_reset"],
          },
        });
        assert.equal(whCreate.status, 201);

        const end = h.getNowMs() + 5 * 86_400_000;
        await pulseFull(0, week, end, 603_600, 215_350_000);
        h.advanceMs(120_000);
        // Pulse 1: candidate only -> MUST NOT fire quota_reset webhook yet
        await pulseFull(0, week, end, 1_000_000, 0);
        await new Promise((r) => setTimeout(r, 20));
        assert.equal(webhookCalls.length, 0, "unconfirmed refill candidate must not emit quota_reset webhook");

        // Pulse 2: confirmed Q43 refill -> MUST emit quota_reset webhook once & clear reconciliation
        h.advanceMs(120_000);
        await pulseFull(1, week, end, 1_000_000, 0);
        await new Promise((r) => setTimeout(r, 20));
        assert.equal(webhookCalls.length, 1, "confirmed 60.36% -> 100% same-reset refill must emit quota_reset webhook");
        assert.ok(webhookCalls[0]!.body.includes("quota_reset"));
      } finally {
        globalThis.fetch = origFetch;
      }
    }

    // 4) Q37 solo_verified cross-peer residual checkpoint fence:
    //    Peer B spends (without heavy lease) and goes offline >30m; Member A's first bridged solo sample
    //    ($122) is skipped per-(bucket,device), weekly checkpoint remains independently fenced, subsequent
    //    clean solo samples calibrate accurately ($500), and a brand-new window is accepted immediately.
    {
      const { h, db, pulseFull, familyId } = await quotaFixture({ members: 2 });
      const end1 = h.getNowMs() + 4 * 3_600_000;
      const endWeek = h.getNowMs() + 5 * 86_400_000;
      // Peer B spends on gemini-5h (NO heavy_swarm lease) and then goes offline
      await pulseFull(1, short, end1, 950_000, 26_020_000);
      // 45m later (> 30m active window, so otherActiveAuthorizedCount === 0!)
      h.advanceMs(45 * 60_000);
      // Member A submits bridged $122 sample (live VPS 01:52Z scenario) -> MUST be skipped!
      await pulseFull(0, short, end1, 934_899, 1_840_000, {
        calibrationSamples: [
          {
            bucketId: short,
            windowResetAtMs: end1,
            deltaRemainingPpm: 15_101,
            deltaCostMicroUsd: 1_842_926, // implies $122.04
            sampledAtMinuteMs: h.getNowMs(),
          },
        ],
      });
      assert.equal(
        db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer WHERE bucket_id=? AND sample_source='solo_verified'").get(short)?.n,
        0,
        "first post-peer solo sample bridging peer spend must be skipped",
      );

      // Next 4 pure-solo gemini-5h samples ($500 each) are ALL accepted & calibrate to $500!
      for (let k = 1; k <= 4; k++) {
        h.advanceMs(5 * 60_000);
        await pulseFull(0, short, end1, 934_899 - k * 20_000, 10_000_000, {
          calibrationSamples: [
            {
              bucketId: short,
              windowResetAtMs: end1,
              deltaRemainingPpm: 20_000,
              deltaCostMicroUsd: 10_000_000, // implies $500
              sampledAtMinuteMs: h.getNowMs(),
            },
          ],
        });
      }
      const calRow = h.d1.sqlite
        .prepare("SELECT median_full_pool_micro_usd FROM pool_calibrations WHERE family_id=? AND bucket_id=?")
        .get(familyId, short) as { median_full_pool_micro_usd: number } | undefined;
      assert.equal(calRow?.median_full_pool_micro_usd, 500_000_000);

      // gemini-weekly has its own client checkpoint -> clearing gemini-5h MUST NOT unlock gemini-weekly's bridged sample!
      h.advanceMs(5 * 60_000);
      await pulseFull(0, week, endWeek, 980_000, 1_000_000, {
        calibrationSamples: [
          {
            bucketId: week,
            windowResetAtMs: endWeek,
            deltaRemainingPpm: 10_000,
            deltaCostMicroUsd: 3_000_000, // bridged $300 weekly sample
            sampledAtMinuteMs: h.getNowMs(),
          },
        ],
      });
      assert.equal(
        db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer WHERE bucket_id=? AND sample_source='solo_verified'").get(week)?.n,
        0,
        "gemini-weekly checkpoint must stay independently fenced after gemini-5h clears",
      );

      // Brand-new 5h window starting strictly after Peer B's last spend is NOT fenced on its first sample
      const end2 = end1 + 5 * 3_600_000;
      h.advanceMs(5 * 3_600_000);
      // Peer B spent in end1 (hours ago); now in end2, Member A's device 0 already cleared end1,
      // test with Peer B (device 1, never cleared gemini-5h!) after Member A spent in end1 -> end2 starts strictly after!
      await pulseFull(1, short, end2, 980_000, 10_000_000, {
        calibrationSamples: [
          {
            bucketId: short,
            windowResetAtMs: end2,
            deltaRemainingPpm: 20_000,
            deltaCostMicroUsd: 10_000_000,
            sampledAtMinuteMs: h.getNowMs(),
          },
        ],
      });
      assert.equal(
        db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer WHERE bucket_id=? AND device_id='11111111-1111-4111-8111-000000008611' AND sample_source='solo_verified'").get(short)?.n,
        1,
        "brand-new window starting strictly after peer spend must accept first solo sample immediately",
      );
    }
  });

  it("Q43 preserves post-refill usage through confirmation, replay and both amendment directions", async () => {
    const {h,db,pulse} = await quotaFixture();
    const old = h.getNowMs(), end = old + 5*86400000;
    await pulse(0,week,end,600000,120000000);
    await pulse(0,short,old+4*3600000,900000,3000000);
    h.advanceMs(120000);
    const boundary = h.getNowMs();
    await pulse(1,week,end,1000000,2000000,{event:81});
    await pulse(0,week,end,1000000);
    const live = () => db().prepare("SELECT SUM(used_cost_micro_usd) c FROM window_ledger_live WHERE bucket_id=?").get(week)?.c;
    assert.equal(live(),122000000);
    h.advanceMs(120000);
    await pulse(0,week,end,990000);
    assert.equal(live(),2000000);
    await pulse(1,week,end,990000,1000000,{event:81,at:old});
    assert.equal(live(),0);
    await pulse(1,week,end,990000,3000000,{event:81,at:boundary});
    assert.equal(live(),3000000);
    assert.equal(db().prepare("SELECT used_cost_micro_usd c FROM window_ledger_live WHERE bucket_id=?").get(short)?.c,3000000);
  });

  it("Q44 rejects a distant reset and protects a plausible window against stale rollback", async () => {
    const {h,pulse} = await quotaFixture();
    const start=h.getNowMs(), end=start+4*3600000;
    await pulse(0,short,start+34*3600000,42000);
    h.advanceMs(120000);
    assert.equal(await pulse(0,short,end,800000,4000000),20000);
    h.advanceMs(120000);
    assert.equal(await pulse(0,short,end-3600000,999999),20000);
    assert.equal(await pulse(0,short,end,999999,0,{sample:start}),20000);
  });

  it("Q43 splits the whole family only after confirmation and isolates old backfills and amendments", async () => {
    const {h,db,pulse} = await quotaFixture();
    const old = h.getNowMs(), end = old + 5*86400000;
    await pulse(0,week,end,600000,120000000,{event:91});
    await pulse(1,week,end,600000,160000000);
    h.advanceMs(120000);
    await pulse(0,week,end,1000000);
    h.advanceMs(120000);
    await pulse(1,week,end,995000,4000000);
    assert.equal(await pulse(0,week,end,995000),0);
    assert.equal(await pulse(1,week,end,995000),5000);
    await pulse(0,week,end,995000,1000000,{at:old});
    assert.equal(await pulse(0,week,end,995000,140000000,{at:old,event:91}),0);
    assert.equal(db().prepare("SELECT SUM(cost_micro_usd) AS c FROM ingested_events").get()?.c,305000000);
    h.advanceMs(60000);
    assert.equal(await pulse(0,week,end,990000,2000000),2500);
    assert.equal(await pulse(0,week,end,990000,2000000,{at:old}),2500);
  });

  it("Q43 keeps usage through jitter, a transient full sample and delayed samples", async () => {
    const {h,pulse} = await quotaFixture();
    const old = h.getNowMs(), end = old + 4*86400000;
    await pulse(0,week,end,600000,80000000);
    for (const rem of [630000,1000000,605000]) {
      h.advanceMs(120000);
      await pulse(0,week,end,rem);
    }
    await pulse(1,week,end,1000000,0,{sample:old});
    h.advanceMs(120000);
    assert.equal(await pulse(0,week,end,600000),100000);
  });

  it("Q44 repairs legacy future resets across members and recovers previously ingested events once", async () => {
    const {h,db,pulse} = await quotaFixture();
    const end = h.getNowMs()+4*3600000;
    await pulse(0,short,end,890000,4000000);
    await pulse(1,short,end,890000,2000000);
    db().prepare(`UPDATE window_ledger_live SET window_reset_at_ms=?,used_cost_micro_usd=0,
      used_estimated_ppm=0,official_sampled_at_ms=?,official_rem_ppm=42000`)
      .run(end+3*3600000,h.getNowMs()-27*3600000);
    h.advanceMs(60000);
    assert.equal(await pulse(0,short,end,880000,1000000),25000);
    assert.equal(await pulse(1,short,end,880000),10000);
    await pulse(1,short,end+4*3600000,42000);
    assert.equal(await pulse(0,short,end,880000),25000);
    assert.equal(db().prepare("SELECT SUM(used_cost_micro_usd) c FROM window_ledger_live").get()?.c,7000000);
  });

  it("Q37 excludes heavy intervals and cooldown, then starts a new verified baseline", async () => {
    const {h,db,pulse} = await quotaFixture();
    const end = h.getNowMs()+4*86400000;
    const count = () => db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer").get()?.n;
    await pulse(0,week,end,1000000);
    h.advanceMs(60000);
    await pulse(0,week,end,990000,8000000,{heavy:short});
    h.advanceMs(90000);
    await pulse(0,week,end,980000,8000000);
    h.advanceMs(120000);
    await pulse(0,week,end,970000,8000000);
    assert.equal(count(),0);
    h.advanceMs(120000);
    await pulse(0,week,end,960000,8000000);
    assert.equal(count(),1);
  });

  it("Q37 requires four samples and defers a lower automatic estimate until rollover", async () => {
    const {h,db,pulse} = await quotaFixture();
    const end = h.getNowMs()+4*3600000;
    const full = () => h.d1.sqlite.prepare("SELECT median_full_pool_micro_usd v FROM pool_calibrations WHERE bucket_id=?").get(short)?.v;
    await pulse(0,short,end,1000000);
    await pulse(1,short,end,1000000);
    for(let i=1;i<=4;i++){
      h.advanceMs(120000);
      await pulse(0,short,end,1000000-i*20000,8000000);
      await pulse(1,short,end,1000000-i*20000);
      if(i<4) assert.equal(full(),undefined);
    }
    assert.equal(full(),400000000);
    for(let i=5;i<=10;i++){
      h.advanceMs(120000);
      await pulse(0,short,end,1000000-i*20000);
      await pulse(1,short,end,1000000-i*20000,4000000);
    }
    assert.equal(full(),400000000);
    assert.equal(await pulse(0,short,end,800000),80000);
    h.advanceMs(4*3600000);
    await pulse(0,short,end+5*3600000,1000000);
    assert.equal(full(),200000000);
    assert.equal(db().prepare("SELECT COUNT(*) n FROM calibration_samples_buffer").get()?.n,10);
  });
});

describe("packages/cf-hub v0.8.2 Experience, Reliability & Live-Bug Regression Suite", () => {
  it("1. solves Q38 5–6 seat integer ppm exactly to 1,000,000, previews over-limit risk, stages next_window, and reports synced X/Y devices", async () => {
    // Pure solver unit verification
    const ids6 = ["1", "2", "3", "4", "5", "6"].map((c) => c.repeat(64));
    const sol6 = resolveSeatAllocationsPpm({
      bucketId: "gemini-weekly",
      seats: ids6.map((id) => ({
        accountBlindId: id,
        mode: "auto",
        isActiveEligible: true,
      })),
    });
    assert.deepEqual(
      sol6.items.map((x) => x.allocatedPpm),
      [166_667, 166_667, 166_667, 166_667, 166_666, 166_666],
    );
    assert.equal(sol6.totalAllocatedPpm, 1_000_000);

    // 5 seats: 1 fixed 30% + 1 excluded 0% + 3 auto -> exact 1,000,000 ppm
    const sol5Mix = resolveSeatAllocationsPpm({
      bucketId: "gemini-weekly",
      seats: [
        { accountBlindId: ids6[0]!, mode: "fixed", requestedAllocatedPpm: 300_000, isActiveEligible: true },
        { accountBlindId: ids6[1]!, mode: "excluded", requestedAllocatedPpm: 0, isActiveEligible: true },
        { accountBlindId: ids6[2]!, mode: "auto", isActiveEligible: true },
        { accountBlindId: ids6[3]!, mode: "auto", isActiveEligible: true },
        { accountBlindId: ids6[4]!, mode: "auto", isActiveEligible: true },
      ],
    });
    assert.deepEqual(
      sol5Mix.items.map((x) => x.allocatedPpm),
      [300_000, 0, 233_334, 233_333, 233_333],
    );
    assert.equal(sol5Mix.totalAllocatedPpm, 1_000_000);

    // Unconfigured 6-seat default helper sums to exact 1,000,000 (not 150%!)
    const unconfSum6 = ids6.reduce(
      (sum, id) =>
        sum +
        resolveDefaultUnconfiguredAllocatedPpm({
          bucketId: "gemini-weekly",
          accountBlindId: id,
          activeAuthorizedBlindIds: ids6,
        }),
      0,
    );
    assert.equal(unconfSum6, 1_000_000);

    // End-to-end 6-seat family preview + next_window staging + X/Y device sync receipt
    const h = await createV082Harness();
    const familyId = "00000000-0000-4000-8000-000000008201";
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: ids6[0]!, privacyMode: "e2ee_strict" },
    });
    for (const id of ids6.slice(1)) {
      await h.dashFetch("POST", "/api/v1/dashboard/members", {
        headers: h.adminHdr,
        body: { accountBlindId: id, role: "member", accessPolicy: "authorized" },
      });
    }

    const dev1 = await h.enrollDevice({
      deviceId: "11111111-1111-4111-8111-000000008201",
      boundAccountBlindId: ids6[0]!,
    });
    const dev2 = await h.enrollDevice({
      deviceId: "22222222-2222-4222-8222-000000008202",
      boundAccountBlindId: ids6[0]!, // Same member, 2nd device -> tests device count != member count!
    });

    const weekReset = h.getNowMs() + 6 * 86_400_000;
    // Member 0 spends $200 (25% of $800) on gemini-weekly while unconfigured (auto 16.6667% base, 35% elastic)
    const pInit = await dev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: ids6[0]!,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "gemini-weekly", remainingPpm: 700_000, resetAtMs: weekReset }],
        },
        eventsBatch: [
          {
            eventId: "a".repeat(64),
            accountBlindId: ids6[0]!,
            bucketId: "gemini-weekly",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: weekReset,
            totalTokens: 100_000,
            costMicroUsd: 200_000_000, // 25% of $800
            pricingStatus: "priced",
            payloadHash: "b".repeat(64),
          },
        ],
      },
    });
    assert.equal(pInit.status, 200);
    const pInitJson = (await pInit.json()) as {
      policyRevision: number;
      myBucketBudgets: Array<{ bucketId: string; allocatedPpm: number }>;
    };
    // Unconfigured 6-seat member gets 166_667 ppm (NOT 250_000!)
    assert.equal(
      pInitJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")?.allocatedPpm,
      166_667,
    );

    // Save initial 300k fixed for seat 0, 0% excluded for seat 1, auto for seats 2..5
    const saveInitial = await h.dashFetch("POST", "/api/v1/dashboard/policies", {
      headers: h.adminHdr,
      body: {
        effectiveMode: "immediate",
        policies: [
          { accountBlindId: ids6[0]!, bucketId: "gemini-weekly", allocatedPpm: 300_000, allocationMode: "fixed", burstMaxPpm: 350_000 },
          { accountBlindId: ids6[1]!, bucketId: "gemini-weekly", allocatedPpm: 0, allocationMode: "excluded", burstMaxPpm: 0 },
          { accountBlindId: ids6[2]!, bucketId: "gemini-weekly", allocatedPpm: 1, allocationMode: "auto", burstMaxPpm: 350_000 },
          { accountBlindId: ids6[3]!, bucketId: "gemini-weekly", allocatedPpm: 1, allocationMode: "auto", burstMaxPpm: 350_000 },
          { accountBlindId: ids6[4]!, bucketId: "gemini-weekly", allocatedPpm: 1, allocationMode: "auto", burstMaxPpm: 350_000 },
          { accountBlindId: ids6[5]!, bucketId: "gemini-weekly", allocatedPpm: 1, allocationMode: "auto", burstMaxPpm: 350_000 },
        ],
      },
    });
    assert.equal(saveInitial.status, 200);
    const saveInitJson = (await saveInitial.json()) as {
      policyRevision: number;
      syncReceipt: { syncedDevices: number; totalActiveDevices: number };
    };
    assert.equal(saveInitJson.syncReceipt.totalActiveDevices, 2);
    assert.equal(saveInitJson.syncReceipt.syncedDevices, 0);

    // Preview reducing seat 0 down to 150k/150k (below current 250k spend!) -> warns immediate_over_limit + recommends next_window!
    const previewResp = await h.dashFetch("POST", "/api/v1/dashboard/policies/preview", {
      headers: h.adminHdr,
      body: {
        policies: [
          { accountBlindId: ids6[0]!, bucketId: "gemini-weekly", allocatedPpm: 150_000, allocationMode: "fixed", burstMaxPpm: 150_000 },
        ],
      },
    });
    assert.equal(previewResp.status, 200);
    const previewJson = (await previewResp.json()) as {
      ok: boolean;
      recommendedEffectiveMode: string;
      warnings: Array<{ reason: string; accountBlindId?: string }>;
      bucketTotalsPpm: Record<string, number>;
    };
    assert.equal(previewJson.ok, true);
    assert.equal(previewJson.recommendedEffectiveMode, "next_window");
    assert.ok(
      previewJson.warnings.some(
        (w) => w.reason === "immediate_over_limit" && w.accountBlindId === ids6[0],
      ),
    );
    assert.equal(previewJson.bucketTotalsPpm["gemini-weekly"], 1_000_000);

    // Save reduction with `effectiveMode: "next_window"` -> active allocatedPpm stays 300k until window rollover!
    const saveStaged = await h.dashFetch("POST", "/api/v1/dashboard/policies", {
      headers: h.adminHdr,
      body: {
        effectiveMode: "next_window",
        policies: [
          { accountBlindId: ids6[0]!, bucketId: "gemini-weekly", allocatedPpm: 150_000, allocationMode: "fixed", burstMaxPpm: 150_000 },
        ],
      },
    });
    assert.equal(saveStaged.status, 200);
    const stagedRev = ((await saveStaged.json()) as { policyRevision: number }).policyRevision;

    // Dev1 confirms new policyRevision -> syncReceipt becomes 1/2 devices (NOT 1/1 members!)
    h.advanceMs(60_000);
    const pMid = await dev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: ids6[0]!,
        knownPolicyRevision: stagedRev,
        confirmedPolicyRevision: stagedRev,
        eventsBatch: [],
      },
    });
    const pMidJson = (await pMid.json()) as {
      myBucketBudgets: Array<{ bucketId: string; allocatedPpm: number; pendingAllocatedPpm?: number | null }>;
    };
    const midWeekly = pMidJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")!;
    assert.equal(midWeekly.allocatedPpm, 300_000); // Still 300k mid-window!
    assert.equal(midWeekly.pendingAllocatedPpm, 150_000);

    const sum1 = await queryDashboardSummary(h.env.DB, familyId, h.getNowMs());
    assert.equal(sum1.policySyncReceipt?.syncedDevices, 1);
    assert.equal(sum1.policySyncReceipt?.totalActiveDevices, 2);

    // Dev2 confirms -> 2/2 devices synced!
    const pDev2 = await dev2.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: ids6[0]!,
        knownPolicyRevision: stagedRev,
        confirmedPolicyRevision: stagedRev,
        eventsBatch: [],
      },
    });
    assert.equal(pDev2.status, 200);
    const sum2 = await queryDashboardSummary(h.env.DB, familyId, h.getNowMs());
    assert.equal(sum2.policySyncReceipt?.syncedDevices, 2);
    assert.equal(sum2.policySyncReceipt?.totalActiveDevices, 2);

    // Advance past weekly reset -> staged 150k promotes cleanly!
    h.advanceMs(7 * 86_400_000);
    const nextWeekReset = h.getNowMs() + 7 * 86_400_000;
    const pNextWin = await dev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: ids6[0]!,
        knownPolicyRevision: stagedRev,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "gemini-weekly", remainingPpm: 1_000_000, resetAtMs: nextWeekReset }],
        },
        eventsBatch: [],
      },
    });
    const pNextJson = (await pNextWin.json()) as {
      myBucketBudgets: Array<{ bucketId: string; allocatedPpm: number }>;
    };
    assert.equal(
      pNextJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")?.allocatedPpm,
      150_000,
    );
  });

  it("2. prevents Q37 concurrent calibration poisoning ($800 -> $400) and learns exact baseline via full-family verified coverage watermarks", async () => {
    const h = await createV082Harness();
    const familyId = "00000000-0000-4000-8000-000000008202";
    const alice = "a".repeat(64);
    const bob = "b".repeat(64);
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: h.adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });
    const devA = await h.enrollDevice({ deviceId: "11111111-1111-4111-8111-000000008211", boundAccountBlindId: alice });
    const devB = await h.enrollDevice({ deviceId: "22222222-2222-4222-8222-000000008212", boundAccountBlindId: bob });
    const weekReset = h.getNowMs() + 6 * 86_400_000;

    // Baseline 100% full-coverage watermark (both A & B scanCompleted + batchComplete)
    await devA.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        quotaSample: { sampledAtMinuteMs: h.getNowMs(), buckets: [{ bucketId: "gemini-weekly", remainingPpm: 1_000_000, resetAtMs: weekReset }] },
        syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
        eventsBatch: [],
      },
    });
    await devB.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 1,
        quotaSample: { sampledAtMinuteMs: h.getNowMs(), buckets: [{ bucketId: "gemini-weekly", remainingPpm: 1_000_000, resetAtMs: weekReset }] },
        syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
        eventsBatch: [],
      },
    });

    // Four concurrent rounds: A & B each spend $4 during a 1% drop ($8 total / 1% -> true $800 pool),
    // and BOTH maliciously/naively submit local calibrationSamples implying $400!
    for (let round = 1; round <= 4; round++) {
      h.advanceMs(120_000);
      const rem = 1_000_000 - round * 10_000;
      await devA.signedFetch({
        method: "POST",
        path: "/api/v1/sync/pulse",
        body: {
          schemaVersion: 2,
          familyId,
          activeAccountBlindId: alice,
          knownPolicyRevision: 1,
          quotaSample: { sampledAtMinuteMs: h.getNowMs(), buckets: [{ bucketId: "gemini-weekly", remainingPpm: rem, resetAtMs: weekReset }] },
          syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
          calibrationSamples: [
            { bucketId: "gemini-weekly", windowResetAtMs: weekReset, deltaRemainingPpm: 10_000, deltaCostMicroUsd: 4_000_000, sampledAtMinuteMs: h.getNowMs() },
            { bucketId: "gemini-weekly", windowResetAtMs: weekReset, deltaRemainingPpm: 10_000, deltaCostMicroUsd: 4_000_000, sampledAtMinuteMs: h.getNowMs() - 1000 },
          ],
          eventsBatch: [
            {
              eventId: `a${round}`.padEnd(64, "0"),
              accountBlindId: alice,
              bucketId: "gemini-weekly",
              occurredMinuteMs: h.getNowMs(),
              windowResetAtMs: weekReset,
              totalTokens: 100_000,
              costMicroUsd: 4_000_000,
              pricingStatus: "priced",
              payloadHash: `1${round}`.padEnd(64, "1"),
            },
          ],
        },
      });
      await devB.signedFetch({
        method: "POST",
        path: "/api/v1/sync/pulse",
        body: {
          schemaVersion: 2,
          familyId,
          activeAccountBlindId: bob,
          knownPolicyRevision: 1,
          quotaSample: { sampledAtMinuteMs: h.getNowMs(), buckets: [{ bucketId: "gemini-weekly", remainingPpm: rem, resetAtMs: weekReset }] },
          syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
          calibrationSamples: [
            { bucketId: "gemini-weekly", windowResetAtMs: weekReset, deltaRemainingPpm: 10_000, deltaCostMicroUsd: 4_000_000, sampledAtMinuteMs: h.getNowMs() },
            { bucketId: "gemini-weekly", windowResetAtMs: weekReset, deltaRemainingPpm: 10_000, deltaCostMicroUsd: 4_000_000, sampledAtMinuteMs: h.getNowMs() - 1000 },
          ],
          eventsBatch: [
            {
              eventId: `b${round}`.padEnd(64, "0"),
              accountBlindId: bob,
              bucketId: "gemini-weekly",
              occurredMinuteMs: h.getNowMs(),
              windowResetAtMs: weekReset,
              totalTokens: 100_000,
              costMicroUsd: 4_000_000,
              pricingStatus: "priced",
              payloadHash: `2${round}`.padEnd(64, "2"),
            },
          ],
        },
      });
    }

    const calSummary = await queryDashboardSummary(h.env.DB, familyId, h.getNowMs());
    const gemCal = calSummary.calibrations.find((c) => c.bucketId === "gemini-weekly")!;
    // Must stay at true $800 ($800_000_000 microUSD) via full_coverage_verified — NEVER poisoned to $400!
    assert.equal(gemCal.medianFullPoolMicroUsd, 800_000_000);
    assert.equal(gemCal.calibrationMode, "full_coverage_verified");
  });

  it("3. defers provisional personal lock when peer sync is pending (per-pool), keeps hard guards intact, and supports manual device retire without ledger wipe", async () => {
    const h = await createV082Harness();
    const familyId = "00000000-0000-4000-8000-000000008203";
    const alice = "a".repeat(64);
    const bob = "b".repeat(64);
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: h.adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });
    const devA = await h.enrollDevice({ deviceId: "11111111-1111-4111-8111-000000008221", boundAccountBlindId: alice });
    const devB = await h.enrollDevice({ deviceId: "22222222-2222-4222-8222-000000008222", boundAccountBlindId: bob });
    const weekReset = h.getNowMs() + 6 * 86_400_000;

    // Alice establishes initial watermark, then stops scanning (stale coverage)
    await devA.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            { bucketId: "gemini-weekly", remainingPpm: 1_000_000, resetAtMs: weekReset },
            { bucketId: "3p-weekly", remainingPpm: 1_000_000, resetAtMs: weekReset },
          ],
        },
        eventsBatch: [],
      },
    });
    // Advance 10m: Alice sends heartbeat ONLY (`scanCompleted: false`) -> MUST NOT advance usage_through_at_ms!
    h.advanceMs(10 * 60_000);
    await devA.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        syncCoverage: { scanCompleted: false, usageThroughAtMs: h.getNowMs(), batchComplete: false },
        eventsBatch: [],
      },
    });

    // Bob reports $290 (36.25% > 35% elastic cap) on gemini-weekly while official pool is 55% remaining (45% used)
    // Because Alice's device is unverified (`pending_peer_sync`), Bob's provisional personal lock MUST be deferred!
    const pBob = await devB.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 1,
        syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "gemini-weekly", remainingPpm: 550_000, resetAtMs: weekReset }],
        },
        eventsBatch: [
          {
            eventId: "c".repeat(64),
            accountBlindId: bob,
            bucketId: "gemini-weekly",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: weekReset,
            totalTokens: 500_000,
            costMicroUsd: 290_000_000,
            pricingStatus: "priced",
            payloadHash: "d".repeat(64),
          },
        ],
      },
    });
    assert.equal(pBob.status, 200);
    const pBobJson = (await pBob.json()) as {
      myBucketBudgets: Array<{
        bucketId: string;
        provisionalUsage?: boolean;
        deferredPersonalLock?: boolean;
        verificationState?: string;
      }>;
      lockedBuckets?: string[];
    };
    const gemB = pBobJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")!;
    assert.equal(gemB.verificationState, "pending_peer_sync");
    assert.equal(gemB.provisionalUsage, true);
    assert.equal(gemB.deferredPersonalLock, true);
    assert.ok(!(pBobJson.lockedBuckets ?? []).includes("gemini-weekly"));

    // Hard guard: when official pool drops to 0% remaining, lock is NEVER deferred even with pending peer sync!
    h.advanceMs(60_000);
    const pZeroPool = await devB.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 1,
        syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "gemini-weekly", remainingPpm: 0, resetAtMs: weekReset }],
        },
        eventsBatch: [],
      },
    });
    const pZeroJson = (await pZeroPool.json()) as {
      myBucketBudgets: Array<{ bucketId: string; deferredPersonalLock?: boolean }>;
      lockedBuckets?: string[];
    };
    assert.equal(
      pZeroJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")?.deferredPersonalLock,
      false,
    );
    assert.ok((pZeroJson.lockedBuckets ?? []).includes("gemini-weekly"));

    // Manual device retire removes Alice's offline device from expected pool coverage WITHOUT wiping ledger!
    const retireResp = await h.dashFetch("POST", "/api/v1/dashboard/devices", {
      headers: h.adminHdr,
      body: { deviceId: devA.deviceId, action: "retire" },
    });
    assert.equal(retireResp.status, 200);
    h.advanceMs(60_000);
    const pAfterRetire = await devB.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 1,
        syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "gemini-weekly", remainingPpm: 600_000, resetAtMs: weekReset }],
        },
        eventsBatch: [],
      },
    });
    const pRetireJson = (await pAfterRetire.json()) as {
      poolVerification?: Array<{ bucketId: string; state: string; expectedDeviceCount: number; coveredDeviceCount: number }>;
    };
    const pv = pRetireJson.poolVerification?.find((x) => x.bucketId === "gemini-weekly");
    assert.equal(pv?.state, "verified");
    assert.equal(pv?.expectedDeviceCount, 1);
    assert.equal(pv?.coveredDeviceCount, 1);
  });

  it("4. returns rich Section 1 SelfBoostReceipt (25/35/40% + weekly_exhausted) and non-consuming 409 sample_stale on >15m sample", async () => {
    const h = await createV082Harness();
    const familyId = "00000000-0000-4000-8000-000000008204";
    const alice = "a".repeat(64);
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    const devA = await h.enrollDevice({ deviceId: "11111111-1111-4111-8111-000000008231", boundAccountBlindId: alice });
    const reset5h = h.getNowMs() + 4 * 3_600_000;
    const resetWeek = h.getNowMs() + 6 * 86_400_000;

    // Seed 5h sample (pool 65% -> 35% elastic ceiling) + weekly sample (healthy)
    await devA.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            { bucketId: "gemini-5h", remainingPpm: 650_000, resetAtMs: reset5h },
            { bucketId: "gemini-weekly", remainingPpm: 900_000, resetAtMs: resetWeek },
          ],
        },
        eventsBatch: [],
      },
    });

    // Advance 16 minutes -> sample becomes stale (>15m) -> 409 sample_stale with boostConsumed: false!
    h.advanceMs(16 * 60_000);
    const staleBoost = await devA.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: crypto.randomUUID(),
        familyId,
        accountBlindId: alice,
        bucketId: "gemini-5h",
        windowResetAtMs: reset5h,
        requestedExtraPpm: 150_000,
        selfBoost: true,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(staleBoost.status, 409);
    const staleJson = (await staleBoost.json()) as {
      error: string;
      boostConsumed: boolean;
      sampleAgeMs: number;
    };
    assert.equal(staleJson.error, "sample_stale");
    assert.equal(staleJson.boostConsumed, false);
    assert.ok(staleJson.sampleAgeMs > 900_000);

    // Refresh official sample AND exhaust weekly personal share (36% > 35% elastic) -> boost succeeds,
    // proving stale attempt did NOT consume boost, AND receipt flags `usableNow: false, blockingReason: "weekly_exhausted"`!
    await devA.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            { bucketId: "gemini-5h", remainingPpm: 650_000, resetAtMs: reset5h },
            { bucketId: "gemini-weekly", remainingPpm: 600_000, resetAtMs: resetWeek },
          ],
        },
        eventsBatch: [
          {
            eventId: "e".repeat(64),
            accountBlindId: alice,
            bucketId: "gemini-weekly",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: resetWeek,
            totalTokens: 500_000,
            costMicroUsd: 290_000_000, // 36.25% of $800 > 35% elastic
            pricingStatus: "priced",
            payloadHash: "f".repeat(64),
          },
        ],
      },
    });

    const grantId = crypto.randomUUID();
    const okBoost = await devA.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId,
        familyId,
        accountBlindId: alice,
        bucketId: "gemini-5h",
        windowResetAtMs: reset5h,
        requestedExtraPpm: 150_000,
        selfBoost: true,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(okBoost.status, 200);
    const receipt = (await okBoost.json()) as {
      ok: boolean;
      grantId: string;
      selfBoosted: boolean;
      previousCeilingPpm: number;
      effectiveCeilingPpm: number;
      approvedExtraPpm: number;
      usableNow: boolean;
      blockingReason: string;
      pairedWeeklyBucketId: string;
    };
    assert.equal(receipt.ok, true);
    assert.equal(receipt.grantId, grantId);
    assert.equal(receipt.selfBoosted, true);
    assert.equal(receipt.previousCeilingPpm, 350_000);
    assert.equal(receipt.effectiveCeilingPpm, 500_000);
    assert.equal(receipt.approvedExtraPpm, 150_000);
    assert.equal(receipt.usableNow, false);
    assert.equal(receipt.blockingReason, "weekly_exhausted");
    assert.equal(receipt.pairedWeeklyBucketId, "gemini-weekly");
  });

  it("5. previews historical adjustments dry-run and applies idempotently without double-deduction", async () => {
    const h = await createV082Harness();
    const familyId = "00000000-0000-4000-8000-000000008205";
    const alice = "a".repeat(64);
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    const resetMs = h.getNowMs() + 5 * 3_600_000;
    const dayKey = new Date(h.getNowMs()).toISOString().slice(0, 10);

    // Seed 2 duplicate-payload events ($10 each) + 1 provisional Gemini event ($10 -> revalues to $8)
    const dupHash = "1".repeat(64);
    h.d1.sqlite
      .prepare(
        `INSERT INTO usage_events (family_id, device_id, event_id, account_blind_id, bucket_id, occurred_minute_ms, window_reset_at_ms, total_tokens, cost_micro_usd, pricing_status, payload_hash)
         VALUES (?, 'dev1', ?, ?, 'gemini-5h', ?, ?, 1000, 10000000, 'priced', ?),
                (?, 'dev2', ?, ?, 'gemini-5h', ?, ?, 1000, 10000000, 'priced', ?),
                (?, 'dev1', ?, ?, 'gemini-5h', ?, ?, 1000, 10000000, 'provisional_priced', ?)`,
      )
      .run(
        familyId, "a".repeat(64), alice, h.getNowMs(), resetMs, dupHash,
        familyId, "b".repeat(64), alice, h.getNowMs() + 1000, resetMs, dupHash,
        familyId, "c".repeat(64), alice, h.getNowMs() + 2000, resetMs, "2".repeat(64),
      );
    h.d1.sqlite
      .prepare(
        `INSERT INTO usage_rollups_daily (family_id, day_key, account_blind_id, bucket_id, steps_count, total_tokens, cost_micro_usd, provisional_count, updated_at_ms)
         VALUES (?, ?, ?, 'gemini-5h', 3, 3000, 30000000, 1, ?)`,
      )
      .run(familyId, dayKey, alice, h.getNowMs());

    const prevResp = await h.dashFetch("POST", "/api/v1/dashboard/adjustments/preview", {
      headers: h.adminHdr,
      body: { reasonKind: "fork_dedup_and_pricing" },
    });
    assert.equal(prevResp.status, 200);
    const prev = (await prevResp.json()) as {
      ok: boolean;
      previewHash: string;
      totalBeforeCostMicroUsd: number;
      totalAfterCostMicroUsd: number;
      totalNetDeltaMicroUsd: number;
      affectedWindows: Array<{ forkDedupDeltaMicroUsd: number; pricingRevaluationDeltaMicroUsd: number }>;
    };
    assert.equal(prev.totalBeforeCostMicroUsd, 30_000_000);
    assert.equal(prev.totalAfterCostMicroUsd, 18_000_000);
    assert.equal(prev.totalNetDeltaMicroUsd, -12_000_000);
    assert.equal(prev.affectedWindows[0]?.forkDedupDeltaMicroUsd, -10_000_000);
    assert.equal(prev.affectedWindows[0]?.pricingRevaluationDeltaMicroUsd, -2_000_000);

    // Wrong previewHash rejected (409)
    const badApply = await h.dashFetch("POST", "/api/v1/dashboard/adjustments/apply", {
      headers: h.adminHdr,
      body: {
        adjustmentBatchId: crypto.randomUUID(),
        previewHash: "0".repeat(64),
        reasonKind: "fork_dedup_and_pricing",
      },
    });
    assert.equal(badApply.status, 409);

    // Valid apply + duplicate idempotent apply (NEVER deducts twice!)
    const batchId = crypto.randomUUID();
    const apply1 = await h.dashFetch("POST", "/api/v1/dashboard/adjustments/apply", {
      headers: h.adminHdr,
      body: {
        adjustmentBatchId: batchId,
        previewHash: prev.previewHash,
        reasonKind: "fork_dedup_and_pricing",
      },
    });
    assert.equal(apply1.status, 200);
    const a1Json = (await apply1.json()) as { alreadyApplied: boolean; totalNetDeltaMicroUsd: number };
    assert.equal(a1Json.alreadyApplied, false);
    assert.equal(a1Json.totalNetDeltaMicroUsd, -12_000_000);

    const apply2 = await h.dashFetch("POST", "/api/v1/dashboard/adjustments/apply", {
      headers: h.adminHdr,
      body: {
        adjustmentBatchId: batchId,
        previewHash: prev.previewHash,
        reasonKind: "fork_dedup_and_pricing",
      },
    });
    assert.equal(apply2.status, 200);
    const a2Json = (await apply2.json()) as { alreadyApplied: boolean; totalNetDeltaMicroUsd: number };
    assert.equal(a2Json.alreadyApplied, true);

    const rollup = h.d1.sqlite
      .prepare(`SELECT cost_micro_usd, provisional_count FROM usage_rollups_daily WHERE family_id = ?`)
      .get(familyId) as { cost_micro_usd: number; provisional_count: number };
    assert.equal(rollup.cost_micro_usd, 18_000_000);
    assert.equal(rollup.provisional_count, 0);
  });

  it("6. fixes live VPS #10 anomalies: /healthz 200, OPTIONS 204, 54s high-water dedup, rapid-overlap nonce grace, routine chat-delete info, and >24h verified integrity consistency", async () => {
    const h = await createV082Harness({ singleOrigin: false });

    // Dual-domain /healthz & /health return 200 + X-Agy-Release; OPTIONS returns 204 null body
    for (const host of ["api.v082.test", "dash.v082.test"]) {
      for (const path of ["/health", "/healthz"]) {
        const res = await worker.fetch(new Request(`https://${host}${path}`), h.env);
        assert.equal(res.status, 200);
        const body = (await res.json()) as { ok: boolean; status: string };
        assert.equal(body.ok, true);
        assert.equal(body.status, "ok");
      }
    }
    const optRes = await worker.fetch(
      new Request("https://api.v082.test/api/v1/sync/pulse", { method: "OPTIONS" }),
      h.env,
    );
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get("content-type"), null);
    assert.equal(await optRes.text(), "");

    // 54s jitter in usage_bucket_high_water reuses 1 canonical row (no duplicate split!)
    const famId = "00000000-0000-4000-8000-000000008206";
    const alice = "a".repeat(64);
    const resetBase = h.getNowMs() + 7 * 86_400_000;
    await upsertBucketHighWaterMonotonic(h.env.DB, {
      familyId: famId,
      accountBlindId: alice,
      bucketId: "gemini-weekly",
      windowResetAtMs: resetBase,
      totalTokens: 100_000,
      costMicroUsd: 5_000_000,
      stepsCount: 10,
      nowMs: h.getNowMs(),
    });
    await upsertBucketHighWaterMonotonic(h.env.DB, {
      familyId: famId,
      accountBlindId: alice,
      bucketId: "gemini-weekly",
      windowResetAtMs: resetBase + 54_000, // 54s provider jitter!
      totalTokens: 150_000,
      costMicroUsd: 7_500_000,
      stepsCount: 15,
      nowMs: h.getNowMs() + 60_000,
    });
    const hwCount = h.d1.sqlite
      .prepare(`SELECT COUNT(*) AS cnt, MAX(max_total_tokens) AS max_t FROM usage_bucket_high_water WHERE family_id = ?`)
      .get(famId) as { cnt: number; max_t: number };
    assert.equal(hwCount.cnt, 1);
    assert.equal(hwCount.max_t, 150_000);

    // Routine single-small-chat sidebar deletion -> "info"; in-place shrinkage -> "high"
    assert.equal(
      classifySessionWipeSeverity(
        [{ priorTokens: 40_000, incomingTokens: 0 }],
        { priorTokens: 40_000, incomingTokens: 0 },
      ),
      "info",
    );
    assert.equal(
      classifySessionWipeSeverity(
        [{ priorTokens: 50_000, incomingTokens: 1_000 }],
        { priorTokens: 50_000, incomingTokens: 1_000 },
      ),
      "high",
    );

    // summarizeMemberIntegrity preserves >24h verified & accurate issueOnOtherDevice
    const now = h.getNowMs();
    const idleVerified = {
      status: "active",
      integrityStatus: "verified" as const,
      clientVersion: HUB_VERSION,
      lastIntegrityAtMs: now - MEMBER_IDLE_WINDOW_MS - 3_600_000,
    };
    const activeMismatch = {
      status: "active",
      integrityStatus: "mismatch" as const,
      clientVersion: HUB_VERSION,
      lastIntegrityAtMs: now - 10_000,
    };
    assert.equal(summarizeMemberIntegrity([idleVerified], now).integrityStatus, "verified");
    const multi = summarizeMemberIntegrity([idleVerified, activeMismatch], now);
    assert.equal(multi.integrityStatus, "mismatch");
    assert.equal(multi.issueOnOtherDevice, true);

    // Rapid overlapping pulse (694ms apart) with missing nonce on official-hash verified device
    // stays verified and preserves pending expected_attest_nonce!
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId: famId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    const officialHash = "c".repeat(64);
    await h.dashFetch("PUT", "/api/v1/dashboard/integrity-hashes", {
      headers: h.adminHdr,
      body: { expectedClientHashes: [officialHash] },
    });
    const devA = await h.enrollDevice({ deviceId: "11111111-1111-4111-8111-000000008241", boundAccountBlindId: alice });
    const p1 = await devA.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId: famId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        clientIntegrity: { clientVersion: HUB_VERSION, manifestHash: officialHash, hookSeq: 10 },
        eventsBatch: [],
      },
    });
    const p1Json = (await p1.json()) as { nextAttestNonce: string };
    assert.ok(p1Json.nextAttestNonce);

    // 694ms later: concurrent overlapping pulse omits attestReplyNonce -> stays verified & preserves nonce!
    h.advanceMs(694);
    const pOverlap = await devA.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId: famId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        clientIntegrity: { clientVersion: HUB_VERSION, manifestHash: officialHash, hookSeq: 10 },
        eventsBatch: [],
      },
    });
    const pOverlapJson = (await pOverlap.json()) as { nextAttestNonce: string };
    assert.equal(pOverlapJson.nextAttestNonce, p1Json.nextAttestNonce);
    const devRow = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(devA.deviceId) as { integrity_status: string };
    assert.equal(devRow.integrity_status, "verified");
  });

  it("7. backfills 0001..0007 -> 0008 existing 0%/0% seats to allocation_mode='excluded' and preserves 4x25% paying members on policies/preview", async () => {
    // Reproduce exact live production upgrade shape: 1 admin at 0%/0% + 4 authorized members at 25% each
    const d1 = createD1Sqlite(ALL_MIGRATIONS.slice(0, 7)); // Apply 0001..0007 ONLY first!
    const familyId = "00000000-0000-4000-8000-000000008207";
    const admin = "a".repeat(64);
    const members4 = ["1", "2", "3", "4"].map((c) => c.repeat(64));
    const nowMs = 1_798_300_000_000;

    d1.sqlite
      .prepare(
        `INSERT INTO families (family_id, privacy_mode, policy_revision, created_at_ms, owner_account_blind_id)
         VALUES (?, 'e2ee_strict', 3, ?, ?)`,
      )
      .run(familyId, nowMs, admin);
    d1.sqlite
      .prepare(
        `INSERT INTO family_accounts (account_blind_id, family_id, role, access_policy, status, updated_at_ms)
         VALUES (?, ?, 'admin', 'authorized', 'active', ?)`,
      )
      .run(admin, familyId, nowMs);
    for (const mId of members4) {
      d1.sqlite
        .prepare(
          `INSERT INTO family_accounts (account_blind_id, family_id, role, access_policy, status, updated_at_ms)
           VALUES (?, ?, 'member', 'authorized', 'active', ?)`,
        )
        .run(mId, familyId, nowMs);
    }

    const insPol = d1.sqlite.prepare(
      `INSERT INTO member_quota_policies (
         family_id, account_blind_id, bucket_id, allocated_ppm,
         burst_max_ppm, elastic_freeze_floor_ppm,
         tail_burst_max_ppm, tail_pool_floor_ppm, tail_window_minutes,
         hard_block_enabled, updated_at_ms
       ) VALUES (?, ?, ?, ?, ?, 600000, ?, 500000, 60, 1, ?)`,
    );
    for (const bId of ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"]) {
      // Admin seat at 0% / 0% (non-participating observer/owner)
      insPol.run(familyId, admin, bId, 0, 0, 0, nowMs);
      // 4 paying members at 25% each (total = 1,000,000 ppm)
      for (const mId of members4) {
        insPol.run(familyId, mId, bId, 250_000, 350_000, 400_000, nowMs);
      }
    }

    // Apply 0008 migration on top of populated v0.8.1 database!
    d1.sqlite.exec(
      readFileSync(resolve(MIGRATIONS_DIR, "0008_v082_experience_reliability.sql"), "utf8"),
    );

    // 1. Verify SQLite migration backfilled admin 0%/0% rows to 'excluded' and kept members at 'auto'
    const adminModes = d1.sqlite
      .prepare(
        `SELECT bucket_id, allocation_mode FROM member_quota_policies
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .all(familyId, admin) as Array<{ bucket_id: string; allocation_mode: string }>;
    assert.equal(adminModes.length, 4);
    for (const row of adminModes) {
      assert.equal(row.allocation_mode, "excluded", `Expected ${row.bucket_id} backfilled to excluded`);
    }

    // 2. Wire upgraded DB into Worker and verify POST /api/v1/dashboard/policies/preview
    //    preserves admin=0% (excluded) and all 4 paying members=250,000 ppm (25%)!
    const doNs = createDoNamespace();
    const adminToken = "v082-upgrade-admin-token-32bytes-sec";
    const env: Env = {
      DB: d1,
      FAMILY_HUB: doNs,
      DASHBOARD_HOST: "dash.v082.test",
      AGENT_API_HOST: "api.v082.test",
      SERVER_ACCESS_PEPPER: "v082-upgrade-pepper-32bytes-secret!",
      DASHBOARD_ADMIN_TOKEN: adminToken,
      __TEST_NOW_MS: () => nowMs,
    };
    doNs.bindEnv(env);

    const previewReq = (body: unknown) =>
      worker.fetch(
        new Request("https://dash.v082.test/api/v1/dashboard/policies/preview", {
          method: "POST",
          headers: {
            Host: "dash.v082.test",
            "X-Agy-Admin-Token": adminToken,
            "X-Requested-With": "agy-fc-dashboard",
            Origin: "https://dash.v082.test",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }),
        env,
      );

    // Case A: applyToAllAuthorized auto-rebalance preview -> admin stays 0%, 4 members stay 250,000!
    const prevAll = await previewReq({
      applyToAllAuthorized: true,
      policies: [
        {
          accountBlindId: members4[0]!,
          bucketId: "gemini-weekly",
          allocatedPpm: 250_000,
          allocationMode: "auto",
          burstMaxPpm: 350_000,
        },
      ],
    });
    assert.equal(prevAll.status, 200);
    const prevAllJson = (await prevAll.json()) as {
      bucketTotalsPpm: Record<string, number>;
      items: Array<{ accountBlindId: string; allocationMode: string; proposedAllocatedPpm: number }>;
    };
    assert.equal(prevAllJson.bucketTotalsPpm["gemini-weekly"], 1_000_000);
    const adminItemAll = prevAllJson.items.find((x) => x.accountBlindId === admin)!;
    assert.equal(adminItemAll.allocationMode, "excluded");
    assert.equal(adminItemAll.proposedAllocatedPpm, 0);
    for (const mId of members4) {
      const mItem = prevAllJson.items.find((x) => x.accountBlindId === mId)!;
      assert.equal(mItem.proposedAllocatedPpm, 250_000);
    }

    // Case B: Defense-in-depth — even if an un-backfilled legacy row somehow had allocation_mode='auto'
    // with allocated_ppm=0 AND burst_max_ppm=0, preview STILL keeps it 0% excluded!
    d1.sqlite
      .prepare(
        `UPDATE member_quota_policies SET allocation_mode = 'auto'
         WHERE family_id = ? AND account_blind_id = ? AND bucket_id = '3p-weekly'`,
      )
      .run(familyId, admin);
    const prevDef = await previewReq({
      applyToAllAuthorized: true,
      policies: [
        {
          accountBlindId: members4[0]!,
          bucketId: "3p-weekly",
          allocatedPpm: 250_000,
          allocationMode: "auto",
          burstMaxPpm: 350_000,
        },
      ],
    });
    assert.equal(prevDef.status, 200);
    const prevDefJson = (await prevDef.json()) as {
      items: Array<{ accountBlindId: string; allocationMode: string; proposedAllocatedPpm: number }>;
    };
    assert.equal(
      prevDefJson.items.find((x) => x.accountBlindId === admin)?.proposedAllocatedPpm,
      0,
    );
    assert.equal(
      prevDefJson.items.find((x) => x.accountBlindId === admin)?.allocationMode,
      "excluded",
    );
    for (const mId of members4) {
      assert.equal(
        prevDefJson.items.find((x) => x.accountBlindId === mId)?.proposedAllocatedPpm,
        250_000,
      );
    }
  });

  it("13. eliminates hook false positives (multi-step turns & unmonitored seats) while keeping real bypass detection", async () => {
    const h = await createV082Harness();
    const { d1, dashFetch, adminHdr, enrollDevice } = h;
    const admin = "a".repeat(64);
    const installedMem = "b".repeat(64);
    const unmonitoredMem = "c".repeat(64);

    const familyId = "00000000-0000-4000-8000-000000008401";
    const boot = await dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: {
        familyId,
        adminAccountBlindId: admin,
        privacyMode: "e2ee_strict",
      },
    });
    assert.equal(boot.status, 201);

    for (const blind of [installedMem, unmonitoredMem]) {
      const addResp = await dashFetch("POST", "/api/v1/dashboard/members", {
        headers: adminHdr,
        body: {
          accountBlindId: blind,
          role: "member",
          accessPolicy: "authorized",
        },
      });
      assert.equal(addResp.status, 200);
    }

    const dev = await enrollDevice({
      deviceId: "00000000-0000-4000-8000-00000000d401",
      boundAccountBlindId: installedMem,
    });
    const resetWeekly = h.getNowMs() + 5 * 24 * 3_600_000;
    const manifestHash = "e".repeat(64);
    let nonce: string | undefined;

    const sendPulse = async (opts: {
      remainingPpm: number;
      hookSeq: number;
      hookLastAtMs: number;
      events?: Array<{ id: string; minuteMs: number }>;
    }) => {
      const resp = await dev.signedFetch({
        method: "POST",
        path: "/api/v1/sync/pulse",
        body: {
          schemaVersion: 2,
          familyId,
          activeAccountBlindId: installedMem,
          knownPolicyRevision: 1,
          quotaSample: {
            sampledAtMinuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000,
            buckets: [
              {
                bucketId: "gemini-weekly",
                remainingPpm: opts.remainingPpm,
                resetAtMs: resetWeekly,
              },
            ],
          },
          leaseAction: { op: "none" },
          eventsBatch: (opts.events ?? []).map((e) => ({
            eventId: e.id,
            accountBlindId: installedMem,
            bucketId: "gemini-weekly",
            occurredMinuteMs: e.minuteMs,
            windowResetAtMs: resetWeekly,
            totalTokens: 55_000,
            costMicroUsd: 250_000,
            pricingStatus: "priced",
            payloadHash: e.id,
          })),
          clientIntegrity: {
            clientVersion: HUB_VERSION,
            manifestHash,
            hookSeq: opts.hookSeq,
            hookLastAtMs: opts.hookLastAtMs,
            stateTamperCount: 0,
            ...(nonce ? { attestReplyNonce: nonce } : {}),
          },
        },
      });
      assert.equal(resp.status, 200);
      const data = (await resp.json()) as { nextAttestNonce?: string };
      nonce = data.nextAttestNonce;
      return data;
    };

    // Baseline pulse: hookSeq=100, hookLastAtMs=now
    const t0 = h.getNowMs();
    await sendPulse({ remainingPpm: 900_000, hookSeq: 100, hookLastAtMs: t0 });

    // A) 4 consecutive pulses within 15m with fresh events and unchanged hookSeq=100
    //    (multi-step agent turn where hooks only fire on turn boundaries) -> MUST stay verified!
    for (let i = 1; i <= 4; i++) {
      h.advanceMs(2 * 60_000);
      await sendPulse({
        remainingPpm: 900_000 - i * 1_000,
        hookSeq: 100,
        hookLastAtMs: t0,
        events: [{ id: `1${String(i).padStart(63, "0")}`, minuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000 }],
      });
    }
    const statusAfterMultiStep = d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(dev.deviceId) as { integrity_status: string };
    assert.equal(statusAfterMultiStep.integrity_status, "verified");

    // B) Official pool drops 10% while installed member is idle and an unmonitored seat exists
    //    -> MUST NOT falsely trigger hook_seq_stagnant_on_drop!
    h.advanceMs(60_000);
    await sendPulse({ remainingPpm: 780_000, hookSeq: 100, hookLastAtMs: t0, events: [] });
    const statusAfterOtherDrop = d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(dev.deviceId) as { integrity_status: string };
    assert.equal(statusAfterOtherDrop.integrity_status, "verified");

    const alertsBeforeBypass = d1.sqlite
      .prepare(`SELECT detail_code FROM policy_violation_alerts WHERE family_id = ?`)
      .all(familyId) as Array<{ detail_code: string | null }>;
    assert.equal(alertsBeforeBypass.length, 0);

    // C) Sustained silent usage >15m past hookLastAtMs across 3 consecutive pulses -> MUST trigger!
    h.advanceMs(20 * 60_000);
    for (let i = 1; i <= 3; i++) {
      h.advanceMs(60_000);
      await sendPulse({
        remainingPpm: 775_000 - i * 1_000,
        hookSeq: 100,
        hookLastAtMs: t0,
        events: [{ id: `2${String(i).padStart(63, "0")}`, minuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000 }],
      });
    }
    const statusAfterSustained = d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(dev.deviceId) as { integrity_status: string };
    assert.equal(statusAfterSustained.integrity_status, "hook_suspect");
    const alertsAfterSustained = d1.sqlite
      .prepare(`SELECT detail_code FROM policy_violation_alerts WHERE family_id = ?`)
      .all(familyId) as Array<{ detail_code: string | null }>;
    assert.equal(
      alertsAfterSustained.some((a) => a.detail_code === "events_without_hook_advance"),
      true,
    );

    // D) Recover hookSeq -> 105, then roll back hookSeq -> 50 -> immediate hook_seq_rollback!
    h.advanceMs(60_000);
    await sendPulse({ remainingPpm: 770_000, hookSeq: 105, hookLastAtMs: h.getNowMs() });
    const statusRecovered = d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(dev.deviceId) as { integrity_status: string };
    assert.equal(statusRecovered.integrity_status, "verified");

    h.advanceMs(60_000);
    await sendPulse({ remainingPpm: 770_000, hookSeq: 50, hookLastAtMs: h.getNowMs() });
    const statusRollback = d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(dev.deviceId) as { integrity_status: string };
    assert.equal(statusRollback.integrity_status, "hook_suspect");
    const alertsAfterRollback = d1.sqlite
      .prepare(`SELECT detail_code FROM policy_violation_alerts WHERE family_id = ?`)
      .all(familyId) as Array<{ detail_code: string | null }>;
    assert.equal(
      alertsAfterRollback.some((a) => a.detail_code === "hook_seq_rollback"),
      true,
    );
  });

  it("14. deduplicates 5h/weekly twin rollups (1x totals) across summary, trends-30d, members & usage-preview", async () => {
    const h = await createV082Harness();
    const { d1, dashFetch, adminHdr } = h;
    const admin = "a".repeat(64);
    const memberA = "b".repeat(64);

    const familyId = "00000000-0000-4000-8000-000000008402";
    const boot = await dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: {
        familyId,
        adminAccountBlindId: admin,
        privacyMode: "e2ee_strict",
      },
    });
    assert.equal(boot.status, 201);
    await dashFetch("POST", "/api/v1/dashboard/members", {
      headers: adminHdr,
      body: { accountBlindId: memberA, role: "member", accessPolicy: "authorized" },
    });

    const todayUtc = new Date(h.getNowMs()).toISOString().slice(0, 10);
    const insertRollup = d1.sqlite.prepare(
      `INSERT INTO usage_rollups_daily
         (family_id, day_key, account_blind_id, bucket_id, steps_count, total_tokens, cost_micro_usd, provisional_count, updated_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    );
    // Identical twin rows for gemini-5h and gemini-weekly (100M tokens, 50 steps, $25)
    for (const b of ["gemini-5h", "gemini-weekly"]) {
      insertRollup.run(familyId, todayUtc, memberA, b, 50, 100_000_000, 25_000_000, h.getNowMs());
    }
    // Identical twin rows for 3p-5h and 3p-weekly (20M tokens, 10 steps, $8)
    for (const b of ["3p-5h", "3p-weekly"]) {
      insertRollup.run(familyId, todayUtc, memberA, b, 10, 20_000_000, 8_000_000, h.getNowMs());
    }

    const sumResp = await dashFetch("GET", "/api/v1/dashboard/summary", { headers: adminHdr });
    assert.equal(sumResp.status, 200);
    const sum = (await sumResp.json()) as {
      todayTotals: { totalTokens: number; stepsCount: number; costMicroUsd: number };
    };
    assert.equal(sum.todayTotals.totalTokens, 120_000_000);
    assert.equal(sum.todayTotals.stepsCount, 60);
    assert.equal(sum.todayTotals.costMicroUsd, 33_000_000);

    const trendsResp = await dashFetch("GET", "/api/v1/dashboard/trends", { headers: adminHdr });
    assert.equal(trendsResp.status, 200);
    const trends = (await trendsResp.json()) as {
      dailySeries: Array<{ dayKey: string; totalTokens: number; stepsCount: number; costMicroUsd: number }>;
      memberRankings: Array<{ accountBlindId: string; totalTokens: number; stepsCount: number; costMicroUsd: number }>;
    };
    const todayPoint = trends.dailySeries.find((p) => p.dayKey === todayUtc)!;
    assert.equal(todayPoint.totalTokens, 120_000_000);
    assert.equal(todayPoint.stepsCount, 60);
    assert.equal(todayPoint.costMicroUsd, 33_000_000);
    const rankA = trends.memberRankings.find((r) => r.accountBlindId === memberA)!;
    assert.equal(rankA.totalTokens, 120_000_000);
    assert.equal(rankA.stepsCount, 60);

    const memResp = await dashFetch("GET", "/api/v1/dashboard/members", { headers: adminHdr });
    assert.equal(memResp.status, 200);
    const memJson = (await memResp.json()) as {
      members: Array<{ accountBlindId: string; todayUsage: { totalTokens: number; stepsCount: number; costMicroUsd: number } }>;
    };
    const mA = memJson.members.find((m) => m.accountBlindId === memberA)!;
    assert.equal(mA.todayUsage.totalTokens, 120_000_000);
    assert.equal(mA.todayUsage.stepsCount, 60);
    assert.equal(mA.todayUsage.costMicroUsd, 33_000_000);
  });

  it("15. self-heals stale DO cachedPolicy after out-of-band D1 revision bump & preserves untouched 100% 3p-weekly windows", async () => {
    const h = await createV082Harness();
    const { d1, dashFetch, adminHdr, enrollDevice } = h;
    const admin = "a".repeat(64);
    const memberA = "b".repeat(64);

    const familyId = "00000000-0000-4000-8000-000000008403";
    const boot = await dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: {
        familyId,
        adminAccountBlindId: admin,
        privacyMode: "e2ee_strict",
      },
    });
    assert.equal(boot.status, 201);
    await dashFetch("POST", "/api/v1/dashboard/members", {
      headers: adminHdr,
      body: { accountBlindId: memberA, role: "member", accessPolicy: "authorized" },
    });
    const dev = await enrollDevice({
      deviceId: "00000000-0000-4000-8000-00000000d403",
      boundAccountBlindId: memberA,
    });

    const reset5h = h.getNowMs() + 4 * 3_600_000;
    // Pulse 1: syncs initial policyRevision=1 + untouched 100%-full 3p-weekly (resetAtMs: 0)
    const p1 = await dev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: memberA,
        knownPolicyRevision: 0,
        confirmedPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000,
          buckets: [
            { bucketId: "gemini-5h", remainingPpm: 950_000, resetAtMs: reset5h },
            { bucketId: "3p-weekly", remainingPpm: 1_000_000, resetAtMs: 0 },
          ],
        },
        leaseAction: { op: "none" },
        eventsBatch: [],
      },
    });
    assert.equal(p1.status, 200);
    const p1Json = (await p1.json()) as { policyRevision: number };
    const rev1 = p1Json.policyRevision;

    // Out-of-band D1 policy_revision bump (e.g. scheduled cron pricing refresh) WITHOUT /internal/policy-updated
    d1.sqlite
      .prepare(`UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`)
      .run(familyId);

    // Advance 65s so DO 60s policy freshness check triggers automatically
    h.advanceMs(65_000);
    const p2 = await dev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: memberA,
        knownPolicyRevision: rev1,
        confirmedPolicyRevision: rev1,
        quotaSample: null,
        leaseAction: { op: "none" },
        eventsBatch: [],
      },
    });
    assert.equal(p2.status, 200);
    const p2Json = (await p2.json()) as { policyRevision: number };
    assert.equal(p2Json.policyRevision, rev1 + 1, "DO must pick up out-of-band D1 policy_revision after 60s");

    // Device confirms new revision -> policySyncReceipt reaches 1/1
    h.advanceMs(5_000);
    const p3 = await dev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: memberA,
        knownPolicyRevision: rev1 + 1,
        confirmedPolicyRevision: rev1 + 1,
        quotaSample: null,
        leaseAction: { op: "none" },
        eventsBatch: [],
      },
    });
    assert.equal(p3.status, 200);

    // Verify summary liveLedger & policySyncReceipt & roster usageWindows include untouched 100%-full 3p-weekly!
    const sumResp = await dashFetch("GET", "/api/v1/dashboard/summary", { headers: adminHdr });
    assert.equal(sumResp.status, 200);
    const sumJson = (await sumResp.json()) as {
      policySyncReceipt: { syncedDevices: number; totalActiveDevices: number; policyRevision: number };
      liveState: {
        liveLedger: Array<{ bucketId: string; windowResetAtMs: number; officialRemPpm: number | null; untouched?: boolean }>;
      };
    };
    assert.equal(sumJson.policySyncReceipt.policyRevision, rev1 + 1);
    assert.equal(sumJson.policySyncReceipt.syncedDevices, 1);
    assert.equal(sumJson.policySyncReceipt.totalActiveDevices, 1);
    const untouchedRow = sumJson.liveState.liveLedger.find((r) => r.bucketId === "3p-weekly");
    assert.ok(untouchedRow, "liveLedger must include untouched 100%-full 3p-weekly row");
    assert.equal(untouchedRow.officialRemPpm, 1_000_000);
    assert.equal(untouchedRow.untouched, true);

    const rosterResp = await dev.signedFetch({
      method: "GET",
      path: `/api/v1/agent/roster?accountBlindId=${memberA}&windows=1`,
    });
    assert.equal(rosterResp.status, 200);
    const rosterJson = (await rosterResp.json()) as {
      members: Array<{ accountBlindId: string; usageWindows?: Array<{ bucketId: string; windowResetAtMs: number }> }>;
    };
    const memberWindows = rosterJson.members.find((m) => m.accountBlindId === memberA)?.usageWindows ?? [];
    assert.equal(
      memberWindows.some((w) => w.bucketId === "3p-weekly" && w.windowResetAtMs === 0),
      true,
      "Agent roster windows=1 must include untouched 100%-full 3p-weekly window",
    );
  });
});
