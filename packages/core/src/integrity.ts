/**
 * v0.5.0 Plugin Integrity Verification, Fast Local Seal Key Store & Tamper State Helpers.
 *
 * Implements L1 (build-time `integrity-manifest.json` verification with `file identity and timestamp` caching)
 * and L2/L4 local seal/tamper persistence designed for `<0.3ms` synchronous Hook verification
 * without spawning PowerShell on hot paths.
 */

import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  computeStateSealMac,
  extractConfigSecurityFields,
  extractQuotaStateSecurityFields,
  verifyStateSealMac,
} from "./crypto-e2ee.ts";
import {
  Hex64Schema,
  NonNegativeSafeIntSchema,
  strictObject,
  type IntegrityStatus,
  type LocalConfig,
  type QuotaStateSnapshot,
} from "./schemas.ts";
import {
  atomicWriteFileSync,
  defaultFastStateRetryDelays,
  readBoundedUtf8FileSync,
  WIN32_FS_RETRY_DELAYS_MS,
  withWindowsFsRetry,
  withWindowsFsRetrySync,
} from "./win32-fs-safe.ts";

export const CORE_CLIENT_VERSION = "0.9.1";

export const TRACKED_INTEGRITY_FILES = [
  "plugin.json",
  "hooks.json",
  "mcp_config.json",
  "dist/hooks/hook-runner.mjs",
  "dist/hooks/sync-detached.mjs",
  "dist/mcp-app/server.mjs",
  "dist/mcp-app/app.html",
  "dist/cli/agy-family-control.mjs",
  "sidecars/monitor/main.mjs",
  "sidecars/monitor/composer-hud-bridge.mjs",
  "sidecars/monitor/composer-hud-client.js",
  "sidecars/monitor/win32-toast.mjs",
  "sidecars/monitor/win32-vote-popup.mjs",
  "sidecars/monitor/sidecar.json",
] as const;

export const INTEGRITY_MANIFEST_FILENAME = "integrity-manifest.json";
export const LOCAL_SEAL_KEY_FILENAME = "local-seal.key";
export const TAMPER_STATE_FILENAME = "tamper-state.json";
export const ACTIVE_IDENTITY_FILENAME = "active-identity.json";
export const HOOK_HEARTBEAT_FILENAME = "hook-heartbeat.json";
export const UPDATE_STATE_FILENAME = "update-state.json";
const UPDATE_STATE_MAX_AGE_MS = 7 * 24 * 3600_000;
const STALE_UPGRADE_DIR_AGE_MS = 15 * 60_000;
const UPGRADE_TEMP_DIR_PREFIXES = [".agy-stage-", ".agy-previous-", ".agy-prev-"] as const;

export const IntegrityManifestSchema = strictObject({
  version: z.string().min(1).max(32),
  generatedAtMs: NonNegativeSafeIntSchema,
  files: z.record(z.string().min(1).max(160), Hex64Schema),
  clientBuildHash: Hex64Schema,
});
export type IntegrityManifest = z.infer<typeof IntegrityManifestSchema>;

export interface PluginIntegrityResult {
  readonly version: string;
  readonly manifestHash: string;
  readonly hooksConfigHash: string | null;
  readonly expectedBuildHash: string | null;
  readonly localMatchesManifest: boolean;
  readonly modifiedFiles: string[];
  readonly missingFiles: string[];
  readonly actualFileHashes?: Record<string, string>;
  readonly status: IntegrityStatus;
  readonly checkedAtMs: number;
}

export interface PersistedUpdateState {
  readonly status: "in_progress" | "incomplete";
  readonly fromVersion: string;
  readonly fromBuildHash: string | null;
  readonly fromFiles: Record<string, string>;
  readonly targetVersion: string;
  readonly targetBuildHash: string;
  readonly targetFiles: Record<string, string>;
  readonly startedAtMs: number;
  readonly updatedAtMs: number;
  readonly attempts: number;
  readonly lastErrorCode?: string | null;
  readonly sealMac?: string;
}

export interface IncompleteUpdateEvaluation {
  readonly isIncompleteUpdate: boolean;
  readonly fromVersion?: string;
  readonly targetVersion?: string;
  readonly targetBuildHash?: string;
  readonly attempts?: number;
  readonly updatedAtMs?: number;
}

export interface LocalTamperState {
  readonly stateTamperCount: number;
  readonly lastTamperAtMs: number | null;
  readonly lastDetailCode: string | null;
}

export interface PersistedHookHeartbeat {
  readonly version: string;
  readonly hookSeq: number;
  readonly lastTriggeredAtMs: number;
  readonly lastEvent: string;
  readonly pid: number;
  readonly sealMac?: string;
}

interface CachedFileDigest {
  readonly stamp: string;
  readonly expected?: string;
  readonly sha256: string;
}

const fileDigestCache = new Map<string, CachedFileDigest>();

export function clearIntegrityCache(): void {
  fileDigestCache.clear();
}

/**
 * Canonical `clientBuildHash` formula shared identically between `scripts/generate-integrity-manifest.mjs`
 * and runtime `verifyPluginIntegrity()`.
 */
export function computeClientBuildHashFromMap(
  files: Readonly<Record<string, string>>,
): string {
  const canonicalLines = Object.keys(files)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((relPath) => `${relPath}:${files[relPath]!.toLowerCase()}\n`)
    .join("");
  return createHash("sha256").update(canonicalLines, "utf8").digest("hex");
}

// Release checksums stay byte-exact. A working tree may have converted line
// endings. Accept a text variant only if it reproduces the manifest digest.
function runtimeDigest(content: Buffer, expected?: string): string {
  const sha = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
  const actual = sha(content);
  if (!expected || actual === expected) return actual;
  const text = content.toString("utf8");
  if (!Buffer.from(text).equals(content)) return actual;
  const lf = text.replace(/\r\n/g, "\n");
  return sha(lf) === expected || sha(lf.replace(/\n/g, "\r\n")) === expected ? expected : actual;
}

async function computeFileSha256Cached(absPath: string, expected: string | undefined,
  platform: NodeJS.Platform): Promise<string | null> {
  const stamp = async () => {
    const st = await fsp.stat(absPath, {bigint:true});
    if (!st.isFile()) throw Object.assign(new Error("Not a runtime file"), {code:"ENOENT"});
    // Replacement files can have identical sizes and restored mtimes. Include
    // inode/file ID and nanosecond change time (including on APFS and Linux).
    return [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs, st.birthtimeNs].join(":");
  };
  const check = async () => {
    const before = await stamp();
    const cached = fileDigestCache.get(absPath);
    if (cached?.stamp === before && cached.expected === expected) return cached.sha256;
    const content = await fsp.readFile(absPath);
    if (before !== await stamp()) throw Object.assign(new Error("File changed during check"), {code:"EBUSY"});
    const sha256 = runtimeDigest(content, expected);
    fileDigestCache.set(absPath, {stamp: before, expected, sha256});
    return sha256;
  };
  try {
    return await withWindowsFsRetry(check, platform === "win32" ? [15, 30, 60] : [10]);
  } catch (err) {
    fileDigestCache.delete(absPath);
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

/**
 * Asynchronously verifies plugin core runtime files against `<pluginRootDir>/integrity-manifest.json`
 * with `file identity and timestamp` caching (`<2ms` warm, `0ms` on synchronous hook hot path).
 *
 * - Always computes the live `manifestHash` over tracked files and `hooksConfigHash` over `hooks.json`.
 * - If any file differs from `integrity-manifest.json` or is missing -> `localMatchesManifest = false`, `status = "mismatch"`.
 * - If `integrity-manifest.json` is absent or malformed -> `status = "unknown"` (still reports live hashes so server can verify against whitelist).
 */
export async function verifyPluginIntegrity(
  pluginRootDir: string,
  platform: NodeJS.Platform = process.platform,
): Promise<PluginIntegrityResult> {
  const checkedAtMs = Date.now();
  const rootDir = path.resolve(pluginRootDir);
  const manifestPath = path.join(rootDir, INTEGRITY_MANIFEST_FILENAME);

  let manifest: IntegrityManifest | null = null;
  try {
    if (fs.existsSync(manifestPath)) {
      const text = await withWindowsFsRetry(() => fsp.readFile(manifestPath, "utf8"), platform === "win32" ? [15,30,60] : [10]);
      const parsed = JSON.parse(text.replace(/^\uFEFF/, "")) as unknown;
      const validated = IntegrityManifestSchema.safeParse(parsed);
      if (validated.success) {
        manifest = validated.data;
      }
    }
  } catch {
    manifest = null;
  }

  const filesToHash = TRACKED_INTEGRITY_FILES;

  let unreadable = false;
  const actualFileHashes: Record<string, string> = {};
  const modifiedFiles: string[] = [];
  const missingFiles: string[] = [];

  await Promise.all(
    filesToHash.map(async (relPath) => {
      const absPath = path.resolve(rootDir, ...relPath.split("/"));
      const expected = manifest?.files[relPath]?.toLowerCase();
      let actual: string | null;
      try {
        actual = await computeFileSha256Cached(absPath, expected, platform);
      } catch {
        unreadable = true;
        return;
      }
      if (!actual) {
        missingFiles.push(relPath);
        return;
      }
      actualFileHashes[relPath] = actual;
      if (manifest) {
        if (!expected || expected.toLowerCase() !== actual.toLowerCase()) {
          modifiedFiles.push(relPath);
        }
      }
    }),
  );

  modifiedFiles.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  missingFiles.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const hooksConfigHash = actualFileHashes["hooks.json"] ?? null;

  const manifestHash =
    Object.keys(actualFileHashes).length > 0
      ? computeClientBuildHashFromMap(actualFileHashes)
      : createHash("sha256").update("agy-fc-empty-integrity-set", "utf8").digest("hex");

  if (!manifest || (unreadable && !missingFiles.length && !modifiedFiles.length)) {
    return {
      version: CORE_CLIENT_VERSION,
      manifestHash,
      hooksConfigHash,
      expectedBuildHash: null,
      localMatchesManifest: false,
      modifiedFiles,
      missingFiles,
      actualFileHashes,
      status: "unknown",
      checkedAtMs,
    };
  }

  const expectedBuildHash = manifest.clientBuildHash.toLowerCase();
  const localMatchesManifest =
    modifiedFiles.length === 0 &&
    missingFiles.length === 0 &&
    computeClientBuildHashFromMap(manifest.files) === expectedBuildHash &&
    manifestHash === expectedBuildHash;

  return {
    version: manifest.version,
    manifestHash,
    hooksConfigHash,
    expectedBuildHash,
    localMatchesManifest,
    modifiedFiles,
    missingFiles,
    actualFileHashes,
    status: localMatchesManifest ? "verified" : "mismatch",
    checkedAtMs,
  };
}

// ============================================================================
// Fast Synchronous Local Seal Key Store (`${PLUGIN_DATA}/local-seal.key`)
// ============================================================================

export function resolveLocalSealKeyPath(pluginDataDir: string): string {
  return path.join(pluginDataDir, LOCAL_SEAL_KEY_FILENAME);
}

/**
 * Persists a 32-byte derived `K_seal` atomically in `${PLUGIN_DATA}/local-seal.key`
 * so synchronous lifecycle hooks (`hook-runner.ts`) can run `HMAC-SHA256` verification in `<0.3ms`
 * without ever spawning Win32 PowerShell on the hot path.
 */
export function writeLocalSealKeySync(
  pluginDataDir: string,
  sealKey: Uint8Array | Buffer,
): void {
  if (sealKey.byteLength !== 32) {
    throw new Error(`Expected 32-byte local seal key, got ${sealKey.byteLength}`);
  }
  const keyPath = resolveLocalSealKeyPath(pluginDataDir);
  const encoded = Buffer.from(sealKey).toString("hex");
  atomicWriteFileSync(keyPath, `${encoded}\n`);
  try {
    fs.chmodSync(keyPath, 0o600);
  } catch {
    // Best-effort POSIX permission tightening (Windows relies on per-user ACL)
  }
}

// Seal keys are tiny and may be rotated by another process without changing
// size or mtime. Never cache them or return a shared mutable Buffer.
export function readLocalSealKeySync(pluginDataDir: string): Buffer | null {
  const keyPath = resolveLocalSealKeyPath(pluginDataDir);
  const content = readBoundedUtf8FileSync(
    keyPath,
    256,
    defaultFastStateRetryDelays(),
  );
  if (content === null) {
    return null;
  }
  const raw = content.trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(raw) ? Buffer.from(raw, "hex") : null;
}

/**
 * One-time atomic migration helper (`P0-8`): seals any pre-existing unsigned v0.4
 * `quota-state.json` and `config.json` BEFORE `local-seal.key` becomes visible on disk,
 * preventing false-positive `quota_state_seal_stripped` alerts during v0.4 -> v0.5+/v0.7 upgrades.
 */
export function sealUnsignedLegacyStateFilesSync(
  pluginDataDir: string,
  sealKey: Uint8Array | Buffer,
): { sealedQuotaState: boolean; sealedConfig: boolean } {
  let sealedQuotaState = false;
  let sealedConfig = false;
  if (sealKey.byteLength !== 32 || !fs.existsSync(pluginDataDir)) {
    return { sealedQuotaState, sealedConfig };
  }

  const snapshotPath = path.join(pluginDataDir, "quota-state.json");
  try {
    const snapshotRaw = readBoundedUtf8FileSync(
      snapshotPath,
      512 * 1024,
      defaultFastStateRetryDelays(),
    );
    if (snapshotRaw !== null) {
      const parsed = JSON.parse(snapshotRaw) as Record<string, unknown> | null;
      if (
        parsed &&
        typeof parsed === "object" &&
        !Array.isArray(parsed) &&
        typeof parsed.sealMac !== "string" &&
        typeof parsed.mode === "string"
      ) {
        const sealMac = computeStateSealMac(
          sealKey,
          "quota-state",
          extractQuotaStateSecurityFields(parsed as unknown as QuotaStateSnapshot),
        );
        atomicWriteFileSync(
          snapshotPath,
          JSON.stringify({ ...parsed, sealMac }, null, 2),
        );
        sealedQuotaState = true;
      }
    }
  } catch {
    // Non-fatal legacy migration attempt
  }

  const configPath = path.join(pluginDataDir, "config.json");
  try {
    const configRaw = readBoundedUtf8FileSync(
      configPath,
      64 * 1024,
      defaultFastStateRetryDelays(),
    );
    if (configRaw !== null) {
      const parsed = JSON.parse(configRaw) as Record<string, unknown> | null;
      if (
        parsed &&
        typeof parsed === "object" &&
        !Array.isArray(parsed) &&
        typeof parsed.sealMac !== "string" &&
        typeof parsed.deviceId === "string"
      ) {
        const sealMac = computeStateSealMac(
          sealKey,
          "config",
          extractConfigSecurityFields(parsed as unknown as LocalConfig),
        );
        atomicWriteFileSync(
          configPath,
          JSON.stringify({ ...parsed, sealMac }, null, 2),
        );
        sealedConfig = true;
      }
    }
  } catch {
    // Non-fatal legacy migration attempt
  }

  return { sealedQuotaState, sealedConfig };
}

/**
 * Ensures a device-local 32-byte seal key exists in air-gapped local mode when no family vault is configured.
 * Atomically seals pre-existing unsigned v0.4 `quota-state.json` / `config.json` BEFORE writing `local-seal.key`
 * so concurrent hooks never flag a false-positive `quota_state_seal_stripped` tamper event (`P0-8`).
 */
export function ensureLocalSealKeySync(pluginDataDir: string): Buffer {
  const existing = readLocalSealKeySync(pluginDataDir);
  if (existing) return existing;
  // Hook workers and MCP can initialize the same installation concurrently.
  // Serialize the unsigned migration and publication of its key as a single operation.
  fs.mkdirSync(pluginDataDir, {recursive:true, mode:0o700});
  const keyPath = resolveLocalSealKeyPath(pluginDataDir);
  const lock = keyPath + ".init";
  const sleep = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      fs.mkdirSync(lock, {mode:0o700});
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const winner = readLocalSealKeySync(pluginDataDir);
      if (winner) return winner;
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 60_000) fs.rmdirSync(lock);
      } catch { /* another worker released it */ }
      Atomics.wait(sleep, 0, 0, 5);
      continue;
    }
    try {
      const winner = readLocalSealKeySync(pluginDataDir);
      if (winner) return winner;
      if (fs.existsSync(keyPath)) throw new Error("Existing local seal key unreadable");
      const generated = randomBytes(32);
      sealUnsignedLegacyStateFilesSync(pluginDataDir, generated);
      writeLocalSealKeySync(pluginDataDir, generated);
      return generated;
    } finally {
      try { fs.rmdirSync(lock); } catch { /* stale lock expires */ }
    }
  }
  throw new Error("Local seal initialization busy");
}

export function deleteLocalSealKeySync(pluginDataDir: string): void {
  const keyPath = resolveLocalSealKeyPath(pluginDataDir);
  try {
    if (fs.existsSync(keyPath)) {
      fs.unlinkSync(keyPath);
    }
  } catch {
    // Best-effort cleanup
  }
}

// ============================================================================
// Local Tamper State & Hook Heartbeat Readers (`${PLUGIN_DATA}/tamper-state.json`)
// ============================================================================

export function resolveTamperStatePath(pluginDataDir: string): string {
  return path.join(pluginDataDir, TAMPER_STATE_FILENAME);
}

export function readLocalTamperStateSync(pluginDataDir: string): LocalTamperState {
  const filePath = resolveTamperStatePath(pluginDataDir);
  try {
    const content = readBoundedUtf8FileSync(
      filePath,
      16 * 1024,
      defaultFastStateRetryDelays(),
    );
    if (content === null) {
      return { stateTamperCount: 0, lastTamperAtMs: null, lastDetailCode: null };
    }
    const parsed = JSON.parse(content) as Record<
      string,
      unknown
    > | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { stateTamperCount: 0, lastTamperAtMs: null, lastDetailCode: null };
    }
    return {
      stateTamperCount:
        typeof parsed.stateTamperCount === "number" &&
        Number.isInteger(parsed.stateTamperCount) &&
        parsed.stateTamperCount >= 0
          ? parsed.stateTamperCount
          : 0,
      lastTamperAtMs:
        typeof parsed.lastTamperAtMs === "number" &&
        Number.isFinite(parsed.lastTamperAtMs)
          ? Math.trunc(parsed.lastTamperAtMs)
          : null,
      lastDetailCode:
        typeof parsed.lastDetailCode === "string"
          ? parsed.lastDetailCode.slice(0, 128)
          : null,
    };
  } catch {
    return { stateTamperCount: 0, lastTamperAtMs: null, lastDetailCode: null };
  }
}

export function recordLocalTamperEventSync(
  pluginDataDir: string,
  detailCode: string,
  nowMs: number = Date.now(),
): LocalTamperState {
  const current = readLocalTamperStateSync(pluginDataDir);
  const next: LocalTamperState = {
    stateTamperCount: current.stateTamperCount + 1,
    lastTamperAtMs: Math.trunc(nowMs),
    lastDetailCode: detailCode.slice(0, 128),
  };
  try {
    if (fs.existsSync(pluginDataDir)) {
      atomicWriteFileSync(resolveTamperStatePath(pluginDataDir), JSON.stringify(next));
    }
  } catch {
    // Non-fatal
  }
  return next;
}

/**
 * Clears recovered local tamper state (`tamper-state.json`) once seals and manifest files
 * have been re-verified cleanly (`P0-8` non-sticky tamper recovery).
 */
export function clearRecoveredTamperState(
  pluginDataDir: string,
): LocalTamperState {
  const clean: LocalTamperState = {
    stateTamperCount: 0,
    lastTamperAtMs: null,
    lastDetailCode: null,
  };
  const filePath = resolveTamperStatePath(pluginDataDir);
  try {
    if (fs.existsSync(filePath)) {
      atomicWriteFileSync(filePath, JSON.stringify(clean));
    }
  } catch {
    // Best-effort clear
  }
  return clean;
}

export function readHookHeartbeatSync(
  pluginDataDir: string,
): PersistedHookHeartbeat | null {
  const hbPath = path.join(pluginDataDir, HOOK_HEARTBEAT_FILENAME);
  try {
    const content = readBoundedUtf8FileSync(
      hbPath,
      16 * 1024,
      defaultFastStateRetryDelays(),
    );
    if (content === null) {
      return null;
    }
    const parsed = JSON.parse(content) as Record<
      string,
      unknown
    > | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const lastTriggeredAtMs =
      typeof parsed.lastTriggeredAtMs === "number" &&
      Number.isFinite(parsed.lastTriggeredAtMs)
        ? Math.trunc(parsed.lastTriggeredAtMs)
        : 0;
    const hookSeq =
      typeof parsed.hookSeq === "number" &&
      Number.isInteger(parsed.hookSeq) &&
      parsed.hookSeq >= 0
        ? parsed.hookSeq
        : 0;
    return {
      version: typeof parsed.version === "string" ? parsed.version : CORE_CLIENT_VERSION,
      hookSeq,
      lastTriggeredAtMs,
      lastEvent: typeof parsed.lastEvent === "string" ? parsed.lastEvent : "",
      pid: typeof parsed.pid === "number" ? parsed.pid : 0,
      ...(typeof parsed.sealMac === "string" ? { sealMac: parsed.sealMac } : {}),
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Transactional Update Marker & Stale Upgrade Temp Dir Cleanup (`v0.8.5`)
// ============================================================================

const PersistedUpdateStateSchema = strictObject({
  status: z.enum(["in_progress", "incomplete"]),
  fromVersion: z.string().min(1).max(32),
  fromBuildHash: Hex64Schema.nullable(),
  fromFiles: z.record(z.string().min(1).max(160), Hex64Schema),
  targetVersion: z.string().min(1).max(32),
  targetBuildHash: Hex64Schema,
  targetFiles: z.record(z.string().min(1).max(160), Hex64Schema),
  startedAtMs: NonNegativeSafeIntSchema,
  updatedAtMs: NonNegativeSafeIntSchema,
  attempts: z.number().int().min(1).max(100),
  lastErrorCode: z.string().max(64).nullable().optional(),
  sealMac: Hex64Schema.optional(),
});

export function resolveUpdateStatePath(pluginDataDir: string): string {
  return path.join(pluginDataDir, UPDATE_STATE_FILENAME);
}

function extractUpdateStateSecurityFields(
  state: Omit<PersistedUpdateState, "sealMac">,
): Record<string, unknown> {
  return {
    status: state.status,
    fromVersion: state.fromVersion,
    fromBuildHash: state.fromBuildHash,
    fromFiles: state.fromFiles,
    targetVersion: state.targetVersion,
    targetBuildHash: state.targetBuildHash,
    targetFiles: state.targetFiles,
    startedAtMs: state.startedAtMs,
    updatedAtMs: state.updatedAtMs,
    attempts: state.attempts,
    lastErrorCode: state.lastErrorCode ?? null,
  };
}

/**
 * Persists an HMAC-sealed update transaction record (`update-state.json`) capturing
 * the exact tracked file hashes of BOTH the previous and verified target official releases.
 */
export function writeUpdateTransactionStateSync(
  pluginDataDir: string,
  state: Omit<PersistedUpdateState, "sealMac">,
): PersistedUpdateState {
  fs.mkdirSync(pluginDataDir, { recursive: true, mode: 0o700 });
  const sealKey = readLocalSealKeySync(pluginDataDir);
  const sealMac = sealKey
    ? computeStateSealMac(sealKey, "update-state", extractUpdateStateSecurityFields(state))
    : undefined;
  const persisted: PersistedUpdateState = {
    ...state,
    ...(sealMac ? { sealMac } : {}),
  };
  const filePath = resolveUpdateStatePath(pluginDataDir);
  atomicWriteFileSync(filePath, JSON.stringify(persisted, null, 2));
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Best-effort POSIX permission tightening
  }
  return persisted;
}

/**
 * Reads and verifies `update-state.json`. When `local-seal.key` exists, requires a valid
 * constant-time HMAC seal so tampered or forged update markers are strictly rejected.
 */
export function readUpdateTransactionStateSync(
  pluginDataDir: string,
): PersistedUpdateState | null {
  const filePath = resolveUpdateStatePath(pluginDataDir);
  try {
    const content = readBoundedUtf8FileSync(
      filePath,
      64 * 1024,
      process.platform === "win32" ? WIN32_FS_RETRY_DELAYS_MS : [],
    );
    if (content === null) return null;
    const raw = JSON.parse(content) as unknown;
    const parsed = PersistedUpdateStateSchema.safeParse(raw);
    if (!parsed.success) return null;
    const data = parsed.data;
    const sealKey = readLocalSealKeySync(pluginDataDir);
    if (sealKey) {
      if (
        !data.sealMac ||
        !verifyStateSealMac(
          sealKey,
          "update-state",
          extractUpdateStateSecurityFields(data),
          data.sealMac,
        )
      ) {
        return null;
      }
    }
    return data;
  } catch {
    return null;
  }
}

export function clearUpdateTransactionStateSync(pluginDataDir: string): void {
  const filePath = resolveUpdateStatePath(pluginDataDir);
  try {
    if (fs.existsSync(filePath)) {
      withWindowsFsRetrySync(() => fs.unlinkSync(filePath));
    }
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Cryptographically verifies whether a `mismatch` result is caused by an interrupted
 * official one-click update rather than file tampering:
 *   1. A valid (HMAC-sealed when `local-seal.key` exists) `update-state.json` must be present.
 *   2. Every single tracked core file on disk must match EITHER the recorded `fromFiles`
 *      hash OR the verified official `targetFiles` hash (zero unknown/modified files).
 *
 * Any file hash outside `{fromFiles[f], targetFiles[f]}` fails this check and remains
 * flagged as a genuine integrity mismatch.
 */
export function evaluateIncompleteUpdate(
  pluginDataDir: string | undefined,
  integrityResult: PluginIntegrityResult | null | undefined,
  pluginRootDir?: string,
  nowMs: number = Date.now(),
): IncompleteUpdateEvaluation {
  if (
    !pluginDataDir ||
    !integrityResult ||
    integrityResult.status !== "mismatch" ||
    integrityResult.missingFiles.length > 0 ||
    !integrityResult.actualFileHashes
  ) {
    return { isIncompleteUpdate: false };
  }
  const tx = readUpdateTransactionStateSync(pluginDataDir);
  if (!tx) return { isIncompleteUpdate: false };
  if (nowMs - tx.updatedAtMs > UPDATE_STATE_MAX_AGE_MS || tx.updatedAtMs > nowMs + 60_000) {
    return { isIncompleteUpdate: false };
  }

  for (const relPath of TRACKED_INTEGRITY_FILES) {
    const actual = integrityResult.actualFileHashes[relPath]?.toLowerCase();
    const fromHash = tx.fromFiles[relPath]?.toLowerCase();
    const targetHash = tx.targetFiles[relPath]?.toLowerCase();
    if (!actual || (!fromHash && !targetHash)) {
      return { isIncompleteUpdate: false };
    }
    if (actual === fromHash || actual === targetHash) {
      continue;
    }
    // Tolerate CRLF/LF line-ending variance against the recorded official hash only if exact after EOL conversion.
    if (pluginRootDir) {
      try {
        const content = fs.readFileSync(path.resolve(pluginRootDir, ...relPath.split("/")));
        const matchesFrom = Boolean(fromHash && runtimeDigest(content, fromHash) === fromHash);
        const matchesTarget = Boolean(targetHash && runtimeDigest(content, targetHash) === targetHash);
        if (matchesFrom || matchesTarget) {
          continue;
        }
      } catch {
        return { isIncompleteUpdate: false };
      }
    }
    return { isIncompleteUpdate: false };
  }

  return {
    isIncompleteUpdate: true,
    fromVersion: tx.fromVersion,
    targetVersion: tx.targetVersion,
    targetBuildHash: tx.targetBuildHash,
    attempts: tx.attempts,
    updatedAtMs: tx.updatedAtMs,
  };
}

function directoryHasOnlyEmptySubdirs(dirPath: string): { empty: boolean; looksLikePluginBundle: boolean; hasReparse: boolean } {
  let empty = true;
  let looksLikePluginBundle = false;
  let hasReparse = false;
  const pluginMarkers = new Set(["plugin.json", "integrity-manifest.json", "dist", "sidecars", "_pruned"]);

  const walk = (current: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      empty = false;
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (depth === 0 && pluginMarkers.has(entry.name.toLowerCase())) {
        looksLikePluginBundle = true;
      }
      if (entry.isSymbolicLink()) {
        hasReparse = true;
        empty = false;
        return;
      }
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else {
        empty = false;
      }
    }
  };
  walk(dirPath, 0);
  return { empty, looksLikePluginBundle, hasReparse };
}

/**
 * Cross-OS best-effort cleanup of leftover `.agy-stage-*`, `.agy-previous-*`, and `.agy-prev-*`
 * directories left next to an installation or in its parent `config/` directory.
 * Always skips symlinks/reparse points and never removes non-plugin directories containing files.
 */
export function cleanupStaleUpgradeTempDirs(
  pluginRootDir: string,
  opts?: {
    readonly forceCleanPluginDirs?: boolean;
    readonly maxAgeMs?: number;
    readonly nowMs?: number;
  },
): number {
  const nowMs = opts?.nowMs ?? Date.now();
  const maxAgeMs = opts?.maxAgeMs ?? STALE_UPGRADE_DIR_AGE_MS;
  const resolvedRoot = path.resolve(pluginRootDir);
  const parentDir = path.dirname(resolvedRoot);
  const grandParentDir = path.dirname(parentDir);
  const searchRoots = new Set<string>([parentDir]);
  if (path.basename(parentDir).toLowerCase() === "plugins" && grandParentDir && grandParentDir !== parentDir) {
    searchRoots.add(grandParentDir);
  }

  let removed = 0;
  for (const root of searchRoots) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const lowerName = entry.name.toLowerCase();
      if (!UPGRADE_TEMP_DIR_PREFIXES.some((prefix) => lowerName.startsWith(prefix))) {
        continue;
      }
      const fullPath = path.join(root, entry.name);
      if (path.resolve(fullPath).toLowerCase() === resolvedRoot.toLowerCase()) {
        continue;
      }
      let lst: fs.Stats;
      try {
        lst = fs.lstatSync(fullPath);
      } catch {
        continue;
      }
      if (!lst.isDirectory() || lst.isSymbolicLink()) {
        continue;
      }
      const inspection = directoryHasOnlyEmptySubdirs(fullPath);
      if (inspection.hasReparse) {
        continue;
      }
      const isStaleAge = nowMs - lst.mtimeMs >= maxAgeMs;
      const canRemove =
        inspection.empty ||
        (inspection.looksLikePluginBundle && (Boolean(opts?.forceCleanPluginDirs) || isStaleAge));
      if (!canRemove) {
        continue;
      }
      try {
        fs.rmSync(fullPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 });
        removed++;
      } catch {
        // Best-effort only: ignore temporarily locked remnants
      }
    }
  }
  return removed;
}
