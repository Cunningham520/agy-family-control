import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { clearJwksCacheForTests } from "../src/access-jwt.ts";
import {
  EMPTY_BODY_SHA256_HEX,
  buildCanonicalSignatureString,
} from "../src/auth-ed25519.ts";
import {
  getFamilyV2Keys,
  listFamilyWebhooks,
  upsertFamilyV2Keys,
} from "../src/d1-storage.ts";
import { FamilyHubDO } from "../src/family-hub-do.ts";
import {
  evaluateDropIntersectionScores,
  evaluateZeroPiiSoloRateSamples,
} from "../src/forensics.ts";
import worker from "../src/index.ts";
import { HUB_VERSION } from "../src/security.ts";
import {
  type Env,
  bytesToBase64Url,
  formatZeroPiiWebhookPayload,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
  validateWebhookTargetUrl,
} from "../src/types.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = resolve(__dirname, "..");
const MIGRATIONS_DIR = resolve(PACKAGE_ROOT, "migrations");

const MIGRATION_FILES = [
  "0001_init.sql",
  "0002_v2_family_upgrade.sql",
  "0003_v4_family_upgrade.sql",
  "0004_v5_roster_integrity_fairness.sql",
  "0005_key_continuity.sql",
  "0006_v7_hardening_forensics.sql",
  "0007_v8_dynamic_elastic_quota_calibration.sql",
] as const;

const VALID_E2EE_BLOB = `v1.${"A".repeat(16)}.${"B".repeat(32)}`;
const VALID_SEALED_BLOB = `s1.${"C".repeat(64)}.${"D".repeat(16)}.${"E".repeat(32)}`;

// ============================================================================
// Minimal WebSocketPair + Node SQLite D1 & DO Harness
// ============================================================================

class MockWsEndpoint {
  public peer: MockWsEndpoint | null = null;
  public receivedFrames: string[] = [];
  public closed = false;
  public closeCode = 0;
  public closeReason = "";

  public send(data: string | ArrayBuffer): void {
    if (this.closed) throw new Error("WebSocket already closed");
    const text =
      typeof data === "string" ? data : new TextDecoder().decode(data);
    if (this.peer && !this.peer.closed) {
      this.peer.receivedFrames.push(text);
    }
  }

  public close(code = 1000, reason = ""): void {
    this.closed = true;
    this.closeCode = code;
    this.closeReason = reason;
    if (this.peer && !this.peer.closed) {
      this.peer.closed = true;
      this.peer.closeCode = code;
      this.peer.closeReason = reason;
    }
  }
}

if (
  typeof (globalThis as Record<string, unknown>).WebSocketRequestResponsePair ===
  "undefined"
) {
  (globalThis as Record<string, unknown>).WebSocketRequestResponsePair = class {
    public readonly request: string;
    public readonly response: string;
    constructor(req: string, resp: string) {
      this.request = req;
      this.response = resp;
    }
  };
}

if (typeof (globalThis as Record<string, unknown>).WebSocketPair === "undefined") {
  (globalThis as Record<string, unknown>).WebSocketPair = class {
    public readonly 0: WebSocket;
    public readonly 1: WebSocket;
    constructor() {
      const client = new MockWsEndpoint();
      const server = new MockWsEndpoint();
      client.peer = server;
      server.peer = client;
      this[0] = client as unknown as WebSocket;
      this[1] = server as unknown as WebSocket;
    }
  };
}

class MockD1Stmt {
  private readonly db: MockD1Db;
  public readonly sqlText: string;
  private readonly bound: SQLInputValue[];

  constructor(db: MockD1Db, sqlText: string, bound: SQLInputValue[] = []) {
    this.db = db;
    this.sqlText = sqlText;
    this.bound = bound;
  }

  public bind(...values: unknown[]): D1PreparedStatement {
    return new MockD1Stmt(
      this.db,
      this.sqlText,
      values.map((v) =>
        v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : (v as SQLInputValue),
      ),
    ) as unknown as D1PreparedStatement;
  }

  public async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const res = await this.all<Record<string, unknown>>();
    const row = res.results?.[0] ?? null;
    if (!row) return null;
    if (typeof colName === "string") return (row[colName] as T | undefined) ?? null;
    return row as unknown as T;
  }

  public async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const stmt = this.db.sqlite.prepare(this.sqlText);
    const rows = (
      this.bound.length > 0 ? stmt.all(...this.bound) : stmt.all()
    ) as Array<Record<string, unknown>>;
    return {
      success: true,
      results: rows.map((r) => ({ ...r })) as T[],
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: rows.length,
        rows_written: 0,
        last_row_id: 0,
        changed_db: false,
        changes: 0,
      },
    };
  }

  public async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const stmt = this.db.sqlite.prepare(this.sqlText);
    const r = this.bound.length > 0 ? stmt.run(...this.bound) : stmt.run();
    const changes = Number(r.changes ?? 0);
    return {
      success: true,
      results: [],
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: 0,
        rows_written: changes,
        last_row_id: Number(r.lastInsertRowid ?? 0),
        changed_db: changes > 0,
        changes,
      },
    };
  }

  public async raw<T = unknown[]>(): Promise<T[]> {
    const res = await this.all<Record<string, unknown>>();
    return (res.results ?? []).map((r) => Object.values(r) as unknown as T);
  }
}

class MockD1Db {
  public readonly sqlite: DatabaseSync;
  constructor(sqlInit: string) {
    this.sqlite = new DatabaseSync(":memory:");
    this.sqlite.exec(sqlInit);
  }
  public prepare(query: string): D1PreparedStatement {
    return new MockD1Stmt(this, query) as unknown as D1PreparedStatement;
  }
  public async batch<T = unknown>(
    statements: D1PreparedStatement[],
  ): Promise<D1Result<T>[]> {
    this.sqlite.exec("SAVEPOINT d1_batch_v7");
    try {
      const out: D1Result<T>[] = [];
      for (const st of statements) {
        const trimmed = (st as unknown as MockD1Stmt).sqlText.trim().toUpperCase();
        if (trimmed.startsWith("SELECT") || /\bRETURNING\b/i.test(trimmed)) {
          out.push(await st.all<T>());
        } else {
          out.push(await st.run<T>());
        }
      }
      this.sqlite.exec("RELEASE SAVEPOINT d1_batch_v7");
      return out;
    } catch (err) {
      this.sqlite.exec("ROLLBACK TO SAVEPOINT d1_batch_v7");
      this.sqlite.exec("RELEASE SAVEPOINT d1_batch_v7");
      throw err;
    }
  }
  public async exec(query: string): Promise<D1ExecResult> {
    this.sqlite.exec(query);
    return { count: 1, duration: 0.1 };
  }
}

class MockDoEntry {
  public readonly id: DurableObjectId;
  public readonly instance: FamilyHubDO;
  public readonly sqlite: DatabaseSync;
  public readonly kv = new Map<string, unknown>();
  public readonly sockets = new Map<MockWsEndpoint, string[]>();
  private readonly waitUntils: Promise<unknown>[] = [];

  constructor(name: string, env: Env) {
    this.sqlite = new DatabaseSync(":memory:");
    this.id = {
      name,
      toString: () => `do:${name}`,
      equals: (other: DurableObjectId) => other.toString() === `do:${name}`,
    };

    const sqlStorage = {
      exec: <T = Record<string, unknown>>(query: string, ...bindings: unknown[]) => {
        const stmt = this.sqlite.prepare(query);
        const norm = bindings.map((v) =>
          v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : (v as SQLInputValue),
        );
        const upper = query.trim().toUpperCase();
        const isQuery =
          upper.startsWith("SELECT") ||
          upper.startsWith("PRAGMA") ||
          /\bRETURNING\b/i.test(query);
        const rows = isQuery
          ? ((norm.length > 0 ? stmt.all(...norm) : stmt.all()) as Array<Record<string, unknown>>).map(
              (r) => ({ ...r }) as T,
            )
          : (() => {
              if (norm.length > 0) stmt.run(...norm);
              else stmt.run();
              return [] as T[];
            })();
        return {
          toArray: () => rows,
          one: () => rows[0],
          [Symbol.iterator]: () => rows[Symbol.iterator](),
        };
      },
    };

    let txDepth = 0;
    let scheduledAlarmMs: number | null = null;
    const state = {
      id: this.id,
      storage: {
        sql: sqlStorage,
        get: async <T>(key: string) => this.kv.get(key) as T | undefined,
        put: async (key: string, val: unknown) => {
          this.kv.set(key, val);
        },
        delete: async (key: string) => this.kv.delete(key),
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
          this.sqlite.exec(`SAVEPOINT ${sp}`);
          try {
            const res = fn();
            this.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
            return res;
          } catch (err) {
            this.sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
            this.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
            throw err;
          } finally {
            txDepth -= 1;
          }
        },
      },
      waitUntil: (p: Promise<unknown>) => {
        this.waitUntils.push(Promise.resolve(p).catch(() => {}));
      },
      setWebSocketAutoResponse: () => {},
      acceptWebSocket: (ws: WebSocket, tags?: string[]) => {
        this.sockets.set(ws as unknown as MockWsEndpoint, [...(tags ?? [])]);
      },
      getWebSockets: (tag?: string) => {
        const active: WebSocket[] = [];
        for (const [ep, tags] of this.sockets.entries()) {
          if (ep.closed) {
            this.sockets.delete(ep);
            continue;
          }
          if (!tag || tags.includes(tag)) active.push(ep as unknown as WebSocket);
        }
        return active;
      },
      getTags: (ws: WebSocket) =>
        this.sockets.get(ws as unknown as MockWsEndpoint) ?? [],
    } as unknown as DurableObjectState;

    this.instance = new FamilyHubDO(state, env);
  }

  public async drainWaitUntils(): Promise<void> {
    while (this.waitUntils.length > 0) {
      await Promise.allSettled(this.waitUntils.splice(0));
    }
  }
}

class MockDoNamespace {
  public readonly entries = new Map<string, MockDoEntry>();
  private envRef!: Env;
  public bindEnv(env: Env): void {
    this.envRef = env;
  }
  public idFromName(name: string): DurableObjectId {
    return {
      name,
      toString: () => `do:${name}`,
      equals: (other: DurableObjectId) => other.toString() === `do:${name}`,
    };
  }
  public getEntry(name: string): MockDoEntry {
    let e = this.entries.get(name);
    if (!e) {
      e = new MockDoEntry(name, this.envRef);
      this.entries.set(name, e);
    }
    return e;
  }
  public get(id: DurableObjectId): DurableObjectStub {
    const name = id.name ?? id.toString().replace(/^do:/, "");
    const entry = this.getEntry(name);
    return {
      id: entry.id,
      name,
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const req = input instanceof Request ? input : new Request(String(input), init);
        return await entry.instance.fetch(req);
      },
    } as unknown as DurableObjectStub;
  }
}

async function createV7Harness(opts?: {
  upToMigration?: number;
  envOverrides?: Partial<Env>;
}) {
  clearJwksCacheForTests();
  const count = opts?.upToMigration ?? MIGRATION_FILES.length;
  const sqlInit = MIGRATION_FILES.slice(0, count)
    .map((f) => readFileSync(resolve(MIGRATIONS_DIR, f), "utf8"))
    .join("\n");
  const d1 = new MockD1Db(sqlInit);
  const doNs = new MockDoNamespace();
  let nowMs = 1_765_400_000_000;

  const webhookDeliveries: Array<{
    url: string;
    body: string;
    headers: Record<string, string>;
    hasSignal: boolean;
  }> = [];
  let webhookResponder: (url: string, init?: RequestInit) => Response = () =>
    new Response(JSON.stringify({ ok: true, errcode: 0, code: 0 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  const adminToken = "v7-test-admin-token-high-entropy-secret-32b";
  const env: Env = {
    DB: d1 as unknown as D1Database,
    FAMILY_HUB: doNs as unknown as DurableObjectNamespace,
    DASHBOARD_HOST: "agy.example.com",
    AGENT_API_HOST: "agy-api.example.com",
    SERVER_ACCESS_PEPPER: "v7-test-pepper-high-entropy-secret-32bytes",
    EPHEMERAL_RL_SECRET: "v7-test-rl-secret-high-entropy-32bytes",
    WEBHOOK_ENCRYPTION_KEY: "v7-test-webhook-encryption-key-32bytes",
    DASHBOARD_ADMIN_TOKEN: adminToken,
    __TEST_NOW_MS: () => nowMs,
    __TEST_WEBHOOK_FETCHER: async (url, init) => {
      const hdrs: Record<string, string> = {};
      if (init?.headers && typeof init.headers === "object") {
        for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
          hdrs[k] = String(v);
        }
      }
      webhookDeliveries.push({
        url,
        body: typeof init?.body === "string" ? init.body : "",
        headers: hdrs,
        hasSignal: Boolean(init?.signal),
      });
      return webhookResponder(url, init);
    },
    ...(opts?.envOverrides ?? {}),
  };
  doNs.bindEnv(env);

  const adminHdr = { "X-Agy-Admin-Token": adminToken };

  async function dashFetch(
    method: string,
    path: string,
    options?: {
      headers?: Record<string, string>;
      body?: unknown;
      scheme?: "https" | "http";
      host?: string;
      omitOrigin?: boolean;
    },
  ) {
    const scheme = options?.scheme ?? "https";
    const host = options?.host ?? env.DASHBOARD_HOST;
    const isMut = method !== "GET" && method !== "HEAD";
    const headers: Record<string, string> = {
      Host: host,
      ...(isMut
        ? {
            "X-Requested-With": "agy-fc-dashboard",
            "Content-Type": "application/json",
            ...(options?.omitOrigin ? {} : { Origin: `${scheme}://${host}` }),
          }
        : {}),
      ...(options?.headers ?? {}),
    };
    return await worker.fetch(
      new Request(`${scheme}://${host}${path}`, {
        method,
        headers,
        body:
          isMut && options?.body !== undefined
            ? JSON.stringify(options.body)
            : undefined,
      }),
      env,
    );
  }

  async function enrollDevice(params: {
    deviceId: string;
    boundAccountBlindId?: string;
    scheme?: "https" | "http";
    host?: string;
  }) {
    const codeResp = await dashFetch("POST", "/api/v1/dashboard/enroll-code", {
      headers: adminHdr,
      body: {
        ttlSeconds: 3600,
        ...(params.boundAccountBlindId
          ? { boundAccountBlindId: params.boundAccountBlindId }
          : {}),
      },
    });
    assert.equal(codeResp.status, 200);
    const { enrollmentCode } = (await codeResp.json()) as { enrollmentCode: string };

    const kp = (await crypto.subtle.generateKey("Ed25519", true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const spki = new Uint8Array(await crypto.subtle.exportKey("spki", kp.publicKey));
    const publicKeySpkiB64 = Buffer.from(spki).toString("base64");
    const agentHost = params.host ?? env.AGENT_API_HOST;

    const enrollResp = await worker.fetch(
      new Request(`https://${agentHost}/api/v1/agent/enroll`, {
        method: "POST",
        headers: { Host: agentHost, "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: params.deviceId,
          publicKeySpkiB64,
        }),
      }),
      env,
    );
    assert.equal(enrollResp.status, 200);
    const enrollJson = (await enrollResp.json()) as Record<string, unknown>;

    let nonceSeq = 0;
    async function signedFetch(reqOpts: {
      method: string;
      path: string;
      body?: unknown;
      extraHeaders?: Record<string, string>;
      scheme?: "https" | "http";
      host?: string;
    }) {
      nonceSeq += 1;
      const bodyStr = reqOpts.body !== undefined ? JSON.stringify(reqOpts.body) : "";
      const bodyBytes = utf8Bytes(bodyStr);
      const bodySha =
        bodyBytes.byteLength > 0 ? await sha256Hex(bodyBytes) : EMPTY_BODY_SHA256_HEX;
      const nonce = `v7-nonce-${params.deviceId.slice(0, 8)}-${nonceSeq}-${nowMs}`;
      const ts = String(nowMs);
      const canonical = buildCanonicalSignatureString({
        method: reqOpts.method,
        pathAndQuery: reqOpts.path,
        deviceId: params.deviceId,
        timestampMs: ts,
        nonce,
        bodySha256Hex: bodySha,
      });
      const sig = new Uint8Array(
        await crypto.subtle.sign("Ed25519", kp.privateKey, toArrayBuffer(utf8Bytes(canonical))),
      );
      const targetHost = reqOpts.host ?? agentHost;
      const targetScheme = reqOpts.scheme ?? "https";
      return await worker.fetch(
        new Request(`${targetScheme}://${targetHost}${reqOpts.path}`, {
          method: reqOpts.method,
          headers: {
            Host: targetHost,
            "Content-Type": "application/json",
            "X-Agy-Device-Id": params.deviceId,
            "X-Agy-Timestamp": ts,
            "X-Agy-Nonce": nonce,
            "X-Agy-Signature": bytesToBase64Url(sig),
            ...(reqOpts.extraHeaders ?? {}),
          },
          body: reqOpts.method === "GET" || reqOpts.method === "DELETE" ? undefined : bodyStr,
        }),
        env,
      );
    }

    return {
      deviceId: params.deviceId,
      enrollJson,
      signedFetch,
      privateKey: kp.privateKey,
    };
  }

  return {
    d1,
    doNs,
    env,
    adminToken,
    adminHdr,
    webhookDeliveries,
    setWebhookResponder: (fn: (url: string, init?: RequestInit) => Response) => {
      webhookResponder = fn;
    },
    getNowMs: () => nowMs,
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
    dashFetch,
    enrollDevice,
  };
}

// ============================================================================
// Test Suite: v0.7.0 Hardening, Security, Forensics, Pricing & Single-Origin
// ============================================================================

describe("packages/cf-hub v0.7.0 Hardening, Forensics, Pricing & Portability Suite", () => {
  it("1. enforces P0-1 HTTPS redirect (308) / reject (403) + Agent HSTS, P0-2 auth-gated wrappedDataKeyBlob, P0-3 Dashboard WS CSWSH Origin guard, and P1-11 Access Edge & error boundary", async () => {
    const h = await createV7Harness();
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");

    // P0-1: Cleartext HTTP on Dashboard -> 308 Permanent Redirect to https://
    const httpDash = await h.dashFetch("GET", "/app.js", { scheme: "http" });
    assert.equal(httpDash.status, 308);
    assert.equal(httpDash.headers.get("Location"), "https://agy.example.com/app.js");
    assert.ok(httpDash.headers.get("Strict-Transport-Security")?.includes("max-age=63072000"));

    // P0-1: Cleartext HTTP on Agent API -> 403 {"error":"https_required"} + HSTS!
    const httpAgent = await worker.fetch(
      new Request("http://agy-api.example.com/api/v1/agent/enroll", {
        method: "POST",
        headers: { Host: "agy-api.example.com" },
        body: "{}",
      }),
      h.env,
    );
    assert.equal(httpAgent.status, 403);
    assert.equal(((await httpAgent.json()) as { error: string }).error, "https_required");
    assert.ok(httpAgent.headers.get("Strict-Transport-Security")?.includes("max-age=63072000"));

    // P0-1: ALLOW_INSECURE_HTTP_FOR_TESTS="true" allows HTTP for local test harnesses
    const httpAllowed = await worker.fetch(
      new Request("http://agy.example.com/api/v1/dashboard/family-info", {
        headers: { Host: "agy.example.com" },
      }),
      { ...h.env, ALLOW_INSECURE_HTTP_FOR_TESTS: "true" },
    );
    assert.equal(httpAllowed.status, 200);

    // Bootstrap family + Dual Keys with wrappedDataKeyBlob
    const familyId = "77777777-1111-4111-8111-111111111111";
    const alice = "a".repeat(64);
    const boot1 = await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    assert.equal(boot1.status, 201);

    // P1-13: Singleton bootstrap guard rejects second bootstrap (409)
    const boot2 = await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: {
        familyId: "77777777-2222-4222-8222-222222222222",
        adminAccountBlindId: "b".repeat(64),
        privacyMode: "e2ee_strict",
      },
    });
    assert.equal(boot2.status, 409);

    const famKeys = await coreCrypto.deriveFamilyKeys("passkey-v7-high-entropy-1", familyId, 10_000);
    const ownKeys = await coreCrypto.deriveOwnerKeys("ownerkey-v7-high-entropy-1", familyId, 10_000);
    const ecdh = await coreCrypto.generateOwnerAsymmetricKeyPair();
    const wrappedBlob = await coreCrypto.wrapSecretWithOwnerKey(
      famKeys.kE2ee,
      { familyKey: "data-root-secret-v1" },
      "family_data_key",
      familyId,
    );
    const v2Setup = await h.dashFetch("POST", "/api/v1/dashboard/v2-keys", {
      headers: h.adminHdr,
      body: {
        wrappedDataKeyBlob: wrappedBlob,
        memberAuthProofHex: famKeys.memberAuthProofHex,
        ownerAuthProofHex: ownKeys.ownerAuthProofHex,
        adminPublicKeySpkiB64: ecdh.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: VALID_E2EE_BLOB,
        wrappedFamilyKeyForOwnerBlob: VALID_E2EE_BLOB,
      },
    });
    assert.equal(v2Setup.status, 200);

    // P0-2: Unauthenticated /family-info MUST NOT leak wrappedDataKeyBlob!
    const famInfo = await h.dashFetch("GET", "/api/v1/dashboard/family-info");
    assert.equal(famInfo.status, 200);
    const famInfoJson = (await famInfo.json()) as Record<string, unknown>;
    assert.equal(famInfoJson.familyId, familyId);
    assert.equal(famInfoJson.v2KeysConfigured, true);
    assert.equal("wrappedDataKeyBlob" in famInfoJson, false);

    // P0-2: Unauthenticated GET /api/v1/agent/enrollment-key MUST return 401!
    const unauthKey = await worker.fetch(
      new Request(`https://agy-api.example.com/api/v1/agent/enrollment-key?familyId=${familyId}`, {
        headers: { Host: "agy-api.example.com" },
      }),
      h.env,
    );
    assert.equal(unauthKey.status, 401);

    // P0-2: Post-auth /summary AND /family-keys return wrappedDataKeyBlob + keyEpochs
    const summaryResp = await h.dashFetch("GET", "/api/v1/dashboard/summary", {
      headers: { "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
    });
    assert.equal(summaryResp.status, 200);
    const summaryJson = (await summaryResp.json()) as {
      wrappedDataKeyBlob: string;
      keyEpochs: Array<{ epoch: number }>;
    };
    assert.equal(summaryJson.wrappedDataKeyBlob, wrappedBlob);
    assert.equal(summaryJson.keyEpochs.length, 1);
    const guide = (lang: string, headers: Record<string, string> = {}) =>
      h.dashFetch("GET", "/api/v1/dashboard/admin-guide?lang=" + lang, { headers });
    const owner = { "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex };
    const member = { "X-Agy-Family-Proof": famKeys.memberAuthProofHex };
    assert.equal((await guide("en")).status, 401);
    assert.equal((await guide("en", owner)).status, 404);
    const requested: string[] = [];
    h.env.ADMIN_GUIDES = { async get(key) { requested.push(key); return { body: "%PDF-" + key }; } };
    for (const lang of ["en", "zh-CN"]) {
      assert.equal((await guide(lang, member)).status, 403);
      const pdf = await guide(lang, owner);
      assert.equal(pdf.status, 200);
      assert.equal(pdf.headers.get("content-type"), "application/pdf");
      assert.match(pdf.headers.get("cache-control")!, /no-store/);
      assert.equal(await pdf.text(), "%PDF-admin-" + lang + ".pdf");
    }
    assert.equal((await guide("fr", owner)).status, 400);
    assert.deepEqual(requested, ["admin-en.pdf", "admin-zh-CN.pdf"]);
    const access = (action:string) => h.dashFetch("POST", "/api/v1/dashboard/view-access", {
      headers:{"X-Agy-Owner-Proof":ownKeys.ownerAuthProofHex},body:{action},
    });
    const issue = await access("issue");
    assert.equal(issue.status,200);
    const {code} = await issue.json() as {code:string};
    const preview = (id:string) => h.dashFetch("GET", "/api/v1/dashboard/usage-preview", {
      headers: {"X-Agy-View-Code":code,"X-Agy-View-Family":id},
    });
    assert.equal((await preview("99999999-9999-4999-8999-999999999999")).status,403);
    const view = await preview(familyId);
    assert.equal(view.status,200);
    const previewBody = await view.json() as Record<string,unknown>;
    assert.equal(previewBody.familyId,familyId);
    assert.deepEqual(Object.keys(previewBody).sort(),["buckets","familyId","online","serverTimeMs","steps","todayKey","tokens"]);
    assert.equal((await access("revoke")).status,200);
    assert.equal((await preview(familyId)).status,403);
    const wrongDevice = await h.dashFetch("POST", "/api/v1/dashboard/devices", {
      headers:{"X-Agy-Owner-Proof":ownKeys.ownerAuthProofHex},
      body:{action:"request_refresh",deviceId:"00000000-1111-4111-8111-000000000000"},
    });
    assert.equal(wrongDevice.status,404);


    const famKeysResp = await h.dashFetch("GET", "/api/v1/dashboard/family-keys", {
      headers: { "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
    });
    assert.equal(famKeysResp.status, 200);
    assert.equal(
      ((await famKeysResp.json()) as { wrappedDataKeyBlob: string }).wrappedDataKeyBlob,
      wrappedBlob,
    );

    // P0-2: POST /agent/enroll returns wrappedDataKeyBlob AND authenticated GET /agent/enrollment-key succeeds
    const dev = await h.enrollDevice({
      deviceId: "77777777-3333-4333-8333-333333333333",
      boundAccountBlindId: alice,
    });
    assert.equal(dev.enrollJson.wrappedDataKeyBlob, wrappedBlob);
    const authKey = await dev.signedFetch({
      method: "GET",
      path: `/api/v1/agent/enrollment-key?familyId=${familyId}`,
    });
    assert.equal(authKey.status, 200);
    assert.equal(
      ((await authKey.json()) as { wrappedDataKeyBlob: string }).wrappedDataKeyBlob,
      wrappedBlob,
    );

    // P0-3: Dashboard WS CSWSH — missing Origin -> 403, evil Origin -> 403, http:// Origin -> 403, exact https:// -> 101/200
    const wsNoOrigin = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/ws", {
        headers: { Host: "agy.example.com", Upgrade: "websocket", ...h.adminHdr },
      }),
      h.env,
    );
    assert.equal(wsNoOrigin.status, 403);
    assert.equal(((await wsNoOrigin.json()) as { error: string }).error, "origin_required");

    const wsEvilOrigin = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/ws", {
        headers: {
          Host: "agy.example.com",
          Origin: "https://evil.example.org",
          Upgrade: "websocket",
          ...h.adminHdr,
        },
      }),
      h.env,
    );
    assert.equal(wsEvilOrigin.status, 403);

    const wsHttpOrigin = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/ws", {
        headers: {
          Host: "agy.example.com",
          Origin: "http://agy.example.com",
          Upgrade: "websocket",
          ...h.adminHdr,
        },
      }),
      h.env,
    );
    assert.equal(wsHttpOrigin.status, 403);

    const wsGoodOrigin = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/ws", {
        headers: {
          Host: "agy.example.com",
          Origin: "https://agy.example.com",
          Upgrade: "websocket",
          "Sec-WebSocket-Protocol": "agy-fc-dash-v2",
          ...h.adminHdr,
        },
      }),
      h.env,
    );
    assert.equal(wsGoodOrigin.headers.get("Sec-WebSocket-Protocol"), "agy-fc-dash-v2");

    // P1-11: Tighten mutation Origin guard to exact scheme+host (reject http:// origin on https:// mutation!)
    const mutBadScheme = await h.dashFetch("POST", "/api/v1/dashboard/enroll-code", {
      headers: { ...h.adminHdr, Origin: "http://agy.example.com" },
      body: { ttlSeconds: 3600 },
    });
    assert.equal(mutBadScheme.status, 403);

    // P1-11: REQUIRE_CLOUDFLARE_ACCESS_EDGE="true" gates BOTH static shell AND /family-info!
    const edgeEnv: Env = {
      ...h.env,
      REQUIRE_CLOUDFLARE_ACCESS_EDGE: "true",
      CF_ACCESS_TEAM_DOMAIN: "example.cloudflareaccess.com",
      CF_ACCESS_AUD: "1".repeat(64),
    };
    const edgeShell = await worker.fetch(
      new Request("https://agy.example.com/", { headers: { Host: "agy.example.com" } }),
      edgeEnv,
    );
    assert.equal(edgeShell.status, 401);
    const edgeInfo = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/family-info", {
        headers: { Host: "agy.example.com" },
      }),
      edgeEnv,
    );
    assert.equal(edgeInfo.status, 401);

    // P1-11: Top-level fetch() error boundary returns sanitized 500 JSON (never crashes raw!)
    const brokenDbEnv: Env = {
      ...h.env,
      DB: {
        prepare() {
          throw new Error("Simulated secret DB stack detail");
        },
      } as unknown as D1Database,
    };
    const errResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/family-info", {
        headers: { Host: "agy.example.com" },
      }),
      brokenDbEnv,
    );
    assert.equal(errResp.status, 500);
    const errText = await errResp.text();
    assert.equal(JSON.parse(errText).error, "internal_error");
    assert.equal(errText.includes("Simulated secret"), false);
  });

  it("2. enforces P0-5 L2/L4 anti-tamper (attestReplyNonce, hooksConfigHash, omitted clientIntegrity), P1-5 multi-member hook_bypass_suspect fix, P1-4 Agent WS revocation, and P1-6 web-only pluginInstalled fix", async () => {
    const h = await createV7Harness();
    const familyId = "77777777-4444-4444-8444-444444444444";
    const alice = "1".repeat(64);
    const bob = "2".repeat(64);
    const trustedHash = "f".repeat(64);
    const hooksHash = "e".repeat(64);

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: h.adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });
    await h.dashFetch("PUT", "/api/v1/dashboard/integrity-hashes", {
      headers: h.adminHdr,
      body: { expectedClientHashes: [trustedHash] },
    });
    // Set expected_hooks_hashes_json for hooksConfigHash verification
    h.d1.sqlite
      .prepare(`UPDATE families SET expected_hooks_hashes_json = ? WHERE family_id = ?`)
      .run(JSON.stringify([hooksHash]), familyId);

    // P1-6: Web-only Dashboard WS for Bob MUST NOT mark Bob as pluginInstalled = true!
    const bobPin = await h.dashFetch("POST", "/api/v1/dashboard/member-pin", {
      headers: h.adminHdr,
      body: { accountBlindId: bob, memberPin: "654321" },
    });
    assert.equal(bobPin.status, 200);
    // P1-13: member-pin wrote admin_audit_events!
    const pinAudit = h.d1.sqlite
      .prepare(`SELECT action_enum FROM admin_audit_events WHERE target_id = ? AND action_enum = 'member_pin_updated'`)
      .get(bob) as { action_enum: string } | undefined;
    assert.equal(pinAudit?.action_enum, "member_pin_updated");

    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");
    const famKeys = await coreCrypto.deriveFamilyKeys("passkey-p1-6-test", familyId, 10_000);
    const ownKeys = await coreCrypto.deriveOwnerKeys("ownerkey-p1-6-test", familyId, 10_000);
    const ecdh = await coreCrypto.generateOwnerAsymmetricKeyPair();
    await h.dashFetch("POST", "/api/v1/dashboard/v2-keys", {
      headers: h.adminHdr,
      body: {
        memberAuthProofHex: famKeys.memberAuthProofHex,
        ownerAuthProofHex: ownKeys.ownerAuthProofHex,
        adminPublicKeySpkiB64: ecdh.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: VALID_E2EE_BLOB,
        wrappedFamilyKeyForOwnerBlob: VALID_E2EE_BLOB,
      },
    });
    const bobClaim = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
      headers: { "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
      body: { accountBlindId: bob, memberPin: "654321" },
    });
    const { sessionToken: bobSess } = (await bobClaim.json()) as { sessionToken: string };
    const proofB64 = Buffer.from(
      JSON.stringify({ k: "family", v: famKeys.memberAuthProofHex, s: bobSess }),
    ).toString("base64url");
    const bobDashWsResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/ws", {
        headers: {
          Host: "agy.example.com",
          Origin: "https://agy.example.com",
          Upgrade: "websocket",
          "Sec-WebSocket-Protocol": `agy-fc-dash-v2, proof.${proofB64}`,
        },
      }),
      h.env,
    );
    const bobDashWs = (bobDashWsResp as unknown as { webSocket: MockWsEndpoint }).webSocket;
    assert.ok(bobDashWs);

    const membersRes = await h.dashFetch("GET", "/api/v1/dashboard/members", {
      headers: h.adminHdr,
    });
    const membersJson = (await membersRes.json()) as {
      members: Array<{ accountBlindId: string; pluginInstalled: boolean; activeStatus: string }>;
    };
    const bobRow = membersJson.members.find((m) => m.accountBlindId === bob);
    assert.equal(bobRow?.pluginInstalled, false, "Web-only Dashboard WS MUST NOT mark pluginInstalled=true!");
    assert.equal(bobRow?.activeStatus, "not_installed");

    // P1-13: Updating Bob's PIN revokes his active web session AND closes his Dashboard WS!
    const repin = await h.dashFetch("POST", "/api/v1/dashboard/member-pin", {
      headers: h.adminHdr,
      body: { accountBlindId: bob, memberPin: "112233" },
    });
    assert.equal(repin.status, 200);
    assert.equal(bobDashWs.closed, true);

    // Enroll Alice & Bob devices
    const devAlice = await h.enrollDevice({
      deviceId: "77777777-5555-4555-8555-555555555555",
      boundAccountBlindId: alice,
    });
    const devBob = await h.enrollDevice({
      deviceId: "77777777-6666-4666-8666-666666666666",
      boundAccountBlindId: bob,
    });

    const resetMs = h.getNowMs() + 5 * 3_600_000;
    // Alice pulse 1: valid manifest + hooks hash -> verified
    const a1 = await devAlice.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 950_000, resetAtMs: resetMs }],
        },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hooksConfigHash: hooksHash,
          hookSeq: 1,
        },
      },
    });
    const a1Json = (await a1.json()) as { nextAttestNonce: string };
    assert.ok(a1Json.nextAttestNonce);

    // P0-5 + Issue #5 Q3: Single isolated wrong attestReplyNonce with intact manifest/hooks logs
    // `attest.nonce_mismatch` without falsely flipping device badge to `mismatch` ("插件文件被修改");
    // 2nd consecutive wrong nonce escalates device to `mismatch`!
    h.advanceMs(60_000);
    const a2a = await devAlice.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: null,
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hooksConfigHash: hooksHash,
          hookSeq: 2,
          attestReplyNonce: "forged-wrong-nonce-123456",
        },
      },
    });
    assert.equal(a2a.status, 200);
    const aDevRow1 = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(devAlice.deviceId) as { integrity_status: string };
    assert.equal(aDevRow1.integrity_status, "verified");

    h.advanceMs(5_000);
    const a2 = await devAlice.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: null,
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hooksConfigHash: hooksHash,
          hookSeq: 3,
          attestReplyNonce: "forged-wrong-nonce-654321",
        },
      },
    });
    const a2Json = (await a2.json()) as { nextAttestNonce: string };
    const aDevRow = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(devAlice.deviceId) as { integrity_status: string };
    assert.equal(aDevRow.integrity_status, "mismatch");

    // P0-5: Wrong hooksConfigHash -> hooks.hash_mismatch
    h.advanceMs(60_000);
    const a3 = await devAlice.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: null,
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hooksConfigHash: "0".repeat(64),
          hookSeq: 3,
          attestReplyNonce: a2Json.nextAttestNonce,
        },
      },
    });
    const a3Json = (await a3.json()) as { nextAttestNonce: string };
    const hooksEv = h.d1.sqlite
      .prepare(`SELECT kind FROM forensics_events WHERE device_id = ? AND kind = 'hooks.hash_mismatch'`)
      .get(devAlice.deviceId) as { kind: string } | undefined;
    assert.equal(hooksEv?.kind, "hooks.hash_mismatch");

    // Recover Alice back to verified, then OMIT clientIntegrity -> P0-5 MUST downgrade verified -> mismatch!
    h.advanceMs(60_000);
    const a4 = await devAlice.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: null,
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hooksConfigHash: hooksHash,
          hookSeq: 4,
          attestReplyNonce: a3Json.nextAttestNonce,
        },
      },
    });
    assert.equal(a4.status, 200);
    assert.equal(
      (h.d1.sqlite.prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`).get(devAlice.deviceId) as { integrity_status: string }).integrity_status,
      "verified",
    );

    h.advanceMs(60_000);
    await devAlice.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: null,
        eventsBatch: [],
      },
    });
    assert.equal(
      (h.d1.sqlite.prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`).get(devAlice.deviceId) as { integrity_status: string }).integrity_status,
      "mismatch",
      "Omitting clientIntegrity when expectedClientHashes is active MUST downgrade verified -> mismatch!",
    );

    // P1-5: Multi-member hook_bypass_suspect fix!
    // Bob is idle; Alice is active; official pool drops 10% (950k -> 850k).
    // Bob pulsing with eventsBatch=[] and unchanged hookSeq MUST NOT be accused of hook_bypass_suspect!
    const b1 = await devBob.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 950_000, resetAtMs: resetMs }],
        },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hooksConfigHash: hooksHash,
          hookSeq: 5,
        },
      },
    });
    const b1Json = (await b1.json()) as { nextAttestNonce: string };
    h.advanceMs(60_000);
    await devBob.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 850_000, resetAtMs: resetMs }],
        },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hooksConfigHash: hooksHash,
          hookSeq: 5,
          attestReplyNonce: b1Json.nextAttestNonce,
        },
      },
    });
    const bobInt = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(devBob.deviceId) as { integrity_status: string };
    assert.equal(bobInt.integrity_status, "verified", "Idle peer Bob MUST NOT be falsely accused when Alice is also active!");

    // P1-4 + P1-11: Open hibernating Agent WS for Bob, verify GET /agent/roster works while active,
    // then restrict Bob -> Agent WS is immediately closed with code 1008 AND GET /agent/roster returns 403!
    const bobAgentWsResp = await devBob.signedFetch({
      method: "GET",
      path: "/api/v1/sync/ws",
      extraHeaders: { Upgrade: "websocket" },
    });
    const bobAgentWs = (bobAgentWsResp as unknown as { webSocket: MockWsEndpoint }).webSocket;
    assert.ok(bobAgentWs && !bobAgentWs.closed);

    const rosterOk = await devBob.signedFetch({ method: "GET", path: "/api/v1/agent/roster" });
    assert.equal(rosterOk.status, 200);

    const restrictBob = await h.dashFetch("PATCH", `/api/v1/dashboard/members/${bob}`, {
      headers: h.adminHdr,
      body: { accessPolicy: "restricted" },
    });
    assert.equal(restrictBob.status, 200);
    assert.equal(bobAgentWs.closed, true, "Hibernating Agent WS MUST close on member restrict!");
    assert.equal(bobAgentWs.closeCode, 1008);

    const rosterBlocked = await devBob.signedFetch({ method: "GET", path: "/api/v1/agent/roster" });
    assert.equal(rosterBlocked.status, 403, "Restricted member device MUST be blocked from GET /api/v1/agent/roster!");
  });

  it("3. verifies P1-1 pre-0005/0006 fallbacks (rethrow real errors), P1-2 private chat rekey, P1-3 forward-secret epoch rotation, P1-8 atomic PIN lockout, P1-9 6-channel encrypted webhooks, and P1-10 DO accounting fixes", async () => {
    // P1-1 / BS-3: Pre-0005 DB fallback works AND real D1 errors are rethrown!
    const pre0005 = await createV7Harness({ upToMigration: 4 });
    const preFam = "88888888-1111-4111-8111-111111111111";
    await pre0005.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: pre0005.adminHdr,
      body: { familyId: preFam, adminAccountBlindId: "a".repeat(64) },
    });
    await upsertFamilyV2Keys(pre0005.env.DB, pre0005.env.SERVER_ACCESS_PEPPER, {
      familyId: preFam,
      memberAuthProofHex: "1".repeat(64),
      ownerAuthProofHex: "2".repeat(64),
      adminPublicKeySpkiB64: "A".repeat(64),
      wrappedAdminPrivateKeyBlob: VALID_E2EE_BLOB,
      wrappedFamilyKeyForOwnerBlob: VALID_E2EE_BLOB,
      keyVersion: 1,
      nowMs: pre0005.getNowMs(),
    });
    const preKeys = await getFamilyV2Keys(pre0005.env.DB, preFam);
    assert.ok(preKeys);
    assert.equal(preKeys.wrapped_data_key_blob, null);

    // Real operational D1 error MUST NOT be swallowed!
    await assert.rejects(
      () =>
        getFamilyV2Keys(
          {
            prepare() {
              throw new Error("D1_ERROR: database is busy");
            },
          } as unknown as D1Database,
          preFam,
        ),
      /database is busy/,
    );

    // Full 0001..0006 harness
    const h = await createV7Harness();
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");
    const familyId = "88888888-2222-4222-8222-222222222222";
    const alice = "a".repeat(64);
    const bob = "b".repeat(64);
    const carol = "c".repeat(64);

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice },
    });
    for (const id of [bob, carol]) {
      await h.dashFetch("POST", "/api/v1/dashboard/members", {
        headers: h.adminHdr,
        body: { accountBlindId: id, role: "member", accessPolicy: "authorized" },
      });
    }

    const famKeys1 = await coreCrypto.deriveFamilyKeys("epoch-pass-1-high-ent", familyId, 10_000);
    const ownKeys1 = await coreCrypto.deriveOwnerKeys("owner-pass-1-high-ent", familyId, 10_000);
    const ecdh1 = await coreCrypto.generateOwnerAsymmetricKeyPair();
    await h.dashFetch("POST", "/api/v1/dashboard/v2-keys", {
      headers: h.adminHdr,
      body: {
        wrappedDataKeyBlob: VALID_E2EE_BLOB,
        memberAuthProofHex: famKeys1.memberAuthProofHex,
        ownerAuthProofHex: ownKeys1.ownerAuthProofHex,
        adminPublicKeySpkiB64: ecdh1.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: VALID_E2EE_BLOB,
        wrappedFamilyKeyForOwnerBlob: VALID_E2EE_BLOB,
      },
    });

    // P1-2: Private chat room survives member removal via POST /chat/rooms/:roomId/rekey!
    const roomId = "88888888-3333-4333-8333-333333333333";
    const cr = await h.dashFetch("POST", "/api/v1/dashboard/chat/rooms", {
      headers: { "X-Agy-Owner-Proof": ownKeys1.ownerAuthProofHex },
      body: {
        roomId,
        e2eeRoomNameBlob: VALID_E2EE_BLOB,
        memberAccountBlindIds: [alice, bob, carol],
        roomKeyWraps: [
          { accountBlindId: alice, wrappedKeyBlob: VALID_SEALED_BLOB },
          { accountBlindId: bob, wrappedKeyBlob: VALID_SEALED_BLOB },
          { accountBlindId: carol, wrappedKeyBlob: VALID_SEALED_BLOB },
        ],
      },
    });
    assert.equal(cr.status, 201);

    // Admin removes Carol from family -> bumps room key_version to 2 (bricks sends until rekey)
    const delCarol = await h.dashFetch("DELETE", `/api/v1/dashboard/members/${carol}`, {
      headers: h.adminHdr,
    });
    assert.equal(delCarol.status, 200);

    const roomsBefore = await h.dashFetch("GET", "/api/v1/dashboard/chat/rooms", {
      headers: { "X-Agy-Owner-Proof": ownKeys1.ownerAuthProofHex },
    });
    const roomsBeforeJson = (await roomsBefore.json()) as {
      rooms: Array<{ roomId: string; keyVersion: number; needsRekey: boolean }>;
    };
    const rBefore = roomsBeforeJson.rooms.find((r) => r.roomId === roomId);
    assert.equal(rBefore?.keyVersion, 2);
    assert.equal(rBefore?.needsRekey, true);

    // Rekey room for remaining members [alice, bob] at expectedKeyVersion=2 -> bumps to 3!
    const rekeyResp = await h.dashFetch(
      "POST",
      `/api/v1/dashboard/chat/rooms/${roomId}/rekey`,
      {
        headers: { "X-Agy-Owner-Proof": ownKeys1.ownerAuthProofHex },
        body: {
          expectedKeyVersion: 2,
          roomKeyWraps: [
            { accountBlindId: alice, wrappedKeyBlob: VALID_SEALED_BLOB },
            { accountBlindId: bob, wrappedKeyBlob: VALID_SEALED_BLOB },
          ],
        },
      },
    );
    assert.equal(rekeyResp.status, 200);
    assert.equal(((await rekeyResp.json()) as { keyVersion: number }).keyVersion, 3);

    // Sending message at keyVersion=3 succeeds!
    const sendOk = await h.dashFetch("POST", "/api/v1/dashboard/chat/messages", {
      headers: { "X-Agy-Owner-Proof": ownKeys1.ownerAuthProofHex },
      body: {
        roomId,
        keyVersion: 3,
        e2eeBodyBlob: VALID_E2EE_BLOB,
      },
    });
    assert.equal(sendOk.status, 201);

    // Also test `op: "rekey"` via `/chat/rooms/members` (3 -> 4)
    const rekeyViaMembers = await h.dashFetch(
      "POST",
      "/api/v1/dashboard/chat/rooms/members",
      {
        headers: { "X-Agy-Owner-Proof": ownKeys1.ownerAuthProofHex },
        body: {
          roomId,
          op: "rekey",
          expectedKeyVersion: 3,
          roomKeyWraps: [
            { accountBlindId: alice, wrappedKeyBlob: VALID_SEALED_BLOB },
            { accountBlindId: bob, wrappedKeyBlob: VALID_SEALED_BLOB },
          ],
        },
      },
    );
    assert.equal(rekeyViaMembers.status, 200);
    assert.equal(((await rekeyViaMembers.json()) as { keyVersion: number }).keyVersion, 4);

    // P1-3: Forward-secret Key Epoch Rotation (`POST /api/v1/dashboard/keys/rotate-epoch`)
    const famKeys2 = await coreCrypto.deriveFamilyKeys("epoch-pass-2-high-ent", familyId, 10_000);
    const ownKeys2 = await coreCrypto.deriveOwnerKeys("owner-pass-2-high-ent", familyId, 10_000);
    const epochResp = await h.dashFetch("POST", "/api/v1/dashboard/keys/rotate-epoch", {
      headers: h.adminHdr,
      body: {
        previousKeyVersion: 1,
        wrappedEpochKeyBlob: VALID_E2EE_BLOB,
        wrappedPrevEpochKeyBlob: VALID_E2EE_BLOB,
        memberAuthProofHex: famKeys2.memberAuthProofHex,
        ownerAuthProofHex: ownKeys2.ownerAuthProofHex,
        adminPublicKeySpkiB64: ecdh1.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: VALID_E2EE_BLOB,
        wrappedFamilyKeyForOwnerBlob: VALID_E2EE_BLOB,
        reason: "member_revocation",
      },
    });
    assert.equal(epochResp.status, 200);
    const epochJson = (await epochResp.json()) as { keyVersion: number; epoch: number };
    assert.equal(epochJson.keyVersion, 2);
    assert.equal(epochJson.epoch, 2);

    // P1-8: Atomic SQL PIN lockout triggers 429 on 5th failure
    await h.dashFetch("POST", "/api/v1/dashboard/member-pin", {
      headers: h.adminHdr,
      body: { accountBlindId: bob, memberPin: "999888" },
    });
    for (let i = 1; i <= 4; i++) {
      const bad = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
        headers: { "X-Agy-Family-Proof": famKeys2.memberAuthProofHex },
        body: { accountBlindId: bob, memberPin: "000000" },
      });
      assert.equal(bad.status, 401);
    }
    const fifth = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
      headers: { "X-Agy-Family-Proof": famKeys2.memberAuthProofHex },
      body: { accountBlindId: bob, memberPin: "000000" },
    });
    assert.equal(fifth.status, 429);

    // P1-9: Hardened SSRF (blocks DASHBOARD_HOST, AGENT_API_HOST, NAT64 64:ff9b::, 6to4 2002::)
    for (const blocked of [
      "https://agy.example.com/api/v1/dashboard/summary",
      "https://agy-api.example.com/api/v1/agent/enroll",
      "https://[64:ff9b::127.0.0.1]/hook",
      "https://[2002:7f00:0001::]/hook",
    ]) {
      const chk = validateWebhookTargetUrl(blocked, {
        blockedHosts: [h.env.DASHBOARD_HOST, h.env.AGENT_API_HOST],
      });
      assert.equal(chk.ok, false, `Expected SSRF block for ${blocked}`);
    }

    // P1-9: All 6 Zero-PII channels + Telegram token masking + encrypted at rest + JSON body error check + AbortSignal
    const tgUrl = "https://api.telegram.org/bot999111:secret-bot-tok-4321/sendMessage";
    const tgCreate = await h.dashFetch("POST", "/api/v1/dashboard/webhooks", {
      headers: h.adminHdr,
      body: {
        channelType: "telegram",
        label: "TG Ops",
        targetUrl: tgUrl,
        secretToken: "-1001234567890",
        events: ["quota_reset"],
      },
    });
    assert.equal(tgCreate.status, 201);
    const tgCreateJson = (await tgCreate.json()) as { webhookId: string; targetUrl: string };
    assert.equal(tgCreateJson.targetUrl.includes("secret-bot-tok"), false);
    assert.ok(tgCreateJson.targetUrl.includes("bot***4321"));

    // Verify encrypted at rest in D1!
    const rawWh = h.d1.sqlite
      .prepare(`SELECT target_url, secret_token FROM family_notification_webhooks WHERE webhook_id = ?`)
      .get(tgCreateJson.webhookId) as { target_url: string; secret_token: string };
    assert.ok(rawWh.target_url.startsWith("swh1."));
    assert.ok(rawWh.secret_token.startsWith("swh1."));

    const listed = await listFamilyWebhooks(h.env.DB, familyId, h.env);
    assert.equal(listed[0]!.targetUrl.includes("secret-bot-tok"), false);

    // Feishu / DingTalk / WeCom / Discord creation & JSON body logical error inspection
    const feishuCreate = await h.dashFetch("POST", "/api/v1/dashboard/webhooks", {
      headers: h.adminHdr,
      body: {
        channelType: "feishu",
        label: "Feishu Bot",
        targetUrl: "https://open.feishu.cn/open-apis/bot/v2/hook/abc123456789xyz",
        events: ["quota_reset"],
      },
    });
    assert.equal(feishuCreate.status, 201);
    const { webhookId: feishuId } = (await feishuCreate.json()) as { webhookId: string };

    for (const ch of ["dingtalk", "wecom", "discord"] as const) {
      const fmt = await formatZeroPiiWebhookPayload(
        ch,
        {
          eventType: "quota_reset",
          severity: "info",
          familyId,
          bucketId: "3p-5h",
          remainingPct: 100,
          occurredAtMs: h.getNowMs(),
        },
        { dashboardHost: "agy.example.com" },
      );
      assert.ok(fmt.body.includes("3p-5h"));
    }

    // Feishu returning HTTP 200 with `{ code: 19021 }` MUST be treated as delivered: false!
    h.setWebhookResponder(
      () =>
        new Response(JSON.stringify({ code: 19021, msg: "sign match fail" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const feishuFail = await h.dashFetch(
      "POST",
      `/api/v1/dashboard/webhooks/${feishuId}/test`,
      { headers: h.adminHdr, body: {} },
    );
    assert.equal(((await feishuFail.json()) as { delivered: boolean }).delivered, false);
    assert.equal(h.webhookDeliveries[h.webhookDeliveries.length - 1]!.hasSignal, true);

    // P1-10 DO Accounting Fixes:
    // (a) LeaseHijackRollbackError rolls back prior SQL mutations inside transactionSync
    // (b) Pre-flush Case 3 rollupKeyChanged does NOT double-deduct old rollup in D1
    // (c) Per-account prompt_credits_drop does NOT false-fire when Member A (500) & Member B (100) alternate!
    const devA = await h.enrollDevice({
      deviceId: "88888888-4444-4444-8444-444444444444",
      boundAccountBlindId: alice,
    });
    const devB = await h.enrollDevice({
      deviceId: "88888888-5555-4555-8555-555555555555",
      boundAccountBlindId: bob,
    });
    const doEntry = h.doNs.getEntry(familyId);
    const requestRefresh=async()=>{
      const res=await h.dashFetch("POST","/api/v1/dashboard/devices",{
        headers:h.adminHdr,body:{deviceId:devA.deviceId,action:"request_refresh"},
      });
      assert.equal(res.status,200);
      return await res.json() as {delivered:boolean; reason?:string; requestId:string};
    };
    assert.equal((await requestRefresh()).reason,"offline");
    const sender = new MockWsEndpoint();
    sender.peer = new MockWsEndpoint();
    const socketTags=[`agent:${devA.deviceId}`,`family:${familyId}`,`device:${devA.deviceId}`,`acct:${alice}`];
    doEntry.sockets.set(sender,[...socketTags,"policy:restricted"]);
    assert.equal((await requestRefresh()).delivered,false);
    doEntry.sockets.set(sender,[...socketTags,"policy:authorized"]);
    const request = await requestRefresh();
    assert.equal(request.delivered, true);
    assert.equal((await requestRefresh()).reason, "cooldown");
    assert.equal(sender.peer.receivedFrames.length, 1);
    const frame = JSON.parse(sender.peer.receivedFrames[0]);
    assert.equal(frame.type, "REFRESH_REQUESTED");
    assert.equal(frame.requestId, request.requestId);
    const status = async (requestId: string) => {
      const res = await h.dashFetch("POST", "/api/v1/dashboard/devices", {
        headers: h.adminHdr, body: { deviceId: devA.deviceId, action: "refresh_status", requestId },
      });
      assert.equal(res.status, 200);
      return (await res.json() as {status: string}).status;
    };
    const ack = (requestId: string, result: string) => doEntry.instance.webSocketMessage(
      sender as unknown as WebSocket, JSON.stringify({ type: "REFRESH_RESULT", requestId, status: result }),
    );
    await ack(crypto.randomUUID(), "completed");
    doEntry.sockets.set(sender, [...socketTags, "policy:restricted"]);
    await ack(request.requestId, "completed");
    assert.equal(await status(request.requestId), "pending");
    doEntry.sockets.set(sender, [...socketTags, "policy:authorized"]);
    await ack(request.requestId, "completed");
    await ack(request.requestId, "failed");
    assert.equal(await status(request.requestId), "completed");
    h.advanceMs(61_000);
    const missed = await requestRefresh();
    h.advanceMs(61_000);
    await ack(missed.requestId, "completed");
    assert.equal(await status(missed.requestId), "expired");
    const failed = await requestRefresh();
    await ack(failed.requestId, "failed");
    assert.equal(await status(failed.requestId), "failed");
    doEntry.sockets.delete(sender);

    const resetMs = h.getNowMs() + 5 * 3_600_000;
    const evId = "9".repeat(64);
    const sharedLeaseId = "88888888-6666-4666-8666-666666666666";

    // Alice acquires lease + inserts event on bucket `3p-5h` + reports 500 prompt credits
    await devA.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        leaseAction: {
          op: "acquire",
          leaseId: sharedLeaseId,
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm",
          estBurnPpmPerMin: 1000,
        },
        promptCredits: { available: 500, monthly: 1000 },
        eventsBatch: [
          {
            eventId: evId,
            accountBlindId: alice,
            bucketId: "3p-5h",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: resetMs,
            totalTokens: 1000,
            costMicroUsd: 50_000,
            pricingStatus: "provisional_priced",
            payloadHash: "1".repeat(64),
          },
        ],
      },
    });

    // BEFORE alarm flush, Alice amends evId to bucket `gemini-5h` (rollupKeyChanged while unflushed!)
    h.advanceMs(30_000);
    await devA.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        eventsBatch: [
          {
            eventId: evId,
            accountBlindId: alice,
            bucketId: "gemini-5h",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: resetMs,
            totalTokens: 1200,
            costMicroUsd: 60_000,
            pricingStatus: "priced",
            payloadHash: "2".repeat(64),
          },
        ],
      },
    });

    // Verify pending_d1_rollup_adjustments is EMPTY (zero bogus negative deduction!)
    const adjCnt = doEntry.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM pending_d1_rollup_adjustments`)
      .get() as { cnt: number };
    assert.equal(adjCnt.cnt, 0, "Pre-flush rollupKeyChanged MUST NOT insert negative D1 adjustment!");

    // Bob attempts to hijack Alice's active lease while sending a quotaSample -> MUST rollback!
    const hijackResp = await devB.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 111_000, resetAtMs: resetMs }],
        },
        leaseAction: {
          op: "acquire",
          leaseId: sharedLeaseId,
          bucketId: "3p-5h",
          workloadKind: "heavy_goal",
          estBurnPpmPerMin: 500,
        },
        eventsBatch: [],
      },
    });
    assert.equal(hijackResp.status, 403);
    const bobLiveAfterHijack = doEntry.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM window_ledger_live WHERE account_blind_id = ?`)
      .get(bob) as { cnt: number };
    assert.equal(bobLiveAfterHijack.cnt, 0, "Lease hijack MUST roll back prior SQL writes in transactionSync!");

    // Cross-account prompt credits: Bob reports 100 credits after Alice's 500 -> MUST NOT trigger prompt_credits_drop!
    const whBeforeCredits = h.webhookDeliveries.length;
    await h.dashFetch("POST", "/api/v1/dashboard/webhooks", {
      headers: h.adminHdr,
      body: {
        channelType: "generic",
        label: "Credits Watch",
        targetUrl: "https://hooks.example.com/credits",
        events: ["prompt_credits_drop"],
      },
    });
    h.setWebhookResponder(() => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await devB.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 0,
        promptCredits: { available: 100, monthly: 1000 },
        eventsBatch: [],
      },
    });
    await doEntry.drainWaitUntils();
    assert.equal(
      h.webhookDeliveries.slice(whBeforeCredits).some((d) => d.body.includes("prompt_credits_drop")),
      false,
      "Alternating Member A (500) -> Member B (100) MUST NOT trigger false prompt_credits_drop!",
    );
  });

  it("4. verifies v0.6.0 Zero-PII Forensics, 426 minClientVersion gate, Member Detail Drill-Down, 3-Tier ETag Pricing Sync + Cron, Static ETag 304, and SINGLE_ORIGIN_MODE", async () => {
    let pricingCalls = 0;
    const h = await createV7Harness({
      envOverrides: {
        __TEST_PRICING_FETCHER: async (url, init) => {
          pricingCalls += 1;
          const headers = (init?.headers ?? {}) as Record<string, string>;
          if (headers["If-None-Match"] === '"etag-v7-1"') {
            return new Response(null, { status: 304, headers: { ETag: '"etag-v7-1"' } });
          }
          if (url.includes("models.dev")) {
            return new Response(
              JSON.stringify({
                anthropic: {
                  models: {
                    "claude-opus-4-6": { cost: { input: 5, output: 25, cache_read: 0.5, cache_write: 6.25 } },
                    "claude-sonnet-4-6": { cost: { input: 3, output: 15, cache_read: 0.3, cache_write: 3.75 } },
                  },
                },
                google: {
                  models: {
                    "gemini-2.5-pro": { cost: { input: 1.25, output: 10, cache_read: 0.125, cache_write: 1.25 } },
                    "gemini-3-flash": { cost: { input: 0.5, output: 3, cache_read: 0.05, cache_write: 0.5 } },
                  },
                },
              }),
              { status: 200, headers: { "Content-Type": "application/json", ETag: '"etag-v7-1"' } },
            );
          }
          return new Response("{}", { status: 500 });
        },
      },
    });

    const familyId = "99999999-1111-4111-8111-111111111111";
    const alice = "a".repeat(64);
    const bob = "b".repeat(64);
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: h.adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });

    // Static Asset ETag + 304 Not Modified (while `/` stays `no-store`)
    const rootResp = await h.dashFetch("GET", "/");
    assert.equal(rootResp.status, 200);
    assert.equal(rootResp.headers.get("Cache-Control"), "no-store");

    const js1 = await h.dashFetch("GET", "/app.js");
    assert.equal(js1.status, 200);
    const jsEtag = js1.headers.get("ETag");
    assert.ok(jsEtag && jsEtag.startsWith('"'));
    assert.equal(
      js1.headers.get("Cache-Control"),
      "private, max-age=300, must-revalidate",
    );
    const js304 = await h.dashFetch("GET", "/app.js", {
      headers: { "If-None-Match": jsEtag },
    });
    assert.equal(js304.status, 304);

    // Versioned alias `/app.<hash>.css` gets immutable caching
    const cssVer = await h.dashFetch("GET", "/app.deadbeef01.css");
    assert.equal(cssVer.status, 200);
    assert.ok(cssVer.headers.get("Cache-Control")?.includes("immutable"));

    // 3-Tier ETag Live Pricing Sync + manual override preservation + Cron 304
    await h.dashFetch("PUT", "/api/v1/dashboard/price-catalog", {
      headers: h.adminHdr,
      body: {
        entries: [
          {
            modelPattern: "claude-opus-4-6",
            bucketGroup: "3p",
            isFlagshipFallback: true,
            inputPerM: 9.99,
            outputPerM: 49.99,
            cacheReadPerM: 0.99,
            cacheWritePerM: 9.99,
          },
        ],
      },
    });

    const sync1 = await h.dashFetch("POST", "/api/v1/dashboard/pricing-sync", {
      headers: h.adminHdr,
      body: { force: true },
    });
    assert.equal(sync1.status, 200);
    const sync1Json = (await sync1.json()) as {
      ok: boolean;
      updated: boolean;
      source: string;
      syncedModelsCount: number;
    };
    assert.equal(sync1Json.ok, true);
    assert.equal(sync1Json.updated, true);
    assert.equal(sync1Json.source, "models.dev");
    assert.equal(sync1Json.syncedModelsCount, 3); // 4 fetched minus 1 manual override (`claude-opus-4-6`)!

    // Verify manual override was NOT clobbered!
    const opusRow = h.d1.sqlite
      .prepare(`SELECT in_micro_per_1m FROM price_catalog WHERE model_pattern = 'claude-opus-4-6'`)
      .get() as { in_micro_per_1m: number };
    assert.equal(opusRow.in_micro_per_1m, 9_990_000);

    // Scheduled 6h Cron after 25h sends If-None-Match -> 304 Not Modified!
    h.advanceMs(25 * 3_600_000);
    const waitUntilPromises: Promise<unknown>[] = [];
    await worker.scheduled(
      {} as ScheduledController,
      h.env,
      {
        waitUntil: (p: Promise<unknown>) => {
          waitUntilPromises.push(p);
        },
        passThroughOnException() {},
      } as ExecutionContext,
    );
    await Promise.all(waitUntilPromises);
    assert.equal(pricingCalls, 2);

    // minClientVersion HTTP 426 gate + per-device recovery
    const setMin = await h.dashFetch("PUT", "/api/v1/dashboard/min-client-version", {
      headers: h.adminHdr,
      body: { minClientVersion: "0.7.0" },
    });
    assert.equal(setMin.status, 200);

    const devBob = await h.enrollDevice({
      deviceId: "99999999-2222-4222-8222-222222222222",
      boundAccountBlindId: bob,
    });
    const blocked426 = await devBob.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 0,
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: "0.5.1",
          manifestHash: "a".repeat(64),
          hookSeq: 1,
        },
      },
    });
    assert.equal(blocked426.status, 426);
    assert.equal(((await blocked426.json()) as { minClientVersion: string }).minClientVersion, "0.7.0");

    // Upgrade Bob to 0.7.0 -> succeeds + recovers device_version_recovery + triggers forensics signals!
    const resetMs = h.getNowMs() + 5 * 3_600_000;
    const sessDigest = "d".repeat(64);
    const bobUpgraded = await devBob.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 0,
        eventsBatch: Array.from({ length: 5 }, (_, i) => ({
          eventId: `${i}`.repeat(64),
          accountBlindId: bob,
          bucketId: "3p-5h",
          occurredMinuteMs: h.getNowMs(),
          windowResetAtMs: resetMs,
          totalTokens: 0,
          costMicroUsd: 1000,
          pricingStatus: "priced" as const,
          e2eeDetailBlob: VALID_E2EE_BLOB,
          payloadHash: `${i + 1}`.repeat(64),
        })),
        sessionWatermarks: [{ sessionDigest: sessDigest, totalTokens: 50_000 }],
        clientIntegrity: {
          clientVersion: "0.7.0",
          manifestHash: "a".repeat(64),
          hookSeq: 2,
        },
      },
    });
    assert.equal(bobUpgraded.status, 200);
    const bobUpJson = (await bobUpgraded.json()) as { nextAttestNonce: string };

    // Shrink session watermark -> triggers `session.wipe`, plus flush DO alarm -> populates `usage_rollups_hourly`!
    h.advanceMs(60_000);
    await devBob.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 0,
        eventsBatch: [],
        sessionWatermarks: [{ sessionDigest: sessDigest, totalTokens: 1_000 }],
        clientIntegrity: {
          clientVersion: "0.7.0",
          manifestHash: "a".repeat(64),
          hookSeq: 3,
          attestReplyNonce: bobUpJson.nextAttestNonce,
        },
      },
    });
    await h.doNs.getEntry(familyId).instance.alarm();

    // Member Detail Drill-Down API (`GET /api/v1/dashboard/members/:blindId/detail`)
    const detailResp = await h.dashFetch(
      "GET",
      `/api/v1/dashboard/members/${bob}/detail`,
      { headers: h.adminHdr },
    );
    assert.equal(detailResp.status, 200);
    const detailJson = (await detailResp.json()) as {
      accountBlindId: string;
      hourly24h: unknown[];
      daily7d: unknown[];
      devices: Array<{ versionRecovery: { recoveredAtMs: number | null } | null }>;
      forensics: { events: Array<{ kind: string }> };
      e2eeDetailBlobs: unknown[];
    };
    assert.equal(detailJson.accountBlindId, bob);
    assert.ok(detailJson.hourly24h.length >= 1);
    assert.ok(detailJson.daily7d.length >= 1);
    assert.ok(detailJson.e2eeDetailBlobs.length >= 5);
    assert.ok(detailJson.devices[0]?.versionRecovery?.recoveredAtMs !== null);
    const fKinds = new Set(detailJson.forensics.events.map((e) => e.kind));
    assert.ok(fKinds.has("payload.anomaly"));
    assert.ok(fKinds.has("session.wipe"));

    // Pure statistical evaluators: 30d solo-rate peer calibration & 14d drop intersection
    const soloEval = evaluateZeroPiiSoloRateSamples([
      { pool_group: "3p", account_blind_id: alice, drop_pct: 5, usd_per_pct: 1.0, tokens_per_pct: 100_000, detected_at_ms: 1 },
      { pool_group: "3p", account_blind_id: alice, drop_pct: 5, usd_per_pct: 1.0, tokens_per_pct: 100_000, detected_at_ms: 2 },
      { pool_group: "3p", account_blind_id: alice, drop_pct: 5, usd_per_pct: 1.0, tokens_per_pct: 100_000, detected_at_ms: 3 },
      { pool_group: "3p", account_blind_id: bob, drop_pct: 5, usd_per_pct: 0.4, tokens_per_pct: 40_000, detected_at_ms: 4 },
      { pool_group: "3p", account_blind_id: bob, drop_pct: 5, usd_per_pct: 0.4, tokens_per_pct: 40_000, detected_at_ms: 5 },
      { pool_group: "3p", account_blind_id: bob, drop_pct: 5, usd_per_pct: 0.4, tokens_per_pct: 40_000, detected_at_ms: 6 },
    ]);
    assert.equal(soloEval.byMemberId.get(bob)?.flagged, true);
    assert.equal(soloEval.byMemberId.get(alice)?.flagged, false);

    const dropScores = evaluateDropIntersectionScores([
      { member_states_json: JSON.stringify([{ accountBlindId: alice, state: "reported" }, { accountBlindId: bob, state: "ghost" }]) },
      { member_states_json: JSON.stringify([{ accountBlindId: alice, state: "reported" }, { accountBlindId: bob, state: "offline" }]) },
    ]);
    assert.equal(dropScores.get(bob)?.overlapPct, 100);
    assert.equal(dropScores.get(alice)?.overlapPct, 0);

    // SINGLE_ORIGIN_MODE="true" (`workers.dev` / Node 22 quick-deploy)
    const singleOriginEnv: Env = {
      ...h.env,
      SINGLE_ORIGIN_MODE: "true",
      DASHBOARD_HOST: "",
      AGENT_API_HOST: "",
    };
    const healthResp = await worker.fetch(
      new Request("https://agy-hub.example.workers.dev/health"),
      singleOriginEnv,
    );
    assert.equal(healthResp.status, 200);
    assert.equal(((await healthResp.json()) as { version: string }).version, HUB_VERSION);

    // Agent API still strictly rejects browser Origin header in single-origin mode!
    const singleOriginCsrf = await worker.fetch(
      new Request("https://agy-hub.example.workers.dev/api/v1/sync/pulse", {
        method: "POST",
        headers: { Origin: "https://agy-hub.example.workers.dev" },
        body: "{}",
      }),
      singleOriginEnv,
    );
    assert.equal(singleOriginCsrf.status, 403);
  });
});
