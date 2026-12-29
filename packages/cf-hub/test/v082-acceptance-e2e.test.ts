/**
 * v0.8.2 Section 6 (#1–#6) Cross-Package End-to-End Acceptance Suite.
 *
 * Portable across Windows, Linux, and macOS (zero platform-specific binaries,
 * zero external network calls, isolated temp directories & in-memory SQLite).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  classifyBucketLimitStatus,
  computeAccountBlindId,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  encodeStepDirectUsageMetadataBlob,
  formatSafePersonalUsedPct,
  generateFamilyPasskey,
  LocalStateDatabase,
  priceTokenUsage,
  safeRemoveRecursiveSync,
  scanBrainDirectoryIncremental,
  type AntigravityUsageRoot,
} from "../../core/src/index.ts";
import {
  EMPTY_BODY_SHA256_HEX,
  buildCanonicalSignatureString,
} from "../src/auth-ed25519.ts";
import { queryDashboardSummary } from "../src/d1-storage.ts";
import { FamilyHubDO } from "../src/family-hub-do.ts";
import worker from "../src/index.ts";
import {
  bytesToBase64Url,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
  type Env,
} from "../src/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, "..", "migrations");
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
];

function createD1Sqlite() {
  const sqlite = new DatabaseSync(":memory:");
  for (const fn of ALL_MIGRATIONS) {
    sqlite.exec(fs.readFileSync(path.resolve(MIGRATIONS_DIR, fn), "utf8"));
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
  return {
    sqlite,
    prepare(query: string) {
      return makeStmt(query, []);
    },
    async batch(stmts: Array<ReturnType<typeof makeStmt>>) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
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
  } as unknown as D1Database & { sqlite: DatabaseSync };
}

function createDoNamespace() {
  const entries = new Map<string, { instance: FamilyHubDO; sqlite: DatabaseSync }>();
  let boundEnv: Env | null = null;
  const ns = {
    bindEnv(env: Env) {
      boundEnv = env;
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
          storage: {
            sql: {
              exec<T = Record<string, unknown>>(query: string, ...params: unknown[]) {
                const norm = params.map((v) =>
                  v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v,
                );
                const upper = query.trim().toUpperCase();
                const stmt = sqlite.prepare(query);
                if (
                  upper.startsWith("SELECT") ||
                  upper.startsWith("WITH") ||
                  upper.startsWith("PRAGMA")
                ) {
                  const rows = (
                    norm.length > 0 ? stmt.all(...(norm as never[])) : stmt.all()
                  ) as T[];
                  return { toArray: () => rows.map((r) => ({ ...r })) };
                }
                if (norm.length > 0) stmt.run(...(norm as never[]));
                else stmt.run();
                return { toArray: () => [] as T[] };
              },
            },
            transactionSync<T>(fn: () => T): T {
              sqlite.exec("SAVEPOINT do_e2e_tx");
              try {
                const r = fn();
                sqlite.exec("RELEASE SAVEPOINT do_e2e_tx");
                return r;
              } catch (err) {
                try {
                  sqlite.exec("ROLLBACK TO SAVEPOINT do_e2e_tx");
                  sqlite.exec("RELEASE SAVEPOINT do_e2e_tx");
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
          entry!.instance.fetch(
            input instanceof Request ? input : new Request(input, init),
          ),
      } as unknown as DurableObjectStub;
    },
  };
  return ns as unknown as DurableObjectNamespace & { bindEnv(env: Env): void };
}

async function createE2eHub(startNowMs = 1_798_200_000_000) {
  let nowMs = startNowMs;
  const d1 = createD1Sqlite();
  const doNs = createDoNamespace();
  const adminToken = "e2e-v082-admin-token-32bytes-secret!";
  const env: Env = {
    DB: d1,
    FAMILY_HUB: doNs,
    DASHBOARD_HOST: "dash.e2e.test",
    AGENT_API_HOST: "api.e2e.test",
    SERVER_ACCESS_PEPPER: "e2e-v082-pepper-32bytes-secret-key!",
    DASHBOARD_ADMIN_TOKEN: adminToken,
    __TEST_NOW_MS: () => nowMs,
  };
  doNs.bindEnv(env);
  const adminHdr = { "X-Agy-Admin-Token": adminToken };

  const dashFetch = (
    method: string,
    reqPath: string,
    init?: { headers?: Record<string, string>; body?: unknown },
  ) => {
    const isMut = method !== "GET" && method !== "HEAD";
    return worker.fetch(
      new Request(`https://dash.e2e.test${reqPath}`, {
        method,
        headers: {
          Host: "dash.e2e.test",
          ...(isMut
            ? {
                "X-Requested-With": "agy-fc-dashboard",
                "Content-Type": "application/json",
                Origin: "https://dash.e2e.test",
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
      new Request("https://api.e2e.test/api/v1/agent/enroll", {
        method: "POST",
        headers: { Host: "api.e2e.test", "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: params.deviceId,
          publicKeySpkiB64: spki,
        }),
      }),
      env,
    );
    assert.equal(enrollResp.status, 200);

    let seq = 0;
    const signedFetch = async (req: {
      method: string;
      path: string;
      body?: unknown;
    }) => {
      seq += 1;
      const bodyStr = req.body !== undefined ? JSON.stringify(req.body) : "";
      const bodyBytes = utf8Bytes(bodyStr);
      const bodySha =
        bodyBytes.byteLength > 0
          ? await sha256Hex(bodyBytes)
          : EMPTY_BODY_SHA256_HEX;
      const ts = String(nowMs);
      const nonce = `e2e-${params.deviceId.slice(0, 8)}-${seq}-${nowMs}`;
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
        new Request(`https://api.e2e.test${req.path}`, {
          method: req.method,
          headers: {
            Host: "api.e2e.test",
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
    adminHdr,
    dashFetch,
    enrollDevice,
    getNowMs: () => nowMs,
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
  };
}

function writeConvDb(
  dbPath: string,
  steps: ReadonlyArray<{ idx: number; createdAtMs: number; metadata: Uint8Array }>,
): void {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath, { open: true });
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS steps (
        idx INTEGER PRIMARY KEY,
        step_type INTEGER NOT NULL,
        status INTEGER,
        created_at_ms INTEGER,
        metadata BLOB
      );
      CREATE TABLE IF NOT EXISTS gen_metadata (
        idx INTEGER PRIMARY KEY,
        data BLOB
      );
    `);
    const ins = db.prepare(
      "INSERT OR REPLACE INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (?, 15, 3, ?, ?)",
    );
    for (const s of steps) ins.run(s.idx, s.createdAtMs, s.metadata);
  } finally {
    db.close();
  }
}

function makeStepBlob(input: {
  modelEnum: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  timestampMs: number;
  nonce?: string;
}): Uint8Array {
  const base = encodeStepDirectUsageMetadataBlob({
    modelEnum: input.modelEnum,
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    cacheReadTokens: input.cacheReadTokens ?? 0,
    thinkingTokens: 0,
    timestampMs: input.timestampMs,
  });
  if (!input.nonce) return base;
  const nonceBytes = Buffer.from(input.nonce, "utf8");
  const extra = Buffer.allocUnsafe(3 + nonceBytes.length);
  extra[0] = 0xca;
  extra[1] = 0x01;
  extra[2] = nonceBytes.length;
  nonceBytes.copy(extra, 3);
  const out = new Uint8Array(base.byteLength + extra.byteLength);
  out.set(base, 0);
  out.set(extra, base.byteLength);
  return out;
}

describe("v0.8.2 Section 6 (#1–#6) Cross-Package E2E Acceptance Suite", () => {
  it("#1 Boost Receipt: confirms 25%/35%/40%(tail) -> 50% on both devices, blocks duplicates, surfaces weekly_exhausted, and rejects >16m stale sample without consuming chance", async () => {
    const h = await createE2eHub();
    const familyId = "00000000-0000-4000-8000-000000009001";
    const alice = "a".repeat(64);
    const bob = "b".repeat(64);
    const charlie = "c".repeat(64);

    assert.equal(
      (
        await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
          headers: h.adminHdr,
          body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
        })
      ).status,
      201,
    );
    for (const m of [bob, charlie]) {
      assert.equal(
        (
          await h.dashFetch("POST", "/api/v1/dashboard/members", {
            headers: h.adminHdr,
            body: { accountBlindId: m, role: "member", accessPolicy: "authorized" },
          })
        ).status,
        200,
      );
    }

    const devA1 = await h.enrollDevice({
      deviceId: "11111111-1111-4111-8111-000000009101",
      boundAccountBlindId: alice,
    });
    const devA2 = await h.enrollDevice({
      deviceId: "11111111-1111-4111-8111-000000009102",
      boundAccountBlindId: alice,
    });
    const devB = await h.enrollDevice({
      deviceId: "22222222-2222-4222-8222-000000009103",
      boundAccountBlindId: bob,
    });
    const devC = await h.enrollDevice({
      deviceId: "33333333-3333-4333-8333-000000009104",
      boundAccountBlindId: charlie,
    });

    const reset5hNormal = h.getNowMs() + 4 * 3_600_000; // Outside 60m tail window
    const reset5hTail = h.getNowMs() + 30 * 60_000; // Inside 60m tail window!
    const resetWeek = h.getNowMs() + 6 * 86_400_000;

    // (a) 25% base ceiling (official pool 55% < 60% freeze floor -> elastic frozen to 25%)
    const p25 = await devA1.signedFetch({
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
            { bucketId: "3p-5h", remainingPpm: 550_000, resetAtMs: reset5hNormal },
            { bucketId: "3p-weekly", remainingPpm: 800_000, resetAtMs: resetWeek },
          ],
        },
        eventsBatch: [],
      },
    });
    assert.equal(p25.status, 200);

    const b25 = await devA1.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: crypto.randomUUID(),
        familyId,
        accountBlindId: alice,
        bucketId: "3p-5h",
        requestedExtraPpm: 500_000,
        selfBoost: true,
        windowResetAtMs: reset5hNormal,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(b25.status, 200);
    const b25Json = (await b25.json()) as {
      selfBoosted: boolean;
      previousCeilingPpm: number;
      effectiveCeilingPpm: number;
      approvedExtraPpm: number;
      usableNow: boolean;
      blockingReason: string;
    };
    assert.equal(b25Json.selfBoosted, true);
    assert.equal(b25Json.previousCeilingPpm, 250_000);
    assert.equal(b25Json.effectiveCeilingPpm, 500_000);
    assert.equal(b25Json.approvedExtraPpm, 250_000);
    assert.equal(b25Json.usableNow, true);
    assert.equal(b25Json.blockingReason, "none");

    // Both requesting device (devA1) AND second device (devA2) read back 50% ceiling
    for (const dev of [devA1, devA2]) {
      const rb = await dev.signedFetch({
        method: "POST",
        path: "/api/v1/sync/pulse",
        body: {
          schemaVersion: 2,
          familyId,
          activeAccountBlindId: alice,
          knownPolicyRevision: 1,
          eventsBatch: [],
        },
      });
      assert.equal(rb.status, 200);
      const rbJson = (await rb.json()) as {
        myBucketBudgets: Array<{ bucketId: string; effectiveCeilingPpm?: number }>;
      };
      assert.equal(
        rbJson.myBucketBudgets.find((b) => b.bucketId === "3p-5h")?.effectiveCeilingPpm,
        500_000,
      );
    }

    // One-shot chance already consumed -> second boost on 2nd device rejected (409)
    const dupBoost = await devA2.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: crypto.randomUUID(),
        familyId,
        accountBlindId: alice,
        bucketId: "3p-5h",
        requestedExtraPpm: 500_000,
        selfBoost: true,
        windowResetAtMs: reset5hNormal,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(dupBoost.status, 409);

    // (b) 35% elastic ceiling (official pool 75% >= 60%, outside tail)
    await devB.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            { bucketId: "3p-5h", remainingPpm: 750_000, resetAtMs: reset5hNormal },
            { bucketId: "3p-weekly", remainingPpm: 800_000, resetAtMs: resetWeek },
          ],
        },
        eventsBatch: [],
      },
    });
    const b35 = await devB.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: crypto.randomUUID(),
        familyId,
        accountBlindId: bob,
        bucketId: "3p-5h",
        requestedExtraPpm: 500_000,
        selfBoost: true,
        windowResetAtMs: reset5hNormal,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(b35.status, 200);
    const b35Json = (await b35.json()) as {
      previousCeilingPpm: number;
      effectiveCeilingPpm: number;
      usableNow: boolean;
    };
    assert.equal(b35Json.previousCeilingPpm, 350_000);
    assert.equal(b35Json.effectiveCeilingPpm, 500_000);
    assert.equal(b35Json.usableNow, true);

    // (c) 40% tail-window ceiling (gemini-5h inside 60m tail window with pool 65% > 50% tail floor)
    await devC.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: charlie,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            { bucketId: "gemini-5h", remainingPpm: 650_000, resetAtMs: reset5hTail },
            { bucketId: "gemini-weekly", remainingPpm: 800_000, resetAtMs: resetWeek },
          ],
        },
        eventsBatch: [],
      },
    });
    const b40 = await devC.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: crypto.randomUUID(),
        familyId,
        accountBlindId: charlie,
        bucketId: "gemini-5h",
        requestedExtraPpm: 500_000,
        selfBoost: true,
        windowResetAtMs: reset5hTail,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(b40.status, 200);
    const b40Json = (await b40.json()) as {
      previousCeilingPpm: number;
      effectiveCeilingPpm: number;
      approvedExtraPpm: number;
      usableNow: boolean;
    };
    assert.equal(b40Json.previousCeilingPpm, 400_000);
    assert.equal(b40Json.effectiveCeilingPpm, 500_000);
    assert.equal(b40Json.approvedExtraPpm, 100_000);
    assert.equal(b40Json.usableNow, true);

    // (d) Paired weekly exhausted -> self-boost returns usableNow:false + blockingReason:'weekly_exhausted'
    h.advanceMs(60_000);
    await devA1.signedFetch({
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
            { bucketId: "gemini-5h", remainingPpm: 650_000, resetAtMs: reset5hTail },
            { bucketId: "gemini-weekly", remainingPpm: 500_000, resetAtMs: resetWeek },
          ],
        },
        eventsBatch: [
          {
            eventId: "1".repeat(64),
            accountBlindId: alice,
            bucketId: "gemini-weekly",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: resetWeek,
            totalTokens: 500_000,
            costMicroUsd: 360_000_000, // 30% of $1,200 default gemini-weekly (>25% frozen cap when pool is 50%)
            pricingStatus: "priced",
            payloadHash: "2".repeat(64),
          },
        ],
      },
    });
    const bWk = await devA1.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: crypto.randomUUID(),
        familyId,
        accountBlindId: alice,
        bucketId: "gemini-5h",
        requestedExtraPpm: 500_000,
        selfBoost: true,
        windowResetAtMs: reset5hTail,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(bWk.status, 200);
    const bWkJson = (await bWk.json()) as {
      effectiveCeilingPpm: number;
      usableNow: boolean;
      blockingReason: string;
      pairedWeeklyBucketId: string;
    };
    assert.equal(bWkJson.effectiveCeilingPpm, 500_000);
    assert.equal(bWkJson.usableNow, false);
    assert.equal(bWkJson.blockingReason, "weekly_exhausted");
    assert.equal(bWkJson.pairedWeeklyBucketId, "gemini-weekly");

    // (e) Stale sample (>16m) -> 409 sample_stale with boostConsumed:false; after fresh sample -> succeeds!
    h.advanceMs(16 * 60_000);
    const bStale = await devB.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: crypto.randomUUID(),
        familyId,
        accountBlindId: bob,
        bucketId: "gemini-5h",
        requestedExtraPpm: 500_000,
        selfBoost: true,
        windowResetAtMs: reset5hTail,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(bStale.status, 409);
    const bStaleJson = (await bStale.json()) as {
      error: string;
      boostConsumed: boolean;
      sampleAgeMs: number;
    };
    assert.equal(bStaleJson.error, "sample_stale");
    assert.equal(bStaleJson.boostConsumed, false);
    assert.ok(bStaleJson.sampleAgeMs >= 16 * 60_000);

    // Refresh sample -> same window boost now succeeds because chance was NOT consumed!
    await devB.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            { bucketId: "gemini-5h", remainingPpm: 650_000, resetAtMs: reset5hTail },
            { bucketId: "gemini-weekly", remainingPpm: 750_000, resetAtMs: resetWeek },
          ],
        },
        eventsBatch: [],
      },
    });
    const bAfterRefresh = await devB.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: crypto.randomUUID(),
        familyId,
        accountBlindId: bob,
        bucketId: "gemini-5h",
        requestedExtraPpm: 500_000,
        selfBoost: true,
        windowResetAtMs: reset5hTail,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(bAfterRefresh.status, 200);
    const bAfterJson = (await bAfterRefresh.json()) as {
      effectiveCeilingPpm: number;
      usableNow: boolean;
    };
    assert.equal(bAfterJson.effectiveCeilingPpm, 500_000);
    assert.equal(bAfterJson.usableNow, true);
  });

  it("#2 Backfill False-Lock Prevention (Q37 + Q37补测): rejects concurrent baseline halving, defers provisional lock on missing peer backfill, keeps hard locks intact, and reconciles cleanly", async () => {
    const h = await createE2eHub();
    const familyId = "00000000-0000-4000-8000-000000009002";
    const alice = "a".repeat(64);
    const bob = "b".repeat(64);
    const restrictedMember = "d".repeat(64);

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: h.adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: h.adminHdr,
      body: { accountBlindId: restrictedMember, role: "member", accessPolicy: "restricted" },
    });

    const devA = await h.enrollDevice({
      deviceId: "11111111-1111-4111-8111-000000009201",
      boundAccountBlindId: alice,
    });
    const devB = await h.enrollDevice({
      deviceId: "22222222-2222-4222-8222-000000009202",
      boundAccountBlindId: bob,
    });
    const devR = await h.enrollDevice({
      deviceId: "33333333-3333-4333-8333-000000009203",
      boundAccountBlindId: restrictedMember,
    });
    const weekReset = h.getNowMs() + 6 * 86_400_000;

    // Establish initial 100% full-family verified coverage watermark on gemini-weekly & 3p-weekly
    for (const [dev, acct] of [
      [devA, alice],
      [devB, bob],
    ] as const) {
      const r = await dev.signedFetch({
        method: "POST",
        path: "/api/v1/sync/pulse",
        body: {
          schemaVersion: 2,
          familyId,
          activeAccountBlindId: acct,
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
      assert.equal(r.status, 200);
    }

    // Four concurrent rounds: each member spends $4 during 1% drop ($8 total / 1% = $800 pool)
    // while both naively send local $4/1% calibrationSamples -> MUST stay $800, NEVER $400!
    for (let round = 1; round <= 4; round++) {
      h.advanceMs(120_000);
      const rem = 1_000_000 - round * 10_000;
      for (const [tag, dev, acct] of [
        ["a", devA, alice],
        ["b", devB, bob],
      ] as const) {
        const res = await dev.signedFetch({
          method: "POST",
          path: "/api/v1/sync/pulse",
          body: {
            schemaVersion: 2,
            familyId,
            activeAccountBlindId: acct,
            knownPolicyRevision: 1,
            syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
            quotaSample: {
              sampledAtMinuteMs: h.getNowMs(),
              buckets: [{ bucketId: "gemini-weekly", remainingPpm: rem, resetAtMs: weekReset }],
            },
            calibrationSamples: [
              { bucketId: "gemini-weekly", windowResetAtMs: weekReset, deltaRemainingPpm: 10_000, deltaCostMicroUsd: 4_000_000, sampledAtMinuteMs: h.getNowMs() },
              { bucketId: "gemini-weekly", windowResetAtMs: weekReset, deltaRemainingPpm: 10_000, deltaCostMicroUsd: 4_000_000, sampledAtMinuteMs: h.getNowMs() - 1_000 },
            ],
            eventsBatch: [
              {
                eventId: `${tag}${round}`.padEnd(64, "0"),
                accountBlindId: acct,
                bucketId: "gemini-weekly",
                occurredMinuteMs: h.getNowMs(),
                windowResetAtMs: weekReset,
                totalTokens: 100_000,
                costMicroUsd: 4_000_000,
                pricingStatus: "priced",
                payloadHash: `${tag}${round}`.padEnd(64, "1"),
              },
            ],
          },
        });
        assert.equal(res.status, 200);
      }
    }

    const cal = (await queryDashboardSummary(h.env.DB, familyId, h.getNowMs())).calibrations.find(
      (c) => c.bucketId === "gemini-weekly",
    );
    assert.equal(cal?.medianFullPoolMicroUsd, 800_000_000);
    assert.equal(cal?.calibrationMode, "full_coverage_verified");

    // Pre-confirm Bob's exhaustion on INDEPENDENT bucket `3p-weekly` while both devices ARE verified
    h.advanceMs(30_000);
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
          buckets: [{ bucketId: "3p-weekly", remainingPpm: 500_000, resetAtMs: weekReset }],
        },
        eventsBatch: [],
      },
    });
    const p3pLocked = await devB.signedFetch({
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
          buckets: [{ bucketId: "3p-weekly", remainingPpm: 500_000, resetAtMs: weekReset }],
        },
        eventsBatch: [
          {
            eventId: "e".repeat(64),
            accountBlindId: bob,
            bucketId: "3p-weekly",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: weekReset,
            totalTokens: 500_000,
            costMicroUsd: 260_000_000, // Exceeds 25% verified share
            pricingStatus: "priced",
            payloadHash: "f".repeat(64),
          },
        ],
      },
    });
    const p3pJson = (await p3pLocked.json()) as { lockedBuckets?: string[] };
    assert.ok((p3pJson.lockedBuckets ?? []).includes("3p-weekly"), "Already-confirmed verified exhaustion must lock");

    // Now Alice goes offline (missing $80 backfill); 3 min later Bob crosses 28% on gemini-weekly
    h.advanceMs(3 * 60_000);
    const pBobLag = await devB.signedFetch({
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
            costMicroUsd: 208_000_000, // $16 + $208 = $224 = 28% (>25% frozen cap)
            pricingStatus: "priced",
            payloadHash: "d".repeat(64),
          },
        ],
      },
    });
    const pBobLagJson = (await pBobLag.json()) as {
      myBucketBudgets: Array<{
        bucketId: string;
        myUsedPpm: number;
        verificationState?: string;
        provisionalUsage?: boolean;
        deferredPersonalLock?: boolean;
      }>;
      lockedBuckets?: string[];
    };
    const gemLag = pBobLagJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")!;
    assert.equal(gemLag.myUsedPpm, 280_000);
    assert.equal(gemLag.verificationState, "pending_peer_sync");
    assert.equal(gemLag.provisionalUsage, true);
    assert.equal(gemLag.deferredPersonalLock, true);
    assert.ok(!(pBobLagJson.lockedBuckets ?? []).includes("gemini-weekly"));
    // Already-confirmed 3p-weekly lock remains strictly enforced!
    assert.ok((pBobLagJson.lockedBuckets ?? []).includes("3p-weekly"));

    // Hard lock 1: Manual restricted member is NEVER deferred
    const pRestricted = await devR.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: restrictedMember,
        knownPolicyRevision: 1,
        eventsBatch: [],
      },
    });
    const pRestrJson = (await pRestricted.json()) as { accessPolicy: string; lockedBuckets?: string[] };
    assert.equal(pRestrJson.accessPolicy, "restricted");
    assert.ok((pRestrJson.lockedBuckets ?? []).includes("gemini-weekly"));

    // Hard lock 2: Official pool remaining === 0% is NEVER deferred even while peer sync lags
    h.advanceMs(30_000);
    const pPoolZero = await devB.signedFetch({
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
    const pPoolZeroJson = (await pPoolZero.json()) as {
      myBucketBudgets: Array<{ bucketId: string; deferredPersonalLock?: boolean }>;
      lockedBuckets?: string[];
    };
    assert.equal(
      pPoolZeroJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")?.deferredPersonalLock,
      false,
    );
    assert.ok((pPoolZeroJson.lockedBuckets ?? []).includes("gemini-weekly"));

    // Alice returns online and backfills her $80 with official pool at 60% ($320 total / 40% = $800 pool) -> Bob stays 28% and provisional state clears cleanly!
    h.advanceMs(30_000);
    const pBackfill = await devA.signedFetch({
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
          buckets: [{ bucketId: "gemini-weekly", remainingPpm: 600_000, resetAtMs: weekReset }],
        },
        eventsBatch: [
          {
            eventId: "9".repeat(64),
            accountBlindId: alice,
            bucketId: "gemini-weekly",
            occurredMinuteMs: h.getNowMs() - 120_000,
            windowResetAtMs: weekReset,
            totalTokens: 200_000,
            costMicroUsd: 80_000_000,
            pricingStatus: "priced",
            payloadHash: "8".repeat(64),
          },
        ],
      },
    });
    assert.equal(pBackfill.status, 200);

    const pBobAfter = await devB.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 1,
        syncCoverage: { scanCompleted: true, usageThroughAtMs: h.getNowMs(), batchComplete: true },
        eventsBatch: [],
      },
    });
    const pBobAfterJson = (await pBobAfter.json()) as {
      myBucketBudgets: Array<{
        bucketId: string;
        myUsedPpm: number;
        verificationState?: string;
        provisionalUsage?: boolean;
        deferredPersonalLock?: boolean;
      }>;
    };
    const gemFinal = pBobAfterJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")!;
    assert.equal(gemFinal.myUsedPpm, 280_000);
    assert.equal(gemFinal.verificationState, "verified");
    assert.equal(gemFinal.provisionalUsage, false);
    assert.equal(gemFinal.deferredPersonalLock, false);
  });

  it("#3 4 -> 6 Seat Allocation & Removal: exact integer ppm <= 1,000,000, fixed & 0% preserved, next_window timing, synced X/Y devices, and preview/save/readback parity", async () => {
    const h = await createE2eHub();
    const familyId = "00000000-0000-4000-8000-000000009003";
    const ids = ["1", "2", "3", "4", "5", "6"].map((c) => c.repeat(64));

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: ids[0]!, privacyMode: "e2ee_strict" },
    });
    for (const id of ids.slice(1, 4)) {
      await h.dashFetch("POST", "/api/v1/dashboard/members", {
        headers: h.adminHdr,
        body: { accountBlindId: id, role: "member", accessPolicy: "authorized" },
      });
    }

    const dev0a = await h.enrollDevice({
      deviceId: "11111111-1111-4111-8111-000000009301",
      boundAccountBlindId: ids[0]!,
    });
    const dev0b = await h.enrollDevice({
      deviceId: "11111111-1111-4111-8111-000000009302",
      boundAccountBlindId: ids[0]!,
    });
    const weekReset = h.getNowMs() + 6 * 86_400_000;

    // 4 seats -> 250,000 ppm default
    const p4 = await dev0a.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: ids[0]!,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "gemini-weekly", remainingPpm: 700_000, resetAtMs: weekReset }],
        },
        eventsBatch: [],
      },
    });
    assert.equal(
      ((await p4.json()) as { myBucketBudgets: Array<{ bucketId: string; allocatedPpm: number }> })
        .myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")?.allocatedPpm,
      250_000,
    );

    // Expand 4 -> 6 seats
    for (const id of ids.slice(4)) {
      await h.dashFetch("POST", "/api/v1/dashboard/members", {
        headers: h.adminHdr,
        body: { accountBlindId: id, role: "member", accessPolicy: "authorized" },
      });
    }

    // Preview 6 equal auto seats -> exact 4x166,667 + 2x166,666 = 1,000,000 ppm
    const prev6Eq = await h.dashFetch("POST", "/api/v1/dashboard/policies/preview", {
      headers: h.adminHdr,
      body: {
        policies: ids.map((id) => ({
          accountBlindId: id,
          bucketId: "gemini-weekly",
          allocatedPpm: 1,
          allocationMode: "auto",
          burstMaxPpm: 350_000,
        })),
      },
    });
    assert.equal(prev6Eq.status, 200);
    const prev6EqJson = (await prev6Eq.json()) as {
      bucketTotalsPpm: Record<string, number>;
      items: Array<{ accountBlindId: string; proposedAllocatedPpm: number }>;
    };
    assert.equal(prev6EqJson.bucketTotalsPpm["gemini-weekly"], 1_000_000);
    assert.deepEqual(
      prev6EqJson.items.map((x) => x.proposedAllocatedPpm),
      [166_667, 166_667, 166_667, 166_667, 166_666, 166_666],
    );

    // Mixed 6 seats: seat 0 fixed 300k, seat 1 excluded 0%, seats 2..5 auto (175k each)
    const mix6Body = [
      { accountBlindId: ids[0]!, bucketId: "gemini-weekly", allocatedPpm: 300_000, allocationMode: "fixed", burstMaxPpm: 350_000 },
      { accountBlindId: ids[1]!, bucketId: "gemini-weekly", allocatedPpm: 0, allocationMode: "excluded", burstMaxPpm: 0 },
      ...ids.slice(2).map((id) => ({
        accountBlindId: id,
        bucketId: "gemini-weekly",
        allocatedPpm: 1,
        allocationMode: "auto",
        burstMaxPpm: 350_000,
      })),
    ];
    const prevMix6 = await h.dashFetch("POST", "/api/v1/dashboard/policies/preview", {
      headers: h.adminHdr,
      body: { policies: mix6Body },
    });
    const prevMix6Json = (await prevMix6.json()) as {
      bucketTotalsPpm: Record<string, number>;
      items: Array<{ accountBlindId: string; proposedAllocatedPpm: number; allocationMode: string }>;
    };
    assert.equal(prevMix6Json.bucketTotalsPpm["gemini-weekly"], 1_000_000);
    assert.deepEqual(
      prevMix6Json.items.map((x) => x.proposedAllocatedPpm),
      [300_000, 0, 175_000, 175_000, 175_000, 175_000],
    );

    const saveMix6 = await h.dashFetch("POST", "/api/v1/dashboard/policies", {
      headers: h.adminHdr,
      body: { effectiveMode: "immediate", policies: mix6Body },
    });
    assert.equal(saveMix6.status, 200);
    const saveMix6Json = (await saveMix6.json()) as {
      policyRevision: number;
      syncReceipt: { syncedDevices: number; totalActiveDevices: number };
    };
    assert.equal(saveMix6Json.syncReceipt.totalActiveDevices, 2);

    // Sync receipt: 1st device confirms -> 1/2; 2nd device confirms -> 2/2!
    const pDev1 = await dev0a.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: ids[0]!,
        knownPolicyRevision: saveMix6Json.policyRevision,
        confirmedPolicyRevision: saveMix6Json.policyRevision,
        eventsBatch: [],
      },
    });
    assert.equal(
      ((await pDev1.json()) as { myBucketBudgets: Array<{ bucketId: string; allocatedPpm: number }> })
        .myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")?.allocatedPpm,
      300_000,
    );
    let sum = await queryDashboardSummary(h.env.DB, familyId, h.getNowMs());
    assert.equal(sum.policySyncReceipt?.syncedDevices, 1);
    assert.equal(sum.policySyncReceipt?.totalActiveDevices, 2);

    await dev0b.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: ids[0]!,
        knownPolicyRevision: saveMix6Json.policyRevision,
        confirmedPolicyRevision: saveMix6Json.policyRevision,
        eventsBatch: [],
      },
    });
    sum = await queryDashboardSummary(h.env.DB, familyId, h.getNowMs());
    assert.equal(sum.policySyncReceipt?.syncedDevices, 2);
    assert.equal(sum.policySyncReceipt?.totalActiveDevices, 2);

    // Remove 1 seat (ids[5]) -> remaining 5 seats (fixed 300k + excluded 0 + 3 auto = 233334 + 233333 + 233333 = 1,000,000)
    const del5 = await h.dashFetch("DELETE", `/api/v1/dashboard/members/${ids[5]!}`, {
      headers: h.adminHdr,
    });
    assert.equal(del5.status, 200);
    const mix5Body = mix6Body.slice(0, 5);
    const prev5 = await h.dashFetch("POST", "/api/v1/dashboard/policies/preview", {
      headers: h.adminHdr,
      body: { policies: mix5Body },
    });
    const prev5Json = (await prev5.json()) as {
      bucketTotalsPpm: Record<string, number>;
      items: Array<{ accountBlindId: string; proposedAllocatedPpm: number }>;
    };
    assert.equal(prev5Json.bucketTotalsPpm["gemini-weekly"], 1_000_000);
    assert.deepEqual(
      prev5Json.items.map((x) => x.proposedAllocatedPpm),
      [300_000, 0, 233_334, 233_333, 233_333],
    );

    // Stage a `next_window` reduction for seat 0 (300k -> 200k) -> does NOT cut current window, promotes on rollover!
    const stageNext = await h.dashFetch("POST", "/api/v1/dashboard/policies", {
      headers: h.adminHdr,
      body: {
        effectiveMode: "next_window",
        policies: [
          { accountBlindId: ids[0]!, bucketId: "gemini-weekly", allocatedPpm: 200_000, allocationMode: "fixed", burstMaxPpm: 350_000 },
          ...mix5Body.slice(1),
        ],
      },
    });
    assert.equal(stageNext.status, 200);

    const pBeforeRoll = await dev0a.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: ids[0]!,
        knownPolicyRevision: 1,
        eventsBatch: [],
      },
    });
    const bBeforeRoll = (
      (await pBeforeRoll.json()) as {
        myBucketBudgets: Array<{ bucketId: string; allocatedPpm: number; pendingAllocatedPpm?: number | null }>;
      }
    ).myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")!;
    assert.equal(bBeforeRoll.allocatedPpm, 300_000);
    assert.equal(bBeforeRoll.pendingAllocatedPpm, 200_000);

    // Roll over to next weekly window -> automatically promotes to 200,000!
    h.advanceMs(7 * 86_400_000);
    const nextWeekReset = weekReset + 7 * 86_400_000;
    const pAfterRoll = await dev0a.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: ids[0]!,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "gemini-weekly", remainingPpm: 1_000_000, resetAtMs: nextWeekReset }],
        },
        eventsBatch: [],
      },
    });
    assert.equal(pAfterRoll.status, 200);
    const bAfterRoll = (
      (await pAfterRoll.json()) as {
        myBucketBudgets: Array<{ bucketId: string; allocatedPpm: number; pendingAllocatedPpm?: number | null }>;
      }
    ).myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")!;
    assert.equal(bAfterRoll.allocatedPpm, 200_000);
    assert.equal(bAfterRoll.pendingAllocatedPpm ?? null, null);
  });

  it("#4 History Continuity (7/3/5/5 benchmarks across root order/rescan/switch), Historical Adjustment Idempotency & Gemini 3.1 Pro $0.188 Valuation", async () => {
    // (a) Gemini 3.1 Pro exact pricing + high-cache $0.188 valuation (Q39)
    const priced31 = priceTokenUsage({
      model: "Gemini 3.1 Pro",
      usage: {
        inputTokens: 14_000,
        outputTokens: 10_000,
        cacheReadTokens: 200_000,
      },
    });
    assert.equal(priced31.pricingStatus, "priced");
    assert.equal(priced31.pricingSource, "official_table");
    assert.equal(priced31.costMicroUsd, 188_000); // $0.028 + $0.120 + $0.040 = $0.188

    // (b) 7 / 3 / 5 / 5 benchmark suite invariant across swapped root order & rescan
    const familyId = "00000000-0000-4000-8000-000000009004";
    const deviceId = "11111111-1111-4111-8111-000000009401";
    const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 5_000);
    const familyBlindId = await computeAccountBlindId(keys.kBlind, "member@example.com");
    const devKey = await deriveDevicePseudonymKey(keys.kSess, deviceId);
    const t0 = Date.parse("2026-12-18T11:00:00Z");

    const makeRoot = (tmp: string, surface: "desktop" | "ide"): AntigravityUsageRoot => {
      const baseDir = path.join(tmp, surface);
      const brainDir = path.join(baseDir, "brain");
      const conversationsDir = path.join(baseDir, "conversations");
      fs.mkdirSync(brainDir, { recursive: true });
      fs.mkdirSync(conversationsDir, { recursive: true });
      return {
        source: surface,
        surface,
        rootId: surface === "desktop" ? "default" : surface,
        baseDir,
        brainDir,
        conversationsDir,
      };
    };

    try {
      // Case 1: Forked conversation (5 shared + 2 new = 7 steps) in both root orders + rescan + zero-birthtime
      for (const swapOrder of [false, true]) {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agy-e2e-c7-"));
        try {
          const r1 = makeRoot(tmp, "desktop");
          const r2 = makeRoot(tmp, "ide");
          const shared5 = Array.from({ length: 5 }, (_, i) => ({
            idx: i + 1,
            createdAtMs: t0 + i * 1_000,
            metadata: makeStepBlob({ modelEnum: 1026, inputTokens: 10_000 + i * 100, outputTokens: 500, timestampMs: t0 + i * 1_000, nonce: `fork-s-${i}` }),
          }));
          const extra2 = [6, 7].map((idx) => ({
            idx,
            createdAtMs: t0 + idx * 1_000,
            metadata: makeStepBlob({ modelEnum: 1026, inputTokens: 11_000 + idx * 100, outputTokens: 600, timestampMs: t0 + idx * 1_000, nonce: `fork-new-${idx}` }),
          }));
          writeConvDb(path.join(r1.conversationsDir, "conv-orig.db"), shared5);
          writeConvDb(path.join(r2.conversationsDir, "conv-fork.db"), [...shared5, ...extra2]);

          const stateDb = new LocalStateDatabase(path.join(tmp, "plugin-data"));
          const roots = swapOrder ? [r2, r1] : [r1, r2];
          try {
            stateDb.recordAccountTimelineTransition(familyBlindId, t0 - 60_000);
            const first = await scanBrainDirectoryIncremental({
              stateDb,
              brainRootDirs: roots.map((r) => r.brainDir),
              usageRoots: roots,
              fallbackAccountOrBypass: familyBlindId,
              devicePseudonymKey: devKey,
              kE2ee: keys.kE2ee,
              familyId,
              nowMs: t0 + 30_000,
              simulateZeroBirthtime: true,
            });
            assert.equal(first.newScannedStepsCount, 7, `Fork case must bill exactly 7 steps (swap=${swapOrder})`);
            assert.equal(stateDb.countPendingOutboundEvents(familyBlindId), 7);
            const rescan = await scanBrainDirectoryIncremental({
              stateDb,
              brainRootDirs: roots.map((r) => r.brainDir),
              usageRoots: roots,
              fallbackAccountOrBypass: familyBlindId,
              devicePseudonymKey: devKey,
              kE2ee: keys.kE2ee,
              familyId,
              nowMs: t0 + 60_000,
              simulateZeroBirthtime: true,
            });
            assert.equal(rescan.newScannedStepsCount, 0, "Rescan must emit 0 duplicate steps");
            assert.equal(stateDb.countPendingOutboundEvents(familyBlindId), 7);
          } finally {
            stateDb.close();
          }
        } finally {
          safeRemoveRecursiveSync(tmp);
        }
      }

      // Case 2: 3 genuinely repeated identical short turns inside one conversation -> 3 steps
      {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agy-e2e-c3-"));
        try {
          const r1 = makeRoot(tmp, "desktop");
          const ident = makeStepBlob({ modelEnum: 1018, inputTokens: 2_000, outputTokens: 150, timestampMs: t0 + 1_000, nonce: "same-turn" });
          writeConvDb(path.join(r1.conversationsDir, "conv-repeat.db"), [
            { idx: 1, createdAtMs: t0 + 1_000, metadata: ident },
            { idx: 2, createdAtMs: t0 + 1_000, metadata: ident },
            { idx: 3, createdAtMs: t0 + 1_000, metadata: ident },
          ]);
          const stateDb = new LocalStateDatabase(path.join(tmp, "plugin-data"));
          try {
            stateDb.recordAccountTimelineTransition(familyBlindId, t0 - 60_000);
            const res = await scanBrainDirectoryIncremental({
              stateDb,
              brainRootDirs: [r1.brainDir],
              usageRoots: [r1],
              fallbackAccountOrBypass: familyBlindId,
              devicePseudonymKey: devKey,
              kE2ee: keys.kE2ee,
              familyId,
              nowMs: t0 + 10_000,
            });
            assert.equal(res.newScannedStepsCount, 3, "3 genuine repeated turns must bill all 3 steps");
            assert.equal(stateDb.countPendingOutboundEvents(familyBlindId), 3);
          } finally {
            stateDb.close();
          }
        } finally {
          safeRemoveRecursiveSync(tmp);
        }
      }

      // Case 3: Cross-endpoint copy of same conversation ID -> billed ONCE (5 steps), both root orders
      for (const swapOrder of [false, true]) {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agy-e2e-c5copy-"));
        try {
          const r1 = makeRoot(tmp, "desktop");
          const r2 = makeRoot(tmp, "ide");
          const steps5 = Array.from({ length: 5 }, (_, i) => ({
            idx: i + 1,
            createdAtMs: t0 + i * 1_000,
            metadata: makeStepBlob({ modelEnum: 1026, inputTokens: 8_000 + i * 50, outputTokens: 400, timestampMs: t0 + i * 1_000, nonce: `copy-${i}` }),
          }));
          writeConvDb(path.join(r1.conversationsDir, "conv-shared-id.db"), steps5);
          writeConvDb(path.join(r2.conversationsDir, "conv-shared-id.db"), steps5);
          const stateDb = new LocalStateDatabase(path.join(tmp, "plugin-data"));
          const roots = swapOrder ? [r2, r1] : [r1, r2];
          try {
            stateDb.recordAccountTimelineTransition(familyBlindId, t0 - 60_000);
            const res = await scanBrainDirectoryIncremental({
              stateDb,
              brainRootDirs: roots.map((r) => r.brainDir),
              usageRoots: roots,
              fallbackAccountOrBypass: familyBlindId,
              devicePseudonymKey: devKey,
              kE2ee: keys.kE2ee,
              familyId,
              nowMs: t0 + 20_000,
              simulateZeroBirthtime: true,
            });
            assert.equal(res.newScannedStepsCount, 5, `Cross-endpoint copy must bill 5 steps (swap=${swapOrder})`);
            assert.equal(stateDb.countPendingOutboundEvents(familyBlindId), 5);
          } finally {
            stateDb.close();
          }
        } finally {
          safeRemoveRecursiveSync(tmp);
        }
      }

      // Case 4: Personal/family account switch -> 5 family steps, 0 personal steps leaked
      {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agy-e2e-c5switch-"));
        try {
          const r1 = makeRoot(tmp, "desktop");
          const fam5 = Array.from({ length: 5 }, (_, i) => ({
            idx: i + 1,
            createdAtMs: t0 + i * 1_000,
            metadata: makeStepBlob({ modelEnum: 1026, inputTokens: 7_000 + i * 100, outputTokens: 300, timestampMs: t0 + i * 1_000, nonce: `fam-${i}` }),
          }));
          writeConvDb(path.join(r1.conversationsDir, "conv-fam.db"), fam5);
          const stateDb = new LocalStateDatabase(path.join(tmp, "plugin-data"));
          try {
            stateDb.recordAccountTimelineTransition(familyBlindId, t0 - 60_000);
            const famScan = await scanBrainDirectoryIncremental({
              stateDb,
              brainRootDirs: [r1.brainDir],
              usageRoots: [r1],
              fallbackAccountOrBypass: familyBlindId,
              devicePseudonymKey: devKey,
              kE2ee: keys.kE2ee,
              familyId,
              nowMs: t0 + 10_000,
            });
            assert.equal(famScan.newScannedStepsCount, 5);
            assert.equal(stateDb.countPendingOutboundEvents(familyBlindId), 5);
            // Switch to personal bypass and write 4 personal steps
            stateDb.recordAccountTimelineTransition("PERSONAL_BYPASS", t0 + 15_000);
            const pers4 = Array.from({ length: 4 }, (_, i) => ({
              idx: i + 1,
              createdAtMs: t0 + 20_000 + i * 1_000,
              metadata: makeStepBlob({ modelEnum: 1026, inputTokens: 9_000 + i * 100, outputTokens: 350, timestampMs: t0 + 20_000 + i * 1_000, nonce: `pers-${i}` }),
            }));
            writeConvDb(path.join(r1.conversationsDir, "conv-personal.db"), pers4);
            const persScan = await scanBrainDirectoryIncremental({
              stateDb,
              brainRootDirs: [r1.brainDir],
              usageRoots: [r1],
              fallbackAccountOrBypass: "PERSONAL_BYPASS",
              devicePseudonymKey: devKey,
              kE2ee: keys.kE2ee,
              familyId,
              nowMs: t0 + 30_000,
            });
            assert.equal(persScan.newScannedStepsCount, 0, "0 personal steps may ever enter family outbound queue");
            assert.equal(stateDb.countPendingOutboundEvents(familyBlindId), 5);
          } finally {
            stateDb.close();
          }
        } finally {
          safeRemoveRecursiveSync(tmp);
        }
      }
    } finally {
      keys.zeroizeMasterKey();
    }

    // (c) Historical adjustment preview & idempotent double-apply (zero double deduction)
    const h = await createE2eHub();
    const adjFam = "00000000-0000-4000-8000-000000009005";
    const alice = "a".repeat(64);
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId: adjFam, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    const resetMs = h.getNowMs() + 5 * 3_600_000;
    const dayKey = new Date(h.getNowMs()).toISOString().slice(0, 10);
    const dupHash = "1".repeat(64);
    h.d1.sqlite
      .prepare(
        `INSERT INTO usage_events (family_id, device_id, event_id, account_blind_id, bucket_id, occurred_minute_ms, window_reset_at_ms, total_tokens, cost_micro_usd, pricing_status, payload_hash)
         VALUES (?, 'dev1', ?, ?, 'gemini-5h', ?, ?, 1000, 10000000, 'priced', ?),
                (?, 'dev2', ?, ?, 'gemini-5h', ?, ?, 1000, 10000000, 'priced', ?),
                (?, 'dev1', ?, ?, 'gemini-5h', ?, ?, 1000, 10000000, 'provisional_priced', ?)`,
      )
      .run(
        adjFam, "a".repeat(64), alice, h.getNowMs(), resetMs, dupHash,
        adjFam, "b".repeat(64), alice, h.getNowMs() + 1_000, resetMs, dupHash,
        adjFam, "c".repeat(64), alice, h.getNowMs() + 2_000, resetMs, "2".repeat(64),
      );
    h.d1.sqlite
      .prepare(
        `INSERT INTO usage_rollups_daily (family_id, day_key, account_blind_id, bucket_id, steps_count, total_tokens, cost_micro_usd, provisional_count, updated_at_ms)
         VALUES (?, ?, ?, 'gemini-5h', 3, 3000, 30000000, 1, ?)`,
      )
      .run(adjFam, dayKey, alice, h.getNowMs());

    const prev = await h.dashFetch("POST", "/api/v1/dashboard/adjustments/preview", {
      headers: h.adminHdr,
      body: { reasonKind: "fork_dedup_and_pricing" },
    });
    assert.equal(prev.status, 200);
    const prevJson = (await prev.json()) as {
      previewHash: string;
      totalBeforeCostMicroUsd: number;
      totalAfterCostMicroUsd: number;
      totalNetDeltaMicroUsd: number;
      affectedWindows: Array<{ forkDedupDeltaMicroUsd: number; pricingRevaluationDeltaMicroUsd: number }>;
    };
    assert.equal(prevJson.totalBeforeCostMicroUsd, 30_000_000);
    assert.equal(prevJson.totalAfterCostMicroUsd, 18_000_000);
    assert.equal(prevJson.totalNetDeltaMicroUsd, -12_000_000);
    assert.equal(prevJson.affectedWindows[0]?.forkDedupDeltaMicroUsd, -10_000_000);
    assert.equal(prevJson.affectedWindows[0]?.pricingRevaluationDeltaMicroUsd, -2_000_000);

    const batchId = crypto.randomUUID();
    const app1 = await h.dashFetch("POST", "/api/v1/dashboard/adjustments/apply", {
      headers: h.adminHdr,
      body: { adjustmentBatchId: batchId, previewHash: prevJson.previewHash, reasonKind: "fork_dedup_and_pricing" },
    });
    assert.equal(app1.status, 200);
    assert.equal(((await app1.json()) as { alreadyApplied: boolean }).alreadyApplied, false);

    // Double-apply with same adjustmentBatchId -> idempotent, zero double deduction!
    const app2 = await h.dashFetch("POST", "/api/v1/dashboard/adjustments/apply", {
      headers: h.adminHdr,
      body: { adjustmentBatchId: batchId, previewHash: prevJson.previewHash, reasonKind: "fork_dedup_and_pricing" },
    });
    assert.equal(app2.status, 200);
    assert.equal(((await app2.json()) as { alreadyApplied: boolean }).alreadyApplied, true);

    const finalRollup = await h.env.DB.prepare(
      `SELECT cost_micro_usd FROM usage_rollups_daily WHERE family_id = ? AND day_key = ? AND account_blind_id = ? AND bucket_id = 'gemini-5h'`,
    ).bind(adjFam, dayKey, alice).first<{ cost_micro_usd: number }>();
    assert.equal(finalRollup?.cost_micro_usd, 18_000_000, "30M - 12M = 18M (applied exactly once!)");
  });

  it("#5 Member Alerts (80->95->100->boost no downward spam->recovery->account switch) & Exact-Limit vs Rounding Copy", async () => {
    const bridgeMod = (await import(
      new URL("../../../sidecars/monitor/composer-hud-bridge.mjs", import.meta.url).href
    )) as {
      buildPersonalAlertStateKey: (acct: string, bucket: string, resetAtMs: number) => string;
      evaluatePersonalAlertTransition: (
        bucket: Record<string, unknown>,
        prev: Record<string, unknown> | null,
        nowMs: number,
      ) => { kind: string; warning?: Record<string, unknown>; nextState?: Record<string, unknown> };
      dispatchPersonalAlertWithPersist: (opts: Record<string, unknown>) => Promise<{
        delivered: boolean;
        persisted: boolean;
        channel?: string;
      }>;
      computeHudModelStatus: (opts: Record<string, unknown>) => {
        usable: boolean;
        line: string;
      };
    };

    const nowMs = 1_798_200_000_000;
    const reset5h = nowMs + 3 * 3_600_000;
    const reset7d = nowMs + 5 * 86_400_000;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-e2e-alerts-"));
    try {
      const warningsPath = path.join(tmpDir, "personal-warnings.json");
      const store: Record<string, Record<string, unknown>> = {};
      const keyA = bridgeMod.buildPersonalAlertStateKey("acct-alice", "gemini-5h", reset5h);
      const keyB = bridgeMod.buildPersonalAlertStateKey("acct-bob", "gemini-5h", reset5h);
      assert.notEqual(keyA, keyB, "Alert keys MUST be account-scoped");

      const elasticBase = {
        bucketId: "gemini-5h",
        allocatedPpm: 250_000,
        burstMaxPpm: 350_000,
        elasticFreezeFloorPpm: 600_000,
        approvedExtraPpm: 0,
        poolOfficialRemainingPpm: 650_000,
        windowResetAtMs: reset5h,
      };

      // 80% of 350k (280k) -> fires 80
      const t80 = bridgeMod.evaluatePersonalAlertTransition(
        { ...elasticBase, myUsedPpm: 280_000 },
        null,
        nowMs,
      );
      assert.equal(t80.kind, "alert");
      assert.equal(t80.warning?.tier, 80);

      // Q24: failed delivery does NOT persist; successful delivery persists
      const failDel = await bridgeMod.dispatchPersonalAlertWithPersist({
        warning: t80.nextState,
        key: keyA,
        personalWarnings: store,
        warningsPath,
        nowMs,
        deliverHud: async () => false,
        deliverOs: async () => ({ shown: false, reason: "disabled" }),
      });
      assert.equal(failDel.persisted, false);
      assert.equal(fs.existsSync(warningsPath), false);

      const okDel = await bridgeMod.dispatchPersonalAlertWithPersist({
        warning: t80.nextState,
        key: keyA,
        personalWarnings: store,
        warningsPath,
        nowMs,
        deliverHud: async () => true,
        deliverOs: async () => ({ shown: false }),
      });
      assert.equal(okDel.persisted, true);

      // 95% of 350k (332.5k) -> fires 95
      const t95 = bridgeMod.evaluatePersonalAlertTransition(
        { ...elasticBase, myUsedPpm: 332_500 },
        t80.nextState!,
        nowMs + 10_000,
      );
      assert.equal(t95.kind, "alert");
      assert.equal(t95.warning?.tier, 95);

      // 100% of 350k (350k) -> fires 100 (blocked)
      const t100 = bridgeMod.evaluatePersonalAlertTransition(
        { ...elasticBase, myUsedPpm: 350_000 },
        t95.nextState!,
        nowMs + 20_000,
      );
      assert.equal(t100.kind, "alert");
      assert.equal(t100.warning?.tier, 100);

      // Boost increases ceiling 35% -> 50% (+150k extra); ratio drops to 82% (410k/500k) -> recovery clears red banner, ZERO downward-crossing alert spam!
      const boostedBucket = {
        ...elasticBase,
        approvedExtraPpm: 150_000,
        poolOfficialRemainingPpm: 590_000,
        elasticFreezeFloorPpm: 500_000,
        myUsedPpm: 410_000,
      };
      const tBoost = bridgeMod.evaluatePersonalAlertTransition(
        boostedBucket,
        t100.nextState!,
        nowMs + 30_000,
      );
      assert.equal(tBoost.kind, "recovered", "Blocked -> usable transition must clear expired banner cleanly");
      const tAfterBoost = bridgeMod.evaluatePersonalAlertTransition(
        { ...boostedBucket, myUsedPpm: 415_000 },
        tBoost.nextState!,
        nowMs + 40_000,
      );
      assert.equal(tAfterBoost.kind, "none", "Must NEVER re-spam 80% warning after boost");

      // Exact-limit (`at_exact_limit`) vs rounding near-limit (`near_limit` < 100%)
      assert.equal(
        classifyBucketLimitStatus({ myUsedPpm: 250_000, effectiveCeilingPpm: 250_000 }).status,
        "at_exact_limit",
      );
      assert.equal(
        classifyBucketLimitStatus({ myUsedPpm: 249_950, effectiveCeilingPpm: 250_000 }).status,
        "near_limit",
      );
      const safePct = formatSafePersonalUsedPct({
        myUsedPpm: 249_950,
        effectiveCeilingPpm: 250_000,
      });
      assert.ok(
        safePct.pctValue < 100 && safePct.pctValue >= 99,
        `Near-limit display pct must clamp <100%, got ${safePct.pctValue}`,
      );

      const summaryBase = {
        mode: "authorized_family",
        personalBypass: false,
        zeroCreditBurnLocked: false,
        activeAccountBlindId: "acct-alice",
        quotaUpdatedAtMs: nowMs,
      };
      const exactHud = bridgeMod.computeHudModelStatus({
        modelLabel: "Gemini 3.1 Pro",
        buckets: [
          { bucketId: "gemini-5h", window: "5h", remainingPercent: 80, poolRemainingPercent: 80, personalRemainingPercent: 0, personalDisplayRemainingPercent: 0, limitStatus: "at_exact_limit", resetAtMs: reset5h },
          { bucketId: "gemini-weekly", window: "7d", remainingPercent: 80, poolRemainingPercent: 80, personalRemainingPercent: 70, personalDisplayRemainingPercent: 70, limitStatus: "usable", resetAtMs: reset7d },
        ],
        summary: summaryBase,
        locale: "zh-CN",
        nowMs,
      });
      assert.equal(exactHud.line, "Gemini 暂停，本轮份额已用完");
      assert.equal(exactHud.line.includes("已超用"), false);

      const nearHud = bridgeMod.computeHudModelStatus({
        modelLabel: "Gemini 3.1 Pro",
        buckets: [
          { bucketId: "gemini-5h", window: "5h", remainingPercent: 80, poolRemainingPercent: 80, personalRemainingPercent: 0.1, personalDisplayRemainingPercent: 0.1, personalUsedPercent: 99.9, limitStatus: "near_limit", resetAtMs: reset5h },
          { bucketId: "gemini-weekly", window: "7d", remainingPercent: 80, poolRemainingPercent: 80, personalRemainingPercent: 70, personalDisplayRemainingPercent: 70, limitStatus: "usable", resetAtMs: reset7d },
        ],
        summary: summaryBase,
        locale: "zh-CN",
        nowMs,
      });
      assert.equal(nearHud.usable, true);
      assert.ok(nearHud.line.includes("接近用完"));
    } finally {
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("#6 Node Remote Refresh: real Node HTTP server (REALTIME_DISABLED=true) delayed pickup, stale sample/claim rejection, account_switched & device_revoked", async () => {
    const serverNodeMod = (await import(
      new URL("../../server-node/src/server.mjs", import.meta.url).href
    )) as {
      startNodeServer: (opts: Record<string, unknown>) => Promise<{
        port: number;
        close: () => Promise<void>;
      }>;
    };

    const adminToken = "e2e-node-admin-token-32bytes-secret!";
    const inst = await serverNodeMod.startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath: ":memory:",
      dashboardAdminToken: adminToken,
      serverAccessPepper: "e2e-node-pepper-32bytes-secret-key!",
      disableBackgroundJobs: true,
    });
    const baseUrl = `http://127.0.0.1:${inst.port}`;
    const adminHdr = {
      "X-Agy-Admin-Token": adminToken,
      "X-Requested-With": "agy-fc-dashboard",
      Origin: baseUrl,
      "Content-Type": "application/json",
    };

    try {
      const familyId = "00000000-0000-4000-8000-000000009006";
      const alice = "a".repeat(64);
      const bob = "b".repeat(64);

      assert.equal(
        (
          await fetch(`${baseUrl}/api/v1/dashboard/bootstrap`, {
            method: "POST",
            headers: adminHdr,
            body: JSON.stringify({ familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" }),
          })
        ).status,
        201,
      );

      const kp = (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as CryptoKeyPair;
      const spki = Buffer.from(await crypto.subtle.exportKey("spki", kp.publicKey)).toString("base64");

      const enrollNodeDev = async (deviceId: string) => {
        const cr = await fetch(`${baseUrl}/api/v1/dashboard/enroll-code`, {
          method: "POST",
          headers: adminHdr,
          body: JSON.stringify({ ttlSeconds: 900, boundAccountBlindId: alice }),
        });
        const { enrollmentCode } = (await cr.json()) as { enrollmentCode: string };
        const er = await fetch(`${baseUrl}/api/v1/agent/enroll`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enrollmentCode, deviceId, publicKeySpkiB64: spki }),
        });
        assert.equal(er.status, 200);
        return async (method: string, reqPath: string, body: unknown) => {
          const bodyStr = JSON.stringify(body);
          const bodySha = await sha256Hex(utf8Bytes(bodyStr));
          const ts = String(Date.now());
          const nonce = crypto.randomUUID();
          const canon = buildCanonicalSignatureString({
            method,
            pathAndQuery: reqPath,
            deviceId,
            timestampMs: ts,
            nonce,
            bodySha256Hex: bodySha,
          });
          const sig = new Uint8Array(
            await crypto.subtle.sign("Ed25519", kp.privateKey, toArrayBuffer(utf8Bytes(canon))),
          );
          return fetch(`${baseUrl}${reqPath}`, {
            method,
            headers: {
              "Content-Type": "application/json",
              "X-Agy-Device-Id": deviceId,
              "X-Agy-Timestamp": ts,
              "X-Agy-Nonce": nonce,
              "X-Agy-Signature": bytesToBase64Url(sig),
            },
            body: bodyStr,
          });
        };
      };

      // (a) Delayed pickup: queued -> pulse hint -> claim (running) -> stale rejected -> fresh completed
      const dev1Id = "11111111-1111-4111-8111-000000009601";
      const sf1 = await enrollNodeDev(dev1Id);
      const req1 = (await (
        await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
          method: "POST",
          headers: adminHdr,
          body: JSON.stringify({ deviceId: dev1Id, action: "request_refresh", targetBucketId: "3p-5h" }),
        })
      ).json()) as { delivered: boolean; transport: string; status: string; requestId: string };
      assert.equal(req1.delivered, true);
      assert.equal(req1.transport, "pull_job");
      assert.equal(req1.status, "queued");

      const claim1 = (await (
        await sf1("POST", "/api/v1/agent/refresh-jobs/claim", { familyId, activeAccountBlindId: alice })
      ).json()) as { job: { jobId: string; claimId: string; requestedAtMs: number } };
      assert.equal(claim1.job.jobId, req1.requestId);

      // Wrong claimId & stale sample rejected with 409
      assert.equal(
        (
          await sf1("POST", "/api/v1/agent/refresh-jobs/finish", {
            familyId,
            jobId: req1.requestId,
            claimId: crypto.randomUUID(),
            outcome: "completed",
            activeAccountBlindId: alice,
            sampleObservedAtMs: Date.now() + 500,
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await sf1("POST", "/api/v1/agent/refresh-jobs/finish", {
            familyId,
            jobId: req1.requestId,
            claimId: claim1.job.claimId,
            outcome: "completed",
            activeAccountBlindId: alice,
            sampleObservedAtMs: claim1.job.requestedAtMs - 1_000,
          })
        ).status,
        409,
      );

      // Fresh sample completes cleanly
      const fin1 = await sf1("POST", "/api/v1/agent/refresh-jobs/finish", {
        familyId,
        jobId: req1.requestId,
        claimId: claim1.job.claimId,
        outcome: "completed",
        activeAccountBlindId: alice,
        sampleObservedAtMs: Math.max(Date.now(), claim1.job.requestedAtMs + 5),
        syncedAtMs: Math.max(Date.now(), claim1.job.requestedAtMs + 10),
      });
      assert.equal(fin1.status, 200);
      assert.equal(((await fin1.json()) as { status: string }).status, "completed");

      // (b) Account switched during job -> failed with `account_switched`
      const dev2Id = "22222222-2222-4222-8222-000000009602";
      const sf2 = await enrollNodeDev(dev2Id);
      const req2 = (await (
        await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
          method: "POST",
          headers: adminHdr,
          body: JSON.stringify({ deviceId: dev2Id, action: "request_refresh" }),
        })
      ).json()) as { requestId: string };
      await sf2("POST", "/api/v1/agent/refresh-jobs/claim", { familyId, activeAccountBlindId: bob });
      const st2 = (await (
        await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
          method: "POST",
          headers: adminHdr,
          body: JSON.stringify({ deviceId: dev2Id, action: "refresh_status", requestId: req2.requestId }),
        })
      ).json()) as { status: string; failureReason: string };
      assert.equal(st2.status, "failed");
      assert.equal(st2.failureReason, "account_switched");

      // (c) Device revoked during job -> failed with `device_revoked` and readable via `refresh_status`
      const dev3Id = "33333333-3333-4333-8333-000000009603";
      await enrollNodeDev(dev3Id);
      const req3 = (await (
        await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
          method: "POST",
          headers: adminHdr,
          body: JSON.stringify({ deviceId: dev3Id, action: "request_refresh" }),
        })
      ).json()) as { requestId: string };
      await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
        method: "POST",
        headers: adminHdr,
        body: JSON.stringify({ deviceId: dev3Id, action: "revoke" }),
      });
      const st3 = (await (
        await fetch(`${baseUrl}/api/v1/dashboard/devices`, {
          method: "POST",
          headers: adminHdr,
          body: JSON.stringify({ deviceId: dev3Id, action: "refresh_status", requestId: req3.requestId }),
        })
      ).json()) as { status: string; failureReason: string };
      assert.equal(st3.status, "failed");
      assert.equal(st3.failureReason, "device_revoked");
    } finally {
      await inst.close();
    }
  });
});
