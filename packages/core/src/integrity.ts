/**
 * v0.5.0 Plugin Integrity Verification, Fast Local Seal Key Store & Tamper State Helpers.
 *
 * Implements L1 (build-time `integrity-manifest.json` verification with `mtime + size` caching)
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
} from "./crypto-e2ee.ts";
import {
  Hex64Schema,
  NonNegativeSafeIntSchema,
  strictObject,
  type IntegrityStatus,
  type LocalConfig,
  type QuotaStateSnapshot,
} from "./schemas.ts";
import { atomicWriteFileSync } from "./win32-fs-safe.ts";

export const CORE_CLIENT_VERSION = "0.7.0";

export const TRACKED_INTEGRITY_FILES = [
  "plugin.json",
  "hooks.json",
  "mcp_config.json",
  "dist/hooks/hook-runner.mjs",
  "dist/hooks/sync-detached.mjs",
  "dist/mcp-app/server.mjs",
  "dist/mcp-app/app.html",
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
  readonly status: IntegrityStatus;
  readonly checkedAtMs: number;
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
  readonly mtimeMs: number;
  readonly size: number;
  readonly sha256: string;
}

const fileDigestCache = new Map<string, CachedFileDigest>();
const sealKeyReadCache = new Map<
  string,
  { mtimeMs: number; size: number; key: Buffer }
>();

/**
 * Clears in-memory `mtime + size` SHA-256 and seal-key caches (primarily for unit tests).
 */
export function clearIntegrityCache(): void {
  fileDigestCache.clear();
  sealKeyReadCache.clear();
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

async function computeFileSha256Cached(absPath: string): Promise<string | null> {
  try {
    const st = await fsp.stat(absPath);
    if (!st.isFile()) {
      return null;
    }
    const cached = fileDigestCache.get(absPath);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return cached.sha256;
    }
    const content = await fsp.readFile(absPath);
    const sha256 = createHash("sha256").update(content).digest("hex");
    fileDigestCache.set(absPath, {
      mtimeMs: st.mtimeMs,
      size: st.size,
      sha256,
    });
    return sha256;
  } catch {
    fileDigestCache.delete(absPath);
    return null;
  }
}

/**
 * Asynchronously verifies plugin core runtime files against `<pluginRootDir>/integrity-manifest.json`
 * with `mtime + size` caching (`<2ms` warm, `0ms` on synchronous hook hot path).
 *
 * - Always computes the live `manifestHash` over tracked files and `hooksConfigHash` over `hooks.json`.
 * - If any file differs from `integrity-manifest.json` or is missing -> `localMatchesManifest = false`, `status = "mismatch"`.
 * - If `integrity-manifest.json` is absent or malformed -> `status = "unknown"` (still reports live hashes so server can verify against whitelist).
 */
export async function verifyPluginIntegrity(
  pluginRootDir: string,
): Promise<PluginIntegrityResult> {
  const checkedAtMs = Date.now();
  const rootDir = path.resolve(pluginRootDir);
  const manifestPath = path.join(rootDir, INTEGRITY_MANIFEST_FILENAME);

  let manifest: IntegrityManifest | null = null;
  try {
    if (fs.existsSync(manifestPath)) {
      const parsed = JSON.parse(await fsp.readFile(manifestPath, "utf8")) as unknown;
      const validated = IntegrityManifestSchema.safeParse(parsed);
      if (validated.success) {
        manifest = validated.data;
      }
    }
  } catch {
    manifest = null;
  }

  const filesToHash = TRACKED_INTEGRITY_FILES;

  const actualFileHashes: Record<string, string> = {};
  const modifiedFiles: string[] = [];
  const missingFiles: string[] = [];

  await Promise.all(
    filesToHash.map(async (relPath) => {
      const absPath = path.resolve(rootDir, ...relPath.split("/"));
      const actual = await computeFileSha256Cached(absPath);
      if (!actual) {
        missingFiles.push(relPath);
        return;
      }
      actualFileHashes[relPath] = actual;
      if (manifest) {
        const expected = manifest.files[relPath];
        if (!expected || expected.toLowerCase() !== actual.toLowerCase()) {
          modifiedFiles.push(relPath);
        }
      }
    }),
  );

  modifiedFiles.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  missingFiles.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const hooksConfigHash =
    actualFileHashes["hooks.json"] ??
    (await computeFileSha256Cached(path.join(rootDir, "hooks.json")));

  const manifestHash =
    Object.keys(actualFileHashes).length > 0
      ? computeClientBuildHashFromMap(actualFileHashes)
      : createHash("sha256").update("agy-fc-empty-integrity-set", "utf8").digest("hex");

  if (!manifest) {
    return {
      version: CORE_CLIENT_VERSION,
      manifestHash,
      hooksConfigHash,
      expectedBuildHash: null,
      localMatchesManifest: false,
      modifiedFiles,
      missingFiles,
      status: "unknown",
      checkedAtMs,
    };
  }

  const expectedBuildHash = manifest.clientBuildHash.toLowerCase();
  const localMatchesManifest =
    modifiedFiles.length === 0 &&
    missingFiles.length === 0 &&
    manifestHash === expectedBuildHash;

  return {
    version: manifest.version,
    manifestHash,
    hooksConfigHash,
    expectedBuildHash,
    localMatchesManifest,
    modifiedFiles,
    missingFiles,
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
  try {
    const st = fs.statSync(keyPath);
    sealKeyReadCache.set(keyPath, {
      mtimeMs: st.mtimeMs,
      size: st.size,
      key: Buffer.from(sealKey),
    });
  } catch {
    sealKeyReadCache.delete(keyPath);
  }
}

/**
 * Synchronously reads `${PLUGIN_DATA}/local-seal.key` (`<0.1ms`, `mtime + size` cached).
 * Returns `null` when missing or malformed.
 */
export function readLocalSealKeySync(pluginDataDir: string): Buffer | null {
  const keyPath = resolveLocalSealKeyPath(pluginDataDir);
  try {
    if (!fs.existsSync(keyPath)) {
      sealKeyReadCache.delete(keyPath);
      return null;
    }
    const st = fs.statSync(keyPath);
    if (!st.isFile() || st.size > 256) {
      return null;
    }
    const cached = sealKeyReadCache.get(keyPath);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return cached.key;
    }
    const raw = fs.readFileSync(keyPath, "utf8").trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(raw)) {
      return null;
    }
    const key = Buffer.from(raw, "hex");
    sealKeyReadCache.set(keyPath, { mtimeMs: st.mtimeMs, size: st.size, key });
    return key;
  } catch {
    return null;
  }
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
    if (fs.existsSync(snapshotPath)) {
      const parsed = JSON.parse(
        fs.readFileSync(snapshotPath, "utf8"),
      ) as Record<string, unknown> | null;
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
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(
        fs.readFileSync(configPath, "utf8"),
      ) as Record<string, unknown> | null;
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
  if (existing) {
    return existing;
  }
  const generated = randomBytes(32);
  sealUnsignedLegacyStateFilesSync(pluginDataDir, generated);
  writeLocalSealKeySync(pluginDataDir, generated);
  return generated;
}

export function deleteLocalSealKeySync(pluginDataDir: string): void {
  const keyPath = resolveLocalSealKeyPath(pluginDataDir);
  sealKeyReadCache.delete(keyPath);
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
    if (!fs.existsSync(filePath)) {
      return { stateTamperCount: 0, lastTamperAtMs: null, lastDetailCode: null };
    }
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > 16 * 1024) {
      return { stateTamperCount: 0, lastTamperAtMs: null, lastDetailCode: null };
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<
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
    if (!fs.existsSync(hbPath)) {
      return null;
    }
    const st = fs.statSync(hbPath);
    if (!st.isFile() || st.size > 16 * 1024) {
      return null;
    }
    const parsed = JSON.parse(fs.readFileSync(hbPath, "utf8")) as Record<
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
