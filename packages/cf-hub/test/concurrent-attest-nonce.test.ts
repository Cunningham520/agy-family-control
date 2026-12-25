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
  const entries = new Map<
    string,
    { instance: FamilyHubDO; sqlite: DatabaseSync; waitUntils: Promise<unknown>[] }
  >();
  let boundEnv: Env | null = null;
  const ns = {
    bindEnv(env: Env) {
      boundEnv = env;
    },
    idFromName(name: string) {
      return { toString: () => name } as unknown as DurableObjectId;
    },
    async drainWaitUntils() {
      for (const entry of entries.values()) {
        while (entry.waitUntils.length > 0) {
          await Promise.allSettled(entry.waitUntils.splice(0));
        }
      }
    },
    get(id: DurableObjectId) {
      const key = id.toString();
      let entry = entries.get(key);
      if (!entry) {
        const sqlite = new DatabaseSync(":memory:");
        const kv = new Map<string, unknown>();
        const waitUntils: Promise<unknown>[] = [];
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
            waitUntils.push(Promise.resolve(p).catch(() => {}));
          },
        } as unknown as DurableObjectState;
        entry = { instance: new FamilyHubDO(state, boundEnv!), sqlite, waitUntils };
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
    drainWaitUntils(): Promise<void>;
  };
}

async function createHubFixture(opts?: {
  expectedClientHashes?: string[];
  expectedHooksHashes?: string[];
  webhookPayloads?: Array<Record<string, unknown>>;
}) {
  let nowMs = 1_798_500_000_000;
  const d1 = createD1Sqlite();
  const doNs = createDoNamespace();
  const adminToken = "nonce-concurrency-admin-token-32bytes";
  const webhookPayloads = opts?.webhookPayloads ?? [];
  const env: Env = {
    DB: d1,
    FAMILY_HUB: doNs,
    DASHBOARD_HOST: "dash.example.com",
    AGENT_API_HOST: "api.example.com",
    SERVER_ACCESS_PEPPER: "nonce-concurrency-pepper-32bytes-key",
    WEBHOOK_ENCRYPTION_KEY: "nonce-concurrency-wh-key-32bytes!",
    DASHBOARD_ADMIN_TOKEN: adminToken,
    SINGLE_ORIGIN_MODE: "false",
    REALTIME_DISABLED: "false",
    __TEST_NOW_MS: () => nowMs,
    __TEST_WEBHOOK_FETCHER: (async (_url: string, init?: RequestInit) => {
      try {
        webhookPayloads.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      } catch {
        webhookPayloads.push({ raw: String(init?.body ?? "") });
      }
      return new Response("ok", { status: 200 });
    }) as typeof fetch,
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
  const trustedHooksHash = "e".repeat(64);

  assert.ok([200, 201].includes((await dashFetch("POST", "/api/v1/dashboard/bootstrap", {
    headers: adminHdr,
    body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
  })).status));

  if (opts?.expectedHooksHashes) {
    d1.sqlite
      .prepare(`UPDATE families SET expected_hooks_hashes_json = ? WHERE family_id = ?`)
      .run(JSON.stringify(opts.expectedHooksHashes), familyId);
  }

  assert.equal((await dashFetch("PUT", "/api/v1/dashboard/integrity-hashes", {
    headers: adminHdr,
    body: {
      expectedClientHashes: opts?.expectedClientHashes ?? [officialHash],
    },
  })).status, 200);

  if (opts?.webhookPayloads) {
    const whResp = await dashFetch("POST", "/api/v1/dashboard/webhooks", {
      headers: adminHdr,
      body: {
        channelType: "generic",
        label: "Integrity Watch",
        targetUrl: "https://hooks.example.com/integrity",
        events: ["integrity_alert"],
        cooldownSec: 30,
      },
    });
    assert.equal(whResp.status, 201);
  }

  const enrollDevice = async (deviceId: string) => {
    const codeResp = await dashFetch("POST", "/api/v1/dashboard/enroll-code", {
      headers: adminHdr,
      body: { ttlSeconds: 900, boundAccountBlindId: alice },
    });
    assert.ok([200, 201].includes(codeResp.status));
    const { enrollmentCode } = (await codeResp.json()) as { enrollmentCode: string };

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
        headers: { Host: "api.example.com", "Content-Type": "application/json" },
        body: JSON.stringify({ enrollmentCode, deviceId, publicKeySpkiB64: spki }),
      }),
      env,
    );
    assert.ok([200, 201].includes(enrollResp.status));

    let reqSeq = 0;
    const sendPulse = async (ciOverrides?: {
      attestReplyNonce?: string | null;
      hookSeq?: number;
      clientVersion?: string;
      manifestHash?: string;
      hooksConfigHash?: string;
      stateTamperCount?: number;
    }) => {
      reqSeq += 1;
      const bodyStr = JSON.stringify({
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        quotaSample: null,
        leaseAction: { op: "none" },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: ciOverrides?.clientVersion ?? HUB_VERSION,
          manifestHash: ciOverrides?.manifestHash ?? officialHash,
          ...(ciOverrides?.hooksConfigHash !== undefined
            ? { hooksConfigHash: ciOverrides.hooksConfigHash }
            : opts?.expectedHooksHashes
              ? { hooksConfigHash: trustedHooksHash }
              : {}),
          hookSeq: ciOverrides?.hookSeq ?? 10,
          stateTamperCount: ciOverrides?.stateTamperCount ?? 0,
          ...(ciOverrides?.attestReplyNonce
            ? { attestReplyNonce: ciOverrides.attestReplyNonce }
            : {}),
        },
      });
      const bodyBytes = utf8Bytes(bodyStr);
      const bodySha =
        bodyBytes.byteLength > 0 ? await sha256Hex(bodyBytes) : EMPTY_BODY_SHA256_HEX;
      const ts = String(nowMs);
      const nonce = `req-${deviceId.slice(0, 6)}-${reqSeq}-${nowMs}`;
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

    return { deviceId, sendPulse };
  };

  return {
    d1,
    doNs,
    familyId,
    alice,
    officialHash,
    trustedHooksHash,
    webhookPayloads,
    advanceMs: (delta: number) => {
      nowMs += delta;
    },
    enrollDevice,
  };
}

describe("Hub concurrent attestReplyNonce convergence, security boundaries & UX separation", () => {
  it("1. converges 3+ overlapping pulses (including out-of-order hookSeq) onto N1 without false alerts, and escalates only on consecutive nonce mismatches when files are intact", async () => {
    const webhookPayloads: Array<Record<string, unknown>> = [];
    const h = await createHubFixture({ webhookPayloads });
    const dev = await h.enrollDevice("22222222-3333-4444-8555-666666666666");

    const getDeviceRow = () =>
      h.d1.sqlite
        .prepare(`SELECT integrity_status, last_hook_seq FROM devices WHERE device_id = ?`)
        .get(dev.deviceId) as { integrity_status: string; last_hook_seq: number };

    const getNonceForensics = () =>
      h.d1.sqlite
        .prepare(
          `SELECT severity, detail_code FROM forensics_events
           WHERE device_id = ? AND kind = 'attest.nonce_mismatch'
           ORDER BY occurred_at_ms ASC`,
        )
        .all(dev.deviceId) as Array<{ severity: string; detail_code: string }>;

    const countNonceViolations = () =>
      (
        h.d1.sqlite
          .prepare(
            `SELECT COUNT(*) AS cnt FROM policy_violation_alerts
             WHERE family_id = ? AND detail_code = 'attest_nonce_mismatch'`,
          )
          .get(h.familyId) as { cnt: number }
      ).cnt;

    // 0) Bootstrap challenge nonce N0
    const pInit = await dev.sendPulse({ attestReplyNonce: null, hookSeq: 10 });
    assert.equal(pInit.status, 200);
    const n0 = ((await pInit.json()) as { nextAttestNonce: string }).nextAttestNonce;
    assert.equal(getDeviceRow().integrity_status, "verified");

    // 1) Three overlapping concurrent workers A (hookSeq=12), B (out-of-order hookSeq=11!), C (hookSeq=13)
    //    all read `n0` before A landed -> converge onto N1, 0 false hook_seq_rollback, MAX(hookSeq) preserved!
    h.advanceMs(10_000);
    const pA = await dev.sendPulse({ attestReplyNonce: n0, hookSeq: 12 });
    const n1FromA = ((await pA.json()) as { nextAttestNonce: string }).nextAttestNonce;
    assert.notEqual(n1FromA, n0);

    h.advanceMs(400);
    const pB = await dev.sendPulse({ attestReplyNonce: n0, hookSeq: 11 });
    const n1FromB = ((await pB.json()) as { nextAttestNonce: string }).nextAttestNonce;

    h.advanceMs(500);
    const pC = await dev.sendPulse({ attestReplyNonce: n0, hookSeq: 13 });
    const n1FromC = ((await pC.json()) as { nextAttestNonce: string }).nextAttestNonce;

    assert.equal(n1FromB, n1FromA);
    assert.equal(n1FromC, n1FromA);
    assert.equal(getDeviceRow().integrity_status, "verified");
    assert.equal(countNonceViolations(), 0);
    assert.equal(getNonceForensics().length, 0);
    const hookViolations = h.d1.sqlite
      .prepare(`SELECT * FROM policy_violation_alerts WHERE violation_kind = 'hook_bypass_suspect'`)
      .all();
    assert.equal(hookViolations.length, 0, "Out-of-order concurrent hookSeq during grace must NOT trigger hook_seq_rollback");

    // 2) Grace window timestamp was NOT extended by B or C (>60s since pA -> expired N0 rejected).
    //    Issue #5 Q3: 1st isolated nonce mismatch with verified intact manifest keeps device badge
    //    as `verified` (not "插件文件被修改") and sends a `warning` webhook (NOT critical tamper)!
    h.advanceMs(59_500); // 400 + 500 + 59_500 = 60_400ms > 60_000ms since pA
    const pExpired1 = await dev.sendPulse({ attestReplyNonce: n0, hookSeq: 14 });
    const nAfterExp1 = ((await pExpired1.json()) as { nextAttestNonce: string }).nextAttestNonce;
    await h.doNs.drainWaitUntils();

    assert.equal(getDeviceRow().integrity_status, "verified", "Single isolated nonce mismatch with intact files must NOT mark device mismatch");
    assert.equal(countNonceViolations(), 1);
    assert.equal(getNonceForensics().length, 1);
    assert.equal(getNonceForensics()[0]!.severity, "warn");
    assert.equal(webhookPayloads.length, 1);
    assert.equal(webhookPayloads[0]!.severity, "warning");
    assert.equal(webhookPayloads[0]!.title, "Sync Nonce Verification Warning");

    // 3) 2nd CONSECUTIVE wrong nonce -> escalates device to `mismatch`, forensics to `high`, webhook to `critical`!
    h.advanceMs(35_000);
    const pForged2 = await dev.sendPulse({ attestReplyNonce: "forged-wrong-2", hookSeq: 15 });
    const nAfterForged2 = ((await pForged2.json()) as { nextAttestNonce: string }).nextAttestNonce;
    await h.doNs.drainWaitUntils();

    assert.equal(getDeviceRow().integrity_status, "mismatch", "Consecutive nonce mismatch >= 2 must escalate to mismatch");
    assert.equal(countNonceViolations(), 2);
    assert.equal(getNonceForensics()[1]!.severity, "high");
    assert.equal(webhookPayloads.length, 2);
    assert.equal(webhookPayloads[1]!.severity, "critical");
    assert.equal(webhookPayloads[1]!.title, "Repeated Sync Nonce Verification Failure");

    // 4) Recover cleanly with valid challenge nonce -> resets streak and restores `verified`!
    h.advanceMs(2_000);
    await dev.sendPulse({ attestReplyNonce: nAfterForged2, hookSeq: 16 });
    assert.equal(getDeviceRow().integrity_status, "verified");
    assert.ok(nAfterExp1);
  });

  it("2. enforces convergence security boundaries (hooks allowlist, hook_suspect exclusion, and unmodified older client support)", async () => {
    const h = await createHubFixture({
      expectedHooksHashes: ["e".repeat(64)],
    });

    // (a) Wrong hooksConfigHash must NOT receive concurrent nonce convergence!
    const devHooks = await h.enrollDevice("33333333-4444-4555-8666-777777777777");
    const initH = await devHooks.sendPulse({ attestReplyNonce: null, hookSeq: 1, hooksConfigHash: h.trustedHooksHash });
    const n0H = ((await initH.json()) as { nextAttestNonce: string }).nextAttestNonce;
    h.advanceMs(2_000);
    const p1H = await devHooks.sendPulse({ attestReplyNonce: n0H, hookSeq: 2, hooksConfigHash: h.trustedHooksHash });
    const n1H = ((await p1H.json()) as { nextAttestNonce: string }).nextAttestNonce;
    h.advanceMs(300);
    const pBadHooks = await devHooks.sendPulse({
      attestReplyNonce: n0H,
      hookSeq: 2,
      hooksConfigHash: "0".repeat(64),
    });
    const nBadHooks = ((await pBadHooks.json()) as { nextAttestNonce: string }).nextAttestNonce;
    assert.notEqual(nBadHooks, n1H, "Tampered hooksConfigHash must NOT preserve/converge active nonce");
    const badHooksRow = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(devHooks.deviceId) as { integrity_status: string };
    assert.equal(badHooksRow.integrity_status, "mismatch");

    // (b) Device already in `hook_suspect` must NOT receive concurrent nonce convergence!
    const devSus = await h.enrollDevice("44444444-5555-4666-8777-888888888888");
    const initS = await devSus.sendPulse({ attestReplyNonce: null, hookSeq: 20, hooksConfigHash: h.trustedHooksHash });
    const n0S = ((await initS.json()) as { nextAttestNonce: string }).nextAttestNonce;
    h.advanceMs(2_000);
    // Trigger hook_seq_rollback (20 -> 5) to enter `hook_suspect`
    const pSus = await devSus.sendPulse({ attestReplyNonce: n0S, hookSeq: 5, hooksConfigHash: h.trustedHooksHash });
    const n1S = ((await pSus.json()) as { nextAttestNonce: string }).nextAttestNonce;
    const susRow = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(devSus.deviceId) as { integrity_status: string };
    assert.equal(susRow.integrity_status, "hook_suspect");
    h.advanceMs(300);
    const pSusGrace = await devSus.sendPulse({ attestReplyNonce: n0S, hookSeq: 5, hooksConfigHash: h.trustedHooksHash });
    const n2S = ((await pSusGrace.json()) as { nextAttestNonce: string }).nextAttestNonce;
    assert.notEqual(n2S, n1S, "hook_suspect device must NOT receive concurrent prev-nonce convergence");

    // (c) Unmodified older release (`0.8.6` < HUB_VERSION, status=`unknown`, valid manifestHash)
    //     IS granted concurrent nonce convergence cleanly!
    const devOld = await h.enrollDevice("55555555-6666-4777-8888-999999999999");
    const oldManifest = "9".repeat(64);
    const initO = await devOld.sendPulse({
      attestReplyNonce: null,
      clientVersion: "0.8.6",
      manifestHash: oldManifest,
      hooksConfigHash: h.trustedHooksHash,
      hookSeq: 1,
    });
    const n0O = ((await initO.json()) as { nextAttestNonce: string }).nextAttestNonce;
    h.advanceMs(5_000);
    const p1O = await devOld.sendPulse({
      attestReplyNonce: n0O,
      clientVersion: "0.8.6",
      manifestHash: oldManifest,
      hooksConfigHash: h.trustedHooksHash,
      hookSeq: 2,
    });
    const n1O = ((await p1O.json()) as { nextAttestNonce: string }).nextAttestNonce;
    h.advanceMs(300);
    const p2O = await devOld.sendPulse({
      attestReplyNonce: n0O,
      clientVersion: "0.8.6",
      manifestHash: oldManifest,
      hooksConfigHash: h.trustedHooksHash,
      hookSeq: 2,
    });
    const n2O = ((await p2O.json()) as { nextAttestNonce: string }).nextAttestNonce;
    assert.equal(n2O, n1O, "Unmodified older client must converge on N1 without cascading nonce eviction");
    const oldViolations = h.d1.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM forensics_events WHERE device_id = ? AND kind = 'attest.nonce_mismatch'`)
      .get(devOld.deviceId) as { cnt: number };
    assert.equal(oldViolations.cnt, 0);
  });
});
