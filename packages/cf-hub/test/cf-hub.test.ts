import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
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
import {
  type Env,
  bytesToBase64Url,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
} from "../src/types.ts";
import {
  DASHBOARD_CSS,
  DASHBOARD_HTML,
  DASHBOARD_JS,
} from "../src/web-assets.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = resolve(__dirname, "..");
const REPO_ROOT = resolve(PACKAGE_ROOT, "..", "..");
const MIGRATION_SQL_PATH = resolve(
  PACKAGE_ROOT,
  "migrations",
  "0001_init.sql",
);
const MIGRATION_V2_SQL_PATH = resolve(
  PACKAGE_ROOT,
  "migrations",
  "0002_v2_family_upgrade.sql",
);
const WEB_INDEX_HTML_PATH = resolve(PACKAGE_ROOT, "web", "index.html");
const SETUP_PS1_PATH = resolve(REPO_ROOT, "scripts", "setup-cloudflare.ps1");

// ============================================================================
// Minimal WebSocketPair & WebSocketRequestResponsePair Polyfills for Node 24
// ============================================================================

class MockWebSocketEndpoint {
  public peer: MockWebSocketEndpoint | null = null;
  public receivedFrames: string[] = [];
  public closed = false;
  public closeCode = 0;
  public closeReason = "";
  private onServerMessage: ((msg: string) => void) | null = null;

  public attachServerHandler(fn: (msg: string) => void): void {
    this.onServerMessage = fn;
  }

  public send(data: string | ArrayBuffer): void {
    if (this.closed) {
      throw new Error("WebSocket already closed");
    }
    const text =
      typeof data === "string" ? data : new TextDecoder().decode(data);
    if (this.peer && !this.peer.closed) {
      this.peer.receivedFrames.push(text);
      if (this.peer.onServerMessage) {
        this.peer.onServerMessage(text);
      }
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

if (typeof (globalThis as Record<string, unknown>).WebSocketRequestResponsePair === "undefined") {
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
      const client = new MockWebSocketEndpoint();
      const server = new MockWebSocketEndpoint();
      client.peer = server;
      server.peer = client;
      this[0] = client as unknown as WebSocket;
      this[1] = server as unknown as WebSocket;
    }
  };
}

// ============================================================================
// High-Fidelity `node:sqlite` (`DatabaseSync`) Mock for Cloudflare D1Database
// Accurately accounts `rows_read` (including full table scans & GROUP BY scans!)
// and `rows_written` so §6.2 Test 5 verifies true D1 Free Tier row budgets.
// ============================================================================

class MockD1PreparedStatement {
  private readonly db: MockD1Database;
  private readonly sqlText: string;
  private readonly boundValues: SQLInputValue[];

  constructor(
    db: MockD1Database,
    sqlText: string,
    boundValues: SQLInputValue[] = [],
  ) {
    this.db = db;
    this.sqlText = sqlText;
    this.boundValues = boundValues;
  }

  public bind(...values: unknown[]): D1PreparedStatement {
    const normalized = values.map((v) => {
      if (v === undefined) return null;
      if (typeof v === "boolean") return v ? 1 : 0;
      return v as SQLInputValue;
    });
    return new MockD1PreparedStatement(
      this.db,
      this.sqlText,
      normalized,
    ) as unknown as D1PreparedStatement;
  }

  public async first<T = Record<string, unknown>>(
    colName?: string,
  ): Promise<T | null> {
    const res = await this.all<Record<string, unknown>>();
    const firstRow = res.results?.[0] ?? null;
    if (!firstRow) return null;
    if (typeof colName === "string") {
      return ((firstRow[colName] as T | undefined) ?? null);
    }
    return firstRow as unknown as T;
  }

  public async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.db.executeSelect<T>(this.sqlText, this.boundValues);
  }

  public async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.db.executeMutation<T>(this.sqlText, this.boundValues);
  }

  public async raw<T = unknown[]>(): Promise<T[]> {
    const res = await this.all<Record<string, unknown>>();
    return (res.results ?? []).map((r) => Object.values(r) as unknown as T);
  }
}

class MockD1Database {
  public readonly sqlite: DatabaseSync;
  public rowsRead = 0;
  public rowsWritten = 0;
  public queriesExecuted = 0;

  constructor(migrationSql?: string) {
    this.sqlite = new DatabaseSync(":memory:");
    if (migrationSql) {
      this.sqlite.exec(migrationSql);
    }
  }

  public resetMetrics(): void {
    this.rowsRead = 0;
    this.rowsWritten = 0;
    this.queriesExecuted = 0;
  }

  public prepare(query: string): D1PreparedStatement {
    return new MockD1PreparedStatement(
      this,
      query,
    ) as unknown as D1PreparedStatement;
  }

  public async batch<T = unknown>(
    statements: D1PreparedStatement[],
  ): Promise<D1Result<T>[]> {
    this.sqlite.exec("SAVEPOINT d1_batch");
    try {
      const out: D1Result<T>[] = [];
      for (const st of statements) {
        const trimmed = (st as unknown as { sqlText: string }).sqlText
          .trim()
          .toUpperCase();
        if (trimmed.startsWith("SELECT")) {
          out.push(await st.all<T>());
        } else {
          out.push(await st.run<T>());
        }
      }
      this.sqlite.exec("RELEASE SAVEPOINT d1_batch");
      return out;
    } catch (err) {
      this.sqlite.exec("ROLLBACK TO SAVEPOINT d1_batch");
      this.sqlite.exec("RELEASE SAVEPOINT d1_batch");
      throw err;
    }
  }

  public async exec(query: string): Promise<D1ExecResult> {
    this.sqlite.exec(query);
    return { count: 1, duration: 0.1 };
  }

  private estimateSelectRowsExamined(
    sqlText: string,
    params: SQLInputValue[],
    returnedCount: number,
  ): number {
    let scannedFloor = returnedCount;

    try {
      const planRows = this.sqlite
        .prepare(`EXPLAIN QUERY PLAN ${sqlText}`)
        .all(...params) as Array<{ detail?: string }>;

      for (const p of planRows) {
        const detail = p.detail ?? "";
        // Charge full table row count if SQLite had to SCAN an unindexed table!
        const fullScanMatch = detail.match(/\bSCAN\s+([a-zA-Z0-9_]+)\b/i);
        if (fullScanMatch && !/USING COVERING INDEX/i.test(detail)) {
          const tableName = fullScanMatch[1]!;
          const cntRow = this.sqlite
            .prepare(`SELECT COUNT(*) AS cnt FROM "${tableName}"`)
            .get() as { cnt: number } | undefined;
          scannedFloor = Math.max(scannedFloor, Number(cntRow?.cnt ?? 0));
        }
      }

      // If query aggregates (`SUM`, `COUNT`, `GROUP BY`), count underlying WHERE matches
      if (/\b(GROUP\s+BY|SUM\s*\(|COUNT\s*\()\b/i.test(sqlText)) {
        const fromWhereMatch = sqlText.match(
          /\bFROM\s+([a-zA-Z0-9_]+)(?:\s+WHERE\s+([\s\S]*?))?(?:\bGROUP\s+BY\b|\bORDER\s+BY\b|\bLIMIT\b|$)/i,
        );
        if (fromWhereMatch) {
          const tbl = fromWhereMatch[1]!;
          const whereClause = fromWhereMatch[2]?.trim();
          const countSql = whereClause
            ? `SELECT COUNT(*) AS cnt FROM "${tbl}" WHERE ${whereClause}`
            : `SELECT COUNT(*) AS cnt FROM "${tbl}"`;
          const placeholderCount = (countSql.match(/\?/g) ?? []).length;
          if (placeholderCount === params.length) {
            const cRow = this.sqlite
              .prepare(countSql)
              .get(...params) as { cnt: number } | undefined;
            scannedFloor = Math.max(scannedFloor, Number(cRow?.cnt ?? 0));
          }
        }
      }
    } catch {
      // Fallback to returned row count
    }

    return scannedFloor;
  }

  public executeSelect<T>(
    sqlText: string,
    params: SQLInputValue[],
  ): D1Result<T> {
    this.queriesExecuted += 1;
    const stmt = this.sqlite.prepare(sqlText);
    const rawRows = stmt.all(...params) as Array<Record<string, unknown>>;
    const rows = rawRows.map((r) => ({ ...r })) as unknown as T[];
    const readCount = this.estimateSelectRowsExamined(
      sqlText,
      params,
      rows.length,
    );
    this.rowsRead += readCount;

    return {
      results: rows,
      success: true,
      meta: {
        duration: 0.1,
        size_after: 0,
        rows_read: readCount,
        rows_written: 0,
        last_row_id: 0,
        changed_db: false,
        changes: 0,
      },
    };
  }

  public executeMutation<T>(
    sqlText: string,
    params: SQLInputValue[],
  ): D1Result<T> {
    this.queriesExecuted += 1;
    const stmt = this.sqlite.prepare(sqlText);
    const info = stmt.run(...params);
    const changes = Number(info.changes ?? 0);
    const lastRowId = Number(info.lastInsertRowid ?? 0);
    const readForWhere = /^\s*(UPDATE|DELETE)\b/i.test(sqlText)
      ? Math.max(1, changes)
      : 0;
    this.rowsRead += readForWhere;
    this.rowsWritten += changes;

    return {
      results: [] as T[],
      success: true,
      meta: {
        duration: 0.1,
        size_after: 0,
        rows_read: readForWhere,
        rows_written: changes,
        last_row_id: lastRowId,
        changed_db: changes > 0,
        changes,
      },
    };
  }
}

// ============================================================================
// High-Fidelity `node:sqlite` Mock for `DurableObjectState` & `FamilyHubDO`
// ============================================================================

class MockDoSqlStorage {
  private readonly sqlite: DatabaseSync;

  constructor() {
    this.sqlite = new DatabaseSync(":memory:");
  }

  public exec<T extends Record<string, SqlStorageValue>>(
    query: string,
    ...bindings: unknown[]
  ): SqlStorageCursor<T> {
    const normalized = bindings.map((v) => {
      if (v === undefined) return null;
      if (typeof v === "boolean") return v ? 1 : 0;
      return v as SQLInputValue;
    });

    const trimmed = query.trim();
    if (normalized.length === 0 && !/^\s*(SELECT|PRAGMA)\b/i.test(trimmed)) {
      const stmt = this.sqlite.prepare(query);
      const res = stmt.run();
      const empty: T[] = [];
      return this.wrapCursor(empty, 0, Number(res.changes ?? 0));
    }

    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)\b/i.test(trimmed) || /\bRETURNING\b/i.test(trimmed)) {
      const rawRows = stmt.all(...normalized) as Array<Record<string, unknown>>;
      const rows = rawRows.map((r) => ({ ...r })) as unknown as T[];
      return this.wrapCursor(rows, rows.length, 0);
    }

    const res = stmt.run(...normalized);
    return this.wrapCursor([] as T[], 0, Number(res.changes ?? 0));
  }

  public runInSavepoint<R>(fn: () => R): R {
    const sp = `sp_${Math.random().toString(36).slice(2, 10)}`;
    this.sqlite.exec(`SAVEPOINT ${sp}`);
    try {
      const out = fn();
      this.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
      return out;
    } catch (err) {
      this.sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
      this.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
      throw err;
    }
  }

  private wrapCursor<T extends Record<string, SqlStorageValue>>(
    rows: T[],
    rowsRead: number,
    rowsWritten: number,
  ): SqlStorageCursor<T> {
    const columnNames = rows.length > 0 ? Object.keys(rows[0]!) : [];
    let idx = 0;
    return {
      columnNames,
      rowsRead,
      rowsWritten,
      toArray: () => rows,
      one: () => {
        if (rows.length !== 1) {
          throw new Error(`Expected 1 row, got ${rows.length}`);
        }
        return rows[0]!;
      },
      next: () => {
        if (idx < rows.length) {
          return { done: false, value: rows[idx++]! };
        }
        return { done: true };
      },
      raw: function* <U extends SqlStorageValue[]>() {
        for (const r of rows) {
          yield Object.values(r) as U;
        }
      },
      [Symbol.iterator]: function* () {
        for (const r of rows) {
          yield r;
        }
      },
    } as unknown as SqlStorageCursor<T>;
  }
}

class MockDoInstanceEntry {
  public readonly id: DurableObjectId;
  public readonly sqlStorage = new MockDoSqlStorage();
  public readonly kv = new Map<string, unknown>();
  public scheduledAlarmMs: number | null = null;
  public autoResponse: { request: string; response: string } | null = null;
  public readonly sockets = new Map<MockWebSocketEndpoint, string[]>();
  public readonly instance: FamilyHubDO;

  constructor(name: string, env: Env) {
    this.id = {
      name,
      toString: () => `do:${name}`,
      equals: (other: DurableObjectId) => other.toString() === `do:${name}`,
    };

    const storage = {
      sql: this.sqlStorage as unknown as SqlStorage,
      get: async <T = unknown>(key: string) =>
        this.kv.get(key) as T | undefined,
      put: async (key: string, val: unknown) => {
        this.kv.set(key, val);
      },
      delete: async (key: string) => this.kv.delete(key),
      getAlarm: async () => this.scheduledAlarmMs,
      setAlarm: async (time: number | Date) => {
        this.scheduledAlarmMs =
          typeof time === "number" ? time : time.getTime();
      },
      deleteAlarm: async () => {
        this.scheduledAlarmMs = null;
      },
      transactionSync: <T>(closure: () => T): T =>
        this.sqlStorage.runInSavepoint(closure),
    } as unknown as DurableObjectStorage;

    const state = {
      id: this.id,
      storage,
      waitUntil: () => {},
      blockConcurrencyWhile: async <T>(cb: () => Promise<T>) => await cb(),
      setWebSocketAutoResponse: (pair?: {
        request: string;
        response: string;
      }) => {
        this.autoResponse = pair ?? null;
      },
      getWebSocketAutoResponse: () =>
        this.autoResponse as unknown as WebSocketRequestResponsePair | null,
      acceptWebSocket: (ws: WebSocket, tags: string[] = []) => {
        const ep = ws as unknown as MockWebSocketEndpoint;
        this.sockets.set(ep, tags);
        ep.attachServerHandler((msg) => {
          if (this.autoResponse && msg === this.autoResponse.request) {
            ep.send(this.autoResponse.response);
            return;
          }
          void this.instance.webSocketMessage(ws, msg);
        });
      },
      getWebSockets: (tag?: string) => {
        const active: WebSocket[] = [];
        for (const [ep, tags] of this.sockets.entries()) {
          if (ep.closed) {
            this.sockets.delete(ep);
            continue;
          }
          if (!tag || tags.includes(tag)) {
            active.push(ep as unknown as WebSocket);
          }
        }
        return active;
      },
      getTags: (ws: WebSocket) =>
        this.sockets.get(ws as unknown as MockWebSocketEndpoint) ?? [],
    } as unknown as DurableObjectState;

    this.instance = new FamilyHubDO(state, env);
  }

  public async triggerAlarm(): Promise<void> {
    this.scheduledAlarmMs = null;
    await this.instance.alarm();
  }
}

class MockFamilyHubNamespace {
  public readonly entries = new Map<string, MockDoInstanceEntry>();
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

  public getEntry(name: string): MockDoInstanceEntry {
    let entry = this.entries.get(name);
    if (!entry) {
      entry = new MockDoInstanceEntry(name, this.envRef);
      this.entries.set(name, entry);
    }
    return entry;
  }

  public get(id: DurableObjectId): DurableObjectStub {
    const name = id.name ?? id.toString().replace(/^do:/, "");
    const entry = this.getEntry(name);
    return {
      id: entry.id,
      name,
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const req =
          input instanceof Request ? input : new Request(String(input), init);
        return await entry.instance.fetch(req);
      },
    } as unknown as DurableObjectStub;
  }
}

// ============================================================================
// Cryptographic Test Helpers (RS256 Access JWT & Ed25519 Signed Requests)
// ============================================================================

async function createTestHarness(opts?: { includeV2Migration?: boolean }) {
  clearJwksCacheForTests();
  const migrationSql = readFileSync(MIGRATION_SQL_PATH, "utf8");
  const migrationV2Sql = opts?.includeV2Migration
    ? "\n" +
      readFileSync(MIGRATION_V2_SQL_PATH, "utf8") +
      "\n" +
      readFileSync(resolve(PACKAGE_ROOT, "migrations", "0003_v4_family_upgrade.sql"), "utf8") +
      "\n" +
      readFileSync(resolve(PACKAGE_ROOT, "migrations", "0004_v5_roster_integrity_fairness.sql"), "utf8") +
      "\n" +
      readFileSync(resolve(PACKAGE_ROOT, "migrations", "0005_key_continuity.sql"), "utf8") +
      "\n" +
      readFileSync(resolve(PACKAGE_ROOT, "migrations", "0006_v7_hardening_forensics.sql"), "utf8") +
      "\n" +
      readFileSync(resolve(PACKAGE_ROOT, "migrations", "0007_v8_dynamic_elastic_quota_calibration.sql"), "utf8")
    : "";
  const d1 = new MockD1Database(migrationSql + migrationV2Sql);
  const doNs = new MockFamilyHubNamespace();

  let currentNowMs = 1_765_272_000_000; // Fixed deterministic epoch

  // Generate ephemeral RS256 JWKS keypair for Cloudflare Access verification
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
  const publicJwk = await crypto.subtle.exportKey("jwk", rsaPair.publicKey);
  const kid = "test-cf-access-kid-1";

  const env: Env = {
    DB: d1 as unknown as D1Database,
    FAMILY_HUB: doNs as unknown as DurableObjectNamespace,
    DASHBOARD_HOST: "agy.example.com",
    AGENT_API_HOST: "agy-api.example.com",
    CF_ACCESS_TEAM_DOMAIN: "example.cloudflareaccess.com",
    CF_ACCESS_AUD:
      "1111111122222222333333334444444455555555666666667777777788888888",
    SERVER_ACCESS_PEPPER: "unit-test-pepper-high-entropy-secret-32b",
    EPHEMERAL_RL_SECRET: "unit-test-rl-high-entropy-secret-32bytes",
    __TEST_NOW_MS: () => currentNowMs,
    __TEST_JWKS_FETCHER: async () =>
      Response.json({
        keys: [{ ...publicJwk, kid, kty: "RSA", alg: "RS256", use: "sig" }],
      }),
  };
  doNs.bindEnv(env);

  async function signAccessJwt(params: {
    email: string;
    aud?: string;
    iss?: string;
    expOffsetSec?: number;
  }): Promise<string> {
    const nowSec = Math.floor(currentNowMs / 1000);
    const header = { alg: "RS256", kid, typ: "JWT" };
    const payload = {
      aud: [params.aud ?? env.CF_ACCESS_AUD],
      iss: params.iss ?? `https://${env.CF_ACCESS_TEAM_DOMAIN}`,
      email: params.email,
      sub: "user-uuid-example",
      iat: nowSec - 5,
      nbf: nowSec - 5,
      exp: nowSec + (params.expOffsetSec ?? 3600),
    };
    const hB64 = bytesToBase64Url(utf8Bytes(JSON.stringify(header)));
    const pB64 = bytesToBase64Url(utf8Bytes(JSON.stringify(payload)));
    const signingInput = `${hB64}.${pB64}`;
    const sig = await crypto.subtle.sign(
      { name: "RSASSA-PKCS1-v1_5" },
      rsaPair.privateKey,
      toArrayBuffer(utf8Bytes(signingInput)),
    );
    return `${signingInput}.${bytesToBase64Url(new Uint8Array(sig))}`;
  }

  async function generateDeviceIdentity(deviceId: string) {
    const kp = (await crypto.subtle.generateKey(
      { name: "Ed25519" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const spkiBuf = await crypto.subtle.exportKey("spki", kp.publicKey);
    const publicKeySpkiB64 = bytesToBase64Url(new Uint8Array(spkiBuf));

    async function signedAgentFetch(params: {
      method: "POST" | "GET" | "DELETE";
      pathAndQuery: string;
      bodyObj?: unknown;
      rawBodyOverride?: string;
      timestampMs?: number;
      nonce?: string;
      extraHeaders?: Record<string, string>;
    }): Promise<Response> {
      const tsStr = String(params.timestampMs ?? currentNowMs);
      const nonceBytes = new Uint8Array(16);
      crypto.getRandomValues(nonceBytes);
      const nonce = params.nonce ?? bytesToBase64Url(nonceBytes);
      const rawBody =
        params.rawBodyOverride !== undefined
          ? params.rawBodyOverride
          : params.bodyObj !== undefined
            ? JSON.stringify(params.bodyObj)
            : "";
      const bodySha =
        rawBody.length === 0 ? EMPTY_BODY_SHA256_HEX : await sha256Hex(rawBody);

      const canonical = buildCanonicalSignatureString({
        method: params.method,
        pathAndQuery: params.pathAndQuery,
        deviceId,
        timestampMs: tsStr,
        nonce,
        bodySha256Hex: bodySha,
      });

      const sigBuf = await crypto.subtle.sign(
        { name: "Ed25519" },
        kp.privateKey,
        toArrayBuffer(utf8Bytes(canonical)),
      );
      const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));

      const headers = new Headers({
        Host: env.AGENT_API_HOST,
        "X-Agy-Device-Id": deviceId,
        "X-Agy-Timestamp": tsStr,
        "X-Agy-Nonce": nonce,
        "X-Agy-Signature": sigB64,
        ...(rawBody.length > 0 ? { "Content-Type": "application/json" } : {}),
        ...(params.extraHeaders ?? {}),
      });

      const req = new Request(
        `https://${env.AGENT_API_HOST}${params.pathAndQuery}`,
        {
          method: params.method,
          headers,
          ...(rawBody.length > 0 ? { body: rawBody } : {}),
        },
      );
      return await worker.fetch(req, env);
    }

    return { deviceId, keyPair: kp, publicKeySpkiB64, signedAgentFetch };
  }

  return {
    d1,
    doNs,
    env,
    getNowMs: () => currentNowMs,
    advanceTimeMs: (deltaMs: number) => {
      currentNowMs += deltaMs;
    },
    signAccessJwt,
    generateDeviceIdentity,
  };
}

// ============================================================================
// Test Suites
// ============================================================================

describe("packages/cf-hub Zero-Knowledge Cloudflare Hub Suite", () => {
  it("1. verifies 0001_init.sql zero-PII schema, synced inline-free Web SPA, strict CSP, and browser WebCrypto 6-AAD E2EE", async () => {
    const h = await createTestHarness();

    // Verify all 10 tables exist and contain ZERO raw email / masked email / IP columns
    const tables = h.d1.sqlite
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
      )
      .all() as Array<{ name: string }>;
    assert.deepEqual(
      tables.map((t) => t.name),
      [
        "devices",
        "enrollment_codes",
        "families",
        "family_accounts",
        "member_quota_policies",
        "pool_calibrations",
        "price_catalog",
        "quota_override_grants",
        "usage_events",
        "usage_rollups_daily",
      ],
    );

    for (const { name } of tables) {
      const cols = h.d1.sqlite
        .prepare(`PRAGMA table_info("${name}")`)
        .all() as Array<{ name: string }>;
      for (const col of cols) {
        assert.equal(
          /email|ip_addr|client_ip|remote_ip|hostname/i.test(col.name),
          false,
          `Forbidden PII column ${col.name} found in ${name}`,
        );
      }
    }

    // Verify flagship fallback rows exist for gemini, 3p, and argon
    const fallbacks = (
      h.d1.sqlite
        .prepare(
          `SELECT bucket_group, COUNT(*) AS cnt FROM price_catalog WHERE is_flagship_fallback = 1 GROUP BY bucket_group ORDER BY bucket_group`,
        )
        .all() as Array<{ bucket_group: string; cnt: number }>
    ).map((r) => ({ ...r }));
    assert.deepEqual(fallbacks, [
      { bucket_group: "3p", cnt: 1 },
      { bucket_group: "argon", cnt: 1 },
      { bucket_group: "gemini", cnt: 1 },
    ]);

    // Verify web/index.html is byte-identical to DASHBOARD_HTML and inline-free
    const diskHtml = readFileSync(WEB_INDEX_HTML_PATH, "utf8");
    assert.equal(diskHtml, DASHBOARD_HTML);
    assert.equal(/<style\b/i.test(DASHBOARD_HTML), false);
    assert.equal(/\sstyle\s*=/i.test(DASHBOARD_HTML), false);
    assert.equal(/\son[a-z]+\s*=/i.test(DASHBOARD_HTML), false);
    assert.ok(DASHBOARD_CSS.length > 500);
    assert.ok(DASHBOARD_JS.includes("PBKDF2"));

    // Dynamically import `/app.js` as a data: ESM module and test real WebCrypto 6-AAD E2EE!
    const appModuleUrl = `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`;
    const webCryptoMod = (await import(appModuleUrl)) as {
      generateFamilyPasskey: () => string;
      deriveFamilyKeys: (
        passkey: string,
        familyId: string,
        iter?: number,
      ) => Promise<{
        kBlind: CryptoKey;
        kE2ee: CryptoKey;
        kSess: CryptoKey;
      }>;
      computeAccountBlindId: (k: CryptoKey, email: string) => Promise<string>;
      AAD_BUILDERS: Record<string, (...args: unknown[]) => Uint8Array>;
      encryptE2eeObject: (
        k: CryptoKey,
        aad: Uint8Array,
        obj: unknown,
      ) => Promise<string>;
      decryptE2eeObject: (
        k: CryptoKey,
        aad: Uint8Array,
        blob: string,
      ) => Promise<Record<string, unknown> | null>;
    };

    const passkey = webCryptoMod.generateFamilyPasskey();
    assert.match(passkey, /^agy-fam-v1-[A-Za-z0-9_-]{43}$/);

    const familyId = "00000000-0000-4000-8000-000000000099";
    const keys = await webCryptoMod.deriveFamilyKeys(passkey, familyId, 600000);
    const blindId = await webCryptoMod.computeAccountBlindId(
      keys.kBlind,
      "  Alice@Example.com ",
    );
    assert.match(blindId, /^[0-9a-f]{64}$/);

    const aadOk = webCryptoMod.AAD_BUILDERS.rollupDetail!(
      familyId,
      blindId,
      "3p-5h",
      "2026-12-09",
    );
    const ciphertext = await webCryptoMod.encryptE2eeObject(keys.kE2ee, aadOk, {
      models: { "claude-sonnet-4-6": 450_000 },
    });
    assert.match(ciphertext, /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{24,}$/);

    const decrypted = await webCryptoMod.decryptE2eeObject(
      keys.kE2ee,
      aadOk,
      ciphertext,
    );
    assert.deepEqual(decrypted, { models: { "claude-sonnet-4-6": 450_000 } });

    // Cross-day AAD tamper MUST fail authentication and return null
    const wrongDayAad = webCryptoMod.AAD_BUILDERS.rollupDetail!(
      familyId,
      blindId,
      "3p-5h",
      "2026-12-10",
    );
    const tampered = await webCryptoMod.decryptE2eeObject(
      keys.kE2ee,
      wrongDayAad,
      ciphertext,
    );
    assert.equal(tampered, null);
  });

  it("2. enforces strict physical Host routing isolation, Origin rejection (403), 64 KiB cap (413), and Access JWT CSP", async () => {
    const h = await createTestHarness();

    // AGENT_API_HOST MUST return 404 for /api/v1/dashboard/* and /
    const dashOnAgent = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/dashboard/summary", {
        headers: { Host: "agy-api.example.com" },
      }),
      h.env,
    );
    assert.equal(dashOnAgent.status, 404);

    const rootOnAgent = await worker.fetch(
      new Request("https://agy-api.example.com/", {
        headers: { Host: "agy-api.example.com" },
      }),
      h.env,
    );
    assert.equal(rootOnAgent.status, 404);

    // AGENT_API_HOST MUST reject any request carrying a browser Origin header with 403 Forbidden
    const originBlocked = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/sync/pulse", {
        method: "POST",
        headers: {
          Host: "agy-api.example.com",
          Origin: "https://evil.example",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
      h.env,
    );
    assert.equal(originBlocked.status, 403);
    assert.deepEqual(await originBlocked.json(), {
      error: "origin_forbidden",
      serverTimeMs: h.getNowMs(),
    });

    // AGENT_API_HOST MUST reject bodies > 64 KiB with 413 Payload Too Large
    const hugeBody = JSON.stringify({ pad: "x".repeat(70_000) });
    const tooLarge = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/agent/enroll", {
        method: "POST",
        headers: {
          Host: "agy-api.example.com",
          "Content-Type": "application/json",
        },
        body: hugeBody,
      }),
      h.env,
    );
    assert.equal(tooLarge.status, 413);

    // DASHBOARD_HOST MUST reject missing or wrong-AUD Cf-Access-Jwt-Assertion
    const noJwt = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: { Host: "agy.example.com" },
      }),
      h.env,
    );
    assert.equal(noJwt.status, 401);
    assert.equal(
      noJwt.headers.get("Content-Security-Policy"),
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    );

    const badAudJwt = await h.signAccessJwt({
      email: "admin@example.com",
      aud: "9999999999999999999999999999999999999999999999999999999999999999",
    });
    const wrongAudResp = await worker.fetch(
      new Request("https://agy.example.com/", {
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": badAudJwt,
        },
      }),
      h.env,
    );
    assert.equal(wrongAudResp.status, 403);

    // DASHBOARD_HOST MUST return 404 for /api/v1/sync/*
    const validJwt = await h.signAccessJwt({ email: "admin@example.com" });
    const syncOnDash = await worker.fetch(
      new Request("https://agy.example.com/api/v1/sync/pulse", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": validJwt,
        },
      }),
      h.env,
    );
    assert.equal(syncOnDash.status, 404);

    // Unknown Host header -> 404
    const unknownHost = await worker.fetch(
      new Request("https://other.example.com/", {
        headers: { Host: "other.example.com" },
      }),
      h.env,
    );
    assert.equal(unknownHost.status, 404);
  });

  it("3. completes Access bootstrap, atomic one-time enrollment, Ed25519 canonical verification, clock skew (401), and Nonce anti-replay (409)", async () => {
    const h = await createTestHarness();
    const adminJwt = await h.signAccessJwt({ email: "admin@example.com" });

    // Before bootstrap, /summary indicates needsBootstrap: true
    const preBoot = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
        },
      }),
      h.env,
    );
    assert.equal(preBoot.status, 200);
    assert.deepEqual(await preBoot.json(), {
      needsBootstrap: true,
      serverTimeMs: h.getNowMs(),
    });

    const familyId = "00000000-0000-4000-8000-000000000000";
    const adminBlindId = "a".repeat(64);

    // Bootstrap family
    const bootResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: adminBlindId,
          privacyMode: "e2ee_strict",
        }),
      }),
      h.env,
    );
    assert.equal(bootResp.status, 201);

    // Verify raw email 'admin@example.com' was NEVER stored anywhere in D1!
    const serializedAccounts = JSON.stringify(
      h.d1.sqlite.prepare(`SELECT * FROM family_accounts`).all(),
    );
    assert.equal(serializedAccounts.includes("admin@example.com"), false);

    // Issue 15-min one-time enrollment code
    const codeResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/enroll-code", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
      h.env,
    );
    assert.equal(codeResp.status, 200);
    const { enrollmentCode } = (await codeResp.json()) as {
      enrollmentCode: string;
    };
    assert.ok(enrollmentCode.startsWith("agy-enroll-v1-"));

    // Plaintext enrollment code must NOT appear in D1
    const storedCodes = JSON.stringify(
      h.d1.sqlite.prepare(`SELECT * FROM enrollment_codes`).all(),
    );
    assert.equal(storedCodes.includes(enrollmentCode), false);

    // Enroll Device 1
    const dev1 = await h.generateDeviceIdentity(
      "11111111-2222-4333-8444-555555555551",
    );
    const enroll1 = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/agent/enroll", {
        method: "POST",
        headers: {
          Host: "agy-api.example.com",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: dev1.deviceId,
          publicKeySpkiB64: dev1.publicKeySpkiB64,
        }),
      }),
      h.env,
    );
    assert.equal(enroll1.status, 200);
    assert.deepEqual(await enroll1.json(), {
      enrolled: true,
      familyId,
      deviceId: dev1.deviceId,
      serverTimeMs: h.getNowMs(),
    });

    // Reusing the SAME one-time enrollment code MUST fail with 409!
    const dev2 = await h.generateDeviceIdentity(
      "11111111-2222-4333-8444-555555555552",
    );
    const enrollReplay = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/agent/enroll", {
        method: "POST",
        headers: {
          Host: "agy-api.example.com",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: dev2.deviceId,
          publicKeySpkiB64: dev2.publicKeySpkiB64,
        }),
      }),
      h.env,
    );
    assert.equal(enrollReplay.status, 409);

    const validPulseBody = {
      schemaVersion: 2,
      familyId,
      activeAccountBlindId: adminBlindId,
      knownPolicyRevision: 1,
      eventsBatch: [],
    };

    // Clock skew > ±60_000ms MUST return 401 clock_skew + serverTimeMs
    const skewResp = await dev1.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: validPulseBody,
      timestampMs: h.getNowMs() - 65_000,
    });
    assert.equal(skewResp.status, 401);
    assert.deepEqual(await skewResp.json(), {
      error: "clock_skew",
      serverTimeMs: h.getNowMs(),
    });

    // Forbidden 12-category privacy field (`prompt`) MUST be rejected with 400
    const forbiddenFieldResp = await dev1.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: { ...validPulseBody, prompt: "secret user prompt" },
    });
    assert.equal(forbiddenFieldResp.status, 400);

    // Valid signed pulse succeeds, and replaying the exact same Nonce within 120s returns 409 replay_detected!
    const fixedNonce = "replayTestNonce_1234567890";
    const okPulse = await dev1.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: validPulseBody,
      nonce: fixedNonce,
    });
    assert.equal(okPulse.status, 200);

    const replayedPulse = await dev1.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: validPulseBody,
      nonce: fixedNonce,
    });
    assert.equal(replayedPulse.status, 409);
    assert.deepEqual(await replayedPulse.json(), {
      error: "replay_detected",
      serverTimeMs: h.getNowMs(),
    });
  });

  it("4. executes cross-flush idempotent event lifecycle: inserted -> alarm() D1 flush -> unchanged (0 delta) -> step amendment updated (exact new - old delta)", async () => {
    const h = await createTestHarness();
    const adminJwt = await h.signAccessJwt({ email: "admin@example.com" });
    const familyId = "00000000-0000-4000-8000-000000000000";
    const memberBlindId = "b".repeat(64);

    await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: memberBlindId,
          privacyMode: "e2ee_strict",
        }),
      }),
      h.env,
    );

    const codeResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/enroll-code", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
      h.env,
    );
    const { enrollmentCode } = (await codeResp.json()) as {
      enrollmentCode: string;
    };

    const dev = await h.generateDeviceIdentity(
      "22222222-3333-4444-8555-666666666666",
    );
    await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/agent/enroll", {
        method: "POST",
        headers: {
          Host: "agy-api.example.com",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: dev.deviceId,
          publicKeySpkiB64: dev.publicKeySpkiB64,
        }),
      }),
      h.env,
    );

    const eventId = "c".repeat(64);
    const occurredMinuteMs = 1_765_272_000_000;
    const windowResetAtMs = occurredMinuteMs + 10_800_000;
    const hashV1 = "1".repeat(64);
    const hashV2 = "2".repeat(64);

    // Step A: Initial ingestion (`inserted: 1`)
    const pulse1 = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: memberBlindId,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: occurredMinuteMs,
          buckets: [
            {
              bucketId: "3p-5h",
              remainingPpm: 800_000,
              resetAtMs: windowResetAtMs,
            },
          ],
        },
        eventsBatch: [
          {
            eventId,
            accountBlindId: memberBlindId,
            bucketId: "3p-5h",
            occurredMinuteMs,
            windowResetAtMs,
            totalTokens: 40_000,
            costMicroUsd: 120_000,
            pricingStatus: "provisional_priced",
            payloadHash: hashV1,
          },
        ],
      },
    });
    assert.equal(pulse1.status, 200);
    const body1 = (await pulse1.json()) as {
      ack: { inserted: number; updated: number; unchanged: number };
    };
    assert.deepEqual(body1.ack, { inserted: 1, updated: 0, unchanged: 0 });

    // Step B: Trigger 5-minute `alarm()` -> flushes to D1 and enters 0-cost deep sleep (no follow-up alarm!)
    const doEntry = h.doNs.getEntry(familyId);
    assert.notEqual(doEntry.scheduledAlarmMs, null);
    await doEntry.triggerAlarm();
    assert.equal(
      doEntry.scheduledAlarmMs,
      null,
      "Idle DO must NOT register a next alarm when pending_d1_flush & active_leases are empty!",
    );

    const rollupAfterV1 = {
      ...(h.d1.sqlite
        .prepare(
          `SELECT steps_count, total_tokens, cost_micro_usd, provisional_count FROM usage_rollups_daily WHERE family_id = ?`,
        )
        .get(familyId) as {
        steps_count: number;
        total_tokens: number;
        cost_micro_usd: number;
        provisional_count: number;
      }),
    };
    assert.deepEqual(rollupAfterV1, {
      steps_count: 1,
      total_tokens: 40_000,
      cost_micro_usd: 120_000,
      provisional_count: 1,
    });

    // Step C: Duplicate retry AFTER `pending_d1_flush` was cleared -> `unchanged: 1`, 0 D1 writes!
    h.d1.resetMetrics();
    const pulseDup = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: memberBlindId,
        knownPolicyRevision: 1,
        eventsBatch: [
          {
            eventId,
            accountBlindId: memberBlindId,
            bucketId: "3p-5h",
            occurredMinuteMs,
            windowResetAtMs,
            totalTokens: 40_000,
            costMicroUsd: 120_000,
            pricingStatus: "provisional_priced",
            payloadHash: hashV1,
          },
        ],
      },
    });
    const bodyDup = (await pulseDup.json()) as {
      ack: { inserted: number; updated: number; unchanged: number };
    };
    assert.deepEqual(bodyDup.ack, { inserted: 0, updated: 0, unchanged: 1 });
    assert.equal(doEntry.scheduledAlarmMs, null);
    assert.equal(h.d1.rowsWritten, 0);

    // Step D: Step amendment / price calibration (`updated: 1`, exact `new - old` delta!)
    const pulseAmend = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: memberBlindId,
        knownPolicyRevision: 1,
        eventsBatch: [
          {
            eventId,
            accountBlindId: memberBlindId,
            bucketId: "3p-5h",
            occurredMinuteMs,
            windowResetAtMs,
            totalTokens: 55_000, // +15,000 net delta
            costMicroUsd: 165_000, // +45,000 net delta
            pricingStatus: "priced", // -1 provisional delta
            payloadHash: hashV2,
          },
        ],
      },
    });
    const bodyAmend = (await pulseAmend.json()) as {
      ack: { inserted: number; updated: number; unchanged: number };
    };
    assert.deepEqual(bodyAmend.ack, { inserted: 0, updated: 1, unchanged: 0 });
    assert.notEqual(doEntry.scheduledAlarmMs, null);

    await doEntry.triggerAlarm();

    const eventAfterV2 = {
      ...(h.d1.sqlite
        .prepare(
          `SELECT total_tokens, cost_micro_usd, pricing_status FROM usage_events WHERE device_id = ? AND event_id = ?`,
        )
        .get(dev.deviceId, eventId) as {
        total_tokens: number;
        cost_micro_usd: number;
        pricing_status: string;
      }),
    };
    assert.deepEqual(eventAfterV2, {
      total_tokens: 55_000,
      cost_micro_usd: 165_000,
      pricing_status: "priced",
    });

    const rollupAfterV2 = {
      ...(h.d1.sqlite
        .prepare(
          `SELECT steps_count, total_tokens, cost_micro_usd, provisional_count FROM usage_rollups_daily WHERE family_id = ?`,
        )
        .get(familyId) as {
        steps_count: number;
        total_tokens: number;
        cost_micro_usd: number;
        provisional_count: number;
      }),
    };
    assert.deepEqual(rollupAfterV2, {
      steps_count: 1, // NOT 2!
      total_tokens: 55_000, // NOT 95,000!
      cost_micro_usd: 165_000, // NOT 285,000!
      provisional_count: 0, // Decremented from 1 -> 0!
    });
  });

  it("5. enforces unmatched personal account zero-leakage, intra-family lease privacy, <20% elastic freeze, WS grant push, and self-erase", async () => {
    const h = await createTestHarness();
    const adminJwt = await h.signAccessJwt({ email: "admin@example.com" });
    const familyId = "00000000-0000-4000-8000-000000000000";
    const aliceBlind = "1".repeat(64);
    const bobBlind = "2".repeat(64);
    const personalUnmatchedBlind = "f".repeat(64);

    await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: aliceBlind,
          privacyMode: "e2ee_strict",
        }),
      }),
      h.env,
    );

    // Authorize Bob as 2nd family member
    await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/members", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          accountBlindId: bobBlind,
          role: "member",
          accessPolicy: "authorized",
        }),
      }),
      h.env,
    );

    // Enroll Alice's device & Bob's device
    async function enrollNewDevice(uuid: string) {
      const cResp = await worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/enroll-code", {
          method: "POST",
          headers: {
            Host: "agy.example.com",
            "Cf-Access-Jwt-Assertion": adminJwt,
            "X-Requested-With": "agy-fc-dashboard",
            "Content-Type": "application/json",
          },
          body: "{}",
        }),
        h.env,
      );
      const { enrollmentCode } = (await cResp.json()) as {
        enrollmentCode: string;
      };
      const dev = await h.generateDeviceIdentity(uuid);
      const eResp = await worker.fetch(
        new Request("https://agy-api.example.com/api/v1/agent/enroll", {
          method: "POST",
          headers: {
            Host: "agy-api.example.com",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            enrollmentCode,
            deviceId: dev.deviceId,
            publicKeySpkiB64: dev.publicKeySpkiB64,
          }),
        }),
        h.env,
      );
      assert.equal(eResp.status, 200);
      return dev;
    }

    const aliceDev = await enrollNewDevice(
      "33333333-2222-4333-8444-555555555551",
    );
    const bobDev = await enrollNewDevice(
      "33333333-2222-4333-8444-555555555552",
    );

    // Connect Alice's hibernated WebSocket (`GET /api/v1/sync/ws`)
    const wsResp = await aliceDev.signedAgentFetch({
      method: "GET",
      pathAndQuery: "/api/v1/sync/ws",
      extraHeaders: { Upgrade: "websocket" },
    });
    const aliceSocket = (
      wsResp as unknown as { webSocket: MockWebSocketEndpoint }
    ).webSocket;
    assert.ok(aliceSocket);
    aliceSocket.send("ping");
    assert.equal(
      aliceSocket.receivedFrames.includes("pong"),
      true,
      "setWebSocketAutoResponse('ping','pong') must reply 'pong'",
    );

    // Bob acquires a heavy_swarm lease & reports pool < 20% (150,000 PPM -> elasticFrozen: true!)
    const windowResetAtMs = h.getNowMs() + 7_200_000;
    const leaseId = "44444444-2222-4333-8444-555555555555";
    const bobPulse = await bobDev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bobBlind,
        knownPolicyRevision: 2,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            {
              bucketId: "3p-5h",
              remainingPpm: 150_000,
              resetAtMs: windowResetAtMs,
            },
          ],
        },
        leaseAction: {
          op: "acquire",
          leaseId,
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm",
          estBurnPpmPerMin: 9000,
        },
        eventsBatch: [],
      },
    });
    assert.equal(bobPulse.status, 200);

    // Alice's WebSocket immediately received LEASE_UPDATED without Bob's accountBlindId or startedAtMs!
    const leaseFrameRaw = aliceSocket.receivedFrames.find((f) =>
      f.includes("LEASE_UPDATED"),
    );
    assert.ok(leaseFrameRaw);
    const leaseFrame = JSON.parse(leaseFrameRaw) as {
      peerActiveLeases: Array<Record<string, unknown>>;
    };
    assert.equal(leaseFrame.peerActiveLeases.length, 1);
    assert.equal("accountBlindId" in leaseFrame.peerActiveLeases[0]!, false);
    assert.equal("startedAtMs" in leaseFrame.peerActiveLeases[0]!, false);
    assert.equal("deviceId" in leaseFrame.peerActiveLeases[0]!, false);

    // Request & approve temporary quota override grant (+150,000 PPM) -> pushes POLICY_UPDATED over WS!
    const grantId = "55555555-2222-4333-8444-555555555555";
    await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/grants", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          op: "request",
          grantId,
          accountBlindId: aliceBlind,
          bucketId: "3p-5h",
          windowResetAtMs,
          extraPpm: 150_000,
        }),
      }),
      h.env,
    );

    await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/grants", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          op: "decide",
          grantId,
          decision: "approved",
        }),
      }),
      h.env,
    );

    const policyFrameRaw = aliceSocket.receivedFrames.find((f) =>
      f.includes("POLICY_UPDATED"),
    );
    assert.ok(policyFrameRaw, "Approving grant must push POLICY_UPDATED over WS");

    // Alice pulses -> sees approvedExtraPpm: 150_000, elasticFrozen: true (<20%), and Bob's peer lease!
    const alicePulse = await aliceDev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: aliceBlind,
        knownPolicyRevision: 2,
        eventsBatch: [],
      },
    });
    const aliceBody = (await alicePulse.json()) as {
      accountMatched: true;
      myBucketBudgets: Array<{
        bucketId: string;
        approvedExtraPpm: number;
        elasticFrozen: boolean;
      }>;
      peerActiveLeases: Array<Record<string, unknown>>;
    };
    const b3p = aliceBody.myBucketBudgets.find((b) => b.bucketId === "3p-5h");
    assert.ok(b3p);
    assert.equal(b3p.approvedExtraPpm, 150_000);
    assert.equal(b3p.elasticFrozen, true);
    assert.equal(aliceBody.peerActiveLeases.length, 1);

    // Unmatched personal account -> MUST return ONLY `{ serverTimeMs, accountMatched: false }`!
    const personalPulse = await aliceDev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: personalUnmatchedBlind,
        knownPolicyRevision: 3,
        eventsBatch: [],
      },
    });
    assert.equal(personalPulse.status, 200);
    const personalBody = (await personalPulse.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(personalBody).sort(), [
      "accountMatched",
      "serverTimeMs",
    ]);
    assert.equal(personalBody.accountMatched, false);

    // One-click cryptographic erasure: `DELETE /api/v1/agent/self-erase`
    const eraseResp = await bobDev.signedAgentFetch({
      method: "DELETE",
      pathAndQuery: "/api/v1/agent/self-erase",
    });
    assert.equal(eraseResp.status, 200);

    // Bob's lease was purged from DO and Bob's Ed25519 key was hard-deleted from D1 `devices`!
    const bobPostErase = await bobDev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: bobBlind,
        knownPolicyRevision: 3,
        eventsBatch: [],
      },
    });
    assert.equal(bobPostErase.status, 401);
  });

  it("6. passes §6.2 Test 5 D1 Row-Read Budget (< 1,000 rows_read with 30,000 historical usage_events) and setup-cloudflare.ps1 -DryRun", async (t) => {
    const h = await createTestHarness();
    const adminJwt = await h.signAccessJwt({ email: "admin@example.com" });
    const familyId = "00000000-0000-4000-8000-000000000000";
    const memberIds = Array.from({ length: 6 }, (_, i) =>
      String(i + 1).repeat(64),
    );

    await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: memberIds[0]!,
          privacyMode: "e2ee_strict",
        }),
      }),
      h.env,
    );

    // Seed remaining 5 members (total 6 members)
    const nowMs = h.getNowMs();
    for (let m = 1; m < 6; m++) {
      h.d1.sqlite
        .prepare(
          `INSERT INTO family_accounts (account_blind_id, family_id, role, access_policy, access_login_hash, e2ee_profile_blob, updated_at_ms)
           VALUES (?, ?, 'member', 'authorized', NULL, NULL, ?)`,
        )
        .run(memberIds[m]!, familyId, nowMs);
    }

    // Bulk-seed 30,000 historical `usage_events` + 6 members x 30 days x 2 buckets (`360` rows) in `usage_rollups_daily`
    h.d1.sqlite.exec("BEGIN");
    const insertEventStmt = h.d1.sqlite.prepare(
      `INSERT INTO usage_events (
         family_id, device_id, event_id, account_blind_id, bucket_id,
         occurred_minute_ms, window_reset_at_ms, total_tokens, cost_micro_usd,
         pricing_status, e2ee_detail_blob, payload_hash
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'priced', NULL, ?)`,
    );
    const dummyDevice = "66666666-2222-4333-8444-555555555555";
    const dummyHash = "e".repeat(64);

    for (let i = 0; i < 30_000; i++) {
      const mId = memberIds[i % 6]!;
      const bucket = i % 2 === 0 ? "3p-5h" : "gemini-5h";
      const evId = i.toString(16).padStart(64, "0");
      const minuteMs = nowMs - (i % (30 * 1440)) * 60_000;
      insertEventStmt.run(
        familyId,
        dummyDevice,
        evId,
        mId,
        bucket,
        minuteMs,
        minuteMs + 18_000_000,
        12_000,
        42_000,
        dummyHash,
      );
    }

    const insertRollupStmt = h.d1.sqlite.prepare(
      `INSERT INTO usage_rollups_daily (
         family_id, day_key, account_blind_id, bucket_id,
         steps_count, total_tokens, cost_micro_usd, provisional_count,
         e2ee_model_breakdown, updated_at_ms
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)`,
    );
    for (let d = 0; d < 30; d++) {
      const dayKey = new Date(nowMs - d * 86_400_000)
        .toISOString()
        .slice(0, 10);
      for (const mId of memberIds) {
        for (const bucket of ["3p-5h", "gemini-5h"]) {
          insertRollupStmt.run(
            familyId,
            dayKey,
            mId,
            bucket,
            80,
            960_000,
            3_360_000,
            nowMs,
          );
        }
      }
    }
    h.d1.sqlite.exec("COMMIT");

    const seededEventsCount = (
      h.d1.sqlite
        .prepare(`SELECT COUNT(*) AS cnt FROM usage_events`)
        .get() as { cnt: number }
    ).cnt;
    assert.equal(seededEventsCount, 30_000);

    // Reset D1 row metrics and execute full dashboard load: /summary + /trends + /members
    h.d1.resetMetrics();

    const [sumResp, trendsResp, membersResp] = await Promise.all([
      worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/summary", {
          headers: {
            Host: "agy.example.com",
            "Cf-Access-Jwt-Assertion": adminJwt,
          },
        }),
        h.env,
      ),
      worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/trends", {
          headers: {
            Host: "agy.example.com",
            "Cf-Access-Jwt-Assertion": adminJwt,
          },
        }),
        h.env,
      ),
      worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/members", {
          headers: {
            Host: "agy.example.com",
            "Cf-Access-Jwt-Assertion": adminJwt,
          },
        }),
        h.env,
      ),
    ]);

    assert.equal(sumResp.status, 200);
    assert.equal(trendsResp.status, 200);
    assert.equal(membersResp.status, 200);

    const trendsJson = (await trendsResp.json()) as {
      dailySeries: unknown[];
      memberRankings: unknown[];
    };
    assert.equal(trendsJson.dailySeries.length, 30);
    assert.equal(trendsJson.memberRankings.length, 6);

    // ASSERT §6.2 TEST 5 BUDGET: Total D1 rows_read across all 3 endpoints MUST be < 1,000!
    assert.ok(
      h.d1.rowsRead < 1_000,
      `Expected total D1 rows_read < 1,000, but got ${h.d1.rowsRead}`,
    );

    // Also verify PowerShell wizard `scripts/setup-cloudflare.ps1 -DryRun` runs cleanly with exit code 0!
    const psResult = spawnSync(
      "pwsh",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        SETUP_PS1_PATH,
        "-DashboardHost",
        "agy.example.com",
        "-AgentApiHost",
        "agy-api.example.com",
        "-AccessTeamDomain",
        "example.cloudflareaccess.com",
        "-AccessAud",
        "1111111122222222333333334444444455555555666666667777777788888888",
        "-DryRun",
      ],
      { encoding: "utf8", shell: false, windowsHide: true },
    );
    if (
      psResult.error &&
      (psResult.error as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      t.skip("pwsh not installed in minimal container environment");
      return;
    }
    assert.equal(
      psResult.status,
      0,
      `setup-cloudflare.ps1 -DryRun failed: ${psResult.stderr || psResult.stdout}`,
    );
  });

  it("7. verifies 100% byte-for-byte E2EE & Ed25519 interoperability with @agy-family-control/core", async () => {
    const coreCrypto = await import(
      "../../core/src/crypto-e2ee.ts"
    );
    const h = await createTestHarness();
    const adminJwt = await h.signAccessJwt({ email: "admin@example.com" });

    // Generate Passkey & derive keys via packages/core
    const familyIdUpper = "00000000-0000-4000-8000-00000000ABCD";
    const passkey = coreCrypto.generateFamilyPasskey();
    const coreKeys = await coreCrypto.deriveFamilyKeys(passkey, familyIdUpper);
    const aliceBlind = await coreCrypto.computeAccountBlindId(
      coreKeys.kBlind,
      "alice@example.com",
    );

    // Encrypt member_profile via packages/core
    const coreProfileBlob = await coreCrypto.encryptE2eeBlob(
      coreKeys.kE2ee,
      { nickname: "Alice (Core -> Web Interop)" },
      {
        familyId: familyIdUpper,
        recordType: "member_profile",
        accountBlindId: aliceBlind,
      },
    );

    // Decrypt that exact blob inside cf-hub's browser `/app.js` WebCrypto engine!
    const appModuleUrl = `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`;
    const webCryptoMod = (await import(appModuleUrl)) as {
      deriveFamilyKeys: (
        p: string,
        f: string,
      ) => Promise<{ kBlind: CryptoKey; kE2ee: CryptoKey }>;
      computeAccountBlindId: (k: CryptoKey, e: string) => Promise<string>;
      AAD_BUILDERS: {
        memberProfile: (f: string, a: string) => Uint8Array;
      };
      decryptE2eeObject: (
        k: CryptoKey,
        aad: Uint8Array,
        blob: string,
      ) => Promise<{ nickname: string } | null>;
    };

    const browserKeys = await webCryptoMod.deriveFamilyKeys(
      passkey,
      familyIdUpper,
    );
    const browserBlind = await webCryptoMod.computeAccountBlindId(
      browserKeys.kBlind,
      "ALICE@example.com",
    );
    assert.equal(browserBlind, aliceBlind);

    const decryptedInBrowser = await webCryptoMod.decryptE2eeObject(
      browserKeys.kE2ee,
      webCryptoMod.AAD_BUILDERS.memberProfile(familyIdUpper, aliceBlind),
      coreProfileBlob,
    );
    assert.deepEqual(decryptedInBrowser, {
      nickname: "Alice (Core -> Web Interop)",
    });

    // Bootstrap family, enroll device with packages/core's standard-Base64 SPKI, and sign pulse via coreCrypto.signCanonicalRequest!
    await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          familyId: familyIdUpper,
          adminAccountBlindId: aliceBlind,
          privacyMode: "e2ee_strict",
          e2eeProfileBlob: coreProfileBlob,
        }),
      }),
      h.env,
    );

    const codeResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/enroll-code", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
      h.env,
    );
    const { enrollmentCode } = (await codeResp.json()) as {
      enrollmentCode: string;
    };

    const coreDevKeys = await coreCrypto.generateDeviceEd25519KeyPair();
    const mixedCaseDeviceId = "77777777-2222-4333-8444-55555555ABCD";

    const enrollResp = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/agent/enroll", {
        method: "POST",
        headers: {
          Host: "agy-api.example.com",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: mixedCaseDeviceId,
          publicKeySpkiB64: coreDevKeys.publicKeySpkiB64,
        }),
      }),
      h.env,
    );
    assert.equal(enrollResp.status, 200);

    const rawPulseJson = JSON.stringify({
      schemaVersion: 2,
      familyId: familyIdUpper.toLowerCase(),
      activeAccountBlindId: aliceBlind,
      knownPolicyRevision: 1,
      eventsBatch: [],
    });

    const signed = await coreCrypto.signCanonicalRequest({
      privateKey: coreDevKeys.privateKey,
      deviceId: mixedCaseDeviceId,
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      rawBody: rawPulseJson,
      timestampMs: h.getNowMs(),
    });

    const interopPulseResp = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/sync/pulse", {
        method: "POST",
        headers: {
          Host: "agy-api.example.com",
          "Content-Type": "application/json",
          ...signed.headers,
        },
        body: rawPulseJson,
      }),
      h.env,
    );
    assert.equal(interopPulseResp.status, 200);
    const interopJson = (await interopPulseResp.json()) as {
      accountMatched: boolean;
    };
    assert.equal(interopJson.accountMatched, true);
  });

  it("8. verifies POST /api/v1/agent/grant-request, nullable pulse/resetAtMs/renew schemas, and Sec-WebSocket-Protocol auth.<b64url> interop", async (t) => {
    const auditDir = mkdtempSync(resolve(tmpdir(), "agy-audit-test-"));
    t.after(() => rmSync(auditDir, { recursive: true, force: true }));
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");
    const coreSync = await import("../../core/src/sync-client.ts");
    const h = await createTestHarness();
    const adminJwt = await h.signAccessJwt({ email: "admin@example.com" });

    const familyId = "00000000-0000-4000-8000-000000001234";
    const passkey = coreCrypto.generateFamilyPasskey();
    const coreKeys = await coreCrypto.deriveFamilyKeys(passkey, familyId);
    const aliceBlind = await coreCrypto.computeAccountBlindId(
      coreKeys.kBlind,
      "alice@example.com",
    );

    // Bootstrap family
    const bootResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: aliceBlind,
          privacyMode: "e2ee_strict",
          e2eeProfileBlob: null,
        }),
      }),
      h.env,
    );
    assert.equal(bootResp.status, 201);

    // Issue code & enroll device via packages/core `enrollDeviceWithFamilyHub`!
    const codeResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/enroll-code", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
      h.env,
    );
    const { enrollmentCode } = (await codeResp.json()) as {
      enrollmentCode: string;
    };

    const devKp = await coreCrypto.generateDeviceEd25519KeyPair();
    const deviceId = "88888888-2222-4333-8444-555555551234";
    const workerFetchImpl: typeof globalThis.fetch = async (input, init) => {
      const req =
        input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(req.url);
      const headers = new Headers(req.headers);
      headers.set("Host", url.host);
      return await worker.fetch(new Request(req, { headers }), h.env);
    };

    const enrolled = await coreSync.enrollDeviceWithFamilyHub({
      hubApiBaseUrl: "https://agy-api.example.com",
      familyId,
      deviceId,
      enrollmentCode,
      publicKeySpkiB64: devKp.publicKeySpkiB64,
      deviceLabel: "Alice Core Client",
      kE2ee: coreKeys.kE2ee,
      auditFilePath: resolve(auditDir, "outbound.jsonl"),
      fetchImpl: workerFetchImpl,
    });
    assert.equal(enrolled.enrolled, true);

    // 1. Test untouched bucket `resetAtMs: null`, `model.claude_4-5h` BucketIdSchema, `e2eeDetailBlob: null`, and `leaseAction: { op: "renew" }`
    const leaseId = "99999999-2222-4333-8444-555555551234";
    const pulsePayload = {
      schemaVersion: 2 as const,
      familyId,
      activeAccountBlindId: aliceBlind,
      knownPolicyRevision: 1,
      quotaSample: {
        sampledAtMinuteMs: h.getNowMs(),
        buckets: [
          {
            bucketId: "model.claude_4-5h",
            remainingPpm: 1_000_000,
            resetAtMs: null,
          },
        ],
      },
      leaseAction: {
        op: "renew" as const,
        leaseId,
        bucketId: "model.claude_4-5h",
        workloadKind: "heavy_swarm" as const,
        estBurnPpmPerMin: 12_000,
        e2eeHintBlob: null,
      },
      eventsBatch: [
        {
          eventId: "d".repeat(64),
          accountBlindId: aliceBlind,
          bucketId: "model.claude_4-5h",
          occurredMinuteMs: h.getNowMs(),
          windowResetAtMs: 0,
          totalTokens: 15_000,
          costMicroUsd: 50_000,
          pricingStatus: "priced" as const,
          e2eeDetailBlob: null,
          payloadHash: "e".repeat(64),
        },
      ],
    };
    const rawPulse = JSON.stringify(pulsePayload);
    const signedPulse = await coreCrypto.signCanonicalRequest({
      privateKey: devKp.privateKey,
      deviceId,
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      rawBody: rawPulse,
      timestampMs: h.getNowMs(),
    });
    const pulseResp = await workerFetchImpl(
      "https://agy-api.example.com/api/v1/sync/pulse",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signedPulse.headers,
        },
        body: rawPulse,
      },
    );
    assert.equal(pulseResp.status, 200);
    const pulseJson = (await pulseResp.json()) as {
      accountMatched: true;
      ack: { inserted: number };
    };
    assert.equal(pulseJson.accountMatched, true);
    assert.equal(pulseJson.ack.inserted, 1);

    // Also verify `quotaSample: null` succeeds cleanly
    const nullSampleRaw = JSON.stringify({
      schemaVersion: 2,
      familyId,
      activeAccountBlindId: aliceBlind,
      knownPolicyRevision: 1,
      quotaSample: null,
      leaseAction: { op: "none" },
      eventsBatch: [],
    });
    const signedNullSample = await coreCrypto.signCanonicalRequest({
      privateKey: devKp.privateKey,
      deviceId,
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      rawBody: nullSampleRaw,
      timestampMs: h.getNowMs(),
    });
    const nullSampleResp = await workerFetchImpl(
      "https://agy-api.example.com/api/v1/sync/pulse",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signedNullSample.headers,
        },
        body: nullSampleRaw,
      },
    );
    assert.equal(nullSampleResp.status, 200);

    // 2. Test `POST /api/v1/agent/grant-request` directly via `packages/core`'s `sendQuotaOverrideRequest`!
    const grantId = "aaaaaaaa-2222-4333-8444-555555551234";
    const windowResetAtMs = h.getNowMs() + 14_400_000;
    const grantRes = await coreSync.sendQuotaOverrideRequest({
      ctx: {
        hubApiBaseUrl: "https://agy-api.example.com",
        familyId,
        deviceId,
        ed25519PrivateKey: devKp.privateKey,
        kE2ee: coreKeys.kE2ee,
        auditFilePath: resolve(auditDir, "outbound.jsonl"),
      fetchImpl: workerFetchImpl,
      },
      grantId,
      accountBlindId: aliceBlind,
      bucketId: "model.claude_4-5h",
      windowResetAtMs,
      requestedExtraPpm: 200_000,
      reason: "Urgent hotfix verification run",
      nowMs: h.getNowMs(),
    });
    assert.deepEqual(grantRes, { requested: true, grantId });

    // Verify D1 `quota_override_grants` stored the pending row & E2EE reason blob decrypts cleanly!
    const storedGrant = {
      ...(h.d1.sqlite
        .prepare(
          `SELECT grant_id, extra_ppm, status, e2ee_reason_blob FROM quota_override_grants WHERE grant_id = ?`,
        )
        .get(grantId) as {
        grant_id: string;
        extra_ppm: number;
        status: string;
        e2ee_reason_blob: string;
      }),
    };
    assert.equal(storedGrant.extra_ppm, 200_000);
    // v0.4.0 B-23: 1-eligible-voter family immediately auto-approves the grant!
    assert.equal(storedGrant.status, "approved");
    const decReason = await coreCrypto.decryptE2eeBlob<{ reason: string }>(
      coreKeys.kE2ee,
      storedGrant.e2ee_reason_blob,
      {
        familyId,
        recordType: "grant_note",
        grantId,
        accountBlindId: aliceBlind,
        windowResetAtMs,
      },
    );
    assert.deepEqual(decReason, { reason: "Urgent hotfix verification run" });

    // Verify Nonce replay & unauthorized accountBlindId on `/api/v1/agent/grant-request`
    const unauthGrantBody = JSON.stringify({
      grantId: "bbbbbbbb-2222-4333-8444-555555551234",
      familyId,
      accountBlindId: "9".repeat(64),
      bucketId: "model.claude_4-5h",
      windowResetAtMs,
      requestedExtraPpm: 100_000,
      e2eeReasonBlob: null,
    });
    const signedUnauthGrant = await coreCrypto.signCanonicalRequest({
      privateKey: devKp.privateKey,
      deviceId,
      method: "POST",
      pathAndQuery: "/api/v1/agent/grant-request",
      rawBody: unauthGrantBody,
      timestampMs: h.getNowMs(),
    });
    const unauthResp = await workerFetchImpl(
      "https://agy-api.example.com/api/v1/agent/grant-request",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signedUnauthGrant.headers,
        },
        body: unauthGrantBody,
      },
    );
    assert.equal(unauthResp.status, 403);

    const replayUnauthResp = await workerFetchImpl(
      "https://agy-api.example.com/api/v1/agent/grant-request",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signedUnauthGrant.headers,
        },
        body: unauthGrantBody,
      },
    );
    assert.equal(replayUnauthResp.status, 409);

    // 3. Test `GET /api/v1/sync/ws` authenticating solely via `Sec-WebSocket-Protocol: agy-fc-ws-v1, auth.<b64url>`
    const wsSigned = await coreCrypto.signCanonicalRequest({
      privateKey: devKp.privateKey,
      deviceId,
      method: "GET",
      pathAndQuery: "/api/v1/sync/ws",
      rawBody: null,
      timestampMs: h.getNowMs(),
    });
    const authTokenB64 = Buffer.from(
      JSON.stringify({
        d: wsSigned.headers["X-Agy-Device-Id"],
        t: wsSigned.headers["X-Agy-Timestamp"],
        n: wsSigned.headers["X-Agy-Nonce"],
        s: wsSigned.headers["X-Agy-Signature"],
      }),
      "utf8",
    ).toString("base64url");

    // A legacy device may open an unscoped connection but cannot acquire a seat tag.
    const spoof = JSON.parse(Buffer.from(authTokenB64, "base64url").toString());
    const denied = await worker.fetch(new Request("https://agy-api.example.com/api/v1/sync/ws", {
      headers: { Host: "agy-api.example.com", Upgrade: "websocket", "Sec-WebSocket-Protocol": "agy-fc-ws-v1, auth." + Buffer.from(JSON.stringify({ ...spoof, a: aliceBlind })).toString("base64url") },
    }), h.env);
    assert.equal(denied.status, 403);
    const wsSubprotoHeader = `agy-fc-ws-v1, auth.${authTokenB64}`;
    const wsUpgradeResp = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/sync/ws", {
        method: "GET",
        headers: {
          Host: "agy-api.example.com",
          Upgrade: "websocket",
          "Sec-WebSocket-Protocol": wsSubprotoHeader,
        },
      }),
      h.env,
    );
    assert.equal(
      wsUpgradeResp.headers.get("Sec-WebSocket-Protocol"),
      "agy-fc-ws-v1",
    );
    const wsClientEp = (
      wsUpgradeResp as unknown as { webSocket: MockWebSocketEndpoint }
    ).webSocket;
    assert.ok(wsClientEp);
    assert.equal(
      wsClientEp.receivedFrames.some((f) => f.includes("CONNECTED")),
      true,
    );

    // Replaying the same `Sec-WebSocket-Protocol` auth token MUST fail with 409 replay_detected!
    const wsReplayResp = await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/sync/ws", {
        method: "GET",
        headers: {
          Host: "agy-api.example.com",
          Upgrade: "websocket",
          "Sec-WebSocket-Protocol": wsSubprotoHeader,
        },
      }),
      h.env,
    );
    assert.equal(wsReplayResp.status, 409);
  });

  it("9. verifies Dual-Mode Zero-Trust Admin Token auth & public static SPA shell with strict CSP when Cloudflare Access is unconfigured", async () => {
    const h = await createTestHarness();
    const adminTokenEnv: Env = {
      ...h.env,
      CF_ACCESS_TEAM_DOMAIN: "example.cloudflareaccess.com",
      CF_ACCESS_AUD:
        "0000000000000000000000000000000000000000000000000000000000000000",
      DASHBOARD_ADMIN_TOKEN: "test-self-hosted-admin-token-high-entropy-32b",
    };

    const expectedCsp =
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

    // 1. Static SPA shell routes MUST serve 200 OK with strict CSP without token
    for (const staticPath of ["/", "/index.html", "/app.css", "/app.js", "/favicon.ico"]) {
      const resp = await worker.fetch(
        new Request(`https://agy.example.com${staticPath}`, {
          headers: { Host: "agy.example.com" },
        }),
        adminTokenEnv,
      );
      assert.equal(resp.status, 200, `Expected 200 for ${staticPath}`);
      assert.equal(resp.headers.get("Content-Security-Policy"), expectedCsp);
    }

    // 2. `/api/v1/dashboard/summary` without token -> 401 admin_token_required
    const unauthSummary = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: { Host: "agy.example.com" },
      }),
      adminTokenEnv,
    );
    assert.equal(unauthSummary.status, 401);
    assert.deepEqual(await unauthSummary.json(), {
      error: "admin_token_required",
      serverTimeMs: h.getNowMs(),
    });

    // 3. Wrong X-Agy-Admin-Token -> 401 invalid_admin_token
    const badTokSummary = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: {
          Host: "agy.example.com",
          "X-Agy-Admin-Token": "wrong-admin-token-value-1234567890",
        },
      }),
      adminTokenEnv,
    );
    assert.equal(badTokSummary.status, 401);
    assert.deepEqual(await badTokSummary.json(), {
      error: "invalid_admin_token",
      serverTimeMs: h.getNowMs(),
    });

    // 4. Valid X-Agy-Admin-Token -> 200 needsBootstrap: true -> bootstrap -> 200 full summary + enroll-code!
    const validTokSummary = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: {
          Host: "agy.example.com",
          "X-Agy-Admin-Token": adminTokenEnv.DASHBOARD_ADMIN_TOKEN!,
        },
      }),
      adminTokenEnv,
    );
    assert.equal(validTokSummary.status, 200);
    assert.deepEqual(await validTokSummary.json(), {
      needsBootstrap: true,
      serverTimeMs: h.getNowMs(),
    });

    const familyId = "00000000-0000-4000-8000-000000009999";
    const adminBlind = "7".repeat(64);
    const bootResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "X-Agy-Admin-Token": adminTokenEnv.DASHBOARD_ADMIN_TOKEN!,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: adminBlind,
          privacyMode: "e2ee_strict",
        }),
      }),
      adminTokenEnv,
    );
    assert.equal(bootResp.status, 201);

    // Ensure raw DASHBOARD_ADMIN_TOKEN was NEVER written to D1!
    const rawAccountsDump = JSON.stringify(
      h.d1.sqlite.prepare(`SELECT * FROM family_accounts`).all(),
    );
    assert.equal(
      rawAccountsDump.includes(adminTokenEnv.DASHBOARD_ADMIN_TOKEN!),
      false,
    );

    const postBootSummary = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/summary", {
        headers: {
          Host: "agy.example.com",
          "X-Agy-Admin-Token": adminTokenEnv.DASHBOARD_ADMIN_TOKEN!,
        },
      }),
      adminTokenEnv,
    );
    assert.equal(postBootSummary.status, 200);
    const sumData = (await postBootSummary.json()) as {
      needsBootstrap: boolean;
      viewer: { role: string; accountBlindId: string };
    };
    assert.equal(sumData.needsBootstrap, false);
    assert.deepEqual(sumData.viewer, {
      role: "admin",
      accountBlindId: adminBlind,
    });
  });

  it("10. verifies Simplified Chinese (zh-CN) zero-flash default, btn-toggle-lang, and 100% zh-CN/en i18n dictionary & DOM attribute parity", async () => {
    const diskHtml = readFileSync(WEB_INDEX_HTML_PATH, "utf8");
    assert.equal(diskHtml, DASHBOARD_HTML);
    assert.match(DASHBOARD_HTML, /<html\s+lang="zh-CN"/);
    assert.ok(
      DASHBOARD_HTML.includes(
        "<title>家庭配额与护栏中心 · 零知识管理控制台</title>",
      ),
    );
    assert.ok(DASHBOARD_HTML.includes('id="btn-toggle-lang"'));
    assert.equal(/<style\b/i.test(DASHBOARD_HTML), false);
    assert.equal(/\sstyle\s*=/i.test(DASHBOARD_HTML), false);
    assert.equal(/\son[a-z]+\s*=/i.test(DASHBOARD_HTML), false);

    const appModuleUrl = `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`;
    const spaMod = (await import(appModuleUrl)) as {
      I18N: {
        "zh-CN": Record<string, string>;
        en: Record<string, string>;
      };
      resolveInitialLocale: () => string;
      t: (key: string, lang?: string) => string;
    };

    assert.equal(spaMod.resolveInitialLocale(), "zh-CN");

    const zhKeys = Object.keys(spaMod.I18N["zh-CN"]).sort();
    const enKeys = Object.keys(spaMod.I18N.en).sort();
    assert.ok(zhKeys.length >= 100, `Expected >=100 i18n keys, got ${zhKeys.length}`);
    assert.deepEqual(
      zhKeys,
      enKeys,
      "zh-CN and en dictionaries must have 100% identical key sets",
    );

    for (const k of zhKeys) {
      assert.equal(
        typeof spaMod.I18N["zh-CN"][k],
        "string",
        `Missing zh-CN string for ${k}`,
      );
      assert.equal(
        typeof spaMod.I18N.en[k],
        "string",
        `Missing en string for ${k}`,
      );
      if (k !== "relInMinutesPrefix") {
        assert.ok(
          spaMod.I18N["zh-CN"][k]!.length > 0,
          `Empty zh-CN string for ${k}`,
        );
        assert.ok(
          spaMod.I18N.en[k]!.length > 0,
          `Empty en string for ${k}`,
        );
      }
    }

    // Verify EVERY data-i18n* attribute in DASHBOARD_HTML exists in both zh-CN and en dictionaries!
    const attrRegex =
      /\bdata-i18n(?:-(?:placeholder|aria-label|title))?="([^"]+)"/g;
    let match: RegExpExecArray | null;
    let boundAttrCount = 0;
    while ((match = attrRegex.exec(DASHBOARD_HTML)) !== null) {
      const i18nKey = match[1]!;
      boundAttrCount += 1;
      assert.ok(
        i18nKey in spaMod.I18N["zh-CN"],
        `DOM data-i18n key "${i18nKey}" missing from I18N["zh-CN"]`,
      );
      assert.ok(
        i18nKey in spaMod.I18N.en,
        `DOM data-i18n key "${i18nKey}" missing from I18N["en"]`,
      );
    }
    assert.ok(
      boundAttrCount >= 55,
      `Expected >=55 data-i18n bindings in HTML, got ${boundAttrCount}`,
    );

    assert.equal(
      spaMod.t("docTitle", "zh-CN"),
      "家庭配额与护栏中心 · 零知识管理控制台",
    );
    assert.equal(
      spaMod.t("docTitle", "en"),
      "Family Quota & Guardrail Hub · Zero-Knowledge Console",
    );
  });

  it("11. verifies v2.0 Dual-Key zero-knowledge role segregation, ECDH Owner Sealed-Box, 6-seat cap, anti-carpool ghost-drop, majority voting, and 6-member E2EE chat", async () => {
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");
    const h = await createTestHarness({ includeV2Migration: true });

    // 1. Verify ZERO forbidden PII columns across ALL v1 + v2 tables
    const allTables = h.d1.sqlite
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
      )
      .all() as Array<{ name: string }>;
    for (const { name } of allTables) {
      const cols = h.d1.sqlite
        .prepare(`PRAGMA table_info("${name}")`)
        .all() as Array<{ name: string }>;
      for (const col of cols) {
        assert.equal(
          /email|ip_addr|client_ip|remote_ip|hostname|prompt|code_text/i.test(col.name),
          false,
          `Forbidden PII column ${col.name} found in ${name}`,
        );
      }
    }

    const adminJwt = await h.signAccessJwt({ email: "owner@example.com" });
    const familyId = "00000000-0000-4000-8000-000000002026";
    const familyKey = coreCrypto.generateFamilyPasskey();
    const ownerKey = coreCrypto.generateOwnerMasterKey();
    const [famKeys, ownKeys, ownerEcdh] = await Promise.all([
      coreCrypto.deriveFamilyKeys(familyKey, familyId),
      coreCrypto.deriveOwnerKeys(ownerKey, familyId),
      coreCrypto.generateOwnerAsymmetricKeyPair(),
    ]);

    const seatEmails = [
      "owner@example.com",
      "member2@example.com",
      "member3@example.com",
      "member4@example.com",
      "member5@example.com",
      "restricted6@example.com",
    ];
    const seatBlinds = await Promise.all(
      seatEmails.map((em) => coreCrypto.computeAccountBlindId(famKeys.kBlind, em)),
    );
    const [ownerBlind, m2Blind, m3Blind, m4Blind, m5Blind, rest6Blind] = seatBlinds as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];

    // Bootstrap family with Owner
    const bootResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/bootstrap", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          familyId,
          adminAccountBlindId: ownerBlind,
          privacyMode: "e2ee_strict",
        }),
      }),
      h.env,
    );
    assert.equal(bootResp.status, 201);

    // Setup Dual Keys (Family Key + Owner Master Key + ECDH P-256 public/wrapped-private key)
    const [wrappedPriv, wrappedFam] = await Promise.all([
      coreCrypto.wrapSecretWithOwnerKey(
        ownKeys.kOwnerWrap,
        { pkcs8B64: Buffer.from(ownerEcdh.privateKeyPkcs8Bytes).toString("base64url") },
        "owner_ecdh_priv",
        familyId,
      ),
      coreCrypto.wrapSecretWithOwnerKey(
        ownKeys.kOwnerWrap,
        { familyKey },
        "owner_family_key",
        familyId,
      ),
    ]);

    const v2KeysResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/v2-keys", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "Cf-Access-Jwt-Assertion": adminJwt,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          memberAuthProofHex: famKeys.memberAuthProofHex,
          ownerAuthProofHex: ownKeys.ownerAuthProofHex,
          adminPublicKeySpkiB64: ownerEcdh.publicKeySpkiB64,
          wrappedAdminPrivateKeyBlob: wrappedPriv,
          wrappedFamilyKeyForOwnerBlob: wrappedFam,
          keyVersion: 1,
        }),
      }),
      h.env,
    );
    assert.equal(v2KeysResp.status, 200);

    // Add seats 2..5 (authorized) & seat 6 (restricted) -> total 6 seats
    for (let i = 1; i < 6; i++) {
      const mResp = await worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/members", {
          method: "POST",
          headers: {
            Host: "agy.example.com",
            "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex,
            "X-Requested-With": "agy-fc-dashboard",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            accountBlindId: seatBlinds[i]!,
            role: "member",
            accessPolicy: i < 5 ? "authorized" : "restricted",
          }),
        }),
        h.env,
      );
      assert.equal(mResp.status, 200);
    }

    // Attempt to add a 7th seat -> MUST be rejected with 400 family_seat_limit_exceeded!
    const seat7Blind = await coreCrypto.computeAccountBlindId(
      famKeys.kBlind,
      "seventh@example.com",
    );
    const seat7Resp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/members", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          accountBlindId: seat7Blind,
          role: "member",
          accessPolicy: "authorized",
        }),
      }),
      h.env,
    );
    assert.equal(seat7Resp.status, 400);

    // 2. Enroll Device & upload Owner-Sealed model summary + trigger Ghost Drop Reconciliation!
    const codeResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/enroll-code", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
      h.env,
    );
    const { enrollmentCode } = (await codeResp.json()) as { enrollmentCode: string };
    const dev = await h.generateDeviceIdentity("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeee0001");
    await worker.fetch(
      new Request("https://agy-api.example.com/api/v1/agent/enroll", {
        method: "POST",
        headers: { Host: "agy-api.example.com", "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentCode,
          deviceId: dev.deviceId,
          publicKeySpkiB64: dev.publicKeySpkiB64,
        }),
      }),
      h.env,
    );

    const resetMs = h.getNowMs() + 14_400_000;
    const sealedModelBlob = await coreCrypto.sealForOwnerPublicKey(
      ownerEcdh.publicKeySpkiB64,
      { models: { "claude-opus-4-6": { costMicroUsd: 420_000, steps: 9 } } },
      {
        familyId,
        recordType: "owner_model_summary",
        accountBlindId: m2Blind,
        bucketId: "3p-5h",
        scopeKey: String(resetMs),
      },
    );

    // Pulse 1: official rem 90%
    const p1 = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: m2Blind,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 900_000, resetAtMs: resetMs }],
        },
        eventsBatch: [],
        ownerSealedModelBlobs: [
          { scopeType: "window", scopeKey: String(resetMs), bucketId: "3p-5h", sealedModelBlob },
        ],
      },
    });
    assert.equal(p1.status, 200);
    const p1Json = (await p1.json()) as {
      adminPublicKeySpkiB64: string;
      reconciliation: Array<{ status: string }>;
    };
    assert.equal(p1Json.adminPublicKeySpkiB64, ownerEcdh.publicKeySpkiB64);

    // Pulse 2: official rem drops from 90% -> 72% (18% drop) with ZERO local steps:
    // v0.4.0 B-13 holds the 1st drop observation in 10m/2-pulse backfill grace!
    h.advanceTimeMs(60_000);
    const p2 = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: m2Blind,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 720_000, resetAtMs: resetMs }],
        },
        eventsBatch: [],
      },
    });
    assert.equal(p2.status, 200);

    // Pulse 3 (2nd pulse since drop, still ZERO local steps) -> grace elapsed -> MUST trigger alert_ghost_drop!
    h.advanceTimeMs(60_000);
    const p3 = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/sync/pulse",
      bodyObj: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: m2Blind,
        knownPolicyRevision: 1,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [{ bucketId: "3p-5h", remainingPpm: 720_000, resetAtMs: resetMs }],
        },
        eventsBatch: [],
      },
    });
    const p3Json = (await p3.json()) as {
      reconciliation: Array<{ status: string; ghostDropPct: number }>;
    };
    assert.equal(p3Json.reconciliation[0]?.status, "alert_ghost_drop");
    assert.ok((p3Json.reconciliation[0]?.ghostDropPct ?? 0) >= 18);

    // 3. Verify STRICT Member vs Owner isolation on Web API!
    // Member holding Family Key can view /summary & /members (no timestamps/models),
    // but gets 403 owner_key_required on /trends, /events, /owner/models!
    const [memSum, memMembers, memTrends, memEvents, memModels] = await Promise.all([
      worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/summary", {
          headers: { Host: "agy.example.com", "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
        }),
        h.env,
      ),
      worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/members", {
          headers: { Host: "agy.example.com", "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
        }),
        h.env,
      ),
      worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/trends", {
          headers: { Host: "agy.example.com", "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
        }),
        h.env,
      ),
      worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/events", {
          headers: { Host: "agy.example.com", "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
        }),
        h.env,
      ),
      worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/owner/models", {
          headers: { Host: "agy.example.com", "X-Agy-Family-Proof": famKeys.memberAuthProofHex },
        }),
        h.env,
      ),
    ]);
    assert.equal(memSum.status, 200);
    assert.equal(memMembers.status, 200);
    assert.equal(memTrends.status, 403);
    assert.equal(memEvents.status, 403);
    assert.equal(memModels.status, 403);

    const memMembersJson = (await memMembers.json()) as {
      members: Array<{ accountBlindId: string; pluginInstalled: boolean }>;
    };
    const m2Row = memMembersJson.members.find((m) => m.accountBlindId === m2Blind);
    const m3Row = memMembersJson.members.find((m) => m.accountBlindId === m3Blind);
    assert.equal(m2Row?.pluginInstalled, true);
    assert.equal(m3Row?.pluginInstalled, false);

    // Owner holding Owner Master Key CAN fetch /owner/models & unseal ECDH P-256 blob!
    const ownModelsResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/owner/models", {
        headers: { Host: "agy.example.com", "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex },
      }),
      h.env,
    );
    assert.equal(ownModelsResp.status, 200);
    const ownModelsJson = (await ownModelsResp.json()) as {
      items: Array<{ sealedModelBlob: string; accountBlindId: string; bucketId: string; scopeKey: string }>;
    };
    assert.equal(ownModelsJson.items.length, 1);
    const unsealed = await coreCrypto.unsealWithOwnerPrivateKey<{
      models: Record<string, { costMicroUsd: number; steps: number }>;
    }>(ownerEcdh.privateKey, ownModelsJson.items[0]!.sealedModelBlob, {
      familyId,
      recordType: "owner_model_summary",
      accountBlindId: m2Blind,
      bucketId: "3p-5h",
      scopeKey: String(resetMs),
    });
    assert.equal(unsealed?.models["claude-opus-4-6"]?.steps, 9);

    // 4. Verify Democratic Majority Voting (5 authorized seats -> requires floor(5/2)+1 = 3 approvals!)
    const grantId = "99999999-aaaa-4bbb-8ccc-dddddddd0001";
    const reqGrant = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/grant-request",
      bodyObj: {
        grantId,
        familyId,
        accountBlindId: m2Blind,
        bucketId: "3p-5h",
        windowResetAtMs: resetMs,
        requestedExtraPpm: 150_000,
        e2eeReasonBlob: null,
      },
    });
    assert.equal(reqGrant.status, 201);
    const reqGrantJson = (await reqGrant.json()) as {
      status: string;
      approveCount: number;
      requiredApprovals: number;
      eligibleVoterCount: number;
    };
    assert.equal(reqGrantJson.status, "pending");
    assert.equal(reqGrantJson.eligibleVoterCount, 5);
    assert.equal(reqGrantJson.requiredApprovals, 3);
    assert.equal(reqGrantJson.approveCount, 1); // Requester auto-voted approve

    // Enroll distinct member devices for B-01 Principal Binding (0003..0006 active!)
    async function enrollMemberDevice(deviceId: string, boundAccountBlindId: string) {
      const cResp = await worker.fetch(
        new Request("https://agy.example.com/api/v1/dashboard/enroll-code", {
          method: "POST",
          headers: {
            Host: "agy.example.com",
            "X-Agy-Owner-Proof": ownKeys.ownerAuthProofHex,
            "X-Requested-With": "agy-fc-dashboard",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ boundAccountBlindId }),
        }),
        h.env,
      );
      assert.equal(cResp.status, 200);
      const { enrollmentCode: eCode } = (await cResp.json()) as { enrollmentCode: string };
      const d = await h.generateDeviceIdentity(deviceId);
      const eResp = await worker.fetch(
        new Request("https://agy-api.example.com/api/v1/agent/enroll", {
          method: "POST",
          headers: { Host: "agy-api.example.com", "Content-Type": "application/json" },
          body: JSON.stringify({
            enrollmentCode: eCode,
            deviceId: d.deviceId,
            publicKeySpkiB64: d.publicKeySpkiB64,
          }),
        }),
        h.env,
      );
      assert.equal(eResp.status, 200);
      return d;
    }
    const devM3 = await enrollMemberDevice("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeee0003", m3Blind);
    const devM4 = await enrollMemberDevice("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeee0004", m4Blind);
    const devRest6 = await enrollMemberDevice("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeee0006", rest6Blind);

    // Restricted seat #6 MUST be forbidden (403) from viewing or voting!
    const restVote = await devRest6.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/grant-vote",
      bodyObj: { familyId, grantId, voterAccountBlindId: rest6Blind, vote: "approve" },
    });
    assert.equal(restVote.status, 403);

    // Duplicate vote by requester m2 MUST NOT inflate approveCount beyond 1!
    const dupVote = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/grant-vote",
      bodyObj: { familyId, grantId, voterAccountBlindId: m2Blind, vote: "approve" },
    });
    assert.equal(dupVote.status, 200);
    assert.equal(((await dupVote.json()) as { approveCount: number }).approveCount, 1);

    // Member 3 approves -> 2/3 (still pending!)
    const voteM3 = await devM3.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/grant-vote",
      bodyObj: { familyId, grantId, voterAccountBlindId: m3Blind, vote: "approve" },
    });
    assert.equal(voteM3.status, 200);
    assert.equal(((await voteM3.json()) as { status: string }).status, "pending");

    // Member 4 approves -> 3/3 (STRICT MAJORITY REACHED -> IMMEDIATELY APPROVED!)
    const voteM4 = await devM4.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/grant-vote",
      bodyObj: { familyId, grantId, voterAccountBlindId: m4Blind, vote: "approve" },
    });
    assert.equal(voteM4.status, 200);
    const voteM4Json = (await voteM4.json()) as { status: string; approveCount: number };
    assert.equal(voteM4Json.status, "approved");
    assert.equal(voteM4Json.approveCount, 3);

    // 5. Verify Standalone <=6-Member E2EE Group Chat + Plugin->Web Handoff
    const roomId = "77777777-aaaa-4bbb-8ccc-dddddddd0001";
    const roomNameBlob = await coreCrypto.encryptE2eeBlob(
      famKeys.kE2ee,
      { name: "Family 6-Seat Chat" },
      { familyId, recordType: "chat_room_name", roomId, keyVersion: 1 },
    );
    const createRoomResp = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/chat/rooms",
      bodyObj: {
        familyId,
        roomId,
        creatorAccountBlindId: m2Blind,
        e2eeRoomNameBlob: roomNameBlob,
        memberAccountBlindIds: seatBlinds,
        roomKeyWraps: seatBlinds.map(accountBlindId => ({ accountBlindId, wrappedKeyBlob: "s1." + "A".repeat(64) })),
      },
    });
    assert.equal(createRoomResp.status, 201);

    // Send E2EE message from plugin, read from Web Dashboard via handoff session!
    const handoffResp = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/web-handoff",
      bodyObj: { familyId, accountBlindId: m2Blind },
    });
    assert.equal(handoffResp.status, 200);
    const { handoffToken } = (await handoffResp.json()) as { handoffToken: string };

    const redeemResp = await worker.fetch(
      new Request("https://agy.example.com/api/v1/dashboard/handoff/redeem", {
        method: "POST",
        headers: {
          Host: "agy.example.com",
          "X-Agy-Family-Proof": famKeys.memberAuthProofHex,
          "X-Requested-With": "agy-fc-dashboard",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ handoffToken }),
      }),
      h.env,
    );
    assert.equal(redeemResp.status, 200);
    const { sessionToken } = (await redeemResp.json()) as { sessionToken: string };

    const msgId = "88888888-aaaa-4bbb-8ccc-dddddddd0001";
    const sentAtMs = h.getNowMs();
    const roomKey = await coreCrypto.deriveChatRoomKey(famKeys.kChatBase, roomId, 1);
    const msgBlob = await coreCrypto.encryptE2eeBlob(
      roomKey,
      { text: "Hello from plugin to web!" },
      { familyId, recordType: "chat_msg", roomId, msgId, sentAtMs },
    );
    const sendMsgResp = await dev.signedAgentFetch({
      method: "POST",
      pathAndQuery: "/api/v1/agent/chat/messages",
      bodyObj: {
        familyId,
        roomId,
        msgId,
        senderAccountBlindId: m2Blind,
        msgKind: "text",
        e2eeBodyBlob: msgBlob,
        keyVersion: 1,
        sentAtMs,
      },
    });
    assert.equal(sendMsgResp.status, 201);

    const webMsgsResp = await worker.fetch(
      new Request(
        `https://agy.example.com/api/v1/dashboard/chat/messages?roomId=${roomId}`,
        {
          headers: {
            Host: "agy.example.com",
            "X-Agy-Family-Proof": famKeys.memberAuthProofHex,
            "X-Agy-Member-Session": sessionToken,
          },
        },
      ),
      h.env,
    );
    assert.equal(webMsgsResp.status, 200);
    const webMsgsJson = (await webMsgsResp.json()) as {
      messages: Array<{ msgId: string; e2eeBodyBlob: string }>;
    };
    assert.equal(webMsgsJson.messages.length, 1);
    assert.equal(webMsgsJson.messages[0]?.msgId, msgId);
  });

  it("12. verifies Direction 1 Slate Instrument SPA invariants: zero visible raw bucket IDs, strict CSP safety, embedded emblem, bilingual formatters, and titanium logo.svg", async () => {
    const rawBucketRe = /\b(?:3p-5h|3p-weekly|gemini-5h|gemini-weekly)\b/i;
    const uiEmojiRe = /[\u{1F7E2}\u{1F7E1}\u{1F534}\u{2705}\u{274C}\u{1F4CA}\u{26A0}]/u;

    // 1. CSP-safe <style>-free inline CNC titanium SVG emblem (zero base64 JPEG bloat), zero external URLs, zero inline scripts/styles/handlers
    assert.ok(DASHBOARD_HTML.includes('class="rail-emblem brand-logo-svg"'));
    assert.ok(DASHBOARD_HTML.includes('class="auth-emblem brand-logo-svg"'));
    assert.ok(DASHBOARD_HTML.includes('viewBox="0 0 128 128"'));
    assert.equal(DASHBOARD_HTML.includes('src="data:image/jpeg;base64,'), false);
    assert.equal(/<(?:link|script|img)\b[^>]*\b(?:href|src)\s*=\s*["']https?:/i.test(DASHBOARD_HTML), false);
    assert.equal(/<script\b(?![^>]*\bsrc="\/app\.js")/i.test(DASHBOARD_HTML), false);
    assert.equal(/<style\b|\sstyle\s*=|\son[a-z]+\s*=/i.test(DASHBOARD_HTML), false);
    assert.equal(/\.innerHTML\b|setAttribute\(\s*["']style["']|\.style\./i.test(DASHBOARD_JS), false);
    assert.equal(/url\(\s*["']?https?:/i.test(DASHBOARD_CSS), false);

    // 2. Strip HTML tags (retaining visible text nodes only) -> zero raw canonical bucket IDs & zero UI emoji chrome
    const visibleHtmlText = DASHBOARD_HTML
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ");
    assert.equal(
      rawBucketRe.test(visibleHtmlText),
      false,
      "Visible DASHBOARD_HTML text must not expose raw canonical bucket IDs",
    );
    assert.equal(
      uiEmojiRe.test(visibleHtmlText),
      false,
      "Visible DASHBOARD_HTML text must not use raw emoji chrome",
    );

    // 3. Grant bucket selector is a <select> submitting canonical values
    const selectMatch = DASHBOARD_HTML.match(/<select\b[^>]*id="grant-bucket-id"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(selectMatch, "Expected <select id=\"grant-bucket-id\">");
    for (const canonical of ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"]) {
      assert.ok(
        selectMatch[1]!.includes(`value="${canonical}"`),
        `Missing canonical option value="${canonical}" in #grant-bucket-id`,
      );
    }

    // 4. All essential backend-wired & layout DOM IDs remain intact
    for (const id of [
      "telemetry-host",
      "mode-badge",
      "vault-badge",
      "admin-auth-card",
      "form-family-key-login",
      "form-owner-key-login",
      "form-admin-token",
      "form-unlock-vault",
      "v2-keys-setup-panel",
      "btn-generate-passkey",
      "btn-open-v2-keys",
      "btn-lock-vault",
      "bucket-gauges",
      "reconciliation-card",
      "kpi-today-cost",
      "kpi-today-steps",
      "kpi-members-devices",
      "kpi-pending-grants",
      "leases-list",
      "admin-enroll-wrap",
      "members-tbody",
      "devices-list",
      "form-add-member",
      "grants-list",
      "form-request-grant",
      "grant-bucket-id",
      "grant-reset-ms",
      "grant-reset-display",
      "chat-card",
      "owner-only-section",
      "owner-events-section",
      "owner-member-locked",
      "btn-toggle-lang",
      "btn-toggle-theme",
      "btn-toggle-demo",
      "btn-privacy-blur",
      "rail-vote-count",
    ]) {
      assert.ok(DASHBOARD_HTML.includes(`id="${id}"`), `Missing DOM element id="${id}"`);
    }

    // 5. Direction 1 dark & light color tokens
    assert.ok(DASHBOARD_CSS.includes("#0C0E12"));
    assert.ok(DASHBOARD_CSS.includes("#2DD4BF"));
    assert.ok(DASHBOARD_CSS.includes('html[data-theme="light"]'));
    assert.ok(DASHBOARD_CSS.includes("#F2F4F7"));
    assert.ok(DASHBOARD_CSS.includes("#0D9488"));

    // 6. Bilingual I18N dictionaries contain zero raw bucket IDs & zero emoji chrome, and formatters humanize cleanly
    const appModuleUrl = `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`;
    const spaMod = (await import(appModuleUrl)) as {
      I18N: Record<"zh-CN" | "en", Record<string, string>>;
      formatBucketFullLabel: (id: string, lang?: string) => string;
      formatBucketShortLabel: (id: string, lang?: string) => string;
      formatResetWallClock: (targetMs: number, nowMs: number, lang?: string) => string;
    };

    for (const lang of ["zh-CN", "en"] as const) {
      for (const [k, v] of Object.entries(spaMod.I18N[lang])) {
        assert.equal(rawBucketRe.test(v), false, `I18N["${lang}"].${k} leaked raw bucket ID: ${v}`);
        assert.equal(uiEmojiRe.test(v), false, `I18N["${lang}"].${k} contains emoji chrome: ${v}`);
      }
      for (const id of ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"]) {
        const full = spaMod.formatBucketFullLabel(id, lang);
        const short = spaMod.formatBucketShortLabel(id, lang);
        assert.ok(full.length >= 6);
        assert.ok(short.length >= 6);
        assert.equal(rawBucketRe.test(full), false, `formatBucketFullLabel leaked ${id}: ${full}`);
        assert.equal(rawBucketRe.test(short), false, `formatBucketShortLabel leaked ${id}: ${short}`);
      }
    }

    const baseLocal = new Date(2026, 11, 9, 10, 0, 0).getTime();
    assert.match(spaMod.formatResetWallClock(baseLocal + 3 * 3_600_000, baseLocal, "zh-CN"), /^今日 \d{2}:\d{2}$/);
    assert.match(spaMod.formatResetWallClock(baseLocal + 20 * 3_600_000, baseLocal, "zh-CN"), /^次日 \d{2}:\d{2}$/);
    assert.match(spaMod.formatResetWallClock(baseLocal + 96 * 3_600_000, baseLocal, "en"), /^[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}$/);

    // 7. assets/logo.svg pure vector 128x128 titanium emblem with safe margin & zero external URLs
    const logoSvg = readFileSync(resolve(REPO_ROOT, "assets", "logo.svg"), "utf8");
    assert.ok(logoSvg.includes('viewBox="0 0 128 128"'));
    assert.ok(logoSvg.includes('x="14" y="14" width="100" height="100"'));
    assert.ok(logoSvg.includes("prefers-color-scheme: dark"));
    assert.match(logoSvg, /#2dd4bf/i);
    assert.match(logoSvg, /#0d9488/i);
    assert.equal(/https?:\/\/|<script\b/i.test(logoSvg.replace("http://www.w3.org/2000/svg", "")), false);
  });
});
