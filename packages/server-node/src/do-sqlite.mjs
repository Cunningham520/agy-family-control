// Node 22+ persistent SQLite-backed DurableObjectNamespace shim for `FamilyHubDO`.
// Zero external dependencies: wraps `node:sqlite` (`DatabaseSync`) with atomic
// `transactionSync` savepoints, persistent KV metadata, WebSocket tracking, and alarm runner.

import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadNodeSqlite } from "./db-sqlite.mjs";

function normalizeDoParam(v) {
  if (v === undefined) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  return v;
}

function sanitizeFamilyFilename(name) {
  return String(name || "default")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_")
    .slice(0, 80);
}

class NodeDurableObjectEntry {
  constructor({ name, sqlite, env, FamilyHubDOClass }) {
    this.name = name;
    this.sqlite = sqlite;
    this.scheduledAlarmMs = null;
    this.sockets = new Map();
    this.waitUntils = new Set();
    this._gate = Promise.resolve();

    // Persistent KV table for `ctx.storage.get/put/delete`
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS _agy_do_kv (
        k TEXT PRIMARY KEY,
        v TEXT NOT NULL
      )
    `);
    this.scheduledAlarmMs = this.sqlite.prepare("SELECT CAST(v AS INTEGER) AS due FROM _agy_do_kv WHERE k='alarm:due'").get()?.due ?? null;
    this.runningAlarm = false;
    // An older installation may have pending writes but no persisted alarm.
    if (this.scheduledAlarmMs === null && this.sqlite.prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='pending_d1_flush'"
    ).get()) this.scheduledAlarmMs = 0;

    this.id = {
      name,
      toString: () => `node-do:${name}`,
      equals: (other) => other?.toString?.() === `node-do:${name}`,
    };

    const sqlStorage = {
      exec: (query, ...bindings) => {
        const stmt = this.sqlite.prepare(query);
        const norm = bindings.map(normalizeDoParam);
        const upper = query.trim().toUpperCase();
        const isQuery =
          upper.startsWith("SELECT") ||
          upper.startsWith("PRAGMA") ||
          /\bRETURNING\b/i.test(query);
        const rows = isQuery
          ? norm.length > 0
            ? stmt.all(...norm).map((r) => ({ ...r }))
            : stmt.all().map((r) => ({ ...r }))
          : (() => {
              if (norm.length > 0) stmt.run(...norm);
              else stmt.run();
              return [];
            })();
        return {
          toArray: () => rows,
          one: () => rows[0],
          [Symbol.iterator]: () => rows[Symbol.iterator](),
        };
      },
    };

    let txDepth = 0;
    const storage = {
      sql: sqlStorage,
      get: async (key) => {
        const row = this.sqlite
          .prepare("SELECT v FROM _agy_do_kv WHERE k = ?")
          .get(String(key));
        if (!row) return undefined;
        try {
          return JSON.parse(String(row.v));
        } catch {
          return undefined;
        }
      },
      put: async (key, value) => {
        this.sqlite
          .prepare(
            "INSERT INTO _agy_do_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
          )
          .run(String(key), JSON.stringify(value));
      },
      delete: async (key) => {
        const res = this.sqlite
          .prepare("DELETE FROM _agy_do_kv WHERE k = ?")
          .run(String(key));
        return Number(res?.changes ?? 0) > 0;
      },
      setAlarm: async (scheduledTime) => {
        this.scheduledAlarmMs =
          typeof scheduledTime === "number"
            ? scheduledTime
            : scheduledTime.getTime();
        await storage.put("alarm:due", this.scheduledAlarmMs);
      },
      getAlarm: async () => this.scheduledAlarmMs,
      transactionSync: (fn) => {
        txDepth += 1;
        const sp = `do_tx_${txDepth}`;
        this.sqlite.exec(`SAVEPOINT ${sp}`);
        try {
          const result = fn();
          this.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
          return result;
        } catch (err) {
          try {
            this.sqlite.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
            this.sqlite.exec(`RELEASE SAVEPOINT ${sp}`);
          } catch {
            // Ignore rollback failure
          }
          throw err;
        } finally {
          txDepth -= 1;
        }
      },
    };

    const state = {
      id: this.id,
      storage,
      waitUntil: (promise) => {
        const tracked = Promise.resolve(promise)
          .catch(() => {})
          .finally(() => {
            this.waitUntils.delete(tracked);
          });
        this.waitUntils.add(tracked);
      },
      setWebSocketAutoResponse: () => {},
      acceptWebSocket: (ws, tags = []) => {
        this.sockets.set(ws, [...tags]);
      },
      getWebSockets: (tag) => {
        const active = [];
        for (const [ws, tags] of this.sockets.entries()) {
          if (ws.closed || ws.readyState === 3) {
            this.sockets.delete(ws);
            continue;
          }
          if (!tag || tags.includes(tag)) {
            active.push(ws);
          }
        }
        return active;
      },
      getTags: (ws) => this.sockets.get(ws) ?? [],
    };

    this.instance = new FamilyHubDOClass(state, env);
  }

  runExclusive(fn) {
    const next = this._gate.then(fn, fn);
    this._gate = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async drainWaitUntils() {
    while (this.waitUntils.size > 0) {
      const batch = Array.from(this.waitUntils);
      await Promise.allSettled(batch);
    }
  }

  async triggerAlarmIfDue(nowMs = Date.now(), force = false) {
    if (!force && (this.scheduledAlarmMs === null || this.scheduledAlarmMs > nowMs)) {
      return false;
    }
    if (!force && this.runningAlarm) return false;
    const ran = await this.runExclusive(async () => {
      if (!force && (this.scheduledAlarmMs === null || this.scheduledAlarmMs > nowMs)) {
        return false;
      }
      if (this.runningAlarm) return false;
      this.runningAlarm = true;
      this.scheduledAlarmMs = null;
      try {
        await this.instance.alarm();
        if (this.scheduledAlarmMs === null) this.sqlite.exec("DELETE FROM _agy_do_kv WHERE k='alarm:due'");
        return true;
      } catch (error) {
        this.scheduledAlarmMs = Math.min(this.scheduledAlarmMs ?? Infinity, nowMs + 30_000);
        this.sqlite.prepare("INSERT OR REPLACE INTO _agy_do_kv(k,v) VALUES('alarm:due',?)").run(String(this.scheduledAlarmMs));
        throw error;
      } finally {
        this.runningAlarm = false;
      }
    });
    // Mirror Cloudflare DO actor semantics: `waitUntil` background tasks (e.g. webhooks)
    // extend completion lifetime WITHOUT holding the exclusive actor input gate.
    if (ran) {
      await this.drainWaitUntils();
    }
    return ran;
  }

  close() {
    for (const ws of this.sockets.keys()) {
      try {
        ws.close(1001, "server_shutdown");
      } catch {
        // Ignore close error
      }
    }
    this.sockets.clear();
    try {
      this.sqlite.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // Ignore checkpoint error for in-memory DBs
    }
    this.sqlite.close();
  }
}

export async function createNodeFamilyHubNamespace({
  dataDir = ":memory:",
  FamilyHubDOClass,
}) {
  const { DatabaseSync } = await loadNodeSqlite();
  if (dataDir !== ":memory:") {
    mkdirSync(dataDir, { recursive: true });
  }

  const entries = new Map();
  let boundEnv = null;

  function getOrCreateEntry(name) {
    let entry = entries.get(name);
    if (!entry) {
      const dbPath =
        dataDir === ":memory:"
          ? ":memory:"
          : join(dataDir, `do-${sanitizeFamilyFilename(name)}.db`);
      const sqlite = new DatabaseSync(dbPath);
      if (dbPath !== ":memory:") {
        sqlite.exec(
          "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;",
        );
      }
      entry = new NodeDurableObjectEntry({
        name,
        sqlite,
        env: boundEnv,
        FamilyHubDOClass,
      });
      entries.set(name, entry);
    }
    return entry;
  }

  return {
    entries,
    bindEnv(env) {
      boundEnv = env;
      if (dataDir !== ":memory:") {
        for (const file of readdirSync(dataDir, {withFileTypes:true})) {
          if (!file.isFile() || !/^do-[a-z0-9_-]+\.db$/.test(file.name)) continue;
          const saved = new DatabaseSync(join(dataDir, file.name), {readOnly:true});
          try {
            if (!saved.prepare("SELECT 1 FROM sqlite_master WHERE name='_agy_do_kv'").get()) continue;
            const value = saved.prepare("SELECT v FROM _agy_do_kv WHERE k='meta:family_id'").get()?.v;
            if (!value) continue;
            const name = JSON.parse(value);
            if (typeof name === 'string' && `do-${sanitizeFamilyFilename(name)}.db` === file.name) getOrCreateEntry(name);
          } finally { saved.close(); }
        }
      }
    },
    idFromName(name) {
      return {
        name,
        toString: () => `node-do:${name}`,
        equals: (other) => other?.toString?.() === `node-do:${name}`,
      };
    },
    get(id) {
      const name = id?.name ?? String(id).replace(/^node-do:/, "");
      const entry = getOrCreateEntry(name);
      return {
        id: entry.id,
        name,
        fetch: async (input, init) => {
          const req =
            input instanceof Request ? input : new Request(String(input), init);
          return await entry.runExclusive(() => entry.instance.fetch(req));
        },
      };
    },
    async runDueAlarms(nowMs = Date.now(), force = false) {
      let ran = 0;
      let firstError;
      for (const entry of entries.values()) {
        try {
          if (await entry.triggerAlarmIfDue(nowMs, force)) ran++;
        } catch (error) { firstError ??= error; }
      }
      if (firstError) throw firstError;
      return ran;
    },
    async drainAllWaitUntils() {
      for (const entry of entries.values()) {
        await entry.drainWaitUntils();
      }
    },
    close() {
      for (const entry of entries.values()) {
        entry.close();
      }
      entries.clear();
    },
  };
}
