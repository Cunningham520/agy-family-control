// Pure Node 22+ built-in `node:sqlite` (`DatabaseSync`) adapter:
//   1. 4-method portable async SQL adapter (`all`, `get`, `run`, `batch`)
//   2. Full Cloudflare `D1Database`-compatible wrapper (`prepare`, `batch`, `exec`)
//   3. Automatic idempotent `0001..latest` migration runner + WAL + `busy_timeout = 5000`
// Zero external npm dependencies.

import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MIGRATIONS_DIR = resolve(__dirname, "..", "..", "cf-hub", "migrations");

let cachedSqliteModule = null;

/**
 * Loads `node:sqlite` while suppressing Node 22's noisy `ExperimentalWarning: SQLite`
 * stderr banner without hiding any other warnings.
 */
export async function loadNodeSqlite() {
  if (cachedSqliteModule) return cachedSqliteModule;
  const origEmitWarning = process.emitWarning;
  process.emitWarning = function filteredEmitWarning(warning, ...rest) {
    const msg = typeof warning === "string" ? warning : warning?.message || "";
    const name = typeof warning === "string" ? String(rest[0] || "") : warning?.name || "";
    if (name === "ExperimentalWarning" && /SQLite/i.test(msg)) {
      return;
    }
    return origEmitWarning.call(this, warning, ...rest);
  };
  try {
    cachedSqliteModule = await import("node:sqlite");
    return cachedSqliteModule;
  } finally {
    process.emitWarning = origEmitWarning;
  }
}

function normalizeParam(value) {
  if (value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

/**
 * Applies all `*.sql` migrations in lexical order idempotently using `_agy_migrations`.
 */
export function applyMigrationsSync(sqlite, migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _agy_migrations (
      filename      TEXT PRIMARY KEY,
      applied_at_ms INTEGER NOT NULL
    )
  `);

  const appliedRows = sqlite
    .prepare("SELECT filename FROM _agy_migrations")
    .all();
  const applied = new Set(appliedRows.map((r) => String(r.filename)));

  const files = readdirSync(migrationsDir)
    .filter((f) => /^\d+_.*\.sql$/i.test(f))
    .sort((a, b) => a.localeCompare(b));

  const newlyApplied = [];
  for (const filename of files) {
    if (applied.has(filename)) continue;
    const sqlText = readFileSync(join(migrationsDir, filename), "utf8");
    sqlite.exec("BEGIN IMMEDIATE");
    try {
      sqlite.exec(sqlText);
      sqlite
        .prepare("INSERT INTO _agy_migrations (filename, applied_at_ms) VALUES (?, ?)")
        .run(filename, Date.now());
      sqlite.exec("COMMIT");
      newlyApplied.push(filename);
    } catch (err) {
      try {
        sqlite.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure if transaction already closed
      }
      throw new Error(
        `Failed applying migration ${filename}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return newlyApplied;
}

/**
 * Opens a `node:sqlite` `DatabaseSync` with WAL + `busy_timeout = 5000` and exposes the
 * 4-method portable async adapter (`all`, `get`, `run`, `batch`) matching Cloudflare D1.
 */
export async function createSqliteAdapter(dbPath = ":memory:") {
  const { DatabaseSync } = await loadNodeSqlite();
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ":memory:") {
    db.exec(
      "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;",
    );
  }

  return {
    raw: db,
    async all(sql, params = []) {
      const stmt = db.prepare(sql);
      const bound = params.map(normalizeParam);
      const rows = bound.length > 0 ? stmt.all(...bound) : stmt.all();
      return rows.map((r) => ({ ...r }));
    },
    async get(sql, params = []) {
      const stmt = db.prepare(sql);
      const bound = params.map(normalizeParam);
      const row = bound.length > 0 ? stmt.get(...bound) : stmt.get();
      return row ? { ...row } : null;
    },
    async run(sql, params = []) {
      const stmt = db.prepare(sql);
      const bound = params.map(normalizeParam);
      const res = bound.length > 0 ? stmt.run(...bound) : stmt.run();
      return { changes: Number(res?.changes ?? 0) };
    },
    async batch(statements = []) {
      if (!Array.isArray(statements) || statements.length === 0) return [];
      const results = [];
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const s of statements) {
          const stmt = db.prepare(s.sql);
          const bound = (s.params || []).map(normalizeParam);
          const res = bound.length > 0 ? stmt.run(...bound) : stmt.run();
          results.push({ changes: Number(res?.changes ?? 0) });
        }
        db.exec("COMMIT");
        return results;
      } catch (err) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // Ignore rollback error if transaction already closed
        }
        throw err;
      }
    },
    checkpoint() {
      if (dbPath !== ":memory:") {
        try {
          db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
        } catch {
          // Best-effort WAL checkpoint
        }
      }
    },
    close() {
      this.checkpoint();
      db.close();
    },
  };
}

class NodeD1PreparedStatement {
  constructor(sqlite, sqlText, boundValues = []) {
    this.sqlite = sqlite;
    this.sqlText = sqlText;
    this.boundValues = boundValues;
  }

  bind(...values) {
    return new NodeD1PreparedStatement(
      this.sqlite,
      this.sqlText,
      values.map(normalizeParam),
    );
  }

  async first(colName) {
    const res = await this.all();
    const firstRow = res.results?.[0] ?? null;
    if (!firstRow) return null;
    if (typeof colName === "string") {
      return firstRow[colName] ?? null;
    }
    return firstRow;
  }

  async all() { return this.allSync(); }

  allSync() {
    const stmt = this.sqlite.prepare(this.sqlText);
    const rows =
      this.boundValues.length > 0
        ? stmt.all(...this.boundValues)
        : stmt.all();
    return {
      success: true,
      results: rows.map((r) => ({ ...r })),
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

  async run() { return this.runSync(); }

  runSync() {
    const stmt = this.sqlite.prepare(this.sqlText);
    const res =
      this.boundValues.length > 0
        ? stmt.run(...this.boundValues)
        : stmt.run();
    const changes = Number(res?.changes ?? 0);
    return {
      success: true,
      results: [],
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: 0,
        rows_written: changes,
        last_row_id: Number(res?.lastInsertRowid ?? 0),
        changed_db: changes > 0,
        changes,
      },
    };
  }

  async raw() {
    const res = await this.all();
    return (res.results ?? []).map((r) => Object.values(r));
  }
}

/**
 * Creates a full Cloudflare `D1Database`-compatible handle backed by Node 22 `node:sqlite`,
 * auto-applying `packages/cf-hub/migrations/0001..latest.sql`.
 */
export async function createD1SqliteAdapter({
  dbPath = ":memory:",
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  autoMigrate = true,
} = {}) {
  const adapter = await createSqliteAdapter(dbPath);
  const sqlite = adapter.raw;
  const appliedMigrations = autoMigrate
    ? applyMigrationsSync(sqlite, migrationsDir)
    : [];

  return {
    adapter,
    sqlite,
    appliedMigrations,
    prepare(query) {
      return new NodeD1PreparedStatement(sqlite, query, []);
    },
    async batch(statements = []) {
      if (!Array.isArray(statements) || statements.length === 0) return [];
      sqlite.exec("SAVEPOINT d1_node_batch");
      try {
        const out = [];
        for (const st of statements) {
          const trimmed = String(st.sqlText || "").trim().toUpperCase();
          if (trimmed.startsWith("SELECT") || /\bRETURNING\b/i.test(trimmed)) {
            out.push(st.allSync());
          } else {
            out.push(st.runSync());
          }
        }
        sqlite.exec("RELEASE SAVEPOINT d1_node_batch");
        return out;
      } catch (err) {
        try {
          sqlite.exec("ROLLBACK TO SAVEPOINT d1_node_batch");
          sqlite.exec("RELEASE SAVEPOINT d1_node_batch");
        } catch {
          // Ignore savepoint rollback failure
        }
        throw err;
      }
    },
    async exec(query) {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    checkpoint() {
      adapter.checkpoint();
    },
    close() {
      adapter.close();
    },
  };
}
