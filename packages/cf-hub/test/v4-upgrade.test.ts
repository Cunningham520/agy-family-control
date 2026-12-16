import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  clearJwksCacheForTests,
  computeMemberPinHashHex,
} from "../src/access-jwt.ts";
import {
  EMPTY_BODY_SHA256_HEX,
  buildCanonicalSignatureString,
} from "../src/auth-ed25519.ts";
import { FamilyHubDO } from "../src/family-hub-do.ts";
import worker from "../src/index.ts";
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
  public failNextBatch = false;
  constructor(sql: string) {
    this.sqlite.exec(sql);
  }
  public prepare(q: string): D1PreparedStatement {
    return new MockD1Stmt(this, q) as unknown as D1PreparedStatement;
  }
  public async batch<T = unknown>(stmts: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    if (this.failNextBatch) {
      this.failNextBatch = false;
      throw new Error("Simulated transient D1 batch failure");
    }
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

async function createV4Harness(envOverrides?: Partial<Env>) {
  clearJwksCacheForTests();
  const fullSql = [
    readFileSync(MIGRATION_0001, "utf8"),
    readFileSync(MIGRATION_0002, "utf8"),
    readFileSync(MIGRATION_0003, "utf8"),
    readFileSync(resolve(PACKAGE_ROOT, "migrations", "0005_key_continuity.sql"), "utf8"),
  ].join("\n");
  const d1 = new MockD1(fullSql);
  const doNs = new MockDoNs();
  let nowMs = 1_796_800_200_000; // Exact 5-min boundary in 2026-12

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
  const kid = "v4-test-kid";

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
    SERVER_ACCESS_PEPPER: "v4-unit-test-pepper-high-entropy-secret-32b",
    EPHEMERAL_RL_SECRET: "v4-unit-test-rl-high-entropy-secret-32b",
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
    const nowSec = Math.floor(nowMs / 1000);
    const h = bytesToBase64Url(
      utf8Bytes(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })),
    );
    const p = bytesToBase64Url(
      utf8Bytes(
        JSON.stringify({
          aud: [env.CF_ACCESS_AUD],
          iss: `https://${env.CF_ACCESS_TEAM_DOMAIN}`,
          email,
          sub: "sub-v4",
          iat: nowSec - 5,
          nbf: nowSec - 5,
          exp: nowSec + 3600,
        }),
      ),
    );
    const sig = await crypto.subtle.sign(
      { name: "RSASSA-PKCS1-v1_5" },
      rsaPair.privateKey,
      toArrayBuffer(utf8Bytes(`${h}.${p}`)),
    );
    return `${h}.${p}.${bytesToBase64Url(new Uint8Array(sig))}`;
  }

  async function dashFetch(
    method: string,
    path: string,
    opts?: { headers?: Record<string, string>; body?: unknown },
  ) {
    const hdrs: Record<string, string> = {
      Host: env.DASHBOARD_HOST,
      ...(method !== "GET"
        ? {
            "X-Requested-With": "agy-fc-dashboard",
            "Content-Type": "application/json",
          }
        : {}),
      ...(opts?.headers ?? {}),
    };
    return await worker.fetch(
      new Request(`https://${env.DASHBOARD_HOST}${path}`, {
        method,
        headers: hdrs,
        ...(opts?.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
      }),
      env,
    );
  }

  async function createDevice(deviceId: string) {
    const kp = (await crypto.subtle.generateKey(
      { name: "Ed25519" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const spki = bytesToBase64Url(
      new Uint8Array(await crypto.subtle.exportKey("spki", kp.publicKey)),
    );

    async function signedFetch(params: {
      method: "GET" | "POST" | "DELETE";
      path: string;
      body?: unknown;
      nonce?: string;
      extraHeaders?: Record<string, string>;
    }) {
      const ts = String(nowMs);
      const nb = new Uint8Array(16);
      crypto.getRandomValues(nb);
      const nonce = params.nonce ?? bytesToBase64Url(nb);
      const raw = params.body !== undefined ? JSON.stringify(params.body) : "";
      const bodySha =
        raw.length === 0 ? EMPTY_BODY_SHA256_HEX : await sha256Hex(raw);
      const canonical = buildCanonicalSignatureString({
        method: params.method,
        pathAndQuery: params.path,
        deviceId,
        timestampMs: ts,
        nonce,
        bodySha256Hex: bodySha,
      });
      const sig = bytesToBase64Url(
        new Uint8Array(
          await crypto.subtle.sign(
            { name: "Ed25519" },
            kp.privateKey,
            toArrayBuffer(utf8Bytes(canonical)),
          ),
        ),
      );
      return await worker.fetch(
        new Request(`https://${env.AGENT_API_HOST}${params.path}`, {
          method: params.method,
          headers: {
            Host: env.AGENT_API_HOST,
            "X-Agy-Device-Id": deviceId,
            "X-Agy-Timestamp": ts,
            "X-Agy-Nonce": nonce,
            "X-Agy-Signature": sig,
            ...(raw ? { "Content-Type": "application/json" } : {}),
            ...(params.extraHeaders ?? {}),
          },
          ...(raw ? { body: raw } : {}),
        }),
        env,
      );
    }

    return { deviceId, kp, spki, signedFetch };
  }

  async function enrollDevice(
    adminHeaders: Record<string, string>,
    deviceId: string,
    boundAccountBlindId?: string,
  ) {
    const cResp = await dashFetch("POST", "/api/v1/dashboard/enroll-code", {
      headers: adminHeaders,
      body: boundAccountBlindId ? { boundAccountBlindId } : {},
    });
    assert.equal(cResp.status, 200);
    const { enrollmentCode } = (await cResp.json()) as { enrollmentCode: string };
    const dev = await createDevice(deviceId);
    const eResp = await worker.fetch(
      new Request(`https://${env.AGENT_API_HOST}/api/v1/agent/enroll`, {
        method: "POST",
        headers: {
          Host: env.AGENT_API_HOST,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: dev.deviceId,
          publicKeySpkiB64: dev.spki,
        }),
      }),
      env,
    );
    assert.equal(eResp.status, 200);
    return dev;
  }

  return {
    d1,
    doNs,
    env,
    webhookDeliveries,
    getNowMs: () => nowMs,
    advanceMs: (d: number) => {
      nowMs += d;
    },
    signAccessJwt,
    dashFetch,
    createDevice,
    enrollDevice,
  };
}

const VALID_E2EE_BLOB = `v1.${"A".repeat(16)}.${"B".repeat(32)}`;
const VALID_SEALED_BLOB = `s1.${"C".repeat(60)}.${"D".repeat(16)}.${"E".repeat(32)}`;

describe("packages/cf-hub v0.4.0 Security, Reliability & Feature Upgrade Suite", () => {
  it("1. applies 0003_v4_family_upgrade.sql cleanly on top of 0001+0002 with zero PII columns and 2026-12 official price catalog", async () => {
    const h = await createV4Harness();

    const tables = h.d1.sqlite
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
      )
      .all() as Array<{ name: string }>;
    const names = tables.map((t) => t.name);
    for (const reqTable of [
      "device_bound_accounts",
      "family_key_versions",
      "chat_room_key_wraps",
      "owner_sealed_model_usage_v2",
      "pin_lockouts",
      "family_notification_webhooks",
      "admin_audit_events",
    ]) {
      assert.ok(names.includes(reqTable), `Missing v4 table: ${reqTable}`);
    }

    for (const { name } of tables) {
      const cols = h.d1.sqlite
        .prepare(`PRAGMA table_info("${name}")`)
        .all() as Array<{ name: string }>;
      for (const col of cols) {
        assert.equal(
          /email|ip_addr|client_ip|remote_ip|hostname|prompt|code_text/i.test(
            col.name,
          ),
          false,
          `Forbidden PII column ${col.name} in ${name}`,
        );
      }
    }

    const seededModels = [
      "claude-opus-5-5",
      "claude-sonnet-5-5",
      "gemini-3-8-flash",
      "o3",
      "gemini-4-carbon",
      "gemini-4-hydrogen",
      "gemini-4-argon",
      "gemini-4-neon",
      "claude-opus-4-6",
      "claude-sonnet-4-6",
      "gpt-5",
      "gpt-oss-120b",
    ];
    for (const m of seededModels) {
      const row = h.d1.sqlite
        .prepare(
          `SELECT in_micro_per_1m, out_micro_per_1m FROM price_catalog WHERE model_pattern = ?`,
        )
        .get(m) as { in_micro_per_1m: number; out_micro_per_1m: number } | undefined;
      assert.ok(row, `Missing 2026-12 seeded price row for ${m}`);
      assert.ok(row.in_micro_per_1m > 0);
    }

    // Verify opus-5-5 is $4/$20 (4M/20M micro_usd), NOT old $15/$75 fallback!
    const opus55 = h.d1.sqlite
      .prepare(`SELECT in_micro_per_1m, out_micro_per_1m FROM price_catalog WHERE model_pattern = 'claude-opus-5-5'`)
      .get() as { in_micro_per_1m: number; out_micro_per_1m: number };
    assert.equal(opus55.in_micro_per_1m, 4_000_000);
    assert.equal(opus55.out_micro_per_1m, 20_000_000);
  });

  it("2. enforces B-01 Device <-> Account Principal Binding, lease hijack guard, resetAtMs cap, and chat sentAtMs drift guard", async () => {
    const h = await createV4Harness();
    const adminJwt = await h.signAccessJwt("admin@example.com");
    const adminHdr = { "Cf-Access-Jwt-Assertion": adminJwt };
    const familyId = "00000000-0000-4000-8000-000000004001";
    const alice = "1".repeat(64);
    const bob = "2".repeat(64);
    const personal = "f".repeat(64);

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });

    // Alice enrolls with explicit account-bound code; Bob enrolls legacy-unbound and lazily binds on identity-probe
    const aliceDev = await h.enrollDevice(
      adminHdr,
      "11111111-1111-4111-8111-111111111111",
      alice,
    );
    const bobDev = await h.enrollDevice(
      adminHdr,
      "22222222-2222-4222-8222-222222222222",
    );

    // Bob's first identity-probe lazily binds bobDev -> bob
    const probeOk = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/identity-probe",
      body: { accountBlindId: bob },
    });
    assert.equal(probeOk.status, 200);
    assert.deepEqual(await probeOk.json(), {
      ok: true,
      accountMatched: true,
      accessPolicy: "authorized",
      serverTimeMs: h.getNowMs(),
    });

    // Unmatched personal account on bobDev returns zero-leakage accountMatched: false!
    const probePersonal = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/identity-probe",
      body: { accountBlindId: personal },
    });
    assert.equal(probePersonal.status, 200);
    assert.deepEqual(await probePersonal.json(), {
      ok: true,
      accountMatched: false,
      serverTimeMs: h.getNowMs(),
    });

    // Bob's device attempting to spoof Alice MUST return 403 device_account_mismatch across ALL Agent routes!
    const spoofProbe = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/identity-probe",
      body: { accountBlindId: alice },
    });
    assert.equal(spoofProbe.status, 403);
    assert.equal(((await spoofProbe.json()) as { error: string }).error, "device_account_mismatch");

    const spoofPulse = await bobDev.signedFetch({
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
    assert.equal(spoofPulse.status, 403);
    assert.equal(((await spoofPulse.json()) as { error: string }).error, "device_account_mismatch");

    // Spoofing Alice inside Bob's eventsBatch MUST return 403 device_account_mismatch!
    const spoofEvents = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 1,
        eventsBatch: [
          {
            eventId: "a".repeat(64),
            accountBlindId: alice,
            bucketId: "3p-5h",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: h.getNowMs() + 3_600_000,
            totalTokens: 50_000,
            costMicroUsd: 500_000,
            pricingStatus: "priced",
            payloadHash: "b".repeat(64),
          },
        ],
      },
    });
    assert.equal(spoofEvents.status, 403);
    assert.equal(((await spoofEvents.json()) as { error: string }).error, "device_account_mismatch");

    // Grant request / vote / handoff / chat / grants spoofing Alice from Bob's device -> 403 device_account_mismatch!
    const grantId = "33333333-3333-4333-8333-333333333333";
    const spoofGrantReq = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId,
        familyId,
        accountBlindId: alice,
        bucketId: "3p-5h",
        windowResetAtMs: h.getNowMs() + 3_600_000,
        requestedExtraPpm: 100_000,
      },
    });
    assert.equal(spoofGrantReq.status, 403);

    // Legitimate request by Bob, then Bob tries to spoof Alice's vote -> 403!
    const realGrantReq = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId,
        familyId,
        accountBlindId: bob,
        bucketId: "3p-5h",
        windowResetAtMs: h.getNowMs() + 3_600_000,
        requestedExtraPpm: 100_000,
      },
    });
    assert.equal(realGrantReq.status, 201);

    const spoofVote = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-vote",
      body: { familyId, grantId, voterAccountBlindId: alice, vote: "approve" },
    });
    assert.equal(spoofVote.status, 403);
    assert.equal(((await spoofVote.json()) as { error: string }).error, "device_account_mismatch");

    const spoofHandoff = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/web-handoff",
      body: { familyId, accountBlindId: alice },
    });
    assert.equal(spoofHandoff.status, 403);

    const spoofGrantsList = await bobDev.signedFetch({
      method: "GET",
      path: `/api/v1/agent/grants?accountBlindId=${alice}`,
    });
    assert.equal(spoofGrantsList.status, 403);

    // Lease hijack protection: Alice acquires a lease, Bob tries to hijack same leaseId -> 403 lease_ownership_conflict!
    const leaseId = "44444444-4444-4444-8444-444444444444";
    const aliceLease = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        leaseAction: {
          op: "acquire",
          leaseId,
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm",
          estBurnPpmPerMin: 5000,
        },
        eventsBatch: [],
      },
    });
    assert.equal(aliceLease.status, 200);

    const bobHijack = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bob,
        knownPolicyRevision: 1,
        leaseAction: {
          op: "acquire",
          leaseId,
          bucketId: "3p-5h",
          workloadKind: "interactive",
          estBurnPpmPerMin: 0,
        },
        eventsBatch: [],
      },
    });
    assert.equal(bobHijack.status, 403);
    assert.equal(((await bobHijack.json()) as { error: string }).error, "lease_ownership_conflict");

    // Poisoned resetAtMs > now + 8d -> 400 invalid_reset_at_ms!
    const poisonedReset = await bobDev.signedFetch({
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
            {
              bucketId: "3p-5h",
              remainingPpm: 500_000,
              resetAtMs: h.getNowMs() + 30 * 86_400_000,
            },
          ],
        },
        eventsBatch: [],
      },
    });
    assert.equal(poisonedReset.status, 400);
    assert.equal(((await poisonedReset.json()) as { error: string }).error, "invalid_reset_at_ms");

    // Admin binds Alice to bobDev (shared PC multi-seat) -> now Alice works on bobDev!
    const bindResp = await h.dashFetch("POST", "/api/v1/dashboard/devices", {
      headers: adminHdr,
      body: {
        deviceId: bobDev.deviceId,
        action: "bind_account",
        accountBlindId: alice,
      },
    });
    assert.equal(bindResp.status, 200);
    const sharedProbe = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/identity-probe",
      body: { accountBlindId: alice },
    });
    assert.equal(sharedProbe.status, 200);

    // Chat sentAtMs drift > ±60s rejected (prevents far-future history eviction!)
    const roomId = "55555555-5555-4555-8555-555555555555";
    await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/chat/rooms",
      body: {
        familyId,
        roomId,
        creatorAccountBlindId: alice,
        e2eeRoomNameBlob: VALID_E2EE_BLOB,
        memberAccountBlindIds: [alice, bob],
      },
    });
    const driftChat = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/chat/messages",
      body: {
        familyId,
        roomId,
        msgId: "66666666-6666-4666-8666-666666666666",
        senderAccountBlindId: alice,
        msgKind: "text",
        e2eeBodyBlob: VALID_E2EE_BLOB,
        sentAtMs: h.getNowMs() + 500_000,
      },
    });
    assert.equal(driftChat.status, 400);
    assert.equal(((await driftChat.json()) as { error: string }).error, "invalid_timestamp_drift");
  });

  it("3. enforces B-02 chat room membership auth, B-03 room key_version rotation + WS tag filtering, B-06 chat AAD, and B-07 Dashboard WS Sec-WebSocket-Protocol", async () => {
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");
    const h = await createV4Harness();
    const adminJwt = await h.signAccessJwt("admin@example.com");
    const adminHdr = { "Cf-Access-Jwt-Assertion": adminJwt };
    const familyId = "00000000-0000-4000-8000-000000004002";
    const famKey = coreCrypto.generateFamilyPasskey();
    const ownKey = coreCrypto.generateOwnerMasterKey();
    const [famKeys, ownKeys, ecdh] = await Promise.all([
      coreCrypto.deriveFamilyKeys(famKey, familyId),
      coreCrypto.deriveOwnerKeys(ownKey, familyId),
      coreCrypto.generateOwnerAsymmetricKeyPair(),
    ]);
    const alice = "1".repeat(64);
    const bob = "2".repeat(64);
    const carol = "3".repeat(64);
    const rest = "4".repeat(64);

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/v2-keys", {
      headers: adminHdr,
      body: {
        memberAuthProofHex: famKeys.memberAuthProofHex,
        ownerAuthProofHex: ownKeys.ownerAuthProofHex,
        adminPublicKeySpkiB64: ecdh.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: VALID_E2EE_BLOB,
        wrappedFamilyKeyForOwnerBlob: VALID_E2EE_BLOB,
        keyVersion: 1,
      },
    });
    for (const [id, policy] of [
      [bob, "authorized"],
      [carol, "authorized"],
      [rest, "restricted"],
    ] as const) {
      await h.dashFetch("POST", "/api/v1/dashboard/members", {
        headers: adminHdr,
        body: { accountBlindId: id, role: "member", accessPolicy: policy },
      });
      await h.dashFetch("POST", "/api/v1/dashboard/member-pin", {
        headers: adminHdr,
        body: { accountBlindId: id, memberPin: "123456" },
      });
    }

    const claimSeat = async (id: string) => {
      const r = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
        headers: { "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
        body: { accountBlindId: id, memberPin: "123456" },
      });
      assert.equal(r.status, 200);
      return ((await r.json()) as { sessionToken: string }).sessionToken;
    };
    const [bobSess, carolSess, restSess] = await Promise.all([
      claimSeat(bob),
      claimSeat(carol),
      claimSeat(rest),
    ]);

    // B-07: Connect Dashboard WS with `agy-fc-dash-v2` subprotocol -> MUST echo `Sec-WebSocket-Protocol: agy-fc-dash-v2`!
    const connectDashWs = async (proofObj: Record<string, string>) => {
      const proofB64 = Buffer.from(JSON.stringify(proofObj), "utf8").toString(
        "base64url",
      );
      const resp = await worker.fetch(
        new Request(`https://${h.env.DASHBOARD_HOST}/api/v1/dashboard/ws`, {
          method: "GET",
          headers: {
            Host: h.env.DASHBOARD_HOST,
            Origin: `https://${h.env.DASHBOARD_HOST}`,
            Upgrade: "websocket",
            "Sec-WebSocket-Protocol": `agy-fc-dash-v2, proof.${proofB64}`,
          },
        }),
        h.env,
      );
      assert.equal(
        resp.headers.get("Sec-WebSocket-Protocol"),
        "agy-fc-dash-v2",
        "B-07: Dashboard WS MUST echo Sec-WebSocket-Protocol: agy-fc-dash-v2!",
      );
      return (resp as unknown as { webSocket: MockWsEndpoint }).webSocket;
    };

    const aliceWs = await connectDashWs({ k: "owner", v: ownKeys.ownerAuthProofHex });
    const bobWs = await connectDashWs({
      k: "family",
      v: famKeys.memberAuthProofHex,
      s: bobSess,
    });
    const carolWs = await connectDashWs({
      k: "family",
      v: famKeys.memberAuthProofHex,
      s: carolSess,
    });
    const restWs = await connectDashWs({
      k: "family",
      v: famKeys.memberAuthProofHex,
      s: restSess,
    });

    // Alice creates private room [alice, bob] with key wraps (Carol & Rest are NOT members)
    const roomId = "77777777-7777-4777-8777-777777777777";
    const createRoom = await h.dashFetch("POST", "/api/v1/dashboard/chat/rooms", {
      headers: { "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex },
      body: {
        roomId,
        e2eeRoomNameBlob: VALID_E2EE_BLOB,
        memberAccountBlindIds: [alice, bob],
        roomKeyWraps: [
          { accountBlindId: alice, wrappedKeyBlob: VALID_SEALED_BLOB },
          { accountBlindId: bob, wrappedKeyBlob: VALID_SEALED_BLOB },
        ],
      },
    });
    assert.equal(createRoom.status, 201);

    // B-02: Carol (ordinary non-creator) CANNOT add herself or kick Alice -> 403!
    const carolSelfAdd = await h.dashFetch(
      "POST",
      "/api/v1/dashboard/chat/rooms/members",
      {
        headers: {
          "X-Agy-Family-Proof": famKeys.memberAuthProofHex,
          "X-Agy-Member-Session": carolSess,
        },
        body: { roomId, op: "add", accountBlindId: carol },
      },
    );
    assert.equal(carolSelfAdd.status, 403);

    const bobKickAdmin = await h.dashFetch(
      "POST",
      "/api/v1/dashboard/chat/rooms/members",
      {
        headers: {
          "X-Agy-Family-Proof": famKeys.memberAuthProofHex,
          "X-Agy-Member-Session": bobSess,
        },
        body: { roomId, op: "remove", accountBlindId: alice },
      },
    );
    assert.equal(bobKickAdmin.status, 403);

    // B-06 + B-03: Send message from Web with timeScope "0" AND clientSentAtMs ->
    // delivered ONLY to room members (Alice & Bob), NEVER to Carol or Restricted!
    const msgId = "88888888-8888-4888-8888-888888888888";
    const clientSentAtMs = h.getNowMs() - 1200;
    const sendWeb = await h.dashFetch("POST", "/api/v1/dashboard/chat/messages", {
      headers: {
        "X-Agy-Family-Proof": famKeys.memberAuthProofHex,
        "X-Agy-Member-Session": bobSess,
      },
      body: {
        roomId,
        msgId,
        msgKind: "text",
        keyVersion: 1,
        e2eeBodyBlob: VALID_E2EE_BLOB,
        clientSentAtMs,
      },
    });
    assert.equal(sendWeb.status, 201);
    const sendJson = (await sendWeb.json()) as { sentAtMs: number };
    assert.equal(sendJson.sentAtMs, clientSentAtMs);

    assert.equal(
      aliceWs.receivedFrames.some((f) => f.includes("CHAT_MESSAGE_CREATED")),
      true,
      "Room member Alice MUST receive CHAT_MESSAGE_CREATED",
    );
    assert.equal(
      bobWs.receivedFrames.some((f) => f.includes("CHAT_MESSAGE_CREATED")),
      true,
      "Room member Bob MUST receive CHAT_MESSAGE_CREATED",
    );
    assert.equal(
      carolWs.receivedFrames.some((f) => f.includes("CHAT_MESSAGE_CREATED")),
      false,
      "Non-member Carol MUST NOT receive private room CHAT_MESSAGE_CREATED",
    );
    assert.equal(
      restWs.receivedFrames.some((f) => f.includes("CHAT_MESSAGE_CREATED")),
      false,
      "Restricted non-member MUST NOT receive CHAT_MESSAGE_CREATED",
    );

    // B-03: GRANT_REQUEST_CREATED delivered to authorized (Alice/Bob/Carol) ONLY, NEVER to restricted!
    const gResp = await h.dashFetch("POST", "/api/v1/dashboard/grants", {
      headers: {
        "X-Agy-Family-Proof": famKeys.memberAuthProofHex,
        "X-Agy-Member-Session": bobSess,
      },
      body: {
        op: "request",
        accountBlindId: bob,
        bucketId: "3p-5h",
        windowResetAtMs: h.getNowMs() + 3_600_000,
        extraPpm: 100_000,
      },
    });
    assert.equal(gResp.status, 201);
    assert.equal(
      carolWs.receivedFrames.some((f) => f.includes("GRANT_REQUEST_CREATED")),
      true,
    );
    assert.equal(
      restWs.receivedFrames.some((f) => f.includes("GRANT_REQUEST_CREATED")),
      false,
      "Restricted socket MUST NOT receive GRANT_REQUEST_CREATED",
    );

    // B-02 + B-03: Bob leaves himself -> allowed AND increments key_version to 2!
    const bobSelfLeave = await h.dashFetch(
      "POST",
      "/api/v1/dashboard/chat/rooms/members",
      {
        headers: {
          "X-Agy-Family-Proof": famKeys.memberAuthProofHex,
          "X-Agy-Member-Session": bobSess,
        },
        body: { roomId, op: "remove", accountBlindId: bob, expectedKeyVersion: 1, roomKeyWraps: [{ accountBlindId: alice, wrappedKeyBlob: VALID_SEALED_BLOB }] },
      },
    );
    assert.equal(bobSelfLeave.status, 200);
    const history = await h.dashFetch("GET", "/api/v1/dashboard/chat/messages?roomId=" + roomId, { headers: { "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex } });
    assert.equal((await history.json() as { messages: { keyVersion: number }[] }).messages[0]?.keyVersion, 1);
    const stale = await h.dashFetch("POST", "/api/v1/dashboard/chat/messages", {
      headers: { "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex },
      body: { roomId, keyVersion: 1, e2eeBodyBlob: VALID_E2EE_BLOB },
    });
    assert.equal(stale.status, 409);
    const revoked = await h.dashFetch("POST", "/api/v1/dashboard/sessions/revoke-all", {
      headers: { "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex }, body: { accountBlindId: bob },
    });
    assert.equal(revoked.status, 200);
    assert.equal(bobWs.closed, true);
    assert.equal(((await bobSelfLeave.json()) as { keyVersion: number }).keyVersion, 2);
  });

  it("4. enforces B-04 PIN 5-fail 15-min lockout, PBKDF2 legacy auto-upgrade, Agent nonce replay on all writes, NAT-safe rate limiting, and B-46 REQUIRE_CLOUDFLARE_ACCESS_EDGE", async () => {
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");
    const rlCounts = new Map<string, number>();
    const mockAgentRl: RateLimit = {
      limit: async ({ key }) => {
        const c = (rlCounts.get(key) ?? 0) + 1;
        rlCounts.set(key, c);
        return { success: c <= 3 };
      },
    };
    const mockDashRl: RateLimit = {
      limit: async ({ key }) => {
        const c = (rlCounts.get(key) ?? 0) + 1;
        rlCounts.set(key, c);
        return { success: c <= 50 };
      },
    };

    const h = await createV4Harness({
      AGENT_RATE_LIMITER: mockAgentRl,
      RL_DASHBOARD: mockDashRl,
    });
    const adminJwt = await h.signAccessJwt("admin@example.com");
    const adminHdr = { "Cf-Access-Jwt-Assertion": adminJwt };
    const familyId = "00000000-0000-4000-8000-000000004003";
    const famKey = coreCrypto.generateFamilyPasskey();
    const ownKey = coreCrypto.generateOwnerMasterKey();
    const [famKeys, ownKeys, ecdh] = await Promise.all([
      coreCrypto.deriveFamilyKeys(famKey, familyId),
      coreCrypto.deriveOwnerKeys(ownKey, familyId),
      coreCrypto.generateOwnerAsymmetricKeyPair(),
    ]);
    const alice = "1".repeat(64);
    const bob = "2".repeat(64);

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/v2-keys", {
      headers: adminHdr,
      body: {
        memberAuthProofHex: famKeys.memberAuthProofHex,
        ownerAuthProofHex: ownKeys.ownerAuthProofHex,
        adminPublicKeySpkiB64: ecdh.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: VALID_E2EE_BLOB,
        wrappedFamilyKeyForOwnerBlob: VALID_E2EE_BLOB,
        keyVersion: 1,
      },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });

    // Seed legacy single-round HMAC-SHA256 PIN hash for Alice and verify auto-upgrade to PBKDF2!
    const legacyHash = await computeMemberPinHashHex(
      h.env.SERVER_ACCESS_PEPPER,
      familyId,
      alice,
      "654321",
    );
    h.d1.sqlite
      .prepare(
        `INSERT INTO family_member_identities (family_id, account_blind_id, pin_hash, plugin_installed, active_status, updated_at_ms)
         VALUES (?, ?, ?, 0, 'not_installed', ?)`,
      )
      .run(familyId, alice, legacyHash, h.getNowMs());

    const legacyClaim = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
      headers: { "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
      body: { accountBlindId: alice, memberPin: "654321" },
    });
    assert.equal(legacyClaim.status, 200);
    const upgradedRow = h.d1.sqlite
      .prepare(`SELECT pin_hash FROM family_member_identities WHERE account_blind_id = ?`)
      .get(alice) as { pin_hash: string };
    assert.ok(
      upgradedRow.pin_hash.startsWith("pbkdf2$100000$"),
      "Legacy HMAC PIN MUST auto-upgrade to pbkdf2$100000$ on successful claim!",
    );

    // Set PBKDF2 PIN for Bob and trigger 5 consecutive failures -> 429 pin_locked + Retry-After!
    await h.dashFetch("POST", "/api/v1/dashboard/member-pin", {
      headers: adminHdr,
      body: { accountBlindId: bob, memberPin: "112233" },
    });
    for (let i = 1; i <= 4; i++) {
      const bad = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
        headers: { "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
        body: { accountBlindId: bob, memberPin: "000000" },
      });
      assert.equal(bad.status, 401);
    }
    const fifth = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
      headers: { "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
      body: { accountBlindId: bob, memberPin: "000000" },
    });
    assert.equal(fifth.status, 429);
    const fifthJson = (await fifth.json()) as { error: string; retryAfterSec: number };
    assert.equal(fifthJson.error, "pin_locked");
    assert.equal(fifthJson.retryAfterSec, 900);
    assert.equal(fifth.headers.get("Retry-After"), "900");

    // Even the CORRECT PIN is blocked while locked!
    const duringLock = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
      headers: { "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
      body: { accountBlindId: bob, memberPin: "112233" },
    });
    assert.equal(duringLock.status, 429);

    // After 15 minutes, correct PIN unlocks and succeeds!
    h.advanceMs(15 * 60_000 + 1_000);
    const afterLock = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
      headers: { "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
      body: { accountBlindId: bob, memberPin: "112233" },
    });
    assert.equal(afterLock.status, 200);

    // NAT-safe device rate limiting + Nonce replay check on web-handoff!
    const devA = await h.enrollDevice(adminHdr, "11111111-aaaa-4111-8111-111111111111", alice);
    const devB = await h.enrollDevice(adminHdr, "22222222-bbbb-4222-8222-222222222222", bob);
    const sharedNatIp = { "CF-Connecting-IP": "203.0.113.9" };
    const fixedNonce = "handoffReplayNonce_012345";
    const h1 = await devA.signedFetch({
      method: "POST",
      path: "/api/v1/agent/web-handoff",
      body: { familyId, accountBlindId: alice },
      nonce: fixedNonce,
      extraHeaders: sharedNatIp,
    });
    assert.equal(h1.status, 200);
    const hReplay = await devA.signedFetch({
      method: "POST",
      path: "/api/v1/agent/web-handoff",
      body: { familyId, accountBlindId: alice },
      nonce: fixedNonce,
      extraHeaders: sharedNatIp,
    });
    assert.equal(hReplay.status, 409);

    // Exhaust devA's 3-request limit, verify devB behind SAME NAT IP is STILL allowed!
    await devA.signedFetch({
      method: "GET",
      path: `/api/v1/agent/grants?accountBlindId=${alice}`,
      extraHeaders: sharedNatIp,
    });
    const devALimited = await devA.signedFetch({
      method: "GET",
      path: `/api/v1/agent/grants?accountBlindId=${alice}`,
      extraHeaders: sharedNatIp,
    });
    assert.equal(devALimited.status, 429);

    const devBNotCollided = await devB.signedFetch({
      method: "GET",
      path: `/api/v1/agent/grants?accountBlindId=${bob}`,
      extraHeaders: sharedNatIp,
    });
    assert.equal(devBNotCollided.status, 200);

    // B-46: REQUIRE_CLOUDFLARE_ACCESS_EDGE === "true" blocks owner_key proof without Access JWT!
    const edgeEnv: Env = { ...h.env, REQUIRE_CLOUDFLARE_ACCESS_EDGE: "true" };
    const blockedNoJwt = await worker.fetch(
      new Request(`https://${edgeEnv.DASHBOARD_HOST}/api/v1/dashboard/summary`, {
        headers: {
          Host: edgeEnv.DASHBOARD_HOST,
          "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex,
        },
      }),
      edgeEnv,
    );
    assert.equal(blockedNoJwt.status, 401);
    assert.equal(
      ((await blockedNoJwt.json()) as { error: string }).error,
      "cloudflare_access_edge_required",
    );

    const freshAdminJwt = await h.signAccessJwt("admin@example.com");
    const allowedWithEdgeJwt = await worker.fetch(
      new Request(`https://${edgeEnv.DASHBOARD_HOST}/api/v1/dashboard/summary`, {
        headers: {
          Host: edgeEnv.DASHBOARD_HOST,
          "Cf-Access-Jwt-Assertion": freshAdminJwt,
          "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex,
        },
      }),
      edgeEnv,
    );
    assert.equal(allowedWithEdgeJwt.status, 200);
  });

  it("5. verifies B-12 calibration (median + outlier rejection + cross-device pause), B-13 reset normalization + backfill grace auto-clear, B-10 myVote, B-14a droppedRestricted, and B-34 policy validation", async () => {
    const h = await createV4Harness();
    const adminJwt = await h.signAccessJwt("admin@example.com");
    const adminHdr = { "Cf-Access-Jwt-Assertion": adminJwt };
    const familyId = "00000000-0000-4000-8000-000000004004";
    const alice = "1".repeat(64);
    const bob = "2".repeat(64);
    const restricted = "3".repeat(64);

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: adminHdr,
      body: { accountBlindId: restricted, role: "member", accessPolicy: "restricted" },
    });

    // B-34 Policy validation: reject burst < allocated AND SUM(allocated) > 1_000_000
    const badBurst = await h.dashFetch("PUT", "/api/v1/dashboard/policies", {
      headers: adminHdr,
      body: {
        policies: [
          {
            accountBlindId: alice,
            bucketId: "3p-5h",
            allocatedPpm: 400_000,
            burstMaxPpm: 300_000,
          },
        ],
      },
    });
    assert.equal(badBurst.status, 400);
    assert.equal(((await badBurst.json()) as { error: string }).error, "burst_below_allocated");

    const badSum = await h.dashFetch("PUT", "/api/v1/dashboard/policies", {
      headers: adminHdr,
      body: {
        policies: [
          {
            accountBlindId: alice,
            bucketId: "3p-5h",
            allocatedPpm: 600_000,
            burstMaxPpm: 800_000,
            elasticFreezeFloorPpm: 250_000,
          },
          {
            accountBlindId: bob,
            bucketId: "3p-5h",
            allocatedPpm: 500_000,
            burstMaxPpm: 700_000,
          },
        ],
      },
    });
    assert.equal(badSum.status, 400);
    assert.equal(((await badSum.json()) as { error: string }).error, "allocated_sum_exceeds_pool");

    // Valid policy update with custom elasticFreezeFloorPpm = 250_000
    const okPol = await h.dashFetch("PUT", "/api/v1/dashboard/policies", {
      headers: adminHdr,
      body: {
        policies: [
          {
            accountBlindId: alice,
            bucketId: "3p-5h",
            allocatedPpm: 450_000,
            burstMaxPpm: 800_000,
            elasticFreezeFloorPpm: 250_000,
          },
        ],
      },
    });
    assert.equal(okPol.status, 200);

    const aliceDev = await h.enrollDevice(adminHdr, "11111111-1111-4111-8111-aaaaaaaaaaa1", alice);
    const restDev = await h.enrollDevice(adminHdr, "33333333-3333-4333-8333-aaaaaaaaaaa3", restricted);

    // B-12: Submit 6 clean calibration samples (~$20 full pool = 20_000_000 microUSD) + 1 extreme outlier ($100)
    const baseReset = h.getNowMs() + 18_000_000;
    const calSamples = [
      { bucketId: "3p-5h", windowResetAtMs: baseReset, deltaRemainingPpm: 50_000, deltaCostMicroUsd: 1_000_000, sampledAtMinuteMs: h.getNowMs() - 600_000 },
      { bucketId: "3p-5h", windowResetAtMs: baseReset, deltaRemainingPpm: 50_000, deltaCostMicroUsd: 980_000, sampledAtMinuteMs: h.getNowMs() - 500_000 },
      { bucketId: "3p-5h", windowResetAtMs: baseReset, deltaRemainingPpm: 50_000, deltaCostMicroUsd: 1_020_000, sampledAtMinuteMs: h.getNowMs() - 400_000 },
      { bucketId: "3p-5h", windowResetAtMs: baseReset, deltaRemainingPpm: 100_000, deltaCostMicroUsd: 2_000_000, sampledAtMinuteMs: h.getNowMs() - 300_000 },
      { bucketId: "3p-5h", windowResetAtMs: baseReset, deltaRemainingPpm: 50_000, deltaCostMicroUsd: 1_010_000, sampledAtMinuteMs: h.getNowMs() - 200_000 },
      { bucketId: "3p-5h", windowResetAtMs: baseReset, deltaRemainingPpm: 50_000, deltaCostMicroUsd: 990_000, sampledAtMinuteMs: h.getNowMs() - 100_000 },
      // Outlier >20% ($100 full pool) MUST be rejected
      { bucketId: "3p-5h", windowResetAtMs: baseReset, deltaRemainingPpm: 50_000, deltaCostMicroUsd: 5_000_000, sampledAtMinuteMs: h.getNowMs() - 50_000 },
    ];

    const p1 = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 1_000_000, resetAtMs: baseReset }],
        },
        calibrationSamples: calSamples,
        eventsBatch: [],
      },
    });
    assert.equal(p1.status, 200);
    const calRow = h.d1.sqlite
      .prepare(`SELECT median_full_pool_micro_usd, sample_count FROM pool_calibrations WHERE family_id = ? AND bucket_id = '3p-5h'`)
      .get(familyId) as { median_full_pool_micro_usd: number; sample_count: number };
    assert.equal(calRow.sample_count, 6);
    assert.equal(calRow.median_full_pool_micro_usd, 20_000_000);

    // B-13: 1st drop from 100% -> 85% (15% drop) with 0 events stays in grace (NOT alert_ghost_drop!)
    // And +45s jitter on resetAtMs snaps to same 5-minute window!
    h.advanceMs(60_000);
    const pDropGrace = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 850_000, resetAtMs: baseReset + 45_000 }],
        },
        eventsBatch: [],
      },
    });
    const pDropJson = (await pDropGrace.json()) as {
      reconciliation: Array<{ status: string; ghostDropPct: number }>;
      myBucketBudgets: Array<{ bucketId: string; elasticFreezeFloorPpm: number }>;
    };
    assert.notEqual(pDropJson.reconciliation[0]?.status, "alert_ghost_drop");
    assert.equal(
      pDropJson.myBucketBudgets.find((b) => b.bucketId === "3p-5h")?.elasticFreezeFloorPpm,
      250_000,
    );

    // Delayed Stop event arrives covering the 15% ($3 on $20 calibrated pool = 3_000_000 microUsd!) -> auto-clears to reconciled!
    h.advanceMs(60_000);
    const pBackfill = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 850_000, resetAtMs: baseReset }],
        },
        eventsBatch: [
          {
            eventId: "e".repeat(64),
            accountBlindId: alice,
            bucketId: "3p-5h",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: baseReset,
            totalTokens: 100_000,
            costMicroUsd: 3_000_000,
            pricingStatus: "priced",
            payloadHash: "f".repeat(64),
          },
        ],
      },
    });
    const pBackfillJson = (await pBackfill.json()) as {
      reconciliation: Array<{ status: string; ghostDropPct: number }>;
      myBucketBudgets: Array<{ bucketId: string; myUsedPpm: number }>;
    };
    assert.equal(pBackfillJson.reconciliation[0]?.status, "reconciled");
    assert.equal(pBackfillJson.reconciliation[0]?.ghostDropPct, 0);
    assert.equal(
      pBackfillJson.myBucketBudgets.find((b) => b.bucketId === "3p-5h")?.myUsedPpm,
      150_000,
    );

    // Stale offline quotaSample with older sampledAtMinuteMs MUST NOT overwrite newer 850_000!
    const pStale = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs() - 300_000,
          buckets: [{ bucketId: "3p-5h", remainingPpm: 990_000, resetAtMs: baseReset }],
        },
        eventsBatch: [],
      },
    });
    const pStaleJson = (await pStale.json()) as {
      myBucketBudgets: Array<{ bucketId: string; poolOfficialRemainingPpm: number }>;
    };
    assert.equal(
      pStaleJson.myBucketBudgets.find((b) => b.bucketId === "3p-5h")?.poolOfficialRemainingPpm,
      850_000,
    );

    // B-10: Pending grant returns accurate `myVote`, `requesterAccountBlindId`, `bucketOfficialRemainingPpm`
    const grantId = "99999999-9999-4999-8999-999999999999";
    await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId,
        familyId,
        accountBlindId: alice,
        bucketId: "3p-5h",
        windowResetAtMs: baseReset,
        requestedExtraPpm: 100_000,
      },
    });
    const pWithGrant = await aliceDev.signedFetch({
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
    const pGrantJson = (await pWithGrant.json()) as {
      pendingGrants: Array<{
        grantId: string;
        myVote: string | null;
        requesterAccountBlindId: string;
        bucketOfficialRemainingPpm: number | null;
      }>;
    };
    assert.equal(pGrantJson.pendingGrants[0]?.myVote, "approve");
    assert.equal(pGrantJson.pendingGrants[0]?.requesterAccountBlindId, alice);
    assert.equal(pGrantJson.pendingGrants[0]?.bucketOfficialRemainingPpm, 850_000);

    // B-14a: Restricted member events return `droppedRestricted` so client drains queue cleanly!
    const restPulse = await restDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: restricted,
        knownPolicyRevision: 1,
        eventsBatch: [
          {
            eventId: "7".repeat(64),
            accountBlindId: restricted,
            bucketId: "3p-5h",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: baseReset,
            totalTokens: 10_000,
            costMicroUsd: 50_000,
            pricingStatus: "priced",
            payloadHash: "8".repeat(64),
          },
        ],
      },
    });
    const restJson = (await restPulse.json()) as { droppedRestricted?: string[] };
    assert.deepEqual(restJson.droppedRestricted, ["7".repeat(64)]);
  });

  it("6. verifies B-15/B-16/B-17 member soft-pause/remove, 6-seat reuse, last-admin guard, owner transfer, key rotation, logout, and U32 enrollment codes", async () => {
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");
    const h = await createV4Harness();
    const adminJwt = await h.signAccessJwt("admin@example.com");
    const adminHdr = { "Cf-Access-Jwt-Assertion": adminJwt };
    const familyId = "00000000-0000-4000-8000-000000004005";
    const seats = Array.from({ length: 7 }, (_, i) => String(i + 1).repeat(64));

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: { familyId, adminAccountBlindId: seats[0]!, privacyMode: "e2ee_strict" },
    });

    // Last-admin guard: cannot demote or delete the sole active authorized admin!
    const demoteSole = await h.dashFetch("PATCH", `/api/v1/dashboard/members/${seats[0]}`, {
      headers: adminHdr,
      body: { role: "member" },
    });
    assert.equal(demoteSole.status, 409);
    assert.equal(((await demoteSole.json()) as { error: string }).error, "last_admin_cannot_be_demoted");

    const delSole = await h.dashFetch("DELETE", `/api/v1/dashboard/members/${seats[0]}`, {
      headers: adminHdr,
    });
    assert.equal(delSole.status, 409);

    // Fill all 6 seats
    for (let i = 1; i < 6; i++) {
      const r = await h.dashFetch("POST", "/api/v1/dashboard/members", {
        headers: adminHdr,
        body: { accountBlindId: seats[i]!, role: "member", accessPolicy: "authorized" },
      });
      assert.equal(r.status, 200);
    }

    // Soft-pause seat #5
    const pauseResp = await h.dashFetch("PATCH", `/api/v1/dashboard/members/${seats[5]}`, {
      headers: adminHdr,
      body: { status: "paused" },
    });
    assert.equal(pauseResp.status, 200);

    // Soft-remove seat #5 -> frees 6-seat cap so 7th seat can now be added!
    const seat5Dev = await h.enrollDevice(adminHdr, "55555555-aaaa-4555-8555-555555555555", seats[5]!);
    const delSeat5 = await h.dashFetch("DELETE", `/api/v1/dashboard/members/${seats[5]}`, {
      headers: adminHdr,
    });
    assert.equal(delSeat5.status, 200);
    const delSeat5Json = (await delSeat5.json()) as { revokedDeviceIds: string[] };
    assert.deepEqual(delSeat5Json.revokedDeviceIds, [seat5Dev.deviceId]);

    // 7th seat now succeeds!
    const seat7Resp = await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: adminHdr,
      body: { accountBlindId: seats[6]!, role: "member", accessPolicy: "authorized" },
    });
    assert.equal(seat7Resp.status, 200);

    // Owner transfer to seat #1
    const transferResp = await h.dashFetch("POST", "/api/v1/dashboard/owner/transfer", {
      headers: adminHdr,
      body: { targetAccountBlindId: seats[1]! },
    });
    assert.equal(transferResp.status, 200);

    // Key rotation records `family_key_versions` and revokes ALL web sessions!
    const originalDataPass = coreCrypto.generateFamilyPasskey();
    const famKeys1 = await coreCrypto.deriveFamilyKeys(originalDataPass, familyId);
    const ownKeys1 = await coreCrypto.deriveOwnerKeys(coreCrypto.generateOwnerMasterKey(), familyId);
    const ecdh1 = await coreCrypto.generateOwnerAsymmetricKeyPair();
    await h.dashFetch("POST", "/api/v1/dashboard/v2-keys", {
      headers: adminHdr,
      body: {
        memberAuthProofHex: famKeys1.memberAuthProofHex,
        ownerAuthProofHex: ownKeys1.ownerAuthProofHex,
        adminPublicKeySpkiB64: ecdh1.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: VALID_E2EE_BLOB,
        wrappedFamilyKeyForOwnerBlob: VALID_E2EE_BLOB,
        keyVersion: 1,
      },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/member-pin", {
      headers: adminHdr,
      body: { accountBlindId: seats[2]!, memberPin: "222222" },
    });
    const claimBefore = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
      headers: { "X-Agy-Family-Proof": famKeys1.memberAuthProofHex },
      body: { accountBlindId: seats[2]!, memberPin: "222222" },
    });
    const { sessionToken } = (await claimBefore.json()) as { sessionToken: string };

    const newPass = coreCrypto.generateFamilyPasskey();
    const famKeys2 = await coreCrypto.deriveFamilyKeys(newPass, familyId);
    const continuityBlob = await coreCrypto.wrapSecretWithOwnerKey(famKeys2.kE2ee, { familyKey: originalDataPass }, "family_data_key", familyId);
    const ownKeys2 = await coreCrypto.deriveOwnerKeys(coreCrypto.generateOwnerMasterKey(), familyId);
    const rotResp = await h.dashFetch("POST", "/api/v1/dashboard/keys/rotate", {
      headers: adminHdr,
      body: {
        previousKeyVersion: 1,
        wrappedDataKeyBlob: continuityBlob,
        memberAuthProofHex: famKeys2.memberAuthProofHex,
        ownerAuthProofHex: ownKeys2.ownerAuthProofHex,
        adminPublicKeySpkiB64: ecdh1.publicKeySpkiB64,
        wrappedAdminPrivateKeyBlob: VALID_E2EE_BLOB,
        wrappedFamilyKeyForOwnerBlob: VALID_E2EE_BLOB,
      },
    });
    assert.equal(rotResp.status, 200);
    const rotJson = (await rotResp.json()) as { keyVersion: number; revokedSessions: number };
    assert.equal(rotJson.keyVersion, 2);
    // P0-2: Unauthenticated /family-info MUST NOT expose wrappedDataKeyBlob;
    // post-auth /family-keys (and /summary) delivers it once authenticated!
    const info = await h.dashFetch("GET", "/api/v1/dashboard/family-info", {});
    const infoJson = (await info.json()) as { wrappedDataKeyBlob?: string };
    assert.equal(infoJson.wrappedDataKeyBlob, undefined);
    const keysResp = await h.dashFetch("GET", "/api/v1/dashboard/family-keys", {
      headers: { "X-Agy-Family-Proof": famKeys2.memberAuthProofHex },
    });
    assert.equal(keysResp.status, 200);
    const envelope = ((await keysResp.json()) as { wrappedDataKeyBlob: string }).wrappedDataKeyBlob;
    const recovered = await coreCrypto.unwrapSecretWithOwnerKey<{ familyKey: string }>(famKeys2.kE2ee, envelope, "family_data_key", familyId);
    assert.equal(recovered.familyKey, originalDataPass);
    const existingId = await coreCrypto.computeAccountBlindId(famKeys1.kBlind, "history@example.com");
    const recoveredKeys = await coreCrypto.deriveFamilyKeys(recovered.familyKey, familyId);
    assert.equal(await coreCrypto.computeAccountBlindId(recoveredKeys.kBlind, "history@example.com"), existingId);
    const context = { familyId, recordType: "member_profile" as const, accountBlindId: existingId };
    const encrypted = await coreCrypto.encryptE2eeBlob(famKeys1.kE2ee, { nickname: "Demo" }, context);
    assert.deepEqual(await coreCrypto.decryptE2eeBlob(recoveredKeys.kE2ee, encrypted, context), { nickname: "Demo" });
    assert.ok(rotJson.revokedSessions >= 1);

    // Old web session is gone (revoked!)
    const sessCnt = h.d1.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM web_member_sessions`)
      .get() as { cnt: number };
    assert.equal(sessCnt.cnt, 0);

    // Key versions history recorded v1 & v2
    const versResp = await h.dashFetch("GET", "/api/v1/dashboard/keys/versions", {
      headers: adminHdr,
    });
    assert.equal(((await versResp.json()) as { versions: unknown[] }).versions.length, 2);

    // Logout test with fresh session
    const claim2 = await h.dashFetch("POST", "/api/v1/dashboard/seat-claim", {
      headers: { "X-Agy-Family-Proof": famKeys2.memberAuthProofHex },
      body: { accountBlindId: seats[2]!, memberPin: "222222" },
    });
    const { sessionToken: tok2 } = (await claim2.json()) as { sessionToken: string };
    assert.notEqual(tok2, sessionToken);
    const logoutResp = await h.dashFetch("POST", "/api/v1/dashboard/logout", {
      headers: {
        "X-Agy-Family-Proof": famKeys2.memberAuthProofHex,
        "X-Agy-Member-Session": tok2,
      },
    });
    assert.equal(((await logoutResp.json()) as { revoked: boolean }).revoked, true);

    // U32 Enrollment code batch + list + revoke!
    const batchCodes = await h.dashFetch("POST", "/api/v1/dashboard/enroll-code", {
      headers: adminHdr,
      body: { ttlSeconds: 3600, count: 3, boundAccountBlindId: seats[2]! },
    });
    const batchJson = (await batchCodes.json()) as {
      codes: Array<{ enrollmentCode: string; codeHash: string }>;
    };
    assert.equal(batchJson.codes.length, 3);

    const revResp = await h.dashFetch(
      "DELETE",
      `/api/v1/dashboard/enrollment-codes/${batchJson.codes[0]!.codeHash}`,
      { headers: adminHdr },
    );
    assert.equal(revResp.status, 200);

    // Attempting to enroll with the revoked code MUST fail with 401 enrollment_code_revoked!
    const devX = await h.createDevice("99999999-aaaa-4999-8999-999999999999");
    const tryRevoked = await worker.fetch(
      new Request(`https://${h.env.AGENT_API_HOST}/api/v1/agent/enroll`, {
        method: "POST",
        headers: { Host: h.env.AGENT_API_HOST, "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentCode: batchJson.codes[0]!.enrollmentCode,
          deviceId: devX.deviceId,
          publicKeySpkiB64: devX.spki,
        }),
      }),
      h.env,
    );
    assert.equal(tryRevoked.status, 401);
    assert.equal(((await tryRevoked.json()) as { error: string }).error, "enrollment_code_revoked");
  });

  it("one 5h boost across devices, weekly voting, independent provider resets", async () => {
    const h = await createV4Harness();
    const admin = {"Cf-Access-Jwt-Assertion":await h.signAccessJwt("admin@example.com")};
    const familyId = "00000000-0000-4000-8000-000000004090";
    const alice = "1".repeat(64);
    const week = h.getNowMs()+604_800_000;
    const reset = h.getNowMs()+18_000_000;
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {headers:admin,
      body:{familyId,adminAccountBlindId:alice,privacyMode:"e2ee_strict"}});
    const devices = [await h.enrollDevice(admin,"11111111-1111-4111-8111-bbbbbbbbbba1",alice),
      await h.enrollDevice(admin,"11111111-1111-4111-8111-bbbbbbbbbba2",alice)];
    const pulse = async (resetAtMs:number|null,remainingPpm:number) => {
      const response = await devices[0]!.signedFetch({method:"POST",path:"/api/v1/sync/pulse",body:{
        schemaVersion:2, familyId, activeAccountBlindId:alice, knownPolicyRevision:1,
        quotaSample:{sampledAtMinuteMs:h.getNowMs(),buckets:[{bucketId:"gemini-5h",resetAtMs,remainingPpm},
          {bucketId:"gemini-weekly",resetAtMs:week,remainingPpm:800000}]},
        eventsBatch:resetAtMs===reset ? ["gemini-5h","gemini-weekly"].map((bucketId,i)=>({
          eventId:(i?"e":"d").repeat(64),accountBlindId:alice,bucketId,occurredMinuteMs:h.getNowMs(),
          windowResetAtMs:i?week:reset,totalTokens:10000,costMicroUsd:80_000_000,pricingStatus:"priced",payloadHash:"f".repeat(64)})):[],
      }});
      assert.equal(response.status,200);
      assert.match(response.headers.get("x-agy-release") ?? "", /^\d+\.\d+\.\d+$/);
      const result = await response.json() as {myBucketBudgets:Array<{bucketId:string;myUsedPpm:number;approvedExtraPpm:number;allocatedPpm:number;burstMaxPpm:number;effectiveCeilingPpm?:number}>;lockedBuckets:string[]};
      return {five:result.myBucketBudgets.find(b=>b.bucketId==="gemini-5h")!,weekly:result.myBucketBudgets.find(b=>b.bucketId==="gemini-weekly")!,locked:result.lockedBuckets ?? []};
    };
    const boost = (idx:number,bucketId:string,windowResetAtMs:number) => devices[idx]!.signedFetch({method:"POST",path:"/api/v1/agent/grant-request",body:{
      grantId:crypto.randomUUID(), familyId, accountBlindId:alice,bucketId,windowResetAtMs,requestedExtraPpm:999999,selfBoost:true}});
    const first = await pulse(reset,600000);
    assert.equal(first.five.allocatedPpm,250000);
    assert.equal(first.five.burstMaxPpm,350000);
    assert.ok(first.weekly.myUsedPpm>0);
    assert.ok(first.locked.includes("gemini-5h"));
    assert.equal((await boost(0,"gemini-weekly",week)).status,400);
    const race = await Promise.all([boost(0,"gemini-5h",reset),boost(1,"gemini-5h",reset)]);
    assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
    const active = await pulse(reset,600000);
    assert.equal(active.five.approvedExtraPpm,150000);
    assert.equal(active.five.effectiveCeilingPpm,500000);
    assert.equal(active.weekly.approvedExtraPpm,0);
    assert.equal(active.weekly.myUsedPpm,first.weekly.myUsedPpm);
    assert.ok(!active.locked.includes("gemini-5h"));
    const vote = await h.dashFetch("POST","/api/v1/dashboard/grants",{headers:admin,body:{op:"request",accountBlindId:alice,
      bucketId:"gemini-weekly",windowResetAtMs:week,extraPpm:100000}});
    const pending = await vote.json() as {grantId:string;status:string};
    assert.equal(pending.status,"pending");
    const adminAttempt = await h.dashFetch("POST","/api/v1/dashboard/grants",{headers:admin,body:{op:"decide",grantId:pending.grantId,decision:"approved"}});
    assert.equal(adminAttempt.status,409);
    h.advanceMs(18_000_000);
    const idle = await pulse(null,1000000);
    assert.equal(idle.five.myUsedPpm,0);
    assert.equal(idle.five.approvedExtraPpm,0);
    assert.equal(idle.weekly.myUsedPpm,first.weekly.myUsedPpm);
    assert.equal((await boost(0,"gemini-5h",reset)).status,409);
    const nextReset = reset + 18_000_000;
    const next = await pulse(nextReset,1000000);
    assert.equal(next.five.approvedExtraPpm,0);
    assert.equal(next.five.myUsedPpm,0);
    assert.equal(next.weekly.myUsedPpm,first.weekly.myUsedPpm);
    assert.equal(next.weekly.burstMaxPpm,350000);
    assert.equal((await boost(0,"gemini-5h",reset)).status,409);
    assert.equal((await boost(1,"gemini-5h",nextReset)).status,200);
  });

  it("7. verifies B-23 1-member auto-approve, duplicate guard, withdraw, terminal decide lock, and B-35 cooperative slot queue with alarm promotion", async () => {
    const h = await createV4Harness();
    const adminJwt = await h.signAccessJwt("admin@example.com");
    const adminHdr = { "Cf-Access-Jwt-Assertion": adminJwt };
    const familyId = "00000000-0000-4000-8000-000000004006";
    const alice = "1".repeat(64);
    const bob = "2".repeat(64);
    const resetMs = h.getNowMs() + 10_800_000;

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });

    // 1-eligible-voter family -> immediately approved!
    const soloGrant = await h.dashFetch("POST", "/api/v1/dashboard/grants", {
      headers: adminHdr,
      body: {
        op: "request",
        accountBlindId: alice,
        bucketId: "3p-5h",
        windowResetAtMs: resetMs,
        extraPpm: 100_000,
      },
    });
    assert.equal(soloGrant.status, 201);
    assert.equal(((await soloGrant.json()) as { status: string }).status, "approved");

    // Add Bob -> 2-member family -> pending + duplicate guard + withdraw!
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });

    const aliceDev = await h.enrollDevice(adminHdr, "11111111-1111-4111-8111-bbbbbbbbbbb1", alice);
    const bobDev = await h.enrollDevice(adminHdr, "22222222-2222-4222-8222-bbbbbbbbbbb2", bob);

    const g1Id = "aaaaaaaa-1111-4111-8111-bbbbbbbbbbb1";
    const g1 = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: g1Id,
        familyId,
        accountBlindId: alice,
        bucketId: "gemini-5h",
        windowResetAtMs: resetMs,
        requestedExtraPpm: 150_000,
      },
    });
    assert.equal(g1.status, 201);
    assert.equal(((await g1.json()) as { status: string }).status, "pending");

    // Duplicate pending grant in same window rejected (409)
    const gDup = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: "aaaaaaaa-1111-4111-8111-bbbbbbbbbbb2",
        familyId,
        accountBlindId: alice,
        bucketId: "gemini-5h",
        windowResetAtMs: resetMs,
        requestedExtraPpm: 150_000,
      },
    });
    assert.equal(gDup.status, 409);

    // Requester withdraws via Agent API (`{ grantId }`)
    const withdrawResp = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-withdraw",
      body: { grantId: g1Id },
    });
    assert.equal(withdrawResp.status, 200);
    assert.equal(((await withdrawResp.json()) as { status: string }).status, "withdrawn");

    // Admin decide on already-withdrawn grant MUST fail with 409 terminal-state protection!
    const decideTerminal = await h.dashFetch("POST", "/api/v1/dashboard/grants", {
      headers: adminHdr,
      body: { op: "decide", grantId: g1Id.toUpperCase(), decision: "approved" },
    });
    assert.equal(decideTerminal.status, 409);

    // B-35 Slot Queue: Alice reserves (active), Bob reserves (waiting), Bob requests grace, Alice releases -> Bob promoted to active!
    const rAlice = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/slot-queue",
      body: {
        op: "reserve",
        bucketId: "3p-5h",
        workloadKind: "heavy_swarm",
        durationMinutes: 15,
      },
    });
    assert.equal(rAlice.status, 200);
    const rAliceJson = (await rAlice.json()) as {
      queueId: string;
      slotQueue: Array<{ queueId: string; status: string }>;
    };
    assert.equal(rAliceJson.slotQueue[0]?.status, "active");

    const rBob = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/slot-queue",
      body: {
        op: "reserve",
        bucketId: "3p-5h",
        workloadKind: "heavy_goal",
        durationMinutes: 20,
      },
    });
    const rBobJson = (await rBob.json()) as {
      queueId: string;
      slotQueue: Array<{ queueId: string; status: string }>;
    };
    assert.equal(
      rBobJson.slotQueue.find((s) => s.queueId === rBobJson.queueId)?.status,
      "waiting",
    );

    // Release Alice's slot -> Bob promoted to `active`!
    const relAlice = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/slot-queue",
      body: { op: "release", queueId: rAliceJson.queueId },
    });
    const relJson = (await relAlice.json()) as {
      slotQueue: Array<{ queueId: string; status: string }>;
    };
    assert.equal(
      relJson.slotQueue.find((s) => s.queueId === rBobJson.queueId)?.status,
      "active",
    );

    // Advance past Bob's 20m reservation & trigger DO alarm() -> auto-expires cleanly!
    h.advanceMs(25 * 60_000);
    await h.doNs.getEntry(familyId).instance.alarm();
    const afterAlarm = await bobDev.signedFetch({
      method: "GET",
      path: "/api/v1/agent/slot-queue",
    });
    assert.equal(((await afterAlarm.json()) as { slotQueue: unknown[] }).slotQueue.length, 0);
  });

  it("8. verifies B-36 Webhook SSRF rejection, generic + telegram zero-PII formatters, CRUD + test, family-ledger, dynamic price-catalog, multi-device v2 sealed models, composite events pagination, and audit log", async () => {
    // Pure SSRF validator tests
    for (const blockedUrl of [
      "http://hooks.example.com/notify",
      "https://localhost/hook",
      "https://127.0.0.1/hook",
      "https://10.0.0.5/hook",
      "https://172.16.0.1/hook",
      "https://192.168.1.1/hook",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/hook",
      "https://[fd00::1]/hook",
      "https://service.local/hook",
      "https://metadata.google.internal/hook",
      "https://user:pass@hooks.example.com/hook",
    ]) {
      assert.equal(
        validateWebhookTargetUrl(blockedUrl).ok,
        false,
        `SSRF validator MUST reject ${blockedUrl}`,
      );
    }
    assert.equal(
      validateWebhookTargetUrl("https://api.telegram.org/bot123:abc/sendMessage").ok,
      true,
    );

    // Formatter zero-PII check (generic + telegram)
    const tgFmt = await formatZeroPiiWebhookPayload(
      "telegram",
      {
        eventType: "quota_reset",
        severity: "info",
        familyId: "00000000-0000-4000-8000-000000004007",
        bucketId: "3p-5h",
        remainingPct: 100,
        occurredAtMs: 1_796_800_200_000,
      },
      { secretToken: "-1001234567890", dashboardHost: "agy.example.com" },
    );
    const tgBody = JSON.parse(tgFmt.body) as {
      chat_id: string;
      parse_mode: string;
      text: string;
    };
    assert.equal(tgBody.chat_id, "-1001234567890");
    assert.equal(tgBody.parse_mode, "MarkdownV2");
    assert.ok(tgBody.text.includes("Quota Pool Refreshed"));
    assert.equal(tgBody.text.includes("@"), false);

    const h = await createV4Harness();
    const adminJwt = await h.signAccessJwt("admin@example.com");
    const adminHdr = { "Cf-Access-Jwt-Assertion": adminJwt };
    const familyId = "00000000-0000-4000-8000-000000004007";
    const alice = "1".repeat(64);

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });

    // Reject SSRF & non-scoped channels on POST /api/v1/dashboard/webhooks
    const ssrfCreate = await h.dashFetch("POST", "/api/v1/dashboard/webhooks", {
      headers: adminHdr,
      body: {
        channelType: "generic",
        label: "Bad Internal",
        targetUrl: "https://127.0.0.1/hook",
        events: ["quota_reset"],
      },
    });
    assert.equal(ssrfCreate.status, 400);

    const unsupportedChannel = await h.dashFetch("POST", "/api/v1/dashboard/webhooks", {
      headers: adminHdr,
      body: {
        channelType: "feishu",
        label: "Removed Channel",
        targetUrl: "https://hooks.example.com/test",
        events: ["quota_reset"],
      },
    });
    assert.equal(unsupportedChannel.status, 400);

    // Create valid Generic + Telegram webhooks and test dispatch
    const whCreate = await h.dashFetch("POST", "/api/v1/dashboard/webhooks", {
      headers: adminHdr,
      body: {
        channelType: "generic",
        label: "Family Ops",
        targetUrl: "https://hooks.example.com/agy",
        secretToken: "whsec-test-secret",
        events: ["quota_reset", "prompt_credits_drop", "renewal_reminder"],
        cooldownSec: 300,
      },
    });
    assert.equal(whCreate.status, 201);
    const { webhookId } = (await whCreate.json()) as { webhookId: string };

    const whTest = await h.dashFetch(
      "POST",
      `/api/v1/dashboard/webhooks/${webhookId}/test`,
      { headers: adminHdr, body: {} },
    );
    assert.equal(whTest.status, 200);
    assert.equal(h.webhookDeliveries.length, 1);
    assert.ok(
      h.webhookDeliveries[0]!.headers["X-Agy-Webhook-Signature"]?.startsWith("sha256="),
    );

    // E2EE Family Lifecycle Ledger & Covenant
    const putLedger = await h.dashFetch("PUT", "/api/v1/dashboard/family-ledger", {
      headers: adminHdr,
      body: {
        e2eeLedgerBlob: VALID_E2EE_BLOB,
        e2eeCovenantBlob: VALID_E2EE_BLOB,
        e2eeFamilyNameBlob: VALID_E2EE_BLOB,
      },
    });
    assert.equal(putLedger.status, 200);
    const getLedger = await h.dashFetch("GET", "/api/v1/dashboard/family-ledger", {
      headers: adminHdr,
    });
    assert.deepEqual(
      ((await getLedger.json()) as { e2eeLedgerBlob: string }).e2eeLedgerBlob,
      VALID_E2EE_BLOB,
    );

    // Dynamic Price Catalog (`B-44`) -> version bumps -> delivered in SyncPulseResponse!
    const putPrices = await h.dashFetch("PUT", "/api/v1/dashboard/price-catalog", {
      headers: adminHdr,
      body: {
        entries: [
          {
            modelPattern: "claude-opus-5-5",
            bucketGroup: "3p",
            inputPerM: 3.5,
            outputPerM: 18,
            cacheReadPerM: 0.35,
            cacheWritePerM: 4.5,
          },
        ],
      },
    });
    assert.equal(putPrices.status, 200);
    assert.equal(
      ((await putPrices.json()) as { priceCatalogVersion: number }).priceCatalogVersion,
      2,
    );

    // Multi-device sealed models (`B-27`): Alice's laptop & desktop BOTH store distinct sealed blobs + `isOwnOtherDevice: true`!
    const laptop = await h.enrollDevice(adminHdr, "11111111-1111-4111-8111-ccccccccccc1", alice);
    const desktop = await h.enrollDevice(adminHdr, "22222222-2222-4222-8222-ccccccccccc2", alice);
    const resetMs = h.getNowMs() + 10_800_000;

    const lp = await laptop.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        knownPriceCatalogVersion: 1,
        promptCredits: { available: 100, monthly: 1000, unexpectedDrop: true },
        leaseAction: {
          op: "acquire",
          leaseId: "aaaaaaaa-aaaa-4aaa-8aaa-ccccccccccc1",
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm",
          estBurnPpmPerMin: 2000,
        },
        ownerSealedModelBlobs: [
          { scopeType: "window", scopeKey: String(resetMs), bucketId: "3p-5h", sealedModelBlob: VALID_SEALED_BLOB },
        ],
        eventsBatch: [],
      },
    });
    const lpJson = (await lp.json()) as {
      priceCatalogVersion?: number;
      priceCatalog?: Array<{ modelPattern: string; inputPerM: number }>;
    };
    assert.equal(lpJson.priceCatalogVersion, 2);
    assert.equal(
      lpJson.priceCatalog?.find((p) => p.modelPattern === "claude-opus-5-5")?.inputPerM,
      3.5,
    );

    const dp = await desktop.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        ownerSealedModelBlobs: [
          { scopeType: "window", scopeKey: String(resetMs), bucketId: "3p-5h", sealedModelBlob: VALID_SEALED_BLOB },
        ],
        eventsBatch: [],
      },
    });
    const dpJson = (await dp.json()) as {
      peerActiveLeases: Array<{ isOwnOtherDevice?: boolean }>;
    };
    assert.equal(dpJson.peerActiveLeases[0]?.isOwnOtherDevice, true);

    const modelsResp = await h.dashFetch("GET", "/api/v1/dashboard/owner/models", {
      headers: adminHdr,
    });
    const modelsJson = (await modelsResp.json()) as {
      items: Array<{ deviceId: string }>;
    };
    assert.equal(modelsJson.items.length, 2, "Both laptop and desktop sealed blobs MUST coexist in v2 table!");

    // Wait for DO waitUntil prompt_credits_drop webhook delivery!
    await h.doNs.getEntry(familyId).drainWaitUntils();
    assert.ok(
      h.webhookDeliveries.some((d) => d.body.includes("prompt_credits_drop")),
      "Unexpected Prompt Credits drop MUST trigger zero-PII webhook!",
    );

    // Composite cursor pagination (`B-26`) on 30 same-minute events -> page 1 (25) + page 2 (5) = 30 unique events!
    const sameMin = h.getNowMs();
    const batch30 = Array.from({ length: 30 }, (_, idx) => ({
      eventId: idx.toString(16).padStart(64, "0"),
      accountBlindId: alice,
      bucketId: "3p-5h",
      occurredMinuteMs: sameMin,
      windowResetAtMs: resetMs,
      totalTokens: 1_000,
      costMicroUsd: 10_000,
      pricingStatus: "priced" as const,
      payloadHash: (idx + 1000).toString(16).padStart(64, "0"),
    }));
    await laptop.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        eventsBatch: batch30,
      },
    });
    // Flush via alarm() across >1 self-contained chunks!
    await h.doNs.getEntry(familyId).instance.alarm();

    const page1 = (await (
      await h.dashFetch("GET", "/api/v1/dashboard/events?limit=25", {
        headers: adminHdr,
      })
    ).json()) as {
      events: Array<{ eventId: string }>;
      nextBeforeMinuteMs: number | null;
      nextBeforeEventId: string | null;
    };
    assert.equal(page1.events.length, 25);
    assert.ok(page1.nextBeforeEventId);

    const page2 = (await (
      await h.dashFetch(
        "GET",
        `/api/v1/dashboard/events?limit=25&beforeMinuteMs=${page1.nextBeforeMinuteMs}&beforeEventId=${page1.nextBeforeEventId}`,
        { headers: adminHdr },
      )
    ).json()) as { events: Array<{ eventId: string }> };
    assert.equal(page2.events.length, 5);
    const allIds = new Set([
      ...page1.events.map((e) => e.eventId),
      ...page2.events.map((e) => e.eventId),
    ]);
    assert.equal(allIds.size, 30, "Composite cursor MUST return all 30 same-minute events without skipping!");

    // B-47 Audit trail contains recorded actions with zero PII
    const auditResp = await h.dashFetch("GET", "/api/v1/dashboard/audit-events", {
      headers: adminHdr,
    });
    const auditJson = (await auditResp.json()) as {
      events: Array<{ actionEnum: string }>;
    };
    const actions = new Set(auditJson.events.map((e) => e.actionEnum));
    assert.ok(actions.has("webhook_created"));
    assert.ok(actions.has("family_ledger_updated"));
    assert.ok(actions.has("price_catalog_updated"));
  });

  it("9. verifies @agy-family-control/core strictObject wire parity, B-06 WebCrypto chat_msg timeScope='0', B-26 atomic D1 chunk failure retry, B-13 alert cooldown, and renewal_reminder webhook", async () => {
    const coreSchemas = await import("../../core/src/schemas.ts");
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");

    const h = await createV4Harness();
    const adminJwt = await h.signAccessJwt("admin@example.com");
    const adminHdr = { "Cf-Access-Jwt-Assertion": adminJwt };
    const familyId = "00000000-0000-4000-8000-000000004009";
    const alice = "a".repeat(64);
    const bob = "b".repeat(64);
    const unknownPersonal = "c".repeat(64);
    const resetMs = h.getNowMs() + 10_800_000;

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });

    // Bump price catalog version so SyncPulse delivers dynamic priceCatalog
    await h.dashFetch("PUT", "/api/v1/dashboard/price-catalog", {
      headers: adminHdr,
      body: {
        entries: [
          {
            modelPattern: "claude-opus-5-5",
            bucketGroup: "3p",
            inputPerM: 4,
            outputPerM: 20,
            cacheReadPerM: 0.4,
            cacheWritePerM: 5,
          },
        ],
      },
    });

    const aliceDev1 = await h.enrollDevice(adminHdr, "11111111-1111-4111-8111-ddddddddddd1", alice);
    const aliceDev2 = await h.enrollDevice(adminHdr, "22222222-2222-4222-8222-ddddddddddd2", alice);
    const bobDev = await h.enrollDevice(adminHdr, "33333333-3333-4333-8333-ddddddddddd3", bob);

    // 1) AgentIdentityProbeResponseSchema strictObject parity (matched + unmatched)
    const probeMatched = await aliceDev1.signedFetch({
      method: "POST",
      path: "/api/v1/agent/identity-probe",
      body: coreSchemas.AgentIdentityProbeRequestSchema.parse({ accountBlindId: alice }),
    });
    assert.equal(probeMatched.status, 200);
    const parsedMatchedProbe = coreSchemas.AgentIdentityProbeResponseSchema.parse(
      await probeMatched.json(),
    );
    assert.equal(parsedMatchedProbe.accountMatched, true);
    assert.equal(parsedMatchedProbe.accessPolicy, "authorized");

    const probeUnmatched = await aliceDev1.signedFetch({
      method: "POST",
      path: "/api/v1/agent/identity-probe",
      body: coreSchemas.AgentIdentityProbeRequestSchema.parse({
        accountBlindId: unknownPersonal,
      }),
    });
    assert.equal(probeUnmatched.status, 200);
    const parsedUnmatchedProbe = coreSchemas.AgentIdentityProbeResponseSchema.parse(
      await probeUnmatched.json(),
    );
    assert.equal(parsedUnmatchedProbe.accountMatched, false);

    // 2) Core AgentSlotQueueActionRequestSchema accepted (including durationMinutes: 240, graceSeconds: 15, bucket release)
    const reserveReq = coreSchemas.AgentSlotQueueActionRequestSchema.parse({
      op: "reserve",
      bucketId: "3p-5h",
      workloadKind: "heavy_swarm",
      durationMinutes: 240,
    });
    const reserveRes = await aliceDev1.signedFetch({
      method: "POST",
      path: "/api/v1/agent/slot-queue",
      body: reserveReq,
    });
    assert.equal(reserveRes.status, 200);

    const graceReq = coreSchemas.AgentSlotQueueActionRequestSchema.parse({
      op: "request_grace",
      bucketId: "3p-5h",
      workloadKind: "heavy_swarm",
      graceSeconds: 15,
    });
    const graceRes = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/slot-queue",
      body: graceReq,
    });
    assert.equal(graceRes.status, 200);

    // Create pending grant + active lease on aliceDev1 so aliceDev2 SyncPulse exercises ALL optional fields!
    await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/agent/grant-request",
      body: {
        grantId: "dddddddd-1111-4111-8111-ddddddddddd1",
        familyId,
        accountBlindId: bob,
        bucketId: "3p-5h",
        windowResetAtMs: resetMs,
        requestedExtraPpm: 120_000,
      },
    });

    await aliceDev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 800_000, resetAtMs: resetMs }],
        },
        leaseAction: {
          op: "acquire",
          leaseId: "dddddddd-2222-4222-8222-ddddddddddd2",
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm",
          estBurnPpmPerMin: 500,
        },
        eventsBatch: [],
      },
    });

    const richPulse = await aliceDev2.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        knownPriceCatalogVersion: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 800_000, resetAtMs: resetMs }],
        },
        leaseAction: { op: "none" },
        eventsBatch: [],
        calibrationSamples: [
          {
            bucketId: "3p-5h",
            windowResetAtMs: resetMs,
            deltaRemainingPpm: 0,
            deltaCostMicroUsd: 0,
            sampledAtMinuteMs: h.getNowMs(),
          },
        ],
      },
    });
    assert.equal(richPulse.status, 200);
    // MUST pass `@agy-family-control/core`'s `strictObject` SyncPulseResponseSchema with ZERO unknown keys!
    const parsedPulse = coreSchemas.SyncPulseResponseSchema.parse(await richPulse.json());
    assert.equal(parsedPulse.accountMatched, true);
    if (parsedPulse.accountMatched) {
      assert.equal(parsedPulse.peerActiveLeases[0]?.isOwnOtherDevice, true);
      assert.equal(parsedPulse.pendingGrants?.length, 1);
      assert.equal(parsedPulse.slotQueue?.length, 2);
      assert.equal(parsedPulse.priceCatalogVersion, 2);
      assert.ok((parsedPulse.priceCatalog?.length ?? 0) >= 12);
    }

    // 3) B-06 Real WebCrypto `chat_msg` encrypt/decrypt roundtrip with `timeScope: "0"`
    const passkey = coreCrypto.generateFamilyPasskey();
    const famKeys = await coreCrypto.deriveFamilyKeys(passkey, familyId);
    const roomId = "dddddddd-3333-4333-8333-ddddddddddd3";
    const msgId = "dddddddd-4444-4444-8444-ddddddddddd4";
    const roomNameBlob = await coreCrypto.encryptE2eeBlob(
      famKeys.kE2ee,
      { title: "Family Sync Room" },
      {
        familyId,
        recordType: "chat_room_name",
        roomId,
        keyVersion: 1,
      },
    );
    const msgBodyBlob = await coreCrypto.encryptE2eeBlob(
      famKeys.kE2ee,
      { text: "Zero-knowledge hello with timeScope 0!" },
      {
        familyId,
        recordType: "chat_msg",
        roomId,
        msgId,
      },
    );

    const createRoom = await h.dashFetch("POST", "/api/v1/dashboard/chat/rooms", {
      headers: adminHdr,
      body: {
        roomId,
        e2eeRoomNameBlob: roomNameBlob,
        roomKeyWraps: [alice, bob].map(accountBlindId => ({ accountBlindId, wrappedKeyBlob: VALID_SEALED_BLOB })),
        memberAccountBlindIds: [alice, bob],
      },
    });
    assert.equal(createRoom.status, 201);

    const postMsg = await h.dashFetch("POST", "/api/v1/dashboard/chat/messages", {
      headers: adminHdr,
      body: {
        roomId,
        msgId,
        msgKind: "text",
        keyVersion: 1,
        e2eeBodyBlob: msgBodyBlob,
      },
    });
    assert.equal(postMsg.status, 201);
    const fetchedMsgs = (await (
      await h.dashFetch("GET", `/api/v1/dashboard/chat/messages?roomId=${roomId}`, {
        headers: adminHdr,
      })
    ).json()) as { messages: Array<{ msgId: string; e2eeBodyBlob: string; sentAtMs: number }> };
    const decrypted = await coreCrypto.decryptE2eeBlob<{ text: string }>(
      famKeys.kE2ee,
      fetchedMsgs.messages[0]!.e2eeBodyBlob,
      {
        familyId,
        recordType: "chat_msg",
        roomId,
        msgId,
        sentAtMs: fetchedMsgs.messages[0]!.sentAtMs,
      },
    );
    assert.equal(decrypted.text, "Zero-knowledge hello with timeScope 0!");

    // 4) B-26 Atomic per-chunk D1 flush resilience: simulated transient D1 failure leaves DO rows intact, retry commits exact totals once!
    const flushEvents = Array.from({ length: 10 }, (_, idx) => ({
      eventId: (idx + 5000).toString(16).padStart(64, "0"),
      accountBlindId: alice,
      bucketId: "3p-5h",
      occurredMinuteMs: h.getNowMs(),
      windowResetAtMs: resetMs,
      totalTokens: 2_000,
      costMicroUsd: 50_000,
      pricingStatus: "priced" as const,
      payloadHash: (idx + 9000).toString(16).padStart(64, "0"),
    }));
    await aliceDev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        eventsBatch: flushEvents,
      },
    });

    h.d1.failNextBatch = true;
    await assert.rejects(
      () => h.doNs.getEntry(familyId).instance.alarm(),
      /Simulated transient D1 batch failure/,
    );
    // Zero events lost in DO pending queue, zero partial rows in D1!
    const d1BeforeRetry = h.d1.sqlite
      .prepare(`SELECT COUNT(*) AS cnt FROM usage_events`)
      .get() as { cnt: number };
    assert.equal(d1BeforeRetry.cnt, 0);

    // Retry succeeds cleanly and writes exact 10 events & 500_000 cost_micro_usd once!
    await h.doNs.getEntry(familyId).instance.alarm();
    const d1AfterRetry = h.d1.sqlite
      .prepare(`SELECT COUNT(*) AS cnt, SUM(cost_micro_usd) AS cost FROM usage_events`)
      .get() as { cnt: number; cost: number };
    assert.equal(d1AfterRetry.cnt, 10);
    assert.equal(d1AfterRetry.cost, 500_000);
    const rollupRow = h.d1.sqlite
      .prepare(`SELECT steps_count, cost_micro_usd FROM usage_rollups_daily WHERE bucket_id = '3p-5h'`)
      .get() as { steps_count: number; cost_micro_usd: number };
    assert.equal(rollupRow.steps_count, 10);
    assert.equal(rollupRow.cost_micro_usd, 500_000);

    // 5) B-13 15-minute RECONCILIATION_ALERT WS cooldown + renewal_reminder zero-PII webhook
    const dashWsResp = await worker.fetch(
      new Request(`https://${h.env.DASHBOARD_HOST}/api/v1/dashboard/ws`, {
        method: "GET",
        headers: {
          Host: h.env.DASHBOARD_HOST,
          Origin: `https://${h.env.DASHBOARD_HOST}`,
          Upgrade: "websocket",
          "Sec-WebSocket-Protocol": "agy-fc-dash-v2",
          ...adminHdr,
        },
      }),
      h.env,
    );
    const dashWs = (
      dashWsResp as unknown as { webSocket: MockWsEndpoint }
    ).webSocket;

    // Trigger ghost-drop across 3 pulses (baseline 800k -> drop to 500k grace -> drop to 450k alert -> drop to 440k within 15m cooldown)
    h.advanceMs(60_000);
    await aliceDev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 500_000, resetAtMs: resetMs }],
        },
        eventsBatch: [],
      },
    });
    h.advanceMs(60_000);
    await aliceDev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 450_000, resetAtMs: resetMs }],
        },
        eventsBatch: [],
      },
    });
    const alertsAfterFirstTrigger = dashWs.receivedFrames.filter((f) =>
      f.includes("RECONCILIATION_ALERT"),
    ).length;
    assert.equal(alertsAfterFirstTrigger, 1, "First confirmed alert MUST broadcast once");

    // 2 minutes later (< 15 min cooldown): status remains alert_ghost_drop -> MUST NOT spam another WS broadcast!
    h.advanceMs(120_000);
    await aliceDev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 0,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 440_000, resetAtMs: resetMs }],
        },
        eventsBatch: [],
      },
    });
    const alertsDuringCooldown = dashWs.receivedFrames.filter((f) =>
      f.includes("RECONCILIATION_ALERT"),
    ).length;
    assert.equal(alertsDuringCooldown, 1, "B-13 cooldown MUST suppress duplicate alerts within 15 min!");

    // Renewal reminder webhook (high priority per #16)
    await h.dashFetch("POST", "/api/v1/dashboard/webhooks", {
      headers: adminHdr,
      body: {
        channelType: "telegram",
        label: "Family Telegram",
        targetUrl: "https://api.telegram.org/bot123456:TESTTOKEN/sendMessage",
        secretToken: "-100999888777",
        events: ["renewal_reminder"],
        cooldownSec: 60,
      },
    });
    const renewResp = await h.dashFetch(
      "POST",
      "/api/v1/dashboard/webhooks/notify-renewal",
      {
        headers: adminHdr,
        body: { daysRemaining: 3 },
      },
    );
    assert.equal(renewResp.status, 200);
    const tgDelivery = h.webhookDeliveries.find((d) =>
      d.url.includes("api.telegram.org"),
    );
    assert.ok(tgDelivery, "renewal_reminder MUST dispatch to Telegram webhook");
    assert.ok(tgDelivery.body.includes("Renewal"), "Telegram MarkdownV2 text MUST mention Renewal");
    assert.equal(tgDelivery.body.includes("@"), false, "Telegram payload MUST remain strictly zero-PII");
  });
});
