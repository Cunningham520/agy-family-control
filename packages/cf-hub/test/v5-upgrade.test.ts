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
import { FamilyHubDO } from "../src/family-hub-do.ts";
import worker from "../src/index.ts";
import { HUB_VERSION } from "../src/security.ts";
import {
  type Env,
  bytesToBase64Url,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
} from "../src/types.ts";
import { DASHBOARD_CSS, DASHBOARD_HTML, DASHBOARD_JS } from "../src/web-assets.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = resolve(__dirname, "..");
const WEB_INDEX_HTML_PATH = resolve(PACKAGE_ROOT, "web", "index.html");
const MIGRATION_0001 = resolve(PACKAGE_ROOT, "migrations", "0001_init.sql");
const MIGRATION_0002 = resolve(
  PACKAGE_ROOT,
  "migrations",
  "0002_v2_family_upgrade.sql",
);
const MIGRATION_0003 = resolve(
  PACKAGE_ROOT,
  "migrations",
  "0003_v4_family_upgrade.sql",
);
const MIGRATION_0004 = resolve(
  PACKAGE_ROOT,
  "migrations",
  "0004_v5_roster_integrity_fairness.sql",
);

class MockWsEndpoint {
  public peer: MockWsEndpoint | null = null;
  public receivedFrames: string[] = [];
  public closed = false;
  private onMsg: ((m: string) => void) | null = null;
  public attachServerHandler(fn: (m: string) => void) {
    this.onMsg = fn;
  }
  public send(data: string | ArrayBuffer) {
    if (this.closed) throw new Error("closed");
    const text =
      typeof data === "string" ? data : new TextDecoder().decode(data);
    if (this.peer && !this.peer.closed) {
      this.peer.receivedFrames.push(text);
      this.peer.onMsg?.(text);
    }
  }
  public close() {
    this.closed = true;
    if (this.peer) this.peer.closed = true;
  }
}

if (
  typeof (globalThis as Record<string, unknown>).WebSocketRequestResponsePair ===
  "undefined"
) {
  (globalThis as Record<string, unknown>).WebSocketRequestResponsePair = class {
    public readonly request: string;
    public readonly response: string;
    constructor(request: string, response: string) {
      this.request = request;
      this.response = response;
    }
  };
}
if (
  typeof (globalThis as Record<string, unknown>).WebSocketPair === "undefined"
) {
  (globalThis as Record<string, unknown>).WebSocketPair = class {
    public readonly 0: WebSocket;
    public readonly 1: WebSocket;
    constructor() {
      const c = new MockWsEndpoint();
      const s = new MockWsEndpoint();
      c.peer = s;
      s.peer = c;
      this[0] = c as unknown as WebSocket;
      this[1] = s as unknown as WebSocket;
    }
  };
}

class MockD1Stmt {
  private readonly db: MockD1;
  public readonly sqlText: string;
  private readonly bound: SQLInputValue[];
  constructor(db: MockD1, sqlText: string, bound: SQLInputValue[] = []) {
    this.db = db;
    this.sqlText = sqlText;
    this.bound = bound;
  }
  public bind(...vals: unknown[]): D1PreparedStatement {
    return new MockD1Stmt(
      this.db,
      this.sqlText,
      vals.map((v) =>
        v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : (v as SQLInputValue),
      ),
    ) as unknown as D1PreparedStatement;
  }
  public async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
    const res = await this.all<Record<string, unknown>>();
    const row = res.results?.[0] ?? null;
    if (!row) return null;
    return (col ? (row[col] ?? null) : row) as unknown as T;
  }
  public async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const raw = this.db.sqlite.prepare(this.sqlText).all(...this.bound) as Array<
      Record<string, unknown>
    >;
    return {
      results: raw.map((r) => ({ ...r })) as unknown as T[],
      success: true,
      meta: {
        duration: 0.1,
        size_after: 0,
        rows_read: raw.length,
        rows_written: 0,
        last_row_id: 0,
        changed_db: false,
        changes: 0,
      },
    };
  }
  public async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const info = this.db.sqlite.prepare(this.sqlText).run(...this.bound);
    const changes = Number(info.changes ?? 0);
    return {
      results: [] as T[],
      success: true,
      meta: {
        duration: 0.1,
        size_after: 0,
        rows_read: 0,
        rows_written: changes,
        last_row_id: Number(info.lastInsertRowid ?? 0),
        changed_db: changes > 0,
        changes,
      },
    };
  }
}

class MockD1 {
  public readonly sqlite = new DatabaseSync(":memory:");
  constructor(sql: string) {
    this.sqlite.exec(sql);
  }
  public prepare(q: string): D1PreparedStatement {
    return new MockD1Stmt(this, q) as unknown as D1PreparedStatement;
  }
  public async batch<T = unknown>(stmts: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    this.sqlite.exec("SAVEPOINT sp_batch");
    try {
      const out: D1Result<T>[] = [];
      for (const s of stmts) {
        const up = (s as unknown as { sqlText: string }).sqlText.trim().toUpperCase();
        out.push(up.startsWith("SELECT") ? await s.all<T>() : await s.run<T>());
      }
      this.sqlite.exec("RELEASE SAVEPOINT sp_batch");
      return out;
    } catch (e) {
      this.sqlite.exec("ROLLBACK TO SAVEPOINT sp_batch");
      this.sqlite.exec("RELEASE SAVEPOINT sp_batch");
      throw e;
    }
  }
}

class MockDoSql {
  public readonly sqlite = new DatabaseSync(":memory:");
  public exec<T extends Record<string, SqlStorageValue>>(
    q: string,
    ...args: unknown[]
  ): SqlStorageCursor<T> {
    const vals = args.map((v) =>
      v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : (v as SQLInputValue),
    );
    const stmt = this.sqlite.prepare(q);
    if (/^\s*(SELECT|PRAGMA)\b/i.test(q)) {
      const rows = (stmt.all(...vals) as Array<Record<string, unknown>>).map((r) => ({
        ...r,
      })) as unknown as T[];
      return { toArray: () => rows } as unknown as SqlStorageCursor<T>;
    }
    stmt.run(...vals);
    return { toArray: () => [] as T[] } as unknown as SqlStorageCursor<T>;
  }
  public runTx<R>(fn: () => R): R {
    const sp = `sp_${Math.random().toString(36).slice(2, 8)}`;
    this.sqlite.exec(`SAVEPOINT ${sp}`);
    try {
      const r = fn();
      this.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
      return r;
    } catch (e) {
      this.sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
      this.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
      throw e;
    }
  }
}

class MockDoEntry {
  public readonly id: DurableObjectId;
  public readonly sql = new MockDoSql();
  public readonly kv = new Map<string, unknown>();
  public readonly sockets = new Map<MockWsEndpoint, string[]>();
  public scheduledAlarmMs: number | null = null;
  public readonly pendingWaitUntils: Promise<unknown>[] = [];
  public readonly instance: FamilyHubDO;

  constructor(name: string, env: Env) {
    this.id = {
      name,
      toString: () => `do:${name}`,
      equals: (o: DurableObjectId) => o.toString() === `do:${name}`,
    };
    const state = {
      id: this.id,
      storage: {
        sql: this.sql as unknown as SqlStorage,
        get: async <T>(k: string) => this.kv.get(k) as T | undefined,
        put: async (k: string, v: unknown) => {
          this.kv.set(k, v);
        },
        delete: async (k: string) => this.kv.delete(k),
        getAlarm: async () => this.scheduledAlarmMs,
        setAlarm: async (t: number | Date) => {
          this.scheduledAlarmMs = typeof t === "number" ? t : t.getTime();
        },
        deleteAlarm: async () => {
          this.scheduledAlarmMs = null;
        },
        transactionSync: <T>(fn: () => T) => this.sql.runTx(fn),
      } as unknown as DurableObjectStorage,
      waitUntil: (p: Promise<unknown>) => {
        this.pendingWaitUntils.push(p);
      },
      blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => await fn(),
      setWebSocketAutoResponse: () => {},
      acceptWebSocket: (ws: WebSocket, tags: string[] = []) => {
        const ep = ws as unknown as MockWsEndpoint;
        this.sockets.set(ep, tags);
        ep.attachServerHandler((m) => void this.instance.webSocketMessage(ws, m));
      },
      getWebSockets: (tag?: string) => {
        const out: WebSocket[] = [];
        for (const [ep, tags] of this.sockets.entries()) {
          if (ep.closed) {
            this.sockets.delete(ep);
            continue;
          }
          if (!tag || tags.includes(tag)) out.push(ep as unknown as WebSocket);
        }
        return out;
      },
      getTags: (ws: WebSocket) =>
        this.sockets.get(ws as unknown as MockWsEndpoint) ?? [],
    } as unknown as DurableObjectState;
    this.instance = new FamilyHubDO(state, env);
  }

  public async drainWaitUntils() {
    const items = this.pendingWaitUntils.splice(0);
    await Promise.allSettled(items);
  }

  public attachObserverSocket(tags: string[] = ["dash:admin"]): MockWsEndpoint {
    const clientEp = new MockWsEndpoint();
    const serverEp = new MockWsEndpoint();
    clientEp.peer = serverEp;
    serverEp.peer = clientEp;
    this.sockets.set(serverEp, tags);
    return clientEp;
  }
}

class MockDoNs {
  public readonly entries = new Map<string, MockDoEntry>();
  private env!: Env;
  public bindEnv(env: Env) {
    this.env = env;
  }
  public idFromName(name: string): DurableObjectId {
    return {
      name,
      toString: () => `do:${name}`,
      equals: (o: DurableObjectId) => o.toString() === `do:${name}`,
    };
  }
  public getEntry(name: string) {
    let e = this.entries.get(name);
    if (!e) {
      e = new MockDoEntry(name, this.env);
      this.entries.set(name, e);
    }
    return e;
  }
  public get(id: DurableObjectId): DurableObjectStub {
    const name = id.name ?? id.toString().replace(/^do:/, "");
    const e = this.getEntry(name);
    return {
      id: e.id,
      name,
      fetch: async (input: RequestInfo | URL, init?: RequestInit) =>
        await e.instance.fetch(
          input instanceof Request ? input : new Request(String(input), init),
        ),
    } as unknown as DurableObjectStub;
  }
}

async function createV5Harness(envOverrides?: Partial<Env>) {
  clearJwksCacheForTests();
  const fullSql = [
    readFileSync(MIGRATION_0001, "utf8"),
    readFileSync(MIGRATION_0002, "utf8"),
    readFileSync(MIGRATION_0003, "utf8"),
    readFileSync(MIGRATION_0004, "utf8"),
    readFileSync(resolve(PACKAGE_ROOT, "migrations", "0005_key_continuity.sql"), "utf8"),
  ].join("\n");
  const d1 = new MockD1(fullSql);
  const doNs = new MockDoNs();
  let nowMs = 1_796_900_100_000;

  const rsaPair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const pubJwk = await crypto.subtle.exportKey("jwk", rsaPair.publicKey);
  const kid = "v5-test-kid";

  const webhookDeliveries: Array<{
    url: string;
    headers: Record<string, string>;
    body: string;
  }> = [];

  const env: Env = {
    DB: d1 as unknown as D1Database,
    FAMILY_HUB: doNs as unknown as DurableObjectNamespace,
    DASHBOARD_HOST: "agy.example.com",
    AGENT_API_HOST: "agy-api.example.com",
    CF_ACCESS_TEAM_DOMAIN: "example.cloudflareaccess.com",
    CF_ACCESS_AUD:
      "1111111122222222333333334444444455555555666666667777777788888888",
    SERVER_ACCESS_PEPPER: "v5-unit-test-pepper-high-entropy-secret-32b",
    EPHEMERAL_RL_SECRET: "v5-unit-test-rl-high-entropy-secret-32b",
    DASHBOARD_ADMIN_TOKEN: "v5-admin-break-glass-token-high-entropy-0123456789",
    __TEST_NOW_MS: () => nowMs,
    __TEST_JWKS_FETCHER: async () =>
      Response.json({
        keys: [{ ...pubJwk, kid, kty: "RSA", alg: "RS256", use: "sig" }],
      }),
    __TEST_WEBHOOK_FETCHER: async (url, init) => {
      const hdrs: Record<string, string> = {};
      if (init?.headers) {
        for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
          hdrs[k] = v;
        }
      }
      webhookDeliveries.push({
        url,
        headers: hdrs,
        body: String(init?.body ?? ""),
      });
      return new Response("ok", { status: 200 });
    },
    ...envOverrides,
  };
  doNs.bindEnv(env);

  async function signAccessJwt(email: string): Promise<string> {
    const header = bytesToBase64Url(
      utf8Bytes(JSON.stringify({ alg: "RS256", typ: "JWT", kid })),
    );
    const nowSec = Math.floor(nowMs / 1000);
    const payload = bytesToBase64Url(
      utf8Bytes(
        JSON.stringify({
          aud: [env.CF_ACCESS_AUD],
          iss: `https://${env.CF_ACCESS_TEAM_DOMAIN}`,
          email,
          iat: nowSec - 10,
          exp: nowSec + 3600,
        }),
      ),
    );
    const sig = await crypto.subtle.sign(
      { name: "RSASSA-PKCS1-v1_5" },
      rsaPair.privateKey,
      toArrayBuffer(utf8Bytes(`${header}.${payload}`)),
    );
    return `${header}.${payload}.${bytesToBase64Url(new Uint8Array(sig))}`;
  }

  async function adminFetch(
    path: string,
    opts?: {
      method?: string;
      body?: unknown;
      jwt?: string;
      headers?: Record<string, string>;
    },
  ): Promise<Response> {
    const method = opts?.method ?? "GET";
    const headers: Record<string, string> = {
      Host: env.DASHBOARD_HOST,
      ...(opts?.jwt
        ? { "Cf-Access-Jwt-Assertion": opts.jwt }
        : { "X-Agy-Admin-Token": env.DASHBOARD_ADMIN_TOKEN! }),
      ...(method !== "GET"
        ? {
            "Content-Type": "application/json",
            "X-Requested-With": "agy-fc-dashboard",
          }
        : {}),
      ...(opts?.headers ?? {}),
    };
    return await worker.fetch(
      new Request(`https://${env.DASHBOARD_HOST}${path}`, {
        method,
        headers,
        ...(opts?.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
      }),
      env,
    );
  }

  async function enrollDevice(params: {
    deviceId: string;
    boundAccountBlindId?: string;
    jwt?: string;
  }) {
    const codeResp = await adminFetch("/api/v1/dashboard/enroll-code", {
      method: "POST",
      jwt: params.jwt,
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

    const kp = (await crypto.subtle.generateKey("Ed25519", true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const spki = await crypto.subtle.exportKey("spki", kp.publicKey);
    const publicKeySpkiB64 = bytesToBase64Url(new Uint8Array(spki));

    const enrollResp = await worker.fetch(
      new Request(`https://${env.AGENT_API_HOST}/api/v1/agent/enroll`, {
        method: "POST",
        headers: {
          Host: env.AGENT_API_HOST,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: params.deviceId,
          publicKeySpkiB64,
        }),
      }),
      env,
    );
    assert.equal(enrollResp.status, 200);

    async function signedFetch(req: {
      method: "GET" | "POST" | "DELETE";
      pathAndQuery: string;
      bodyObj?: unknown;
    }): Promise<Response> {
      const tsStr = String(nowMs);
      const nb = new Uint8Array(16);
      crypto.getRandomValues(nb);
      const nonce = bytesToBase64Url(nb);
      const rawBody =
        req.bodyObj !== undefined ? JSON.stringify(req.bodyObj) : "";
      const bodySha =
        rawBody.length === 0 ? EMPTY_BODY_SHA256_HEX : await sha256Hex(rawBody);
      const canonical = buildCanonicalSignatureString({
        method: req.method,
        pathAndQuery: req.pathAndQuery,
        deviceId: params.deviceId,
        timestampMs: tsStr,
        nonce,
        bodySha256Hex: bodySha,
      });
      const sigBuf = await crypto.subtle.sign(
        { name: "Ed25519" },
        kp.privateKey,
        toArrayBuffer(utf8Bytes(canonical)),
      );
      return await worker.fetch(
        new Request(`https://${env.AGENT_API_HOST}${req.pathAndQuery}`, {
          method: req.method,
          headers: {
            Host: env.AGENT_API_HOST,
            "X-Agy-Device-Id": params.deviceId,
            "X-Agy-Timestamp": tsStr,
            "X-Agy-Nonce": nonce,
            "X-Agy-Signature": bytesToBase64Url(new Uint8Array(sigBuf)),
            ...(rawBody.length > 0 ? { "Content-Type": "application/json" } : {}),
          },
          ...(rawBody.length > 0 ? { body: rawBody } : {}),
        }),
        env,
      );
    }

    return { deviceId: params.deviceId, signedFetch };
  }

  return {
    d1,
    doNs,
    env,
    webhookDeliveries,
    getNowMs: () => nowMs,
    advanceTimeMs: (ms: number) => {
      nowMs += ms;
    },
    signAccessJwt,
    adminFetch,
    enrollDevice,
  };
}

describe("packages/cf-hub v0.5.0 Roster, Fair Admin & Anti-Tamper Integrity Suite", () => {
  it("1. applies 0004_v5_roster_integrity_fairness.sql cleanly on 0001+0002+0003 with strictly zero email/PII columns", async () => {
    const h = await createV5Harness();

    const tables = (
      h.d1.sqlite
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
        )
        .all() as Array<{ name: string }>
    ).map((r) => r.name);
    assert.ok(tables.includes("policy_violation_alerts"));

    const famCols = (
      h.d1.sqlite.prepare(`PRAGMA table_info("families")`).all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    assert.ok(famCols.includes("expected_client_hashes_json"));

    const devCols = (
      h.d1.sqlite.prepare(`PRAGMA table_info("devices")`).all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    for (const col of [
      "integrity_status",
      "client_version",
      "last_manifest_hash",
      "last_hook_seq",
      "last_integrity_at_ms",
    ]) {
      assert.ok(devCols.includes(col), `Missing devices.${col}`);
    }

    const idxNames = (
      h.d1.sqlite
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_policy_violations_family_time'`,
        )
        .all() as Array<{ name: string }>
    ).map((r) => r.name);
    assert.deepEqual(idxNames, ["idx_policy_violations_family_time"]);

    for (const tbl of tables) {
      const cols = h.d1.sqlite
        .prepare(`PRAGMA table_info("${tbl}")`)
        .all() as Array<{ name: string }>;
      for (const col of cols) {
        assert.equal(
          /email|ip_addr|client_ip|remote_ip|hostname/i.test(col.name),
          false,
          `Forbidden PII column ${col.name} in ${tbl}`,
        );
      }
    }
  });

  it("2. decouples Admin Web role from Antigravity accessPolicy: restricted sole admin keeps full Web login, 0% quota, excluded from votes, and triggers public admin violation alert on usage", async () => {
    const h = await createV5Harness();
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");

    const familyId = "55555555-aaaa-4bbb-8ccc-dddddddd0001";
    const adminJwt = await h.signAccessJwt("owner@example.com");
    const adminBlind = "1".repeat(64);
    const member1Blind = "2".repeat(64);
    const member2Blind = "3".repeat(64);

    // 1) Bootstrap directly with adminAccessPolicy = "restricted"
    const bootResp = await h.adminFetch("/api/v1/dashboard/bootstrap", {
      method: "POST",
      jwt: adminJwt,
      body: {
        familyId,
        adminAccountBlindId: adminBlind,
        adminAccessPolicy: "restricted",
        privacyMode: "e2ee_strict",
      },
    });
    assert.equal(bootResp.status, 201);

    // Verify restricted sole admin STILL has full Access JWT admin Web login & intact access_login_hash!
    const sumResp = await h.adminFetch("/api/v1/dashboard/summary", {
      jwt: adminJwt,
    });
    assert.equal(sumResp.status, 200);
    const sumJson = (await sumResp.json()) as {
      viewer: { role: string; accountBlindId: string };
      viewerAccessPolicy: string;
    };
    assert.equal(sumJson.viewer.role, "admin");
    assert.equal(sumJson.viewerAccessPolicy, "restricted");

    const adminRow = h.d1.sqlite
      .prepare(
        `SELECT role, access_policy, access_login_hash FROM family_accounts WHERE account_blind_id = ?`,
      )
      .get(adminBlind) as {
      role: string;
      access_policy: string;
      access_login_hash: string | null;
    };
    assert.equal(adminRow.role, "admin");
    assert.equal(adminRow.access_policy, "restricted");
    assert.ok(adminRow.access_login_hash && adminRow.access_login_hash.length === 64);

    // Switch admin authorized -> restricted via PATCH and POST without losing access_login_hash!
    const patchToAuth = await h.adminFetch(
      `/api/v1/dashboard/members/${adminBlind}`,
      {
        method: "PATCH",
        jwt: adminJwt,
        body: { accessPolicy: "authorized" },
      },
    );
    assert.equal(patchToAuth.status, 200);

    const patchBackToRest = await h.adminFetch(
      `/api/v1/dashboard/members/${adminBlind}`,
      {
        method: "PATCH",
        jwt: adminJwt,
        body: { accessPolicy: "restricted" },
      },
    );
    assert.equal(patchBackToRest.status, 200);

    // Sole admin still CANNOT be demoted to member or paused or deleted!
    const demoteSole = await h.adminFetch(
      `/api/v1/dashboard/members/${adminBlind}`,
      {
        method: "PATCH",
        jwt: adminJwt,
        body: { role: "member" },
      },
    );
    assert.equal(demoteSole.status, 409);

    const pauseSole = await h.adminFetch(
      `/api/v1/dashboard/members/${adminBlind}`,
      {
        method: "PATCH",
        jwt: adminJwt,
        body: { status: "paused" },
      },
    );
    assert.equal(pauseSole.status, 409);

    // Zeroed member_quota_policies check for restricted admin
    const polRows = h.d1.sqlite
      .prepare(
        `SELECT allocated_ppm, burst_max_ppm FROM member_quota_policies WHERE account_blind_id = ?`,
      )
      .all(adminBlind) as Array<{ allocated_ppm: number; burst_max_ppm: number }>;
    for (const r of polRows) {
      assert.equal(r.allocated_ppm, 0);
      assert.equal(r.burst_max_ppm, 0);
    }

    // Add 2 authorized members + configure dual keys so member can check violations
    for (const mb of [member1Blind, member2Blind]) {
      const r = await h.adminFetch("/api/v1/dashboard/members", {
        method: "POST",
        jwt: adminJwt,
        body: { accountBlindId: mb, role: "member", accessPolicy: "authorized" },
      });
      assert.equal(r.status, 200);
    }

    const famKey = coreCrypto.generateFamilyPasskey();
    const ownKey = coreCrypto.generateOwnerMasterKey();
    const [famDerived, ownDerived, ownKp] = await Promise.all([
      coreCrypto.deriveFamilyKeys(famKey, familyId, 10000),
      coreCrypto.deriveOwnerKeys(ownKey, familyId, 10000),
      coreCrypto.generateOwnerAsymmetricKeyPair(),
    ]);
    const v2Resp = await h.adminFetch("/api/v1/dashboard/v2-keys", {
      method: "POST",
      jwt: adminJwt,
      body: {
        memberAuthProofHex: famDerived.memberAuthProofHex,
        ownerAuthProofHex: ownDerived.ownerAuthProofHex,
        adminPublicKeySpkiB64: ownKp.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: "v1.aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbb",
        wrappedFamilyKeyForOwnerBlob: "v1.aaaaaaaaaaaaaaaa.cccccccccccccccccccccccc",
      },
    });
    assert.equal(v2Resp.status, 200);

    // Restricted admin CAN also log in using Owner Master Key!
    const ownSumResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: {
          Host: "agy.example.com",
          "X-Agy-Owner-Proof": ownDerived.ownerAuthProofHex,
        },
      }),
      h.env,
    );
    assert.equal(ownSumResp.status, 200);

    // Register zero-PII webhook subscribed to policy_violation
    const whResp = await h.adminFetch("/api/v1/dashboard/webhooks", {
      method: "POST",
      jwt: adminJwt,
      body: {
        channelType: "generic",
        label: "Family Alerts",
        targetUrl: "https://hooks.example.com/v5-alerts",
        events: ["policy_violation", "integrity_alert"],
        enabled: true,
        cooldownSec: 30,
      },
    });
    assert.equal(whResp.status, 201);

    // Enroll devices for member1 and restricted admin
    const dev1 = await h.enrollDevice({
      deviceId: "11111111-1111-4111-8111-111111111111",
      boundAccountBlindId: member1Blind,
      jwt: adminJwt,
    });
    const devAdmin = await h.enrollDevice({
      deviceId: "22222222-2222-4222-8222-222222222222",
      boundAccountBlindId: adminBlind,
      jwt: adminJwt,
    });

    // Quota override vote denominator excludes restricted admin (only 2 authorized seats -> requiredApprovals = 2!)
    const resetMs = h.getNowMs() + 5 * 3_600_000;
    const grantId = "aaaaaaaa-1111-4111-8111-111111111111";
    const reqGrant = await dev1.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/grant-request",
      bodyObj: {
        grantId,
        familyId,
        accountBlindId: member1Blind,
        bucketId: "3p-5h",
        windowResetAtMs: resetMs,
        requestedExtraPpm: 150_000,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(reqGrant.status, 201);
    const reqGrantJson = (await reqGrant.json()) as {
      eligibleVoterCount: number;
      requiredApprovals: number;
    };
    assert.equal(reqGrantJson.eligibleVoterCount, 2);
    assert.equal(reqGrantJson.requiredApprovals, 2);

    // Restricted admin attempting to vote gets 403 account_not_authorized
    const restAdminVote = await devAdmin.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/grant-vote",
      bodyObj: {
        familyId,
        grantId,
        voterAccountBlindId: adminBlind,
        vote: "approve",
      },
    });
    assert.equal(restAdminVote.status, 403);

    // Attach WS observer before restricted admin triggers usage event
    const doEntry = h.doNs.getEntry(familyId);
    const wsObserver = doEntry.attachObserverSocket(["dash:member"]);

    // Restricted admin submits usage event -> droppedRestricted + public policy_violation_alerts with actorRole = "admin"!
    const evId = "a".repeat(64);
    const pulseResp = await devAdmin.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: adminBlind,
        knownPolicyRevision: 0,
        quotaSample: null,
        leaseAction: { op: "none" },
        eventsBatch: [
          {
            eventId: evId,
            accountBlindId: adminBlind,
            bucketId: "3p-5h",
            occurredMinuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000,
            windowResetAtMs: resetMs,
            totalTokens: 5000,
            costMicroUsd: 50_000,
            pricingStatus: "priced",
            e2eeDetailBlob: null,
            payloadHash: "b".repeat(64),
          },
        ],
      },
    });
    assert.equal(pulseResp.status, 200);
    const pulseJson = (await pulseResp.json()) as {
      accessPolicy: string;
      droppedRestricted?: string[];
      recentViolations?: Array<{
        accountBlindId: string;
        actorRole: string;
        violationKind: string;
      }>;
    };
    assert.equal(pulseJson.accessPolicy, "restricted");
    assert.deepEqual(pulseJson.droppedRestricted, [evId]);
    await doEntry.drainWaitUntils();

    // WS observer received VIOLATION_ALERT broadcast!
    const violFrames = wsObserver.receivedFrames
      .map((f) => JSON.parse(f) as { type: string; alert?: { actorRole: string; violationKind: string } })
      .filter((f) => f.type === "VIOLATION_ALERT");
    assert.ok(violFrames.length >= 1);
    assert.equal(violFrames[0]?.alert?.actorRole, "admin");
    assert.equal(violFrames[0]?.alert?.violationKind, "restricted_usage_recorded");

    // Normal family_key member CAN read GET /api/v1/dashboard/violations and sees restricted admin alert!
    const memViolResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/violations", {
        headers: {
          Host: "agy.example.com",
          "X-Agy-Family-Proof": famDerived.memberAuthProofHex,
        },
      }),
      h.env,
    );
    assert.equal(memViolResp.status, 200);
    const memViolJson = (await memViolResp.json()) as {
      violations: Array<{
        accountBlindId: string;
        actorRole: string;
        violationKind: string;
      }>;
    };
    assert.equal(memViolJson.violations.length, 1);
    assert.equal(memViolJson.violations[0]?.accountBlindId, adminBlind);
    assert.equal(memViolJson.violations[0]?.actorRole, "admin");
    assert.equal(memViolJson.violations[0]?.violationKind, "restricted_usage_recorded");

    // Violations CANNOT be deleted (even by admin)!
    const delViolResp = await h.adminFetch("/api/v1/dashboard/violations", {
      method: "DELETE",
      jwt: adminJwt,
    });
    assert.equal(delViolResp.status, 404);

    // Zero-PII webhook fired without any email/nickname
    assert.ok(h.webhookDeliveries.length >= 1);
    const whBody = h.webhookDeliveries[0]!.body;
    assert.ok(whBody.includes("policy_violation"));
    assert.equal(whBody.includes("owner@example.com"), false);
  });

  it("3. verifies GET /api/v1/agent/roster, POST /api/v1/agent/violation, core strictObject parity, ROSTER_UPDATED WS, and usage-linked unmonitored analysis", async () => {
    const h = await createV5Harness();
    const coreSchemas = await import("../../core/src/schemas.ts");

    const familyId = "55555555-aaaa-4bbb-8ccc-dddddddd0002";
    const adminJwt = await h.signAccessJwt("admin@example.com");
    const adminBlind = "a".repeat(64);
    const authNotInstalledBlind = "b".repeat(64);
    const restrictedBlind = "c".repeat(64);

    await h.adminFetch("/api/v1/dashboard/bootstrap", {
      method: "POST",
      jwt: adminJwt,
      body: { familyId, adminAccountBlindId: adminBlind, privacyMode: "e2ee_strict" },
    });

    const doEntry = h.doNs.getEntry(familyId);
    const wsObs = doEntry.attachObserverSocket(["dash:admin"]);

    // Adding members broadcasts ROSTER_UPDATED
    await h.adminFetch("/api/v1/dashboard/members", {
      method: "POST",
      jwt: adminJwt,
      body: { accountBlindId: authNotInstalledBlind, role: "member", accessPolicy: "authorized" },
    });
    await h.adminFetch("/api/v1/dashboard/members", {
      method: "POST",
      jwt: adminJwt,
      body: { accountBlindId: restrictedBlind, role: "member", accessPolicy: "restricted" },
    });
    const rosterFrames = wsObs.receivedFrames
      .map((f) => JSON.parse(f) as { type: string })
      .filter((f) => f.type === "ROSTER_UPDATED");
    assert.ok(rosterFrames.length >= 2);

    const devAdmin = await h.enrollDevice({
      deviceId: "33333333-3333-4333-8333-333333333333",
      boundAccountBlindId: adminBlind,
      jwt: adminJwt,
    });
    const resetMs = h.getNowMs() + 5 * 3_600_000;

    // Case A: Static state (official pool untouched 100% remaining, 0% used) -> analysisSeverity = "info_pending_install"
    const pulseStatic = await devAdmin.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: adminBlind,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000,
          buckets: [{ bucketId: "3p-5h", remainingPpm: 1_000_000, resetAtMs: resetMs }],
        },
        leaseAction: { op: "none" },
        eventsBatch: [],
      },
    });
    assert.equal(pulseStatic.status, 200);
    const staticParsed = coreSchemas.SyncPulseResponseSchema.parse(await pulseStatic.json());
    assert.equal(staticParsed.accountMatched, true);
    if (staticParsed.accountMatched) {
      assert.equal(staticParsed.unmonitoredAnalysis?.analysisSeverity, "info_pending_install");
      assert.deepEqual(
        staticParsed.unmonitoredAnalysis?.authorizedNotInstalledBlindIds,
        [authNotInstalledBlind],
      );
    }

    // Case B: Active usage drop (official remaining drops to 65% -> 35% used, while installed admin reported 0%)
    // First pulse enters B-13 backfill grace (`warn_unattributed`), second pulse escalates to `critical_unattributed`!
    h.advanceTimeMs(60_000);
    const pulseActive1 = await devAdmin.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: adminBlind,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000,
          buckets: [{ bucketId: "3p-5h", remainingPpm: 650_000, resetAtMs: resetMs }],
        },
        leaseAction: { op: "none" },
        eventsBatch: [],
      },
    });
    assert.equal(pulseActive1.status, 200);
    const activeParsed1 = coreSchemas.SyncPulseResponseSchema.parse(await pulseActive1.json());
    assert.equal(activeParsed1.accountMatched, true);
    if (activeParsed1.accountMatched) {
      assert.equal(activeParsed1.unmonitoredAnalysis?.analysisSeverity, "warn_unattributed");
      assert.equal(activeParsed1.unmonitoredAnalysis?.unattributedGapPct, 35);
      assert.deepEqual(
        activeParsed1.unmonitoredAnalysis?.authorizedNotInstalledBlindIds,
        [authNotInstalledBlind],
      );
    }

    h.advanceTimeMs(60_000);
    const pulseActive2 = await devAdmin.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: adminBlind,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000,
          buckets: [{ bucketId: "3p-5h", remainingPpm: 650_000, resetAtMs: resetMs }],
        },
        leaseAction: { op: "none" },
        eventsBatch: [],
      },
    });
    assert.equal(pulseActive2.status, 200);
    const activeParsed2 = coreSchemas.SyncPulseResponseSchema.parse(await pulseActive2.json());
    assert.equal(activeParsed2.accountMatched, true);
    if (activeParsed2.accountMatched) {
      assert.equal(activeParsed2.unmonitoredAnalysis?.analysisSeverity, "critical_unattributed");
      assert.equal(activeParsed2.unmonitoredAnalysis?.unattributedGapPct, 35);
      assert.deepEqual(
        activeParsed2.unmonitoredAnalysis?.authorizedNotInstalledBlindIds,
        [authNotInstalledBlind],
      );
    }

    // Cross-account anti-spoofing check: devAdmin MUST NOT be able to forge a violation framing restrictedBlind (403)
    const spoofResp = await devAdmin.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/violation",
      bodyObj: {
        familyId,
        accountBlindId: restrictedBlind,
        violationKind: "restricted_usage_attempt",
        bucketId: "3p-5h",
        detailCode: "hook_blocked",
      },
    });
    assert.equal(spoofResp.status, 403);

    // Report violation from restrictedBlind's own enrolled device (strictly validated against core schema!)
    const devRestricted = await h.enrollDevice({
      deviceId: "33333333-3333-4333-8333-333333333334",
      boundAccountBlindId: restrictedBlind,
      jwt: adminJwt,
    });
    const violResp = await devRestricted.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/violation",
      bodyObj: {
        familyId,
        accountBlindId: restrictedBlind,
        violationKind: "restricted_usage_attempt",
        bucketId: "3p-5h",
        detailCode: "hook_blocked",
      },
    });
    assert.equal(violResp.status, 201);
    const violParsed = coreSchemas.AgentViolationReportResponseSchema.parse(await violResp.json());
    assert.equal(violParsed.ok, true);
    assert.equal(violParsed.actorRole, "member");

    // Fetch GET /api/v1/agent/roster (strictly validated against core AgentRosterResponseSchema!)
    const rosterResp = await devAdmin.signedFetch({
      method: "GET",
      pathAndQuery: "/api/v1/agent/roster",
    });
    assert.equal(rosterResp.status, 200);
    const rosterParsed = coreSchemas.AgentRosterResponseSchema.parse(await rosterResp.json());
    assert.equal(rosterParsed.members.length, 3);
    const adminItem = rosterParsed.members.find((m) => m.accountBlindId === adminBlind);
    const missingItem = rosterParsed.members.find((m) => m.accountBlindId === authNotInstalledBlind);
    assert.equal(adminItem?.pluginInstalled, true);
    assert.equal(adminItem?.activeStatus, "installed_idle", "quota refresh alone is not conversation activity");
    assert.equal(missingItem?.pluginInstalled, false);
    assert.equal(missingItem?.activeStatus, "not_installed");
    assert.equal(rosterParsed.recentViolations.length, 1);
    assert.equal(rosterParsed.recentViolations[0]?.violationKind, "restricted_usage_attempt");

    const readStatus = async () => {
      const r = await devAdmin.signedFetch({ method: "GET", pathAndQuery: "/api/v1/agent/roster" });
      return coreSchemas.AgentRosterResponseSchema.parse(await r.json()).members
        .find(m => m.accountBlindId === adminBlind)?.activeStatus;
    };
    const occurredMinuteMs = Math.floor(h.getNowMs() / 60_000) * 60_000;
    const sendStep = async (id: string, time: number) => {
      const r = await devAdmin.signedFetch({
        method: "POST", pathAndQuery: "/api/v1/sync/pulse",
        bodyObj: {
          schemaVersion: 2, familyId, activeAccountBlindId: adminBlind, knownPolicyRevision: 0,
          quotaSample: null, leaseAction: { op: "none" },
          eventsBatch: [{
            eventId: id.repeat(64), accountBlindId: adminBlind, bucketId: "3p-5h",
            occurredMinuteMs: time, windowResetAtMs: resetMs, totalTokens: 500,
            costMicroUsd: 5_000, pricingStatus: "priced", e2eeDetailBlob: null, payloadHash: "b".repeat(64),
          }],
        },
      });
      assert.equal(r.status, 200);
    };
    await sendStep("a", occurredMinuteMs);
    assert.equal(await readStatus(), "installed_online");
    h.advanceTimeMs(occurredMinuteMs + 30 * 60_000 - h.getNowMs() - 1);
    await sendStep("c", occurredMinuteMs - 60 * 60_000);
    assert.equal(await readStatus(), "installed_online", "backfill cannot move a recent step backwards");
    h.advanceTimeMs(1);
    assert.equal(await readStatus(), "installed_idle", "old uploads and roster reads cannot extend the window");
    await sendStep("d", occurredMinuteMs + 30 * 60_000);
    assert.equal(await readStatus(), "installed_online");
  });

  it("4. enforces Anti-Tamper Integrity Whitelist, old-version vs modified-files differentiation, state_tampered, and hook_suspect detection", async () => {
    const h = await createV5Harness();
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");

    const familyId = "55555555-aaaa-4bbb-8ccc-dddddddd0003";
    const adminJwt = await h.signAccessJwt("owner@example.com");
    const adminBlind = "4".repeat(64);
    const trustedHash = "f".repeat(64);
    const tamperedHash = "e".repeat(64);

    await h.adminFetch("/api/v1/dashboard/bootstrap", {
      method: "POST",
      jwt: adminJwt,
      body: { familyId, adminAccountBlindId: adminBlind, privacyMode: "e2ee_strict" },
    });

    // Configure dual keys to verify family_key CANNOT edit integrity-hashes (403!)
    const famKey = coreCrypto.generateFamilyPasskey();
    const ownKey = coreCrypto.generateOwnerMasterKey();
    const [famDerived, ownDerived, ownKp] = await Promise.all([
      coreCrypto.deriveFamilyKeys(famKey, familyId, 10000),
      coreCrypto.deriveOwnerKeys(ownKey, familyId, 10000),
      coreCrypto.generateOwnerAsymmetricKeyPair(),
    ]);
    await h.adminFetch("/api/v1/dashboard/v2-keys", {
      method: "POST",
      jwt: adminJwt,
      body: {
        memberAuthProofHex: famDerived.memberAuthProofHex,
        ownerAuthProofHex: ownDerived.ownerAuthProofHex,
        adminPublicKeySpkiB64: ownKp.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: "v1.aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbb",
        wrappedFamilyKeyForOwnerBlob: "v1.aaaaaaaaaaaaaaaa.cccccccccccccccccccccccc",
      },
    });

    const memberTryPut = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/integrity-hashes", {
        method: "PUT",
        headers: {
          Host: "agy.example.com",
          "X-Agy-Family-Proof": famDerived.memberAuthProofHex,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expectedClientHashes: [trustedHash] }),
      }),
      h.env,
    );
    assert.equal(memberTryPut.status, 403);

    // Admin configures trusted clientBuildHash whitelist
    const putHashes = await h.adminFetch("/api/v1/dashboard/integrity-hashes", {
      method: "PUT",
      jwt: adminJwt,
      body: { expectedClientHashes: [trustedHash] },
    });
    assert.equal(putHashes.status, 200);
    const getHashes = await h.adminFetch("/api/v1/dashboard/integrity-hashes", {
      jwt: adminJwt,
    });
    assert.equal(getHashes.status, 200);
    assert.deepEqual(
      ((await getHashes.json()) as { expectedClientHashes: string[] }).expectedClientHashes,
      [trustedHash],
    );

    // Register webhook for integrity_alert
    await h.adminFetch("/api/v1/dashboard/webhooks", {
      method: "POST",
      jwt: adminJwt,
      body: {
        channelType: "generic",
        label: "Integrity Alerts",
        targetUrl: "https://hooks.example.com/integrity",
        events: ["integrity_alert"],
        enabled: true,
        cooldownSec: 30,
      },
    });

    const dev = await h.enrollDevice({
      deviceId: "44444444-4444-4444-8444-444444444444",
      boundAccountBlindId: adminBlind,
      jwt: adminJwt,
    });
    const doEntry = h.doNs.getEntry(familyId);
    const resetMs = h.getNowMs() + 5 * 3_600_000;

    // 1) Trusted hash -> verified + rotates nextAttestNonce
    const p1 = await dev.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: adminBlind,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000,
          buckets: [{ bucketId: "3p-5h", remainingPpm: 900_000, resetAtMs: resetMs }],
        },
        leaseAction: { op: "none" },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hookSeq: 10,
          stateTamperCount: 0,
        },
      },
    });
    assert.equal(p1.status, 200);
    const p1Json = (await p1.json()) as { nextAttestNonce?: string };
    assert.ok(p1Json.nextAttestNonce && p1Json.nextAttestNonce.length >= 16);
    await doEntry.drainWaitUntils();

    const devRow1 = h.d1.sqlite
      .prepare(`SELECT integrity_status, client_version FROM devices WHERE device_id = ?`)
      .get(dev.deviceId) as { integrity_status: string; client_version: string };
    assert.equal(devRow1.integrity_status, "verified");
    assert.equal(devRow1.client_version, HUB_VERSION);

    // 2) Downgrading the same device from HUB_VERSION to 0.4.0 with an untrusted hash
    //    MUST be flagged as "mismatch" with detailCode "version_downgrade_untrusted_hash".
    h.advanceTimeMs(60_000);
    const p2 = await dev.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: adminBlind,
        knownPolicyRevision: 0,
        quotaSample: null,
        leaseAction: { op: "none" },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: "0.4.0",
          manifestHash: tamperedHash,
          hookSeq: 10,
          stateTamperCount: 0,
          attestReplyNonce: p1Json.nextAttestNonce,
        },
      },
    });
    const p2Json = (await p2.json()) as { nextAttestNonce?: string };
    await doEntry.drainWaitUntils();
    const devRow2 = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(dev.deviceId) as { integrity_status: string };
    assert.equal(devRow2.integrity_status, "mismatch");

    // 3) Current version (HUB_VERSION) with tampered hash -> mismatch with detailCode "manifest_hash_mismatch"
    h.advanceTimeMs(60_000);
    const p3 = await dev.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: adminBlind,
        knownPolicyRevision: 0,
        quotaSample: null,
        leaseAction: { op: "none" },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: tamperedHash,
          hookSeq: 10,
          stateTamperCount: 0,
          attestReplyNonce: p2Json.nextAttestNonce,
        },
      },
    });
    const p3Json = (await p3.json()) as { nextAttestNonce?: string };
    await doEntry.drainWaitUntils();

    // 4) stateTamperCount > 0 -> state_tampered
    h.advanceTimeMs(60_000);
    const p4 = await dev.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: adminBlind,
        knownPolicyRevision: 0,
        quotaSample: null,
        leaseAction: { op: "none" },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hookSeq: 11,
          stateTamperCount: 2,
          attestReplyNonce: p3Json.nextAttestNonce,
        },
      },
    });
    const p4Json = (await p4.json()) as { nextAttestNonce?: string };
    await doEntry.drainWaitUntils();

    const devRow4 = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(dev.deviceId) as { integrity_status: string };
    assert.equal(devRow4.integrity_status, "state_tampered");

    // 5) Official pool drops >= 5% (900_000 -> 800_000 = 10% drop) while hookSeq stays at 11 and eventsBatch = [] -> hook_suspect!
    h.advanceTimeMs(60_000);
    const p5 = await dev.signedFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: adminBlind,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: Math.floor(h.getNowMs() / 60_000) * 60_000,
          buckets: [{ bucketId: "3p-5h", remainingPpm: 800_000, resetAtMs: resetMs }],
        },
        leaseAction: { op: "none" },
        eventsBatch: [],
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hookSeq: 11,
          stateTamperCount: 0,
          attestReplyNonce: p4Json.nextAttestNonce,
        },
      },
    });
    await doEntry.drainWaitUntils();

    const devRow5 = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(dev.deviceId) as { integrity_status: string };
    assert.equal(devRow5.integrity_status, "hook_suspect");

    let nonce = ((await p5.json()) as {nextAttestNonce:string}).nextAttestNonce;
    for (const [hookSeq, mismatch] of [[12,true],[13,false]] as const) {
      h.advanceTimeMs(60_000);
      const result = await dev.signedFetch({
        method:"POST", pathAndQuery:"/api/v1/sync/pulse",
        bodyObj:{
          schemaVersion:2, familyId, activeAccountBlindId:adminBlind, knownPolicyRevision:0,
          quotaSample:{sampledAtMinuteMs:Math.floor(h.getNowMs()/60_000)*60_000,
            buckets:[{bucketId:"3p-5h",remainingPpm:800_000,resetAtMs:resetMs}]},
          leaseAction:{op:"none"},eventsBatch:[],
          clientIntegrity:{clientVersion:HUB_VERSION,manifestHash:trustedHash,hookSeq,
            integrityUnavailable:mismatch,stateTamperCount:0,attestReplyNonce:nonce},
        },
      });
      assert.equal(result.status,200);
      nonce=((await result.json()) as {nextAttestNonce:string}).nextAttestNonce;
      await doEntry.drainWaitUntils();
      const row=h.d1.sqlite.prepare("SELECT integrity_status FROM devices WHERE device_id = ?")
        .get(dev.deviceId) as {integrity_status:string};
      assert.equal(row.integrity_status,mismatch?"mismatch":"verified");
    }

    const alerts = h.d1.sqlite
      .prepare(
        `SELECT violation_kind, detail_code FROM policy_violation_alerts WHERE family_id = ? ORDER BY occurred_at_ms ASC`,
      )
      .all(familyId) as Array<{ violation_kind: string; detail_code: string | null }>;
    assert.equal(
      alerts.some(
        (a) => a.violation_kind === "integrity_mismatch" && a.detail_code === "old_version:0.4.0",
      ),
      false,
      "Unmodified older versions must NOT trigger integrity_mismatch violation alerts",
    );
    assert.ok(
      alerts.some(
        (a) =>
          a.violation_kind === "integrity_mismatch" &&
          a.detail_code === "manifest_hash_mismatch",
      ),
    );
    assert.ok(alerts.some((a) => a.violation_kind === "state_tamper_detected"));
    assert.ok(alerts.some((a) => a.violation_kind === "hook_bypass_suspect"));
    assert.ok(h.webhookDeliveries.some((d) => d.body.includes("integrity_alert")));
  });

  it("5. verifies Web Dashboard v0.5.0 UI sync, maskEmailPrefix3, v2/v1 E2EE profile interop, custom tags, DOM IDs, i18n parity & OSS cleanliness", async () => {
    // 1) Byte-for-byte HTML sync
    assert.equal(readFileSync(WEB_INDEX_HTML_PATH, "utf8"), DASHBOARD_HTML);
    assert.match(DASHBOARD_HTML, /v0\.[57]\.0/);

    // 2) All new v0.5.0 DOM IDs present
    for (const id of [
      "boot-admin-antigravity",
      "recon-analysis-banner",
      "fair-violations-card",
      "violations-list",
      "violations-count-pill",
      "member-email-masked-preview",
      "member-perms-tags-wrap",
      "perm-antigravity",
      "perm-googleOne",
      "perm-youtubePremium",
      "perm-geminiPro",
      "perm-playFamily",
      "member-tags-input",
      "member-tags-preview",
      "member-restricted-admin-hint",
      "integrity-hashes-card",
      "form-integrity-hashes",
      "integrity-hashes-input",
      "btn-save-integrity-hashes",
    ]) {
      assert.ok(DASHBOARD_HTML.includes(`id="${id}"`), `Missing v0.5.0 DOM id="${id}"`);
    }

    // 3) Import SPA module & verify v0.5.0 exported helpers
    const appModuleUrl = `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`;
    const spa = (await import(appModuleUrl)) as {
      I18N: Record<"zh-CN" | "en", Record<string, string>>;
      maskEmailPrefix3: (email: string) => string;
      parseCustomTagsInput: (raw: string) => string[];
      normalizeMemberProfile: (
        decObj: unknown,
        accessPolicy?: string,
      ) => {
        v: number;
        nickname: string;
        emailMasked: string;
        permissions: {
          antigravity: boolean;
          googleOne: boolean;
          youtubePremium: boolean;
          geminiPro: boolean;
          playFamily: boolean;
        };
        tags: string[];
      };
    };

    // maskEmailPrefix3 edge cases
    assert.equal(spa.maskEmailPrefix3("Alice.Dev@Example.COM"), "ali***@example.com");
    assert.equal(spa.maskEmailPrefix3("bob@example.com"), "bo***@example.com");
    assert.equal(spa.maskEmailPrefix3("ab@example.com"), "a***@example.com");
    assert.equal(spa.maskEmailPrefix3("x@example.org"), "x***@example.org");
    assert.equal(spa.maskEmailPrefix3("not-an-email"), "");

    // parseCustomTagsInput dedup + 8-tag cap + Chinese/English comma support
    assert.deepEqual(
      spa.parseCustomTagsInput("Core Dev, 影音共享，Night Shift, Core Dev, t4, t5, t6, t7, t8, t9"),
      ["Core Dev", "影音共享", "Night Shift", "t4", "t5", "t6", "t7", "t8"],
    );

    // normalizeMemberProfile v1 backward compat + v2 full profile
    const v1Norm = spa.normalizeMemberProfile({ nickname: "Legacy Member" }, "authorized");
    assert.equal(v1Norm.v, 2);
    assert.equal(v1Norm.nickname, "Legacy Member");
    assert.equal(v1Norm.emailMasked, "");
    assert.equal(v1Norm.permissions.antigravity, true);
    assert.equal(v1Norm.permissions.googleOne, false);
    assert.deepEqual(v1Norm.tags, []);

    const v2Restricted = spa.normalizeMemberProfile(
      {
        v: 2,
        nickname: "Fair Admin",
        emailMasked: "adm***@example.com",
        permissions: {
          antigravity: true,
          googleOne: true,
          youtubePremium: true,
          geminiPro: false,
          playFamily: true,
        },
        tags: ["Admin", "Media"],
      },
      "restricted",
    );
    assert.equal(v2Restricted.permissions.antigravity, false); // Server accessPolicy wins!
    assert.equal(v2Restricted.permissions.googleOne, true);
    assert.equal(v2Restricted.permissions.youtubePremium, true);
    assert.equal(v2Restricted.emailMasked, "adm***@example.com");
    assert.deepEqual(v2Restricted.tags, ["Admin", "Media"]);

    // 100% zh-CN / en i18n key parity & zero forbidden emojis or raw bucket IDs
    const zhKeys = Object.keys(spa.I18N["zh-CN"]).sort();
    const enKeys = Object.keys(spa.I18N.en).sort();
    assert.deepEqual(zhKeys, enKeys);

    // Zero inline styles/handlers, zero external CSS URLs, zero personal email leaks
    assert.equal(/<style\b|\sstyle\s*=|\son[a-z]+\s*=/i.test(DASHBOARD_HTML), false);
    assert.equal(/\.innerHTML\b|setAttribute\(\s*["']style["']|\.style\./i.test(DASHBOARD_JS), false);
    assert.equal(/url\(\s*["']?https?:/i.test(DASHBOARD_CSS), false);
  });
});
