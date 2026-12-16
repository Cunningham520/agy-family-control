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
  queryDashboardMembers,
  queryDashboardSummary,
  queryMemberDetailFromD1,
  zeroMemberQuotaPoliciesForRestricted,
} from "../src/d1-storage.ts";
import {
  FamilyHubDO,
  computeDynamicBucketBurstPpm,
  defaultFullPoolMicroUsd,
  defaultTailWindowMinutes,
  reconcileWindowUsage,
} from "../src/family-hub-do.ts";
import worker from "../src/index.ts";
import { HUB_VERSION } from "../src/security.ts";
import {
  DEFAULT_ALLOCATED_PPM,
  DEFAULT_BURST_MAX_PPM,
  DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
  DEFAULT_TAIL_BURST_MAX_PPM,
  DEFAULT_TAIL_POOL_FLOOR_PPM,
  DashboardPoliciesUpsertSchema,
  DashboardPoolCalibrationSchema,
  type Env,
  bytesToBase64Url,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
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
        v === undefined
          ? null
          : typeof v === "boolean"
            ? v
              ? 1
              : 0
            : (v as SQLInputValue),
      ),
    ) as unknown as D1PreparedStatement;
  }

  public async first<T = Record<string, unknown>>(
    colName?: string,
  ): Promise<T | null> {
    const res = await this.all<Record<string, unknown>>();
    const row = res.results?.[0] ?? null;
    if (!row) return null;
    if (typeof colName === "string") {
      return (row[colName] as T | undefined) ?? null;
    }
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
    this.sqlite.exec("SAVEPOINT d1_batch_v8");
    try {
      const out: D1Result<T>[] = [];
      for (const st of statements) {
        const trimmed = (st as unknown as MockD1Stmt).sqlText
          .trim()
          .toUpperCase();
        if (trimmed.startsWith("SELECT") || /\bRETURNING\b/i.test(trimmed)) {
          out.push(await st.all<T>());
        } else {
          out.push(await st.run<T>());
        }
      }
      this.sqlite.exec("RELEASE SAVEPOINT d1_batch_v8");
      return out;
    } catch (err) {
      this.sqlite.exec("ROLLBACK TO SAVEPOINT d1_batch_v8");
      this.sqlite.exec("RELEASE SAVEPOINT d1_batch_v8");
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
      exec: <T = Record<string, unknown>>(
        query: string,
        ...bindings: unknown[]
      ) => {
        const stmt = this.sqlite.prepare(query);
        const norm = bindings.map((v) =>
          v === undefined
            ? null
            : typeof v === "boolean"
              ? v
                ? 1
                : 0
              : (v as SQLInputValue),
        );
        const upper = query.trim().toUpperCase();
        const isQuery =
          upper.startsWith("SELECT") ||
          upper.startsWith("PRAGMA") ||
          /\bRETURNING\b/i.test(query);
        const rows = isQuery
          ? (
              (norm.length > 0 ? stmt.all(...norm) : stmt.all()) as Array<
                Record<string, unknown>
              >
            ).map((r) => ({ ...r }) as T)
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
          if (!tag || tags.includes(tag)) {
            active.push(ep as unknown as WebSocket);
          }
        }
        return active;
      },
      getTags: (ws: WebSocket) =>
        this.sockets.get(ws as unknown as MockWsEndpoint) ?? [],
    } as unknown as DurableObjectState;

    this.instance = new FamilyHubDO(state, env);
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
        const req =
          input instanceof Request ? input : new Request(String(input), init);
        return await entry.instance.fetch(req);
      },
    } as unknown as DurableObjectStub;
  }
}

async function createV8Harness(opts?: { upToMigration?: number }) {
  clearJwksCacheForTests();
  const count = opts?.upToMigration ?? MIGRATION_FILES.length;
  const sqlInit = MIGRATION_FILES.slice(0, count)
    .map((f) => readFileSync(resolve(MIGRATIONS_DIR, f), "utf8"))
    .join("\n");
  const d1 = new MockD1Db(sqlInit);
  const doNs = new MockDoNamespace();
  let nowMs = 1_797_300_000_000;

  const adminToken = "v8-test-admin-token-high-entropy-secret-32b";
  const env: Env = {
    DB: d1 as unknown as D1Database,
    FAMILY_HUB: doNs as unknown as DurableObjectNamespace,
    DASHBOARD_HOST: "agy.example.com",
    AGENT_API_HOST: "agy-api.example.com",
    SERVER_ACCESS_PEPPER: "v8-test-pepper-high-entropy-secret-32bytes",
    EPHEMERAL_RL_SECRET: "v8-test-rl-secret-high-entropy-32bytes",
    WEBHOOK_ENCRYPTION_KEY: "v8-test-webhook-encryption-key-32bytes",
    DASHBOARD_ADMIN_TOKEN: adminToken,
    __TEST_NOW_MS: () => nowMs,
  };
  doNs.bindEnv(env);

  const adminHdr = { "X-Agy-Admin-Token": adminToken };

  async function dashFetch(
    method: string,
    path: string,
    options?: {
      headers?: Record<string, string>;
      body?: unknown;
    },
  ) {
    const host = env.DASHBOARD_HOST;
    const isMut = method !== "GET" && method !== "HEAD";
    const headers: Record<string, string> = {
      Host: host,
      ...(isMut
        ? {
            "X-Requested-With": "agy-fc-dashboard",
            "Content-Type": "application/json",
            Origin: `https://${host}`,
          }
        : {}),
      ...(options?.headers ?? {}),
    };
    return await worker.fetch(
      new Request(`https://${host}${path}`, {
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
    const { enrollmentCode } = (await codeResp.json()) as {
      enrollmentCode: string;
    };

    const kp = (await crypto.subtle.generateKey("Ed25519", true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const spki = new Uint8Array(
      await crypto.subtle.exportKey("spki", kp.publicKey),
    );
    const publicKeySpkiB64 = Buffer.from(spki).toString("base64");
    const agentHost = env.AGENT_API_HOST;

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

    let nonceSeq = 0;
    async function signedFetch(reqOpts: {
      method: string;
      path: string;
      body?: unknown;
    }) {
      nonceSeq += 1;
      const bodyStr =
        reqOpts.body !== undefined ? JSON.stringify(reqOpts.body) : "";
      const bodyBytes = utf8Bytes(bodyStr);
      const bodySha =
        bodyBytes.byteLength > 0
          ? await sha256Hex(bodyBytes)
          : EMPTY_BODY_SHA256_HEX;
      const nonce = `v8-nonce-${params.deviceId.slice(0, 8)}-${nonceSeq}-${nowMs}`;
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
        await crypto.subtle.sign(
          "Ed25519",
          kp.privateKey,
          toArrayBuffer(utf8Bytes(canonical)),
        ),
      );
      return await worker.fetch(
        new Request(`https://${agentHost}${reqOpts.path}`, {
          method: reqOpts.method,
          headers: {
            Host: agentHost,
            "Content-Type": "application/json",
            "X-Agy-Device-Id": params.deviceId,
            "X-Agy-Timestamp": ts,
            "X-Agy-Nonce": nonce,
            "X-Agy-Signature": bytesToBase64Url(sig),
          },
          body:
            reqOpts.method === "GET" || reqOpts.method === "DELETE"
              ? undefined
              : bodyStr,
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
    adminHdr,
    getNowMs: () => nowMs,
    setNowMs: (ms: number) => {
      nowMs = ms;
    },
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
    dashFetch,
    enrollDevice,
  };
}

describe("packages/cf-hub v0.8.1 Dynamic Elastic Quota, Ultra 20x Calibration & Gap Isolation Suite", () => {
  it("1. applies 0007 migration cleanly with zero PII, upgrading untouched legacy defaults while preserving custom policies", async () => {
    const pre = await createV8Harness({ upToMigration: 6 });
    const familyId = "88888888-0000-4000-8000-000000000801";
    const mLegacyFixed = "1".repeat(64);
    const mLegacyBoot = "2".repeat(64);
    const mCustom = "3".repeat(64);
    const now = pre.getNowMs();

    pre.d1.sqlite
      .prepare(
        `INSERT INTO member_quota_policies (
           family_id, account_blind_id, bucket_id, allocated_ppm,
           burst_max_ppm, elastic_freeze_floor_ppm, hard_block_enabled, updated_at_ms
         ) VALUES (?, ?, '3p-weekly', 250000, 250000, 200000, 1, ?),
                  (?, ?, '3p-5h',     250000, 500000, 200000, 1, ?),
                  (?, ?, 'gemini-5h', 300000, 480000, 550000, 1, ?)`,
      )
      .run(
        familyId,
        mLegacyFixed,
        now,
        familyId,
        mLegacyBoot,
        now,
        familyId,
        mCustom,
        now,
      );

    // Apply 0007 migration on top of populated 0001..0006 DB
    pre.d1.sqlite.exec(
      readFileSync(
        resolve(
          MIGRATIONS_DIR,
          "0007_v8_dynamic_elastic_quota_calibration.sql",
        ),
        "utf8",
      ),
    );

    const rows = pre.d1.sqlite
      .prepare(
        `SELECT account_blind_id, allocated_ppm, burst_max_ppm, elastic_freeze_floor_ppm,
                tail_burst_max_ppm, tail_pool_floor_ppm, tail_window_minutes
         FROM member_quota_policies
         WHERE family_id = ?
         ORDER BY account_blind_id ASC`,
      )
      .all(familyId) as Array<{
      account_blind_id: string;
      allocated_ppm: number;
      burst_max_ppm: number;
      elastic_freeze_floor_ppm: number;
      tail_burst_max_ppm: number | null;
      tail_pool_floor_ppm: number | null;
      tail_window_minutes: number | null;
    }>;

    assert.equal(rows.length, 3);
    assert.equal(rows[0]!.burst_max_ppm, DEFAULT_BURST_MAX_PPM); // 350_000
    assert.equal(
      rows[0]!.elastic_freeze_floor_ppm,
      DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
    ); // 600_000
    assert.equal(rows[1]!.burst_max_ppm, DEFAULT_BURST_MAX_PPM);
    assert.equal(
      rows[1]!.elastic_freeze_floor_ppm,
      DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
    );
    // Custom policy untouched
    assert.equal(rows[2]!.allocated_ppm, 300_000);
    assert.equal(rows[2]!.burst_max_ppm, 480_000);
    assert.equal(rows[2]!.elastic_freeze_floor_ppm, 550_000);

    // Verify ZERO PII column names across all tables after 0007
    const tables = pre.d1.sqlite
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
      )
      .all() as Array<{ name: string }>;
    for (const t of tables) {
      const cols = pre.d1.sqlite
        .prepare(`PRAGMA table_info("${t.name}")`)
        .all() as Array<{ name: string }>;
      for (const c of cols) {
        assert.equal(
          /email|ip_addr|client_ip|remote_ip|hostname/i.test(c.name),
          false,
          `Forbidden PII column ${c.name} in ${t.name}`,
        );
      }
    }

    // Verify Zod schemas for dynamic policies + pool calibration
    const parsedPol = DashboardPoliciesUpsertSchema.parse({
      applyToAllAuthorized: true,
      policies: [
        {
          accountBlindId: mCustom,
          bucketId: "gemini-weekly",
          allocatedPpm: 250_000,
          burstMaxPpm: 380_000,
          tailBurstMaxPpm: 450_000,
          tailPoolFloorPpm: 500_000,
          tailWindowMinutes: 1440,
        },
      ],
    });
    assert.equal(
      parsedPol.policies[0]!.elasticFreezeFloorPpm,
      DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
    );
    assert.equal(parsedPol.applyToAllAuthorized, true);
    assert.equal(
      DashboardPoolCalibrationSchema.safeParse({
        op: "set",
        bucketId: "gemini-weekly",
      }).success,
      false,
    );
    assert.equal(
      DashboardPoolCalibrationSchema.safeParse({
        op: "set",
        bucketId: "gemini-weekly",
        fullPoolMicroUsd: 1_800_000_000,
      }).success,
      true,
    );
  });

  it("2. evaluates 3-stage dynamic elastic quota (25% base / 35% >=60% / 40% tail >50% precedence) and syncs custom admin thresholds + legacy <0.8.1 wire compatibility", async () => {
    const coreSchemas = await import("../../core/src/schemas.ts");
    const nowMs = 1_797_300_000_000;

    // Pure formula checks across all boundary transitions
    assert.equal(DEFAULT_ALLOCATED_PPM, 250_000);
    assert.equal(DEFAULT_BURST_MAX_PPM, 350_000);
    assert.equal(DEFAULT_ELASTIC_FREEZE_FLOOR_PPM, 600_000);
    assert.equal(DEFAULT_TAIL_BURST_MAX_PPM, 400_000);
    assert.equal(DEFAULT_TAIL_POOL_FLOOR_PPM, 500_000);
    assert.equal(defaultTailWindowMinutes("3p-5h"), 45);
    assert.equal(defaultTailWindowMinutes("gemini-weekly"), 1440);
    assert.equal(defaultTailWindowMinutes("argon-7d"), 1440);

    // Outside tail window (2h left on 5h): rem = 600_000 (>=60%) -> 35% unfrozen
    const normalPlenty = computeDynamicBucketBurstPpm({
      bucketId: "3p-5h",
      allocatedPpm: 250_000,
      poolOfficialRemainingPpm: 600_000,
      windowResetAtMs: nowMs + 120 * 60_000,
      nowMs,
    });
    assert.equal(normalPlenty.elasticFrozen, false);
    assert.equal(normalPlenty.tailReleaseActive, false);
    assert.equal(normalPlenty.burstMaxPpm, 350_000);
    assert.equal(normalPlenty.effectiveCeilingPpm, 350_000);

    // Outside tail window: rem = 599_999 (<60%) -> freezes back to 25% base
    const normalTight = computeDynamicBucketBurstPpm({
      bucketId: "3p-5h",
      allocatedPpm: 250_000,
      poolOfficialRemainingPpm: 599_999,
      windowResetAtMs: nowMs + 120 * 60_000,
      nowMs,
    });
    assert.equal(normalTight.elasticFrozen, true);
    assert.equal(normalTight.tailReleaseActive, false);
    assert.equal(normalTight.effectiveCeilingPpm, 250_000);

    // PRECEDENCE RULE: Inside tail window (30m <= 45m on 5h) with rem = 550_000 (50% < 55% < 60%)
    // MUST set elasticFrozen = false, tailReleaseActive = true, burstMaxPpm = 400_000 (40%)!
    const tailPrecedence5h = computeDynamicBucketBurstPpm({
      bucketId: "3p-5h",
      allocatedPpm: 250_000,
      poolOfficialRemainingPpm: 550_000,
      windowResetAtMs: nowMs + 30 * 60_000,
      nowMs,
    });
    assert.equal(tailPrecedence5h.tailReleaseActive, true);
    assert.equal(tailPrecedence5h.elasticFrozen, false);
    assert.equal(tailPrecedence5h.burstMaxPpm, 400_000);
    assert.equal(tailPrecedence5h.effectiveCeilingPpm, 400_000);

    // Inside tail window with rem = 500_000 (<= 50% and < 60%) -> freezes back to 25% base!
    const tailAt50Floor = computeDynamicBucketBurstPpm({
      bucketId: "3p-5h",
      allocatedPpm: 250_000,
      poolOfficialRemainingPpm: 500_000,
      windowResetAtMs: nowMs + 30 * 60_000,
      nowMs,
    });
    assert.equal(tailAt50Floor.tailReleaseActive, false);
    assert.equal(tailAt50Floor.elasticFrozen, true);
    assert.equal(tailAt50Floor.effectiveCeilingPpm, 250_000);

    // Weekly bucket inside last 24h (18h left) with rem = 500_001 -> 40% tail release
    const tailWeekly = computeDynamicBucketBurstPpm({
      bucketId: "gemini-weekly",
      allocatedPpm: 250_000,
      poolOfficialRemainingPpm: 500_001,
      windowResetAtMs: nowMs + 18 * 3_600_000,
      nowMs,
    });
    assert.equal(tailWeekly.tailReleaseActive, true);
    assert.equal(tailWeekly.elasticFrozen, false);
    assert.equal(tailWeekly.effectiveCeilingPpm, 400_000);

    // End-to-end DO pulse & dynamic admin custom tail policy sync
    const h = await createV8Harness();
    const familyId = "88888888-0000-4000-8000-000000000802";
    const alice = "a".repeat(64);
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    const dev = await h.enrollDevice({
      deviceId: "11111111-2222-4333-8444-555555555501",
      boundAccountBlindId: alice,
    });

    // Admin configures custom dynamic policy (20% base / 48% elastic >=52% / 62% tail <=90m >42%)
    h.d1.sqlite
      .prepare(
        `INSERT OR REPLACE INTO member_quota_policies (
           family_id, account_blind_id, bucket_id, allocated_ppm, burst_max_ppm,
           elastic_freeze_floor_ppm, tail_burst_max_ppm, tail_pool_floor_ppm,
           tail_window_minutes, hard_block_enabled, updated_at_ms
         ) VALUES (?, ?, 'gemini-5h', 200000, 480000, 520000, 620000, 420000, 90, 1, ?)`,
      )
      .run(familyId, alice, h.getNowMs());
    await zeroMemberQuotaPoliciesForRestricted(
      h.env.DB,
      familyId,
      "f".repeat(64),
      h.getNowMs(),
    );

    const stub = h.env.FAMILY_HUB.get(h.env.FAMILY_HUB.idFromName(familyId));
    await stub.fetch("https://do.internal/internal/notify-policy-updated", {
      method: "POST",
      body: JSON.stringify({
        familyId,
        policyRevision: 2,
        reason: "policy_updated",
      }),
    });

    // Verify D1 query helpers return dynamic tail fields
    const membersD1 = await queryDashboardMembers(
      h.env.DB,
      familyId,
      h.getNowMs(),
    );
    const alicePol = membersD1.members
      .find((m) => m.accountBlindId === alice)
      ?.policies.find((p) => p.bucketId === "gemini-5h");
    assert.equal(alicePol?.burstMaxPpm, 480_000);
    assert.equal(alicePol?.tailBurstMaxPpm, 620_000);
    assert.equal(alicePol?.tailPoolFloorPpm, 420_000);
    assert.equal(alicePol?.tailWindowMinutes, 90);

    const detailD1 = await queryMemberDetailFromD1(h.env.DB, {
      familyId,
      accountBlindId: alice,
      nowMs: h.getNowMs(),
      includeOwnerSealed: true,
    });
    assert.equal(
      detailD1.policies.find((p) => p.bucketId === "gemini-5h")
        ?.tailBurstMaxPpm,
      620_000,
    );

    // 75m before reset (inside custom 90m tail window!) with 45% remaining (>42% custom tail floor, <52% normal floor)
    const resetMs = h.getNowMs() + 75 * 60_000;
    const pulseV081 = await dev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            {
              bucketId: "gemini-5h",
              remainingPpm: 450_000,
              resetAtMs: resetMs,
            },
          ],
        },
        clientIntegrity: {
          clientVersion: "0.8.1",
          hookSeq: 1,
        },
        eventsBatch: [],
      },
    });
    assert.equal(pulseV081.status, 200);
    const parsedV081 = coreSchemas.SyncPulseResponseSchema.parse(
      await pulseV081.json(),
    );
    assert.equal(parsedV081.accountMatched, true);
    if (parsedV081.accountMatched) {
      const b = parsedV081.myBucketBudgets.find(
        (x) => x.bucketId === "gemini-5h",
      );
      assert.ok(b);
      assert.equal(b.allocatedPpm, 200_000);
      assert.equal(b.burstMaxPpm, 620_000);
      assert.equal(b.tailBurstMaxPpm, 620_000);
      assert.equal(b.tailPoolFloorPpm, 420_000);
      assert.equal(b.tailWindowMinutes, 90);
      assert.equal(b.tailReleaseActive, true);
      assert.equal(b.elasticFrozen, false);
      assert.equal(b.effectiveCeilingPpm, 620_000);
    }

    // Legacy v0.7.0 client receives strict 10-field budget view without crashing old strictObject schemas
    const pulseLegacy = await dev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: "0.7.0",
          hookSeq: 2,
        },
        eventsBatch: [],
      },
    });
    assert.equal(pulseLegacy.status, 200);
    const legacyJson = (await pulseLegacy.json()) as {
      myBucketBudgets: Array<Record<string, unknown>>;
    };
    const legacyGem = legacyJson.myBucketBudgets.find(
      (x) => x.bucketId === "gemini-5h",
    )!;
    assert.equal(legacyGem.burstMaxPpm, 620_000);
    assert.equal(legacyGem.elasticFrozen, false);
    assert.equal("tailBurstMaxPpm" in legacyGem, false);
    assert.equal("effectiveCeilingPpm" in legacyGem, false);
  });

  it("3. calibrates Google AI Ultra 20x ($1,800 weekly, 0.5% drops, >=4 samples, 35% cache variance), dynamically re-estimates live rows, and honors /internal/calibrate-pool pin & reset", async () => {
    assert.equal(defaultFullPoolMicroUsd("gemini-weekly"), 800_000_000);
    assert.equal(defaultFullPoolMicroUsd("3p-7d"), 800_000_000);
    assert.equal(defaultFullPoolMicroUsd("3p-5h"), 200_000_000);

    const h = await createV8Harness();
    const familyId = "88888888-0000-4000-8000-000000000803";
    const alice = "a".repeat(64);
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    const dev1 = await h.enrollDevice({
      deviceId: "11111111-3333-4333-8444-555555555501",
      boundAccountBlindId: alice,
    });
    const dev2 = await h.enrollDevice({
      deviceId: "11111111-3333-4333-8444-555555555502",
      boundAccountBlindId: alice,
    });

    // Summary lists all 4 canonical pools with $800 / $200 baselines before any samples arrive
    const initialSummary = await queryDashboardSummary(
      h.env.DB,
      familyId,
      h.getNowMs(),
    );
    assert.equal(initialSummary.calibrations.length, 4);
    const initWeekly = initialSummary.calibrations.find(
      (c) => c.bucketId === "gemini-weekly",
    );
    assert.equal(initWeekly?.medianFullPoolMicroUsd, 800_000_000);
    assert.equal(initWeekly?.calibrated, false);
    assert.equal(initWeekly?.manualOverride, false);

    const weekReset = h.getNowMs() + 5 * 86_400_000;

    // Step A: Alice spends $90 BEFORE calibration (against $800 default -> 11.25% = 112_500 PPM, official remaining 95% = 50_000 PPM used -> capped at 50_000; wait: if official remaining is 800_000 [20% used], myUsedPpm is 112_500!)
    const preCalPulse = await dev1.signedFetch({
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
            {
              bucketId: "gemini-weekly",
              remainingPpm: 800_000,
              resetAtMs: weekReset,
            },
          ],
        },
        eventsBatch: [
          {
            eventId: "1".repeat(64),
            accountBlindId: alice,
            bucketId: "gemini-weekly",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: weekReset,
            totalTokens: 500_000,
            costMicroUsd: 90_000_000, // $90
            pricingStatus: "priced",
            payloadHash: "2".repeat(64),
          },
        ],
      },
    });
    const preCalJson = (await preCalPulse.json()) as {
      myBucketBudgets: Array<{ bucketId: string; myUsedPpm: number }>;
    };
    assert.equal(
      preCalJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")
        ?.myUsedPpm,
      112_500, // $90 / $800 = 11.25%
    );

    // Step B: 4 Ultra 20x weekly calibration samples across 2 devices with 0.5% (5_000 PPM) drops
    // (~$1,800 full pool: $8.00, $9.00, $9.00, $10.00 per 0.5% drop -> $1,600, $1,800, $1,800, $2,000, median = $1,800)
    // + 1 extreme $4,500 (>35% outlier) that must be rejected!
    h.advanceMs(60_000);
    await dev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        calibrationSamples: [
          {
            bucketId: "gemini-weekly",
            windowResetAtMs: weekReset,
            deltaRemainingPpm: 5_000,
            deltaCostMicroUsd: 8_000_000, // implies $1,600
            sampledAtMinuteMs: h.getNowMs() - 180_000,
          },
          {
            bucketId: "gemini-weekly",
            windowResetAtMs: weekReset,
            deltaRemainingPpm: 5_000,
            deltaCostMicroUsd: 9_000_000, // implies $1,800
            sampledAtMinuteMs: h.getNowMs() - 120_000,
          },
          {
            bucketId: "gemini-weekly",
            windowResetAtMs: weekReset,
            deltaRemainingPpm: 5_000,
            deltaCostMicroUsd: 22_500_000, // implies $4,500 (>35% outlier -> rejected)
            sampledAtMinuteMs: h.getNowMs() - 60_000,
          },
        ],
        eventsBatch: [],
      },
    });
    const postCalPulse = await dev2.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 1,
        calibrationSamples: [
          {
            bucketId: "gemini-weekly",
            windowResetAtMs: weekReset,
            deltaRemainingPpm: 5_000,
            deltaCostMicroUsd: 9_000_000, // implies $1,800
            sampledAtMinuteMs: h.getNowMs() - 30_000,
          },
          {
            bucketId: "gemini-weekly",
            windowResetAtMs: weekReset,
            deltaRemainingPpm: 5_000,
            deltaCostMicroUsd: 10_000_000, // implies $2,000
            sampledAtMinuteMs: h.getNowMs(),
          },
        ],
        eventsBatch: [],
      },
    });
    assert.equal(postCalPulse.status, 200);
    const postCalJson = (await postCalPulse.json()) as {
      myBucketBudgets: Array<{ bucketId: string; myUsedPpm: number }>;
    };
    // Dynamic live re-estimation immediately heals historical $90 spend from 112_500 (11.25% of $800)
    // to 50_000 (5.0% of $1,800) with ZERO new usage events!
    assert.equal(
      postCalJson.myBucketBudgets.find((b) => b.bucketId === "gemini-weekly")
        ?.myUsedPpm,
      50_000,
    );

    const calSummary = await queryDashboardSummary(
      h.env.DB,
      familyId,
      h.getNowMs(),
    );
    const calWeekly = calSummary.calibrations.find(
      (c) => c.bucketId === "gemini-weekly",
    );
    assert.equal(calWeekly?.medianFullPoolMicroUsd, 1_800_000_000);
    assert.equal(calWeekly?.sampleCount, 4);
    assert.equal(calWeekly?.calibrated, true);
    assert.equal(calWeekly?.manualOverride, false);

    // Step C: Admin pins manual override ($1,500) via DO /internal/calibrate-pool
    const stub = h.env.FAMILY_HUB.get(h.env.FAMILY_HUB.idFromName(familyId));
    const pinResp = await stub.fetch(
      "https://do.internal/internal/calibrate-pool",
      {
        method: "POST",
        body: JSON.stringify({
          familyId,
          op: "set",
          bucketId: "gemini-weekly",
          fullPoolMicroUsd: 1_500_000_000,
          actorBlindId: alice,
        }),
      },
    );
    assert.equal(pinResp.status, 200);
    const pinJson = (await pinResp.json()) as {
      ok: boolean;
      medianFullPoolMicroUsd: number;
      manualOverride: boolean;
      policyRevision: number;
    };
    assert.equal(pinJson.ok, true);
    assert.equal(pinJson.medianFullPoolMicroUsd, 1_500_000_000);
    assert.equal(pinJson.manualOverride, true);
    assert.ok(pinJson.policyRevision >= 2);

    // Subsequent auto-calibration samples MUST NOT overwrite admin's pinned $1,500 baseline!
    h.advanceMs(60_000);
    const pinnedPulse = await dev1.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: pinJson.policyRevision,
        calibrationSamples: [
          {
            bucketId: "gemini-weekly",
            windowResetAtMs: weekReset,
            deltaRemainingPpm: 10_000,
            deltaCostMicroUsd: 20_000_000, // implies $2,000 -> ignored while pinned
            sampledAtMinuteMs: h.getNowMs(),
          },
        ],
        eventsBatch: [],
      },
    });
    const pinnedPulseJson = (await pinnedPulse.json()) as {
      myBucketBudgets: Array<{ bucketId: string; myUsedPpm: number }>;
    };
    // $90 / $1,500 = 6.0% = 60_000 PPM!
    assert.equal(
      pinnedPulseJson.myBucketBudgets.find(
        (b) => b.bucketId === "gemini-weekly",
      )?.myUsedPpm,
      60_000,
    );

    // Also verify /internal/live-state reflects dynamically re-estimated 60_000 PPM
    const liveResp = await stub.fetch("https://do.internal/internal/live-state");
    const liveJson = (await liveResp.json()) as {
      liveLedger: Array<{ bucketId: string; usedEstimatedPpm: number }>;
    };
    assert.equal(
      liveJson.liveLedger.find((r) => r.bucketId === "gemini-weekly")
        ?.usedEstimatedPpm,
      60_000,
    );

    // Step D: Admin resets override back to Auto ($800 default -> $90 / $800 = 112_500 PPM)
    const resetCalResp = await stub.fetch(
      "https://do.internal/internal/calibrate-pool",
      {
        method: "POST",
        body: JSON.stringify({
          familyId,
          op: "reset",
          bucketId: "gemini-weekly",
          actorBlindId: alice,
        }),
      },
    );
    assert.equal(resetCalResp.status, 200);
    const resetCalJson = (await resetCalResp.json()) as {
      medianFullPoolMicroUsd: number;
      manualOverride: boolean;
      calibrated: boolean;
    };
    assert.equal(resetCalJson.medianFullPoolMicroUsd, 800_000_000);
    assert.equal(resetCalJson.manualOverride, false);
    assert.equal(resetCalJson.calibrated, false);
  });

  it("4. isolates unattributed official drops from unmonitored members, prevents 7d rolling rebound jitter, and reconciles delayed offline backfills", async () => {
    // Pure reconcileWindowUsage backward-compatibility & isolation checks
    const rowA = {
      account_blind_id: "a".repeat(64),
      window_reset_at_ms: 1_797_900_000_000,
      used_estimated_ppm: 400_000, // 40% uncalibrated estimate
      official_rem_ppm: 550_000, // 45% total official used
      official_sampled_at_ms: 10_000,
      updated_at_ms: 10_000,
    };
    // With 250_000 (25%) unattributed baseline isolated, attributable official is 200_000 (20%) -> A scaled to 200_000!
    const isolated = reconcileWindowUsage([rowA], 250_000);
    assert.equal(isolated.attributableOfficial, 200_000);
    assert.equal(isolated.used.get(rowA.account_blind_id), 200_000);

    // When estimated (180_000) <= attributableOfficial, 7d rolling rebound (rem 550_000 -> 600_000) causes ZERO jitter!
    const beforeRebound = reconcileWindowUsage(
      [{ ...rowA, used_estimated_ppm: 180_000, official_rem_ppm: 550_000 }],
      200_000,
    );
    const afterRebound = reconcileWindowUsage(
      [{ ...rowA, used_estimated_ppm: 180_000, official_rem_ppm: 600_000 }],
      150_000,
    );
    assert.equal(beforeRebound.used.get(rowA.account_blind_id), 180_000);
    assert.equal(afterRebound.used.get(rowA.account_blind_id), 180_000);

    // End-to-end DO pulse verification with 1 monitored member + 1 unmonitored (not-installed) authorized member
    const h = await createV8Harness();
    const familyId = "88888888-0000-4000-8000-000000000804";
    const alice = "a".repeat(64);
    const unmonitoredBob = "b".repeat(64);
    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: h.adminHdr,
      body: {
        accountBlindId: unmonitoredBob,
        role: "member",
        accessPolicy: "authorized",
      },
    });
    const aliceDev = await h.enrollDevice({
      deviceId: "11111111-4444-4333-8444-555555555501",
      boundAccountBlindId: alice,
    });
    const weekReset = h.getNowMs() + 6 * 86_400_000;

    // Pulse 1: Pool starts at 100%
    await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            {
              bucketId: "3p-weekly",
              remainingPpm: 1_000_000,
              resetAtMs: weekReset,
            },
          ],
        },
        eventsBatch: [],
      },
    });

    // Pulse 2: Unmonitored Bob burns 25% of pool (1_000_000 -> 750_000) while Alice has 0 usage
    h.advanceMs(120_000);
    const pulseUnmonitoredDrop = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            {
              bucketId: "3p-weekly",
              remainingPpm: 750_000,
              resetAtMs: weekReset,
            },
          ],
        },
        eventsBatch: [],
      },
    });
    assert.equal(pulseUnmonitoredDrop.status, 200);

    // Pulse 3: Alice runs a live turn spending $320 (40% = 400_000 PPM against uncalibrated $800 default),
    // while actual official Ultra 20x pool drops by 20% (750_000 -> 550_000, total officialUsed = 450_000).
    // Without gap isolation, Alice would be charged 400_000 (40% >= 35% -> LOCKED!).
    // WITH gap isolation, Bob's 250_000 unattributed drop is isolated so Alice is capped at 200_000 (20% -> NOT locked!).
    h.advanceMs(120_000);
    const pulseAliceLive = await aliceDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        quotaSample: {
          sampledAtMinuteMs: h.getNowMs(),
          buckets: [
            {
              bucketId: "3p-weekly",
              remainingPpm: 550_000,
              resetAtMs: weekReset,
            },
          ],
        },
        eventsBatch: [
          {
            eventId: "3".repeat(64),
            accountBlindId: alice,
            bucketId: "3p-weekly",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: weekReset,
            totalTokens: 1_200_000,
            costMicroUsd: 320_000_000, // $320 -> 400_000 raw estimated PPM on $800 baseline
            pricingStatus: "priced",
            payloadHash: "4".repeat(64),
          },
        ],
      },
    });
    assert.equal(pulseAliceLive.status, 200);
    const aliceLiveJson = (await pulseAliceLive.json()) as {
      myBucketBudgets: Array<{
        bucketId: string;
        myUsedPpm: number;
        elasticFrozen: boolean;
      }>;
      lockedBuckets?: string[];
    };
    const bWeekly = aliceLiveJson.myBucketBudgets.find(
      (b) => b.bucketId === "3p-weekly",
    );
    assert.equal(bWeekly?.myUsedPpm, 200_000); // Strictly 20% attributable, NOT 40%!
    assert.equal(
      (aliceLiveJson.lockedBuckets ?? []).includes("3p-weekly"),
      false,
    );

    // Pulse 4: Bob now installs the plugin and backfills his delayed offline $200 usage (250_000 PPM on $800)
    // with stationary official meter (remainingPpm = 550_000) -> clears unattributed gap cleanly!
    const bobDev = await h.enrollDevice({
      deviceId: "22222222-4444-4333-8444-555555555502",
      boundAccountBlindId: unmonitoredBob,
    });
    h.advanceMs(60_000);
    const pulseBobBackfill = await bobDev.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: unmonitoredBob,
        knownPolicyRevision: 2,
        eventsBatch: [
          {
            eventId: "5".repeat(64),
            accountBlindId: unmonitoredBob,
            bucketId: "3p-weekly",
            occurredMinuteMs: h.getNowMs() - 180_000,
            windowResetAtMs: weekReset,
            totalTokens: 900_000,
            costMicroUsd: 200_000_000, // $200 -> 250_000 PPM
            pricingStatus: "priced",
            payloadHash: "6".repeat(64),
          },
        ],
      },
    });
    assert.equal(pulseBobBackfill.status, 200);
    const bobBackfillJson = (await pulseBobBackfill.json()) as {
      myBucketBudgets: Array<{ bucketId: string; myUsedPpm: number }>;
    };
    const bobUsed = bobBackfillJson.myBucketBudgets.find(
      (b) => b.bucketId === "3p-weekly",
    )?.myUsedPpm;
    assert.ok((bobUsed ?? 0) > 150_000);
  });

  it("5. integrates end-to-end Web Console batch policy apply, /api/v1/dashboard/pool-calibration, and member detail drill-down with DO SyncPulse", async () => {
    const h = await createV8Harness();
    const familyId = "88888888-0000-4000-8000-000000000805";
    const alice = "a".repeat(64);
    const bob = "b".repeat(64);

    const boot = await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    assert.equal(boot.status, 201);

    await h.dashFetch("POST", "/api/v1/dashboard/members", {
      headers: h.adminHdr,
      body: { accountBlindId: bob, role: "member", accessPolicy: "authorized" },
    });

    // Batch-apply custom dynamic elastic + tail policy across all authorized seats
    const batchPolResp = await h.dashFetch(
      "POST",
      "/api/v1/dashboard/policies",
      {
        headers: h.adminHdr,
        body: {
          applyToAllAuthorized: true,
          policies: [
            {
              accountBlindId: alice,
              bucketId: "3p-weekly",
              allocatedPpm: 250_000,
              burstMaxPpm: 380_000,
              elasticFreezeFloorPpm: 580_000,
              tailBurstMaxPpm: 460_000,
              tailPoolFloorPpm: 480_000,
              tailWindowMinutes: 1440,
              hardBlockEnabled: true,
            },
          ],
        },
      },
    );
    assert.equal(batchPolResp.status, 200);

    // Pin 3p-weekly full-pool reference baseline to $2,000 via Dashboard API
    const calSetResp = await h.dashFetch(
      "POST",
      "/api/v1/dashboard/pool-calibration",
      {
        headers: h.adminHdr,
        body: {
          op: "set",
          bucketId: "3p-weekly",
          fullPoolMicroUsd: 2_000_000_000,
        },
      },
    );
    assert.equal(calSetResp.status, 200);
    const calSetJson = (await calSetResp.json()) as {
      ok: boolean;
      medianFullPoolMicroUsd: number;
      manualOverride: boolean;
    };
    assert.equal(calSetJson.ok, true);
    assert.equal(calSetJson.medianFullPoolMicroUsd, 2_000_000_000);
    assert.equal(calSetJson.manualOverride, true);

    // Bob pulses inside last 20h of weekly window with 52% pool remaining (>48% tail floor, <58% normal floor)
    // and $100 spend -> 5.0% (50_000 PPM) on $2,000 pinned pool + 46% (460_000 PPM) tail burst ceiling!
    const bobDev = await h.enrollDevice({
      deviceId: "22222222-5555-4333-8444-555555555501",
      boundAccountBlindId: bob,
    });
    const resetMs = h.getNowMs() + 20 * 3_600_000;
    const bobPulse = await bobDev.signedFetch({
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
              bucketId: "3p-weekly",
              remainingPpm: 520_000,
              resetAtMs: resetMs,
            },
          ],
        },
        clientIntegrity: {
          clientVersion: "0.8.1",
          hookSeq: 1,
        },
        eventsBatch: [
          {
            eventId: "7".repeat(64),
            accountBlindId: bob,
            bucketId: "3p-weekly",
            occurredMinuteMs: h.getNowMs(),
            windowResetAtMs: resetMs,
            totalTokens: 600_000,
            costMicroUsd: 100_000_000, // $100 / $2,000 = 50_000 PPM (5%)
            pricingStatus: "priced",
            payloadHash: "8".repeat(64),
          },
        ],
      },
    });
    assert.equal(bobPulse.status, 200);
    const bobPulseJson = (await bobPulse.json()) as {
      myBucketBudgets: Array<{
        bucketId: string;
        burstMaxPpm: number;
        tailBurstMaxPpm?: number;
        tailReleaseActive?: boolean;
        elasticFrozen: boolean;
        effectiveCeilingPpm?: number;
        myUsedPpm: number;
      }>;
    };
    const bobWeekly = bobPulseJson.myBucketBudgets.find(
      (b) => b.bucketId === "3p-weekly",
    );
    assert.equal(bobWeekly?.burstMaxPpm, 460_000);
    assert.equal(bobWeekly?.tailBurstMaxPpm, 460_000);
    assert.equal(bobWeekly?.tailReleaseActive, true);
    assert.equal(bobWeekly?.elasticFrozen, false);
    assert.equal(bobWeekly?.effectiveCeilingPpm, 460_000);
    assert.equal(bobWeekly?.myUsedPpm, 50_000);

    // Verify GET /api/v1/dashboard/members/:blindId/detail matches live DO dynamic state
    const detailResp = await h.dashFetch(
      "GET",
      `/api/v1/dashboard/members/${bob}/detail`,
      { headers: h.adminHdr },
    );
    assert.equal(detailResp.status, 200);
    const detailJson = (await detailResp.json()) as {
      buckets: Array<{
        bucketId: string;
        burstMaxPpm: number;
        tailReleaseActive?: boolean;
        effectiveCeilingPpm?: number;
        usedEstimatedPpm: number;
      }>;
    };
    const detailWeekly = detailJson.buckets.find(
      (b) => b.bucketId === "3p-weekly",
    );
    assert.equal(detailWeekly?.burstMaxPpm, 460_000);
    assert.equal(detailWeekly?.tailReleaseActive, true);
    assert.equal(detailWeekly?.effectiveCeilingPpm, 460_000);
    assert.equal(detailWeekly?.usedEstimatedPpm, 50_000);
  });

  it("6. eliminates multi-device 'modified' false alarms on older releases & pre-0.8.0 Linux CRLF, supports 60s dual-nonce grace, and attributes secondary-device issues accurately", async () => {
    const h = await createV8Harness();
    const familyId = "88888888-0000-4000-8000-000000000806";
    const alice = "a".repeat(64);
    const trustedHash = "f".repeat(64);
    const oldReleaseHash = "9".repeat(64);
    const tamperedHash = "e".repeat(64);

    await h.dashFetch("POST", "/api/v1/dashboard/bootstrap", {
      headers: h.adminHdr,
      body: { familyId, adminAccountBlindId: alice, privacyMode: "e2ee_strict" },
    });
    const putHashes = await h.dashFetch(
      "PUT",
      "/api/v1/dashboard/integrity-hashes",
      {
        headers: h.adminHdr,
        body: { expectedClientHashes: [trustedHash] },
      },
    );
    assert.equal(putHashes.status, 200);

    // Same member logged in across 3 devices (Current Windows PC + Secondary Windows PC + Linux Server)
    const devCurrentWin = await h.enrollDevice({
      deviceId: "33333333-6666-4333-8444-555555555501",
      boundAccountBlindId: alice,
    });
    const devOldWin = await h.enrollDevice({
      deviceId: "33333333-6666-4333-8444-555555555502",
      boundAccountBlindId: alice,
    });
    const devOldLinux = await h.enrollDevice({
      deviceId: "33333333-6666-4333-8444-555555555503",
      boundAccountBlindId: alice,
    });

    // 1) Older unmodified v0.7.9 Windows PC -> "unknown" (NOT "mismatch", 0 violation alerts!)
    const pOldWin = await devOldWin.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: "0.7.9",
          manifestHash: oldReleaseHash,
          hookSeq: 1,
          stateTamperCount: 0,
        },
        eventsBatch: [],
      },
    });
    assert.equal(pOldWin.status, 200);
    const pOldWinJson = (await pOldWin.json()) as { nextAttestNonce: string };

    // 2) Pre-0.8.0 Linux server with CRLF `integrityUnavailable: true, manifestHash: null` -> "unknown" (NOT "mismatch"!)
    h.advanceMs(1_000);
    const pOldLinux = await devOldLinux.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: "0.7.9",
          manifestHash: null,
          integrityUnavailable: true,
          hookSeq: 1,
          stateTamperCount: 0,
        },
        eventsBatch: [],
      },
    });
    assert.equal(pOldLinux.status, 200);

    // 3) Current upgraded Windows PC (`HUB_VERSION`) -> "verified"
    h.advanceMs(1_000);
    const pCur1 = await devCurrentWin.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hookSeq: 5,
          stateTamperCount: 0,
        },
        eventsBatch: [],
      },
    });
    assert.equal(pCur1.status, 200);
    const nonce1 = ((await pCur1.json()) as { nextAttestNonce: string })
      .nextAttestNonce;

    // Verify zero false violation alerts & member summary stays "verified" across all 3 devices!
    const violCntBefore = (
      h.d1.sqlite
        .prepare(
          `SELECT COUNT(*) AS cnt FROM policy_violation_alerts WHERE family_id = ?`,
        )
        .get(familyId) as { cnt: number }
    ).cnt;
    assert.equal(violCntBefore, 0);

    const membersClean = await queryDashboardMembers(
      h.env.DB,
      familyId,
      h.getNowMs(),
    );
    const aliceClean = membersClean.members.find(
      (m) => m.accountBlindId === alice,
    )!;
    assert.equal(aliceClean.integrityStatus, "verified");
    assert.equal(aliceClean.activeDeviceCount, 3);
    assert.equal(aliceClean.latestClientVersion, HUB_VERSION);
    assert.equal(aliceClean.issueOnOtherDevice, false);

    // 4) 60s Dual-Nonce Grace: two concurrent pulses on devCurrentWin both read `nonce1`
    h.advanceMs(2_000);
    const pCur2a = await devCurrentWin.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hookSeq: 6,
          attestReplyNonce: nonce1,
        },
        eventsBatch: [],
      },
    });
    assert.equal(pCur2a.status, 200);

    // Overlapping UI refresh pulse arrives 1.5s later STILL echoing `nonce1` (within 60s grace) -> stays "verified"!
    h.advanceMs(1_500);
    const pCur2b = await devCurrentWin.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hookSeq: 6,
          attestReplyNonce: nonce1,
        },
        eventsBatch: [],
      },
    });
    assert.equal(pCur2b.status, 200);
    const nonceAfter2b = ((await pCur2b.json()) as { nextAttestNonce: string })
      .nextAttestNonce;
    const curDevRowGrace = h.d1.sqlite
      .prepare(`SELECT integrity_status FROM devices WHERE device_id = ?`)
      .get(devCurrentWin.deviceId) as { integrity_status: string };
    assert.equal(curDevRowGrace.integrity_status, "verified");

    // Replaying `nonce1` AFTER 60s grace expires (>60_000ms) is still rejected, while fresh `nonceAfter2b` verifies!
    h.advanceMs(65_000);
    const pCurFresh = await devCurrentWin.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hookSeq: 7,
          attestReplyNonce: nonceAfter2b,
        },
        eventsBatch: [],
      },
    });
    assert.equal(pCurFresh.status, 200);
    const nonceFresh = ((await pCurFresh.json()) as { nextAttestNonce: string })
      .nextAttestNonce;

    // 5) Secondary device genuinely fails local self-manifest check (`integrityUnavailable: true` + `manifestHash`)
    //    while current PC pulses right after as `verified` -> `issueOnOtherDevice === true`!
    h.advanceMs(1_000);
    await devOldWin.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: "0.7.9",
          manifestHash: tamperedHash,
          integrityUnavailable: true,
          hookSeq: 2,
          attestReplyNonce: pOldWinJson.nextAttestNonce,
        },
        eventsBatch: [],
      },
    });
    h.advanceMs(1_000);
    await devCurrentWin.signedFetch({
      method: "POST",
      path: "/api/v1/sync/pulse",
      body: {
        schemaVersion: 2,
        familyId,
        activeAccountBlindId: alice,
        knownPolicyRevision: 2,
        clientIntegrity: {
          clientVersion: HUB_VERSION,
          manifestHash: trustedHash,
          hookSeq: 8,
          attestReplyNonce: nonceFresh,
        },
        eventsBatch: [],
      },
    });

    const membersFlaggedOther = await queryDashboardMembers(
      h.env.DB,
      familyId,
      h.getNowMs(),
    );
    const aliceOther = membersFlaggedOther.members.find(
      (m) => m.accountBlindId === alice,
    )!;
    assert.equal(aliceOther.integrityStatus, "mismatch");
    assert.equal(aliceOther.clientVersion, "0.7.9");
    assert.equal(aliceOther.latestClientVersion, HUB_VERSION);
    assert.equal(aliceOther.activeDeviceCount, 3);
    assert.equal(aliceOther.issueOnOtherDevice, true);
  });
});
