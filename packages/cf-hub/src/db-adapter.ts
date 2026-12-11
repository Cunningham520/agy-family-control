/**
 * Portable 4-method async SQL adapter (`all`, `get`, `run`, `batch`) unifying
 * Cloudflare D1 and Node 22+ `node:sqlite`, plus strict schema-migration error detection
 * so operational DB failures are never silently swallowed.
 */

export interface SqlBatchStatement {
  sql: string;
  params?: unknown[];
}

export interface SqlRunOutcome {
  changes: number;
}

export interface SqlAdapter {
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  run(sql: string, params?: unknown[]): Promise<SqlRunOutcome>;
  batch(statements: SqlBatchStatement[]): Promise<SqlRunOutcome[]>;
}

/**
 * Returns true ONLY for SQLite/D1 schema-lag errors (`no such table`, `no such column`,
 * `has no column named`). Real operational errors (e.g., `SQLITE_BUSY`, constraint
 * violations, transient D1 disconnects) MUST return false so callers rethrow them!
 */
export function isMissingSchemaError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : String(err ?? "");
  return /no such (?:table|column)|has no column named|duplicate column name/i.test(
    msg,
  );
}

/**
 * Wraps a Cloudflare `D1Database` (or Node D1-compatible adapter) into the minimal
 * portable 4-method `SqlAdapter` interface.
 */
export function createD1SqlAdapter(db: D1Database): SqlAdapter {
  return {
    async all<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<T[]> {
      const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
      const res = await stmt.all<T>();
      return res.results ?? [];
    },
    async get<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<T | null> {
      const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
      return await stmt.first<T>();
    },
    async run(sql: string, params: unknown[] = []): Promise<SqlRunOutcome> {
      const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
      const res = await stmt.run();
      return { changes: Number(res.meta?.changes ?? 0) };
    },
    async batch(statements: SqlBatchStatement[]): Promise<SqlRunOutcome[]> {
      if (statements.length === 0) return [];
      const prepared = statements.map((s) =>
        s.params && s.params.length > 0
          ? db.prepare(s.sql).bind(...s.params)
          : db.prepare(s.sql),
      );
      const outcomes = await db.batch(prepared);
      return outcomes.map((o) => ({ changes: Number(o.meta?.changes ?? 0) }));
    },
  };
}
