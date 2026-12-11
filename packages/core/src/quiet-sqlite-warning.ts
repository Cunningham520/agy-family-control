/**
 * Suppresses Node.js 22.x `ExperimentalWarning` specifically for built-in `node:sqlite`
 * without hiding any other warnings, and provides lazy sync/async loaders for `node:sqlite`.
 */

import { createRequire } from "node:module";

export type NodeSqliteModule = typeof import("node:sqlite");

type EmitWarningFn = typeof process.emitWarning & {
  __agyFcSqliteQuiet?: boolean;
};

let cachedSqlite: NodeSqliteModule | null = null;

/**
 * Installs a narrowly scoped filter on `process.emitWarning` that suppresses ONLY
 * `ExperimentalWarning` messages referencing SQLite. Idempotent and safe to call repeatedly.
 */
export function suppressSqliteExperimentalWarning(
  proc: { emitWarning?: typeof process.emitWarning } | undefined = globalThis.process,
): boolean {
  if (!proc || typeof proc.emitWarning !== "function") {
    return false;
  }
  const current = proc.emitWarning as EmitWarningFn;
  if (current.__agyFcSqliteQuiet) {
    return true;
  }

  const origEmitWarning = current;
  const wrapped: EmitWarningFn = function agyFcQuietSqliteEmitWarning(
    this: unknown,
    warning: string | Error,
    ...args: unknown[]
  ) {
    const msg =
      typeof warning === "string"
        ? warning
        : String((warning as { message?: unknown })?.message ?? "");
    const firstArg = args[0];
    const type =
      typeof firstArg === "string"
        ? firstArg
        : String(
            (firstArg && typeof firstArg === "object"
              ? (firstArg as { type?: unknown }).type
              : "") ||
              (warning instanceof Error ? warning.name : ""),
          );
    if (type === "ExperimentalWarning" && /sqlite/i.test(msg)) {
      return;
    }
    return (origEmitWarning as (...a: unknown[]) => unknown).call(
      this,
      warning,
      ...args,
    );
  } as EmitWarningFn;

  wrapped.__agyFcSqliteQuiet = true;
  proc.emitWarning = wrapped;
  return true;
}

suppressSqliteExperimentalWarning();

/**
 * Synchronously loads built-in `node:sqlite` after ensuring its `ExperimentalWarning` is suppressed.
 */
export function loadSqliteSync(): NodeSqliteModule {
  suppressSqliteExperimentalWarning();
  if (!cachedSqlite) {
    const req = createRequire(import.meta.url);
    cachedSqlite = req("node:sqlite") as NodeSqliteModule;
  }
  return cachedSqlite;
}

/**
 * Asynchronously loads built-in `node:sqlite` after ensuring its `ExperimentalWarning` is suppressed.
 */
export async function loadSqliteAsync(): Promise<NodeSqliteModule> {
  suppressSqliteExperimentalWarning();
  if (!cachedSqlite) {
    cachedSqlite = await import("node:sqlite");
  }
  return cachedSqlite;
}
