import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  authenticateDashboardAccessRequest,
  clearJwksCacheForTests,
  computeAccessLoginHashHex,
  hashMemberPinPbkdf2,
  verifyMemberPinHash,
} from "../src/access-jwt.ts";
import {
  buildCanonicalSignatureString,
} from "../src/auth-ed25519.ts";
import {
  claimWebMemberSessionWithPin,
  consumeEnrollmentCodeAndRegisterDevice,
  createChatRoomInD1,
  issueOneTimeEnrollmentCodes,
  issueWebHandoffToken,
  patchFamilyMember,
  pruneExpiredD1Records,
  redeemWebHandoffToken,
  removeFamilyMember,
  upsertPriceCatalogEntries,
} from "../src/d1-storage.ts";
import { FamilyHubDO } from "../src/family-hub-do.ts";
import worker from "../src/index.ts";
import {
  extractLiteLlmMicroRates,
  extractModelsDevMicroRates,
  syncPricingCatalogWithD1,
} from "../src/pricing-sync.ts";
import {
  HUB_VERSION,
  decryptServerSecret,
  encryptServerSecret,
} from "../src/security.ts";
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
  "0010_multi_family.sql",
  "0011_multi_family_isolation_and_indexes.sql",
] as const;

const FAM_A = "11111111-1111-4111-8111-111111111111";
const FAM_B = "22222222-2222-4222-8222-222222222222";
const ADMIN_A = "a".repeat(64);
const MEM_A = "b".repeat(64);
const MEM_A2 = "c".repeat(64);
const ADMIN_B = "d".repeat(64);
const PEPPER_PRIMARY = "primary-pepper-0123456789abcdef";
const PEPPER_LEGACY = "legacy-pepper-0123456789abcdef";
const ADMIN_TOKEN = "site-admin-token-0123456789abcdef";
const VALID_E2EE_BLOB = "v1." + "A".repeat(48);
const VALID_SEALED_BLOB = "s1." + "A".repeat(64);

function normParam(v: unknown): SQLInputValue {
  if (v === undefined) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  return v as SQLInputValue;
}

function createD1(opts?: { recordQueries?: string[] }) {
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
      opts?.recordQueries?.push(query);
      const row = sqlite.prepare(query).get(...bound);
      return (row ? { ...row } : null) as T | null;
    },
    async all<T = Record<string, unknown>>() {
      opts?.recordQueries?.push(query);
      const rows = sqlite.prepare(query).all(...bound);
      return { success: true, results: rows.map((r) => ({ ...r })) as T[] };
    },
    async run() {
      opts?.recordQueries?.push(query);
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
  } as unknown as D1Database;
  return { sqlite, db };
}

function createDoInstance(env: Env, familyId: string) {
  const sqlite = new DatabaseSync(":memory:");
  const kv = new Map<string, unknown>();
  let alarmMs: number | null = null;
  let txDepth = 0;
  const waitUntils: Promise<unknown>[] = [];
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
    id: { toString: () => `do:${familyId}` },
    storage,
    waitUntil: (p: Promise<unknown>) => {
      waitUntils.push(Promise.resolve(p).catch(() => {}));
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
    getAlarmMs: () => alarmMs,
    drainWaitUntils: () => Promise.all(waitUntils.splice(0)),
  };
}

function createHarness(opts?: {
  extraEnv?: Partial<Env>;
  recordQueries?: string[];
}) {
  let nowMs = Date.UTC(2026, 11, 29, 12, 0, 0);
  const { sqlite, db } = createD1({ recordQueries: opts?.recordQueries });
  const dos = new Map<string, ReturnType<typeof createDoInstance>>();
  const notifiedFamilies: string[] = [];

  const envRef: Env = {
    DB: db,
    FAMILY_HUB: {
      idFromName: (name: string) => ({ toString: () => name }),
      get: (id: { toString: () => string }) => {
        const name = id.toString();
        let inst = dos.get(name);
        if (!inst) {
          inst = createDoInstance(envRef, name);
          dos.set(name, inst);
        }
        return {
          fetch: async (req: Request | string, init?: RequestInit) => {
            const r = typeof req === "string" ? new Request(req, init) : req;
            if (new URL(r.url).pathname === "/internal/notify-policy-updated") {
              notifiedFamilies.push(name);
            }
            return inst!.hub.fetch(r);
          },
        };
      },
    } as unknown as DurableObjectNamespace,
    DASHBOARD_HOST: "agy.example.com",
    AGENT_API_HOST: "agent.example.com",
    SERVER_ACCESS_PEPPER: PEPPER_PRIMARY,
    DASHBOARD_ADMIN_TOKEN: ADMIN_TOKEN,
    __TEST_NOW_MS: () => nowMs,
    ...opts?.extraEnv,
  };

  return {
    sqlite,
    db,
    env: envRef,
    dos,
    notifiedFamilies,
    getNowMs: () => nowMs,
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
    async enrollSignedDevice(familyId: string, deviceId: string, boundAccountBlindId?: string) {
      const kp = (await crypto.subtle.generateKey(
        { name: "Ed25519" },
        true,
        ["sign", "verify"],
      )) as CryptoKeyPair;
      const spki = new Uint8Array(await crypto.subtle.exportKey("spki", kp.publicKey));
      const spkiB64 = btoa(String.fromCharCode(...spki));
      const [code] = await issueOneTimeEnrollmentCodes(db, familyId, nowMs, {
        count: 1,
        boundAccountBlindId: boundAccountBlindId ?? null,
      });
      const res = await consumeEnrollmentCodeAndRegisterDevice(
        db,
        {
          enrollmentCode: code!.enrollmentCode,
          deviceId,
          publicKeySpkiB64: spkiB64,
        },
        nowMs,
      );
      assert.equal(res.ok, true);
      const signedFetch = async (params: {
        method: string;
        path: string;
        body?: unknown;
      }) => {
        const rawBody =
          params.body !== undefined ? JSON.stringify(params.body) : "";
        const bodyBytes = utf8Bytes(rawBody);
        const bodyShaHex = await sha256Hex(rawBody);
        const ts = String(nowMs);
        const nonce = crypto.randomUUID().replace(/-/g, "");
        const canonical = buildCanonicalSignatureString({
          method: params.method.toUpperCase(),
          pathAndQuery: params.path,
          deviceId,
          timestampMs: ts,
          nonce,
          bodySha256Hex: bodyShaHex,
        });
        const sig = new Uint8Array(
          await crypto.subtle.sign(
            { name: "Ed25519" },
            kp.privateKey,
            toArrayBuffer(utf8Bytes(canonical)),
          ),
        );
        const sigB64 = btoa(String.fromCharCode(...sig));
        return worker.fetch(
          new Request(`https://agent.example.com${params.path}`, {
            method: params.method,
            headers: {
              Host: "agent.example.com",
              "X-Agy-Device-Id": deviceId,
              "X-Agy-Timestamp": ts,
              "X-Agy-Nonce": nonce,
              "X-Agy-Signature": sigB64,
              ...(rawBody ? { "Content-Type": "application/json" } : {}),
            },
            body: rawBody ? rawBody : undefined,
          }),
          envRef,
        );
      };
      return { deviceId, spkiB64, signedFetch };
    },
  };
}

function seedFamily(
  sqlite: DatabaseSync,
  familyId: string,
  adminBlind: string,
  nowMs: number,
  singletonKey: number | null = null,
) {
  sqlite
    .prepare(
      `INSERT INTO families (family_id, singleton_key, privacy_mode, owner_account_blind_id, created_at_ms, policy_revision, price_catalog_version)
       VALUES (?, ?, 'e2ee_strict', ?, ?, 1, 1)`,
    )
    .run(familyId, singletonKey, adminBlind, nowMs);
  sqlite
    .prepare(
      `INSERT INTO family_accounts (account_blind_id, family_id, role, access_policy, status, updated_at_ms)
       VALUES (?, ?, 'admin', 'authorized', 'active', ?)`,
    )
    .run(adminBlind, familyId, nowMs);
}

describe("hub-sec-scale regression suite (all 11 items)", () => {
  it("Task 1: blocks cross-family device_id takeover without consuming code & clears stale seat bindings on re-enroll", async () => {
    const h = createHarness();
    const nowMs = h.getNowMs();
    seedFamily(h.sqlite, FAM_A, ADMIN_A, nowMs, 1);
    seedFamily(h.sqlite, FAM_B, ADMIN_B, nowMs, null);
    h.sqlite
      .prepare(
        `INSERT INTO family_accounts (account_blind_id, family_id, role, access_policy, status, updated_at_ms)
         VALUES (?, ?, 'member', 'authorized', 'active', ?), (?, ?, 'member', 'authorized', 'active', ?)`,
      )
      .run(MEM_A, FAM_A, nowMs, MEM_A2, FAM_A, nowMs);

    const devId = "55555555-5555-4555-8555-555555555501";
    const devA = await h.enrollSignedDevice(FAM_A, devId, MEM_A);

    // Family B tries to hijack Family A's deviceId
    const [bCode] = await issueOneTimeEnrollmentCodes(h.db, FAM_B, nowMs, {
      count: 1,
      boundAccountBlindId: ADMIN_B,
    });
    const hijackRes = await consumeEnrollmentCodeAndRegisterDevice(
      h.db,
      {
        enrollmentCode: bCode!.enrollmentCode,
        deviceId: devId,
        publicKeySpkiB64: devA.spkiB64,
      },
      nowMs,
    );
    assert.equal(hijackRes.ok, false);
    if (!hijackRes.ok) {
      assert.equal(hijackRes.status, 409);
      assert.equal(hijackRes.errorCode, "device_id_conflict");
    }
    const bCodeRow = h.sqlite
      .prepare(`SELECT consumed_at_ms FROM enrollment_codes WHERE code_sha256 = ?`)
      .get(bCode!.codeHash) as { consumed_at_ms: number | null };
    assert.equal(bCodeRow.consumed_at_ms, null, "Family B code must remain unconsumed");

    // Atomic TOCTOU guard: even if two enrollments race past the SELECT, DO UPDATE WHERE devices.family_id = excluded.family_id blocks overwrite and reverts the code claim.
    const origPrepare = h.db.prepare.bind(h.db);
    let racedOnce = false;
    (h.db as unknown as { prepare: typeof h.db.prepare }).prepare = (query: string) => {
      const stmt = origPrepare(query);
      if (!racedOnce && query.includes("SELECT family_id, status FROM devices WHERE device_id = ?")) {
        racedOnce = true;
        return {
          ...stmt,
          bind: (...vals: unknown[]) => ({
            ...stmt.bind(...vals),
            first: async () => null,
          }),
        } as unknown as D1PreparedStatement;
      }
      return stmt;
    };
    const raceRes = await consumeEnrollmentCodeAndRegisterDevice(
      h.db,
      {
        enrollmentCode: bCode!.enrollmentCode,
        deviceId: devId,
        publicKeySpkiB64: devA.spkiB64,
      },
      nowMs,
    );
    (h.db as unknown as { prepare: typeof h.db.prepare }).prepare = origPrepare;
    assert.equal(raceRes.ok, false);
    if (!raceRes.ok) {
      assert.equal(raceRes.status, 409);
      assert.equal(raceRes.errorCode, "device_id_conflict");
    }
    const devOwnerAfterRace = h.sqlite
      .prepare(`SELECT family_id FROM devices WHERE device_id = ?`)
      .get(devId) as { family_id: string };
    assert.equal(devOwnerAfterRace.family_id, FAM_A);
    const bCodeRowAfterRace = h.sqlite
      .prepare(`SELECT consumed_at_ms FROM enrollment_codes WHERE code_sha256 = ?`)
      .get(bCode!.codeHash) as { consumed_at_ms: number | null };
    assert.equal(bCodeRowAfterRace.consumed_at_ms, null, "Code claim must be reverted on conflict");

    // Same-family re-enrollment to MEM_A2 replaces old binding (no seat inheritance)
    const [reCode1] = await issueOneTimeEnrollmentCodes(h.db, FAM_A, nowMs, {
      count: 1,
      boundAccountBlindId: MEM_A2,
    });
    const reRes1 = await consumeEnrollmentCodeAndRegisterDevice(
      h.db,
      {
        enrollmentCode: reCode1!.enrollmentCode,
        deviceId: devId,
        publicKeySpkiB64: devA.spkiB64,
      },
      nowMs,
    );
    assert.equal(reRes1.ok, true);
    const bindings1 = h.sqlite
      .prepare(`SELECT account_blind_id FROM device_bound_accounts WHERE family_id = ? AND device_id = ?`)
      .all(FAM_A, devId) as Array<{ account_blind_id: string }>;
    assert.deepEqual(bindings1.map((b) => b.account_blind_id), [MEM_A2]);

    // Same-family unbound re-enrollment clears bound_account_blind_id AND device_bound_accounts
    const [reCode2] = await issueOneTimeEnrollmentCodes(h.db, FAM_A, nowMs, {
      count: 1,
      boundAccountBlindId: null,
    });
    const reRes2 = await consumeEnrollmentCodeAndRegisterDevice(
      h.db,
      {
        enrollmentCode: reCode2!.enrollmentCode,
        deviceId: devId,
        publicKeySpkiB64: devA.spkiB64,
      },
      nowMs,
    );
    assert.equal(reRes2.ok, true);
    const devRow = h.sqlite
      .prepare(`SELECT bound_account_blind_id FROM devices WHERE device_id = ?`)
      .get(devId) as { bound_account_blind_id: string | null };
    assert.equal(devRow.bound_account_blind_id, null);
    const bindings2 = h.sqlite
      .prepare(`SELECT account_blind_id FROM device_bound_accounts WHERE family_id = ? AND device_id = ?`)
      .all(FAM_A, devId);
    assert.equal(bindings2.length, 0);
  });

  it("Task 2: gates global price_catalog mutations behind admin_token on multi-family hubs & notifies ALL families", async () => {
    const h = createHarness();
    const nowMs = h.getNowMs();
    seedFamily(h.sqlite, FAM_A, ADMIN_A, nowMs, 1);
    seedFamily(h.sqlite, FAM_B, ADMIN_B, nowMs, null);

    // Insert owner key verifier for FAM_A
    const ownerProof = "1".repeat(64);
    const { computeV2KeyAuthHashHex } = await import("../src/access-jwt.ts");
    const ownerHash = await computeV2KeyAuthHashHex(PEPPER_PRIMARY, "owner", ownerProof);
    h.sqlite
      .prepare(
        `INSERT INTO family_v2_keys (
           family_id, member_auth_hash, owner_auth_hash,
           admin_public_key_spki_b64, wrapped_admin_private_key_blob, wrapped_family_key_for_owner_blob,
           key_version, updated_at_ms
         ) VALUES (?, ?, ?, 'spki-test', 'v1.test', 'v1.test', 1, ?)`,
      )
      .run(FAM_A, "2".repeat(64), ownerHash, nowMs);

    const payload = {
      entries: [
        {
          modelPattern: "gemini-4-neon",
          effectiveFromMs: nowMs,
          bucketGroup: "gemini" as const,
          isFlagshipFallback: false,
          inMicroPer1M: 3_100_000,
          outMicroPer1M: 15_500_000,
          cacheReadMicroPer1M: 155_000,
          cacheWriteMicroPer1M: 3_100_000,
        },
      ],
    };

    // owner_key MUST be rejected with 403 site_admin_required_on_multi_family_hub
    const rOwnerPut = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/price-catalog", {
        method: "PUT",
        headers: {
          Host: "agy.example.com",
          "X-Agy-Owner-Proof": ownerProof,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }),
      h.env,
    );
    assert.equal(rOwnerPut.status, 403);
    assert.equal(((await rOwnerPut.json()) as { error: string }).error, "site_admin_required_on_multi_family_hub");

    const rOwnerSync = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/pricing-sync", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "X-Agy-Owner-Proof": ownerProof,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ force: true }),
      }),
      h.env,
    );
    assert.equal(rOwnerSync.status, 403);
    assert.equal(((await rOwnerSync.json()) as { error: string }).error, "site_admin_required_on_multi_family_hub");

    // Site admin (admin_token) succeeds & bumps BOTH FAM_A and FAM_B + notifies both DOs
    h.notifiedFamilies.length = 0;
    const rAdminPut = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/price-catalog", {
        method: "PUT",
        headers: {
          Host: "agy.example.com",
          "X-Agy-Admin-Token": ADMIN_TOKEN,
          "X-Agy-Family-Id": FAM_A,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }),
      h.env,
    );
    assert.equal(rAdminPut.status, 200);
    const fams = h.sqlite
      .prepare(`SELECT family_id, price_catalog_version, policy_revision FROM families ORDER BY family_id ASC`)
      .all() as Array<{ family_id: string; price_catalog_version: number; policy_revision: number }>;
    assert.equal(fams[0]!.price_catalog_version, 2);
    assert.equal(fams[1]!.price_catalog_version, 2);
    assert.equal(fams[0]!.policy_revision, 2);
    assert.equal(fams[1]!.policy_revision, 2);
    assert.ok(h.notifiedFamilies.includes(FAM_A));
    assert.ok(h.notifiedFamilies.includes(FAM_B));

    // Direct upsertPriceCatalogEntries also bumps all families
    await upsertPriceCatalogEntries(h.db, FAM_A, payload.entries);
    const famsAfter = h.sqlite
      .prepare(`SELECT price_catalog_version FROM families ORDER BY family_id ASC`)
      .all() as Array<{ price_catalog_version: number }>;
    assert.deepEqual(famsAfter.map((f) => f.price_catalog_version), [3, 3]);
  });

  it("Task 3: trusts X-Agy-Internal-Client-Ip only with valid __AGY_NODE_INTERNAL_RL_TOKEN & ignores spoofed CF-Connecting-IP", async () => {
    const internalToken = "node-rl-secret-token-0123456789abcdef0123456789abcdef";
    const h = createHarness({
      extraEnv: { __AGY_NODE_INTERNAL_RL_TOKEN: internalToken },
    });

    const enrollReq = (headers: Record<string, string>) =>
      worker.fetch(
        new Request("https://agent.example.com/api/v1/agent/enroll", {
          method: "POST",
          headers: {
            Host: "agent.example.com",
            "Content-Type": "application/json",
            ...headers,
          },
          body: "{}",
        }),
        h.env,
      );

    // 10 requests with spoofed different CF-Connecting-IP and NO internal token MUST share `:default` bucket -> 429 on 11th
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await enrollReq({ "CF-Connecting-IP": `198.51.100.${i + 1}` });
      statuses.push(r.status);
    }
    assert.ok(statuses.includes(429), "Spoofed CF-Connecting-IP must not bypass rate limit when internal token is configured");

    // Requests with valid internal token + distinct X-Agy-Internal-Client-Ip get independent buckets!
    const rValid1 = await enrollReq({
      "X-Agy-Internal-Rl-Token": internalToken,
      "X-Agy-Internal-Client-Ip": "203.0.113.10",
    });
    assert.notEqual(rValid1.status, 429);
    const rValid2 = await enrollReq({
      "X-Agy-Internal-Rl-Token": internalToken,
      "X-Agy-Internal-Client-Ip": "203.0.113.11",
    });
    assert.notEqual(rValid2.status, 429);
  });

  it("Task 4: anti-tamper allows allowlisted older build, rejects rollback & same-version mutation even with empty allowlist", async () => {
    const h = createHarness();
    const nowMs = h.getNowMs();
    seedFamily(h.sqlite, FAM_A, ADMIN_A, nowMs, 1);
    const trustedOldHash = "a".repeat(64);
    const hash1 = "1".repeat(64);
    const hash2 = "2".repeat(64);

    // Case A: allowlisted older build stays "verified"
    h.sqlite
      .prepare(`UPDATE families SET expected_client_hashes_json = ? WHERE family_id = ?`)
      .run(JSON.stringify([trustedOldHash]), FAM_A);
    const devOldAllowed = await h.enrollSignedDevice(
      FAM_A,
      "66666666-6666-4666-8666-666666666601",
      ADMIN_A,
    );
    const rAllowed = await devOldAllowed.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId: FAM_A,
        activeAccountBlindId: ADMIN_A,
        knownPolicyRevision: 1,
        clientIntegrity: {
          clientVersion: "0.7.9",
          manifestHash: trustedOldHash,
          hookSeq: 1,
          stateTamperCount: 0,
        },
        eventsBatch: [],
      },
    });
    assert.equal(rAllowed.status, 200);
    await h.dos.get(FAM_A)!.drainWaitUntils();
    const allowedRow = h.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(devOldAllowed.deviceId) as { integrity_status: string };
    assert.equal(allowedRow.integrity_status, "verified");

    // Case B: empty allowlist -> same-version mutation & rollback are both "mismatch"
    h.sqlite
      .prepare(`UPDATE families SET expected_client_hashes_json = '[]', policy_revision = policy_revision + 1 WHERE family_id = ?`)
      .run(FAM_A);
    const devMut = await h.enrollSignedDevice(
      FAM_A,
      "66666666-6666-4666-8666-666666666602",
      ADMIN_A,
    );
    const p1 = await devMut.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId: FAM_A,
        activeAccountBlindId: ADMIN_A,
        knownPolicyRevision: 0,
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: hash1,
          hookSeq: 1,
          stateTamperCount: 0,
        },
        eventsBatch: [],
      },
    });
    const n1 = ((await p1.json()) as { nextAttestNonce: string }).nextAttestNonce;
    h.advanceMs(2_000);
    const p2 = await devMut.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId: FAM_A,
        activeAccountBlindId: ADMIN_A,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: hash2,
          hookSeq: 2,
          stateTamperCount: 0,
          attestReplyNonce: n1,
        },
        eventsBatch: [],
      },
    });
    const n2 = ((await p2.json()) as { nextAttestNonce: string }).nextAttestNonce;
    await h.dos.get(FAM_A)!.drainWaitUntils();
    const mutRow = h.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(devMut.deviceId) as { integrity_status: string };
    assert.equal(mutRow.integrity_status, "mismatch");

    // Version rollback from HUB_VERSION -> 0.7.9 with untrusted hash
    h.advanceMs(2_000);
    await devMut.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId: FAM_A,
        activeAccountBlindId: ADMIN_A,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: "0.7.9",
          manifestHash: "3".repeat(64),
          hookSeq: 3,
          stateTamperCount: 0,
          attestReplyNonce: n2,
        },
        eventsBatch: [],
      },
    });
    await h.dos.get(FAM_A)!.drainWaitUntils();
    const alerts = h.sqlite
      .prepare(`SELECT detail_code FROM policy_violation_alerts WHERE family_id = ?`)
      .all(FAM_A) as Array<{ detail_code: string }>;
    assert.ok(alerts.some((a) => a.detail_code === "manifest_hash_mismatch"));
    assert.ok(alerts.some((a) => a.detail_code === "version_downgrade_untrusted_hash"));
  });

  it("Task 5 & 6: evicts restricted/paused members from chat & handoffs, and signals requiresEpochRotation on default-room removal", async () => {
    const h = createHarness();
    const nowMs = h.getNowMs();
    seedFamily(h.sqlite, FAM_A, ADMIN_A, nowMs, 1);
    h.sqlite
      .prepare(
        `INSERT INTO family_accounts (account_blind_id, family_id, role, access_policy, status, updated_at_ms)
         VALUES (?, ?, 'member', 'authorized', 'active', ?), (?, ?, 'member', 'authorized', 'active', ?)`,
      )
      .run(MEM_A, FAM_A, nowMs, MEM_A2, FAM_A, nowMs);

    const defRoomId = "77777777-7777-4777-8777-777777777701";
    const privRoomId = "77777777-7777-4777-8777-777777777702";
    assert.equal(
      (
        await createChatRoomInD1(h.db, {
          familyId: FAM_A,
          roomId: defRoomId,
          creatorAccountBlindId: ADMIN_A,
          e2eeRoomNameBlob: VALID_E2EE_BLOB,
          memberAccountBlindIds: [ADMIN_A, MEM_A, MEM_A2],
          isDefaultFamilyRoom: true,
          nowMs,
        })
      ).ok,
      true,
    );
    assert.equal(
      (
        await createChatRoomInD1(h.db, {
          familyId: FAM_A,
          roomId: privRoomId,
          creatorAccountBlindId: ADMIN_A,
          e2eeRoomNameBlob: VALID_E2EE_BLOB,
          memberAccountBlindIds: [ADMIN_A, MEM_A2],
          roomKeyWraps: [
            { accountBlindId: ADMIN_A, wrappedKeyBlob: VALID_SEALED_BLOB },
            { accountBlindId: MEM_A2, wrappedKeyBlob: VALID_SEALED_BLOB },
          ],
          nowMs,
        })
      ).ok,
      true,
    );

    const devMemA = await h.enrollSignedDevice(
      FAM_A,
      "88888888-8888-4888-8888-888888888801",
      MEM_A,
    );
    const preHandoff = await issueWebHandoffToken(h.db, PEPPER_PRIMARY, {
      familyId: FAM_A,
      accountBlindId: MEM_A,
      nowMs,
    });

    // Restrict MEM_A -> evicts chat memberships/wraps, bumps room key_version, blocks agent chat & web-handoff!
    const patchRes = await patchFamilyMember(h.db, PEPPER_PRIMARY, {
      familyId: FAM_A,
      accountBlindId: MEM_A,
      patch: { accessPolicy: "restricted" },
      nowMs,
    });
    assert.equal(patchRes.ok, true);
    const roomVer = h.sqlite
      .prepare(`SELECT key_version FROM chat_rooms WHERE room_id = ?`)
      .get(defRoomId) as { key_version: number };
    assert.equal(roomVer.key_version, 2);
    assert.equal(
      h.sqlite
        .prepare(`SELECT COUNT(*) AS c FROM chat_room_members WHERE account_blind_id = ?`)
        .get(MEM_A)!.c,
      0,
    );

    const rChat = await devMemA.signedFetch({
      method: "GET",
      path: `/api/v1/agent/chat/rooms?accountBlindId=${MEM_A}`,
    });
    assert.equal(rChat.status, 403);
    const rHandoff = await devMemA.signedFetch({
      method: "POST",
      path: "/api/v1/agent/web-handoff",
      body: { familyId: FAM_A, accountBlindId: MEM_A },
    });
    assert.equal(rHandoff.status, 403);

    // Issue a handoff token while authorized, then restrict before redeem -> 403 member_restricted
    await patchFamilyMember(h.db, PEPPER_PRIMARY, {
      familyId: FAM_A,
      accountBlindId: MEM_A2,
      patch: { accessPolicy: "authorized" },
      nowMs,
    });
    const tokA2 = await issueWebHandoffToken(h.db, PEPPER_PRIMARY, {
      familyId: FAM_A,
      accountBlindId: MEM_A2,
      nowMs,
    });
    h.sqlite
      .prepare(`UPDATE family_accounts SET access_policy = 'restricted' WHERE family_id = ? AND account_blind_id = ?`)
      .run(FAM_A, MEM_A2);
    const redeemDenied = await redeemWebHandoffToken(h.db, PEPPER_PRIMARY, {
      familyId: FAM_A,
      handoffToken: tokA2.handoffToken,
      nowMs,
    });
    assert.equal(redeemDenied.ok, false);
    if (!redeemDenied.ok) {
      assert.equal(redeemDenied.errorCode, "member_restricted");
    }
    // Pre-existing handoff token for MEM_A was purged on patchFamilyMember
    const redeemPurged = await redeemWebHandoffToken(h.db, PEPPER_PRIMARY, {
      familyId: FAM_A,
      handoffToken: preHandoff.handoffToken,
      nowMs,
    });
    assert.equal(redeemPurged.ok, false);

    // Restore MEM_A in default room and remove via DELETE -> requiresEpochRotation: true
    h.sqlite
      .prepare(`INSERT INTO chat_room_members (family_id, room_id, account_blind_id, joined_at_ms) VALUES (?, ?, ?, ?)`)
      .run(FAM_A, defRoomId, MEM_A, nowMs);
    const rDelDef = await worker.fetch(
      new Request(`https://agy.example.com/api/v1/dashboard/members/${MEM_A}`, {
        method: "DELETE",
        headers: {
          Host: "agy.example.com",
          "X-Agy-Admin-Token": ADMIN_TOKEN,
          "X-Agy-Family-Id": FAM_A,
          "X-Requested-With": "agy-fc-dashboard",
        },
      }),
      h.env,
    );
    assert.equal(rDelDef.status, 200);
    const delDefJson = (await rDelDef.json()) as { ok: boolean; requiresEpochRotation: boolean };
    assert.equal(delDefJson.ok, true);
    assert.equal(delDefJson.requiresEpochRotation, true);

    // Remove MEM_A2 (private room only, zero devices) -> requiresEpochRotation: false
    h.sqlite
      .prepare(`DELETE FROM chat_room_members WHERE family_id = ? AND room_id = ? AND account_blind_id = ?`)
      .run(FAM_A, defRoomId, MEM_A2);
    const remA2 = await removeFamilyMember(h.db, {
      familyId: FAM_A,
      accountBlindId: MEM_A2,
      nowMs,
    });
    assert.equal(remA2.ok, true);
    if (remA2.ok) {
      assert.equal(remA2.requiresEpochRotation, false);
    }
  });

  it("Task 7 & 8: supports LEGACY_SERVER_ACCESS_PEPPERS fallback & family-scoped access_login_hash", async () => {
    clearJwksCacheForTests();
    const h = createHarness({
      extraEnv: {
        LEGACY_SERVER_ACCESS_PEPPERS: PEPPER_LEGACY,
        CF_ACCESS_TEAM_DOMAIN: "example.cloudflareaccess.com",
        CF_ACCESS_AUD: "test-aud-multi-family",
      },
    });
    const nowMs = h.getNowMs();
    seedFamily(h.sqlite, FAM_A, ADMIN_A, nowMs, 1);
    seedFamily(h.sqlite, FAM_B, ADMIN_B, nowMs, null);

    // Same email registered in BOTH families using family-scoped hashes -> zero UNIQUE collision!
    const email = "shared-parent@example.com";
    const hashA = await computeAccessLoginHashHex(PEPPER_PRIMARY, email, FAM_A);
    const hashB = await computeAccessLoginHashHex(PEPPER_LEGACY, email, FAM_B);
    assert.notEqual(hashA, hashB);
    h.sqlite
      .prepare(`UPDATE family_accounts SET access_login_hash = ? WHERE family_id = ? AND account_blind_id = ?`)
      .run(hashA, FAM_A, ADMIN_A);
    h.sqlite
      .prepare(`UPDATE family_accounts SET access_login_hash = ? WHERE family_id = ? AND account_blind_id = ?`)
      .run(hashB, FAM_B, ADMIN_B);

    // Sign RS256 Access JWT for `shared-parent@example.com`
    const rsaKp = (await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const pubJwk = (await crypto.subtle.exportKey("jwk", rsaKp.publicKey)) as JsonWebKey;
    const makeJwt = async (subEmail: string) => {
      const hdr = bytesToBase64Url(utf8Bytes(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" })));
      const nowSec = Math.floor(nowMs / 1000);
      const pay = bytesToBase64Url(
        utf8Bytes(
          JSON.stringify({
            aud: ["test-aud-multi-family"],
            iss: "https://example.cloudflareaccess.com",
            email: subEmail,
            exp: nowSec + 3600,
            iat: nowSec,
          }),
        ),
      );
      const sig = new Uint8Array(
        await crypto.subtle.sign(
          { name: "RSASSA-PKCS1-v1_5" },
          rsaKp.privateKey,
          toArrayBuffer(utf8Bytes(`${hdr}.${pay}`)),
        ),
      );
      return `${hdr}.${pay}.${bytesToBase64Url(sig)}`;
    };
    h.env.__TEST_JWKS_FETCHER = async () =>
      new Response(JSON.stringify({ keys: [{ ...pubJwk, kid: "k1", kty: "RSA" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    const jwt = await makeJwt(email);
    const authFamA = await authenticateDashboardAccessRequest(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: { "Cf-Access-Jwt-Assertion": jwt, "X-Agy-Family-Id": FAM_A },
      }),
      h.env,
    );
    assert.equal(authFamA.ok, true);
    if (authFamA.ok && authFamA.principal.kind === "member") {
      assert.equal(authFamA.principal.familyId, FAM_A);
    }

    const authFamB = await authenticateDashboardAccessRequest(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: { "Cf-Access-Jwt-Assertion": jwt, "X-Agy-Family-Id": FAM_B },
      }),
      h.env,
    );
    assert.equal(authFamB.ok, true);
    if (authFamB.ok && authFamB.principal.kind === "member") {
      assert.equal(authFamB.principal.familyId, FAM_B);
    }

    // Explicit X-Agy-Family-Id must fail closed instead of falling back to another family's legacy unscoped row
    const legacyEmail = "legacy-only@example.com";
    const legacyUnscopedHash = await computeAccessLoginHashHex(PEPPER_LEGACY, legacyEmail);
    h.sqlite
      .prepare(`UPDATE family_accounts SET access_login_hash = ? WHERE family_id = ? AND account_blind_id = ?`)
      .run(legacyUnscopedHash, FAM_A, ADMIN_A);
    const legacyJwt = await makeJwt(legacyEmail);
    const wrongFamilyAuth = await authenticateDashboardAccessRequest(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: { "Cf-Access-Jwt-Assertion": legacyJwt, "X-Agy-Family-Id": FAM_B },
      }),
      h.env,
    );
    assert.equal(wrongFamilyAuth.ok, false);
    const rightFamilyLegacyAuth = await authenticateDashboardAccessRequest(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: { "Cf-Access-Jwt-Assertion": legacyJwt, "X-Agy-Family-Id": FAM_A },
      }),
      h.env,
    );
    assert.equal(rightFamilyLegacyAuth.ok, true);

    // PIN hash stored under LEGACY pepper verifies and auto-upgrades to primary pepper
    const legacyPinHash = await hashMemberPinPbkdf2(PEPPER_LEGACY, FAM_A, ADMIN_A, "654321");
    h.sqlite
      .prepare(
        `INSERT INTO family_member_identities (family_id, account_blind_id, pin_hash, updated_at_ms)
         VALUES (?, ?, ?, ?)`,
      )
      .run(FAM_A, ADMIN_A, legacyPinHash, nowMs);
    const vPin = await verifyMemberPinHash(
      [PEPPER_PRIMARY, PEPPER_LEGACY],
      FAM_A,
      ADMIN_A,
      "654321",
      legacyPinHash,
    );
    assert.equal(vPin.valid, true);
    assert.equal(vPin.needsUpgrade, true);
    const claim = await claimWebMemberSessionWithPin(h.db, h.env, {
      familyId: FAM_A,
      accountBlindId: ADMIN_A,
      memberPin: "654321",
      nowMs,
    });
    assert.equal(claim.ok, true);
    const upgradedPinRow = h.sqlite
      .prepare(`SELECT pin_hash FROM family_member_identities WHERE family_id = ? AND account_blind_id = ?`)
      .get(FAM_A, ADMIN_A) as { pin_hash: string };
    assert.notEqual(upgradedPinRow.pin_hash, legacyPinHash);
    const vPrimaryOnly = await verifyMemberPinHash(
      PEPPER_PRIMARY,
      FAM_A,
      ADMIN_A,
      "654321",
      upgradedPinRow.pin_hash,
    );
    assert.equal(vPrimaryOnly.valid, true);
    assert.equal(vPrimaryOnly.needsUpgrade, false);

    // Webhook secret encrypted under legacy pepper decrypts when WEBHOOK_ENCRYPTION_KEY is unset
    const sealedLegacy = await encryptServerSecret(
      { SERVER_ACCESS_PEPPER: PEPPER_LEGACY },
      "whsec-hello-legacy",
      "aad:1",
    );
    const decrypted = await decryptServerSecret(
      {
        SERVER_ACCESS_PEPPER: PEPPER_PRIMARY,
        LEGACY_SERVER_ACCESS_PEPPERS: PEPPER_LEGACY,
      },
      sealedLegacy,
      "aad:1",
    );
    assert.equal(decrypted, "whsec-hello-legacy");
  });

  it("Task 9: guards weekly live ledger against fast client clock > +7d span", async () => {
    const h = createHarness();
    const nowMs = h.getNowMs();
    seedFamily(h.sqlite, FAM_A, ADMIN_A, nowMs, 1);
    const doInst = createDoInstance(h.env, FAM_A);
    h.dos.set(FAM_A, doInst);

    const activeWeeklyReset = nowMs + 5 * 86_400_000;
    const bogusFastClockReset = nowMs + 7 * 86_400_000 + 3 * 3_600_000; // > +7d + 60m hysteresis

    // Pre-seed active weekly ledger row via internal invoke of applyLiveWindowDeltaSync
    const doAny = doInst.hub as unknown as {
      ensureSchema: () => void;
      applyLiveWindowDeltaSync: (
        acct: string,
        bucket: string,
        reset: number,
        cost: number,
        occMin: number,
        now: number,
        policy: Record<string, unknown>,
      ) => void;
    };
    doAny.ensureSchema();
    const dummyPolicy = {
      policyRevision: 1,
      priceCatalogVersion: 1,
      minClientVersion: null,
      expectedClientHashes: [],
      expectedHooksHashes: [],
      members: new Map(),
      calibrations: new Map(),
      poolFullMicroUsd: new Map(),
    };
    doAny.applyLiveWindowDeltaSync(ADMIN_A, "3p-weekly", activeWeeklyReset, 1_000_000, nowMs, nowMs, dummyPolicy);
    doAny.applyLiveWindowDeltaSync(ADMIN_A, "3p-weekly", bogusFastClockReset, 500_000, nowMs, nowMs, dummyPolicy);

    const rows = doInst.sqlite
      .prepare(`SELECT window_reset_at_ms, used_cost_micro_usd FROM window_ledger_live WHERE bucket_id = '3p-weekly'`)
      .all() as Array<{ window_reset_at_ms: number; used_cost_micro_usd: number }>;
    assert.equal(rows.length, 1, "Must align onto active weekly row instead of overwriting with bogus +7d reset");
    assert.equal(rows[0]!.window_reset_at_ms, activeWeeklyReset);
    assert.equal(rows[0]!.used_cost_micro_usd, 1_500_000);
  });

  it("Task 10: creates 0011 indexes, TTL-prunes all 10+ D1 tables, caps flushOnce at 128 rows & skips debit on fresh inserts", async () => {
    const recorded: string[] = [];
    const h = createHarness({ recordQueries: recorded });
    const nowMs = h.getNowMs();
    seedFamily(h.sqlite, FAM_A, ADMIN_A, nowMs, 1);

    // Verify all 8 indexes from 0011 exist
    const idxRows = h.sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
      .all() as Array<{ name: string }>;
    const idxNames = new Set(idxRows.map((r) => r.name));
    for (const expected of [
      "idx_family_accounts_family",
      "idx_devices_family_status",
      "idx_quota_override_grants_family_status_reset",
      "idx_quota_grant_votes_family_grant",
      "idx_enrollment_codes_family_expires",
      "idx_web_member_sessions_family_expires",
      "idx_web_handoff_tokens_family_expires",
      "idx_chat_rooms_family",
    ]) {
      assert.ok(idxNames.has(expected), `Missing index ${expected}`);
    }

    // Seed old rows across all TTL-pruned tables
    const old91 = nowMs - 91 * 86_400_000;
    const old31 = nowMs - 31 * 86_400_000;
    const old15 = nowMs - 15 * 86_400_000;
    const old8 = nowMs - 8 * 86_400_000;
    h.sqlite.prepare(`INSERT INTO usage_rollups_hourly VALUES (?, ?, ?, '3p-5h', 1, 10, 100, ?)`).run(FAM_A, old31, ADMIN_A, old31);
    h.sqlite.prepare(`INSERT INTO forensics_drop_snapshots VALUES ('s1', ?, '3p-5h', 5, 80, 5, '[]', ?)`).run(FAM_A, old15);
    h.sqlite.prepare(`INSERT INTO forensics_solo_samples VALUES ('ss1', ?, ?, '3p', '3p-5h', 5, 100, 10, 20, 2, 0, ?)`).run(FAM_A, ADMIN_A, old31);
    h.sqlite.prepare(`INSERT INTO forensics_events VALUES ('fe1', ?, ?, NULL, 'bucket.rollback', 'warn', '3p-5h', 'd', 1, ?)`).run(FAM_A, ADMIN_A, old91);
    h.sqlite.prepare(`INSERT INTO device_refresh_jobs VALUES ('j1', ?, 'dev1', NULL, NULL, 'expired', NULL, ?, NULL, NULL, ?, NULL, NULL, NULL, ?)`).run(FAM_A, old8, old8, old8);
    h.sqlite.prepare(`INSERT INTO owner_sealed_model_usage VALUES (?, 'daily', '2026-01-01', ?, '3p-5h', 's1.x', ?)`).run(FAM_A, ADMIN_A, old91);
    h.sqlite.prepare(`INSERT INTO owner_sealed_model_usage_v2 VALUES (?, ?, 'dev1', '3p-5h', ?, 's1.x', 'window', '', ?)`).run(FAM_A, ADMIN_A, old91, old91);
    h.sqlite.prepare(`INSERT INTO usage_bucket_high_water (family_id, account_blind_id, bucket_id, window_reset_at_ms, max_total_tokens, max_cost_micro_usd, max_steps_count, updated_at_ms) VALUES (?, ?, '3p-5h', ?, 10, 100, 1, ?)`).run(FAM_A, ADMIN_A, old91, old91);
    h.sqlite.prepare(`INSERT INTO session_watermarks (family_id, account_blind_id, session_digest, max_total_tokens, last_seen_at_ms) VALUES (?, ?, 'dig1', 10, ?)`).run(FAM_A, ADMIN_A, old91);
    h.sqlite.prepare(`INSERT INTO quota_override_grants (grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms, extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms) VALUES ('g1', ?, ?, '3p-5h', ?, 50000, 'approved', NULL, ?, ?)`).run(FAM_A, ADMIN_A, old91, old91, old91);
    h.sqlite.prepare(`INSERT INTO quota_grant_votes VALUES ('g1', ?, ?, 'approve', ?)`).run(FAM_A, ADMIN_A, old91);

    await pruneExpiredD1Records(h.db, FAM_A, nowMs);
    for (const tbl of [
      "usage_rollups_hourly",
      "forensics_drop_snapshots",
      "forensics_solo_samples",
      "forensics_events",
      "device_refresh_jobs",
      "owner_sealed_model_usage",
      "owner_sealed_model_usage_v2",
      "usage_bucket_high_water",
      "session_watermarks",
      "quota_override_grants",
      "quota_grant_votes",
    ]) {
      const c = (h.sqlite.prepare(`SELECT COUNT(*) AS c FROM ${tbl}`).get() as { c: number }).c;
      assert.equal(c, 0, `${tbl} should be pruned`);
    }

    // Verify flushOnce caps to 128 rows, re-arms 500ms alarm, and skips debit UPDATEs for is_amendment=0
    const doInst = createDoInstance(h.env, FAM_A);
    h.dos.set(FAM_A, doInst);
    await doInst.hub.fetch(
      new Request("https://do.internal/internal/notify-policy-updated", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familyId: FAM_A, policyRevision: 1, reason: "member_updated" }),
      }),
    );
    const ins = doInst.sqlite.prepare(
      `INSERT INTO pending_d1_flush (
         device_id, event_id, account_blind_id, bucket_id, day_key,
         occurred_minute_ms, window_reset_at_ms, latest_total_tokens,
         latest_cost_micro_usd, latest_pricing_status, e2ee_detail_blob,
         payload_hash, delta_steps_count, delta_total_tokens,
         delta_cost_micro_usd, delta_provisional, is_amendment
       ) VALUES ('dev1', ?, ?, '3p-5h', '2026-12-29', ?, ?, 100, 1000, 'priced', NULL, ?, 1, 100, 1000, 0, ?)`,
    );
    for (let i = 0; i < 140; i++) {
      ins.run(`ev-${i}`, ADMIN_A, nowMs, nowMs + 3_600_000, `h-${i}`, i === 0 ? 1 : 0);
    }
    recorded.length = 0;
    await doInst.hub.alarm();
    const remaining = (doInst.sqlite.prepare(`SELECT COUNT(*) AS c FROM pending_d1_flush`).get() as { c: number }).c;
    assert.equal(remaining, 12, "flushOnce must cap to 128 rows per run");
    assert.equal(doInst.getAlarmMs(), nowMs + 500, "flushOnce must re-arm 500ms alarm when rows remain");
    const debitUpdates = recorded.filter((q) => q.includes("FROM usage_events AS e"));
    // Exactly 1 row had is_amendment=1 -> 2 debit UPDATE statements (daily + hourly)
    assert.equal(debitUpdates.length, 2);

    // Lost-ACK replay regression test on a fresh is_amendment=0 row:
    // After D1 commits and throws before pending_d1_flush is cleared, retry MUST net zero.
    const replayInst = createDoInstance(h.env, FAM_B);
    await replayInst.hub.fetch(
      new Request("https://do.internal/internal/notify-policy-updated", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familyId: FAM_B, policyRevision: 1, reason: "member_updated" }),
      }),
    );
    replayInst.sqlite
      .prepare(
        `INSERT INTO pending_d1_flush (
           device_id, event_id, account_blind_id, bucket_id, day_key,
           occurred_minute_ms, window_reset_at_ms, latest_total_tokens,
           latest_cost_micro_usd, latest_pricing_status, e2ee_detail_blob,
           payload_hash, delta_steps_count, delta_total_tokens,
           delta_cost_micro_usd, delta_provisional, is_amendment
         ) VALUES ('dev-replay', 'ev-replay', ?, '3p-5h', '2026-12-29', ?, ?, 250, 2500, 'priced', NULL, 'hp-replay', 1, 250, 2500, 0, 0)`,
      )
      .run(ADMIN_B, nowMs, nowMs + 3_600_000);
    const origBatch = h.db.batch.bind(h.db);
    (h.db as unknown as { batch: typeof h.db.batch }).batch = async (stmts) => {
      await origBatch(stmts);
      throw new Error("simulated_lost_ack");
    };
    await assert.rejects(replayInst.hub.alarm(), /simulated_lost_ack/);
    (h.db as unknown as { batch: typeof h.db.batch }).batch = origBatch;
    await replayInst.hub.alarm();
    const replayTotals = [
      (h.sqlite.prepare(`SELECT COALESCE(SUM(total_tokens), 0) AS n FROM usage_events WHERE family_id = ?`).get(FAM_B) as { n: number }).n,
      (h.sqlite.prepare(`SELECT COALESCE(SUM(total_tokens), 0) AS n FROM usage_rollups_daily WHERE family_id = ?`).get(FAM_B) as { n: number }).n,
      (h.sqlite.prepare(`SELECT COALESCE(SUM(total_tokens), 0) AS n FROM usage_rollups_hourly WHERE family_id = ?`).get(FAM_B) as { n: number }).n,
    ];
    assert.deepEqual(replayTotals, [250, 250, 250]);
  });

  it("Task 11: canonicalizes dotted/hyphen pricing separators & stamps changed live rates with effectiveFromMs >= nowMs", async () => {
    const md = extractModelsDevMicroRates({
      anthropic: {
        models: {
          "claude-sonnet-4.5": { cost: { input: 3, output: 15 } },
        },
      },
      google: {
        models: {
          "gemini-3-1-pro": { cost: { input: 2, output: 12 } },
          "gemini-4-neon": { cost: { input: 3.25, output: 16 } },
        },
      },
    });
    assert.ok(md.some((r) => r.modelPattern === "claude-sonnet-4-5"));
    assert.ok(md.some((r) => r.modelPattern === "gemini-3.1-pro"));

    const ll = extractLiteLlmMicroRates({
      "anthropic/claude-opus-4.6": { input_cost_per_token: 0.000005, output_cost_per_token: 0.000025 },
      "google/gemini-2-5-flash": { input_cost_per_token: 0.0000003, output_cost_per_token: 0.0000025 },
    });
    assert.ok(ll.some((r) => r.modelPattern === "claude-opus-4-6"));
    assert.ok(ll.some((r) => r.modelPattern === "gemini-2.5-flash"));

    const h = createHarness();
    const nowMs = h.getNowMs();
    seedFamily(h.sqlite, FAM_A, ADMIN_A, nowMs, 1);
    seedFamily(h.sqlite, FAM_B, ADMIN_B, nowMs, null);

    const payload = {
      anthropic: { models: { "claude-sonnet-4.5": { cost: { input: 3.5, output: 17.5 } } } },
      google: {
        models: {
          "gemini-3-1-pro": { cost: { input: 2.2, output: 13 } },
          "gemini-4-neon": { cost: { input: 3.25, output: 16 } },
        },
      },
    };
    const r1 = await syncPricingCatalogWithD1(h.env, {
      force: true,
      source: "models.dev",
      nowMs,
      fetchFn: async () => new Response(JSON.stringify(payload), { status: 200 }),
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.updated, true);
    const stampedRow = h.sqlite
      .prepare(`SELECT effective_from_ms, in_micro_per_1m FROM price_catalog WHERE model_pattern = 'claude-sonnet-4-5' ORDER BY effective_from_ms DESC LIMIT 1`)
      .get() as { effective_from_ms: number; in_micro_per_1m: number };
    assert.equal(stampedRow.effective_from_ms, Math.max(1_735_689_600_000, nowMs));
    assert.equal(stampedRow.in_micro_per_1m, 3_500_000);

    // Both hosted families bumped!
    const famVers = h.sqlite
      .prepare(`SELECT price_catalog_version FROM families ORDER BY family_id ASC`)
      .all() as Array<{ price_catalog_version: number }>;
    assert.deepEqual(famVers.map((f) => f.price_catalog_version), [2, 2]);
  });
});
