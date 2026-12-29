#!/usr/bin/env node
// Cross-OS zero-dependency online backup tool for self-hosted Node 22+ SQLite + multi-family DO state.
// Uses SQLite `VACUUM INTO` for consistent live snapshots without stopping the server,
// verifies `PRAGMA integrity_check` on every snapshot, and writes `SHA256SUMS.txt`.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

let cachedSqliteModule = null;

async function loadNodeSqlite() {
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

function sqlStringLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sha256File(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function backupOneDatabaseSync(DatabaseSync, srcPath, destPath) {
  if (existsSync(destPath)) {
    throw new Error(`Refusing to overwrite existing backup snapshot: ${destPath}`);
  }
  mkdirSync(dirname(destPath), { recursive: true });
  const src = new DatabaseSync(srcPath);
  try {
    src.exec("PRAGMA busy_timeout = 5000;");
    src.exec(`VACUUM INTO ${sqlStringLiteral(destPath)};`);
  } finally {
    src.close();
  }
  const verify = new DatabaseSync(destPath, { readOnly: true });
  try {
    const rows = verify.prepare("PRAGMA integrity_check;").all();
    const ok =
      rows.length === 1 &&
      String(rows[0]?.integrity_check ?? "").toLowerCase() === "ok";
    if (!ok) {
      throw new Error(
        `Integrity check failed for ${destPath}: ${JSON.stringify(rows)}`,
      );
    }
  } finally {
    verify.close();
  }
}

/**
 * Performs a consistent online backup of the main Hub SQLite DB and all `do-state/do-*.db` files.
 */
export async function backupNodeSqlite({
  dbPath,
  outDir,
  doStateDir = undefined,
}) {
  if (!dbPath || typeof dbPath !== "string") {
    throw new Error("Missing required dbPath");
  }
  if (!outDir || typeof outDir !== "string") {
    throw new Error("Missing required outDir");
  }
  const resolvedDbPath = resolve(dbPath);
  if (!existsSync(resolvedDbPath)) {
    throw new Error(`Main SQLite database not found: ${resolvedDbPath}`);
  }
  const resolvedOutDir = resolve(outDir);
  const resolvedDoDir = doStateDir
    ? resolve(doStateDir)
    : join(dirname(resolvedDbPath), "do-state");

  const { DatabaseSync } = await loadNodeSqlite();
  mkdirSync(resolvedOutDir, { recursive: true });

  const files = [];
  const mainName = basename(resolvedDbPath);
  const mainDest = join(resolvedOutDir, mainName);
  backupOneDatabaseSync(DatabaseSync, resolvedDbPath, mainDest);
  files.push({ relPath: mainName, destPath: mainDest, sha256: sha256File(mainDest) });

  if (existsSync(resolvedDoDir)) {
    const doEntries = readdirSync(resolvedDoDir, { withFileTypes: true })
      .filter((e) => e.isFile() && /^do-[a-z0-9_-]+\.db$/i.test(e.name))
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of doEntries) {
      const srcFile = join(resolvedDoDir, entry.name);
      const relPath = `do-state/${entry.name}`;
      const destFile = join(resolvedOutDir, "do-state", entry.name);
      backupOneDatabaseSync(DatabaseSync, srcFile, destFile);
      files.push({ relPath, destPath: destFile, sha256: sha256File(destFile) });
    }
  }

  const checksumsPath = join(resolvedOutDir, "SHA256SUMS.txt");
  const lines = files.map((f) => `${f.sha256}  ${f.relPath}`).join("\n") + "\n";
  writeFileSync(checksumsPath, lines, "utf8");

  return {
    ok: true,
    dbPath: resolvedDbPath,
    doStateDir: resolvedDoDir,
    outDir: resolvedOutDir,
    checksumsPath,
    files: files.map(({ relPath, sha256 }) => ({ relPath, sha256 })),
  };
}

function parseCliArgs(argv) {
  let dbPath = process.env.DB_PATH || resolve(process.cwd(), "data", "agy-family-control.db");
  let outDir = "";
  let doStateDir = undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--db") {
      dbPath = argv[++i] || "";
    } else if (arg === "--out") {
      outDir = argv[++i] || "";
    } else if (arg === "--do-dir") {
      doStateDir = argv[++i] || "";
    } else if (arg === "-h" || arg === "--help") {
      console.log(
        "Usage: node scripts/backup-node-sqlite.mjs [--db <path>] [--out <dir>] [--do-dir <dir>]",
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (!outDir) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    outDir = resolve(process.cwd(), "backups", `agy-node-${stamp}`);
  }
  return { dbPath, outDir, doStateDir };
}

const isMain =
  Boolean(process.argv[1]) &&
  resolve(fileURLToPath(import.meta.url)).toLowerCase() ===
    resolve(process.argv[1]).toLowerCase();

if (isMain) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    const result = await backupNodeSqlite(args);
    console.log(
      `[backup-node-sqlite] Backed up ${result.files.length} SQLite database(s) -> ${result.outDir}`,
    );
    console.log(`[backup-node-sqlite] Wrote checksums -> ${result.checksumsPath}`);
  } catch (err) {
    console.error(
      "[backup-node-sqlite] Failed:",
      err instanceof Error ? err.message : String(err),
    );
    process.exit(1);
  }
}
