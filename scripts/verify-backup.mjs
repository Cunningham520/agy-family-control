#!/usr/bin/env node
/**
 * Verifies a Cloudflare D1 SQL backup export inside an isolated in-memory SQLite database.
 *
 * Requires Node.js >= 22.5.0 (built-in `node:sqlite` `DatabaseSync`).
 * Checks:
 *   1. Strict SHA-256 digest verification against `<export.sql>.sha256`
 *   2. Full SQL restore inside `:memory:` SQLite (never mutates any live database)
 *   3. `PRAGMA integrity_check` === 'ok'
 *   4. `PRAGMA foreign_key_check` === []
 *   5. Per-table row count summary across all user tables (dynamically covering 0001..latest migrations)
 *   6. Optional exact comparison against `[expected-counts.json]`
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MIGRATIONS_DIR = resolve(__dirname, '..', 'packages', 'cf-hub', 'migrations');

const BASE_KNOWN_D1_TABLES = [
  // 0001_init.sql
  'families',
  'family_accounts',
  'devices',
  'enrollment_codes',
  'member_quota_policies',
  'quota_override_grants',
  'usage_events',
  'usage_rollups_daily',
  'price_catalog',
  'pool_calibrations',
  // 0002_v2_family_upgrade.sql
  'family_v2_keys',
  'family_member_identities',
  'owner_sealed_model_usage',
  'quota_grant_meta',
  'quota_grant_votes',
  'chat_rooms',
  'chat_room_members',
  'chat_messages',
  'web_handoff_tokens',
  'web_member_sessions',
  // 0003_v4_family_upgrade.sql
  'device_bound_accounts',
  'family_key_versions',
  'chat_room_key_wraps',
  'owner_sealed_model_usage_v2',
  'pin_lockouts',
  'family_notification_webhooks',
  'admin_audit_events',
  // 0004_v5_roster_integrity_fairness.sql
  'policy_violation_alerts',
];

/**
 * Dynamically discovers all numbered SQL migration files (`0001_*.sql` .. latest) in sorted order.
 */
export function discoverMigrationFiles(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  const dir = resolve(migrationsDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^\d{4}_.+\.sql$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ name, path: join(dir, name) }));
}

/**
 * Computes the authoritative final table list across all discovered migrations (`0001..latest`)
 * by applying them in an isolated `:memory:` SQLite instance (accurately handling `DROP TABLE`
 * and `ALTER TABLE ... RENAME TO` migrations like `0006_v7_hardening_forensics.sql`).
 */
export function discoverSchemaTablesFromMigrations(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  const migrations = discoverMigrationFiles(migrationsDir);
  if (migrations.length === 0) {
    return [...BASE_KNOWN_D1_TABLES];
  }
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = OFF;');
    for (const mig of migrations) {
      db.exec(readFileSync(mig.path, 'utf8'));
    }
    const rows = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name ASC"
      )
      .all();
    return rows.map((row) => String(row.name));
  } finally {
    db.close();
  }
}

export const KNOWN_D1_TABLES = discoverSchemaTablesFromMigrations(DEFAULT_MIGRATIONS_DIR);

function parseSha256File(rawText) {
  const firstLine = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('#'));
  if (!firstLine) {
    throw new Error('SHA-256 checksum file is empty.');
  }
  const match = firstLine.match(/^([0-9a-fA-F]{64})(?:\s+.*)?$/);
  if (!match) {
    throw new Error(`Invalid SHA-256 checksum line: ${firstLine}`);
  }
  return match[1].toLowerCase();
}

function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

/**
 * Verifies a D1 SQL backup file in an isolated in-memory SQLite instance.
 */
export function verifyBackupSql({
  sqlPath,
  sha256Path = `${sqlPath}.sha256`,
  expectedCountsPath = null,
  writeReport = true,
} = {}) {
  if (!sqlPath) {
    throw new Error('Usage: node scripts/verify-backup.mjs <export.sql> [expected-counts.json]');
  }
  const resolvedSqlPath = resolve(sqlPath);
  const resolvedShaPath = resolve(sha256Path);

  if (!existsSync(resolvedSqlPath)) {
    throw new Error(`Backup SQL file not found: ${resolvedSqlPath}`);
  }
  if (!existsSync(resolvedShaPath)) {
    throw new Error(`SHA-256 checksum file not found: ${resolvedShaPath}`);
  }

  const sqlBytes = readFileSync(resolvedSqlPath);
  const sha256 = createHash('sha256').update(sqlBytes).digest('hex');
  const expectedSha256 = parseSha256File(readFileSync(resolvedShaPath, 'utf8'));
  assert.equal(sha256, expectedSha256, `Backup SHA-256 checksum mismatch (expected ${expectedSha256}, got ${sha256})`);

  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(sqlBytes.toString('utf8'));
    db.exec('PRAGMA foreign_keys = ON;');

    const integrityRow = db.prepare('PRAGMA integrity_check').get();
    const integrity = integrityRow?.integrity_check ?? null;
    assert.equal(integrity, 'ok', `SQLite PRAGMA integrity_check failed: ${JSON.stringify(integrityRow)}`);

    const fkViolations = db.prepare('PRAGMA foreign_key_check').all();
    assert.deepEqual(fkViolations, [], `SQLite PRAGMA foreign_key_check found ${fkViolations.length} violation(s)`);

    const discoveredRows = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name ASC"
      )
      .all();

    const discoveredNames = discoveredRows.map((row) => String(row.name));
    const counts = {};
    for (const tableName of discoveredNames) {
      const row = db.prepare(`SELECT COUNT(*) AS n FROM ${quoteIdent(tableName)}`).get();
      counts[tableName] = Number(row?.n ?? 0);
    }

    const knownTables = discoverSchemaTablesFromMigrations(DEFAULT_MIGRATIONS_DIR);
    const knownPresent = knownTables.filter((t) => Object.prototype.hasOwnProperty.call(counts, t));
    const knownMissing = knownTables.filter((t) => !Object.prototype.hasOwnProperty.call(counts, t));

    let expectedCountsMatch = null;
    if (expectedCountsPath) {
      const expectedCounts = JSON.parse(readFileSync(resolve(expectedCountsPath), 'utf8'));
      assert.deepEqual(counts, expectedCounts, 'Restored table row counts did not match expected-counts.json');
      expectedCountsMatch = true;
    }

    const report = {
      ok: true,
      sqlPath: resolvedSqlPath,
      sha256,
      integrity: 'ok',
      foreignKeys: 'ok',
      totalTables: discoveredNames.length,
      knownSchemaTablesPresent: knownPresent.length,
      knownSchemaTablesTotal: knownTables.length,
      missingKnownTables: knownMissing,
      counts,
      expectedCountsMatch,
      verifiedAtIso: new Date().toISOString(),
    };

    if (writeReport) {
      writeFileSync(`${resolvedSqlPath}.verified.json`, JSON.stringify(report, null, 2) + '\n', 'utf8');
    }

    return report;
  } finally {
    db.close();
  }
}

const isDirectCli = (() => {
  if (!process.argv[1]) return false;
  return resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(process.argv[1]).toLowerCase();
})();

if (isDirectCli) {
  const [sqlPath, expectedCountsPath] = process.argv.slice(2);
  try {
    const report = verifyBackupSql({
      sqlPath,
      expectedCountsPath: expectedCountsPath || null,
      writeReport: true,
    });
    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    console.error(`[verify-backup] FAIL: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
