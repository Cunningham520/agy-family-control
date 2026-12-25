import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { DatabaseSync } from "node:sqlite";

import {
  buildCanonicalSignatureString,
  EMPTY_BODY_SHA256_HEX,
} from "../src/auth-ed25519.ts";
import { FamilyHubDO } from "../src/family-hub-do.ts";
import worker from "../src/index.ts";
import { HUB_VERSION } from "../src/security.ts";
import {
  bytesToBase64Url,
  type Env,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
} from "../src/types.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = resolve(__dirname, "..", "migrations");
const ALL_MIGRATIONS = readdirSync(MIGRATIONS_DIR)
  .filter((fn) => fn.endsWith(".sql"))
  .sort();

function createD1Sqlite() {
  const sqlite = new DatabaseSync(":memory:");
  for (const fn of ALL_MIGRATIONS) {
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
                if (
                  upper.startsWith("SELECT") ||
                  upper.startsWith("WITH") ||
                  upper.startsWith("PRAGMA")
                ) {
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
  };
}

describe("Hub concurrent attestReplyNonce grace convergence without cascading rotation", () => {
  it("converges 3+ overlapping pulses carrying N0 onto N1 without false attest_nonce_mismatch, while rejecting wrong or >60s expired nonces", async () => {
    let nowMs = 1_798_500_000_000;
    const d1 = createD1Sqlite();
    const doNs = createDoNamespace();
    const adminToken = "nonce-concurrency-admin-token-32bytes";
    const env: Env = {
      DB: d1,
      FAMILY_HUB: doNs,
      DASHBOARD_HOST: "dash.example.com",
      AGENT_API_HOST: "api.example.com",
      SERVER_ACCESS_PEPPER: "nonce-concurrency-pepper-32bytes-key",
      DASHBOARD_ADMIN_TOKEN: adminToken,
      SINGLE_ORIGIN_MODE: "false",
      REALTIME_DISABLED: "false",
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
        new Request(`https://dash.example.com${path}`, {
          method,
          headers: {
            Host: "dash.example.com",
            ...(isMut
              ? {
                  "X-Requested-With": "agy-fc-dashboard",
                  "Content-Type": "application/json",
                  Origin: "https://dash.example.com",
                }
              : {}),
            ...(init?.headers ?? {}),
          },
          ...(isMut && init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        }),
        env,
      );
    };

    const familyId = "11111111-2222-4333-8444-555555555555";
    const alice = "a".repeat(64);
    const officialHash = "f".repeat(64);

    const bootResp = await dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: {
        familyId,
        adminAccountBlindId: alice,
        privacyMode: "e2ee_strict",
      },
    });
    assert.ok(bootResp.status === 200 || bootResp.status === 201);

    const hashResp = await dashFetch("PUT", "/api/v1/dashboard/integrity-hashes", {
      headers: adminHdr,
      body: { expectedClientHashes: [officialHash] },
    });
    assert.equal(hashResp.status, 200);

    const codeResp = await dashFetch("POST", "/api/v1/dashboard/enroll-code", {
      headers: adminHdr,
      body: { ttlSeconds: 900, boundAccountBlindId: alice },
    });
    assert.ok(codeResp.status === 200 || codeResp.status === 201);
    const { enrollmentCode } = (await codeResp.json()) as { enrollmentCode: string };

    const deviceId = "22222222-3333-4444-8555-666666666666";
    const keyPair = (await crypto.subtle.generateKey(
      "Ed25519",
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const spki = Buffer.from(
      await crypto.subtle.exportKey("spki", keyPair.publicKey),
    ).toString("base64");

    const enrollResp = await worker.fetch(
      new Request("https://api.example.com/api/v1/agent/enroll", {
        method: "POST",
        headers: {
          Host: "api.example.com",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enrollmentCode,
          deviceId,
          publicKeySpkiB64: spki,
        }),
      }),
      env,
    );
    assert.ok(enrollResp.status === 200 || enrollResp.status === 201);

    let reqSeq = 0;
    const sendPulse = async (attestReplyNonce?: string | null, hookSeq = 10) => {
      reqSeq += 1;
      const bodyObj = {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        quotaSample: null,
        leaseAction: { op: "none" },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: officialHash,
          hookSeq,
          stateTamperCount: 0,
          ...(attestReplyNonce ? { attestReplyNonce } : {}),
        },
      };
      const bodyStr = JSON.stringify(bodyObj);
      const bodyBytes = utf8Bytes(bodyStr);
      const bodySha =
        bodyBytes.byteLength > 0 ? await sha256Hex(bodyBytes) : EMPTY_BODY_SHA256_HEX;
      const ts = String(nowMs);
      const nonce = `req-${reqSeq}-${nowMs}`;
      const canonical = buildCanonicalSignatureString({
        method: "POST",
        pathAndQuery: "/api/v1/sync/pulse",
        deviceId,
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
        new Request("https://api.example.com/api/v1/sync/pulse", {
          method: "POST",
          headers: {
            Host: "api.example.com",
            "Content-Type": "application/json",
            "X-Agy-Device-Id": deviceId,
            "X-Agy-Timestamp": ts,
            "X-Agy-Nonce": nonce,
            "X-Agy-Signature": bytesToBase64Url(sig),
          },
          body: bodyStr,
        }),
        env,
      );
    };

    const getDeviceStatus = () =>
      (
        d1.sqlite
          .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
          .get(deviceId) as { integrity_status: string }
      ).integrity_status;

    const countNonceViolations = () =>
      (
        d1.sqlite
          .prepare(
            `SELECT COUNT(*) AS cnt FROM policy_violation_alerts
             WHERE family_id = ? AND detail_code = 'attest_nonce_mismatch'`,
          )
          .get(familyId) as { cnt: number }
      ).cnt;

    const countNonceForensics = () =>
      (
        d1.sqlite
          .prepare(
            `SELECT COUNT(*) AS cnt FROM forensics_events
             WHERE device_id = ? AND kind = 'attest.nonce_mismatch'`,
          )
          .get(deviceId) as { cnt: number }
      ).cnt;

    // 0) Bootstrap initial challenge nonce N0
    const pInit = await sendPulse(null, 10);
    assert.equal(pInit.status, 200);
    const n0 = ((await pInit.json()) as { nextAttestNonce: string }).nextAttestNonce;
    assert.ok(n0);
    assert.equal(getDeviceStatus(), "verified");

    // 1) Three overlapping concurrent workers A, B, C (e.g. multiple `agy acp` / hook sync workers)
    //    all read `n0` from disk before A's response landed, and hit Hub within seconds:
    nowMs += 10_000;
    const pA = await sendPulse(n0, 11);
    assert.equal(pA.status, 200);
    const n1FromA = ((await pA.json()) as { nextAttestNonce: string }).nextAttestNonce;
    assert.ok(n1FromA);
    assert.notEqual(n1FromA, n0);

    nowMs += 400;
    const pB = await sendPulse(n0, 11);
    assert.equal(pB.status, 200);
    const n1FromB = ((await pB.json()) as { nextAttestNonce: string }).nextAttestNonce;

    nowMs += 500;
    const pC = await sendPulse(n0, 12);
    assert.equal(pC.status, 200);
    const n1FromC = ((await pC.json()) as { nextAttestNonce: string }).nextAttestNonce;

    // All 3 overlapping workers stay verified, emit 0 false alerts, and converge onto N1!
    assert.equal(n1FromB, n1FromA);
    assert.equal(n1FromC, n1FromA);
    assert.equal(getDeviceStatus(), "verified");
    assert.equal(countNonceViolations(), 0);
    assert.equal(countNonceForensics(), 0);

    // 2) Confirm grace window timestamp was NOT extended by B or C:
    //    60.5s after A issued N1 (i.e. >60,000ms since N1 issuance, even though <60,000ms since C!),
    //    replaying stale N0 MUST be rejected!
    nowMs += 59_500; // Total elapsed since pA = 400 + 500 + 59_500 = 60_400ms (> 60_000ms!)
    const pExpiredN0 = await sendPulse(n0, 13);
    assert.equal(pExpiredN0.status, 200);
    const nAfterExpired = ((await pExpiredN0.json()) as { nextAttestNonce: string })
      .nextAttestNonce;
    assert.equal(getDeviceStatus(), "mismatch");
    assert.equal(countNonceViolations(), 1);
    assert.equal(countNonceForensics(), 1);

    // 3) Recover cleanly with the freshly issued challenge nonce, then verify wrong/forged nonce is rejected
    nowMs += 2_000;
    const pRecover = await sendPulse(nAfterExpired, 14);
    assert.equal(pRecover.status, 200);
    const nClean = ((await pRecover.json()) as { nextAttestNonce: string }).nextAttestNonce;
    assert.ok(nClean);
    assert.equal(getDeviceStatus(), "verified");

    nowMs += 2_000;
    const pForged = await sendPulse("forged-invalid-nonce-value", 15);
    assert.equal(pForged.status, 200);
    assert.equal(getDeviceStatus(), "mismatch");
    assert.equal(countNonceViolations(), 2);
    assert.equal(countNonceForensics(), 2);
  });
});
