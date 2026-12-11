/**
 * Zero-dependency leaf module for synchronous `<1ms` reading of Antigravity `app_storage.json`
 * and `${PLUGIN_DATA}/active-identity.json` (`03-P1-3`).
 *
 * STRICT MODULE BOUNDARY:
 *   - Imports ONLY Node built-ins (`node:crypto`, `node:fs`, `node:os`, `node:path`).
 *   - NEVER imports `node:sqlite`, `node:net`, `zod`, `ls-client.ts`, or `schemas.ts`!
 *   - Designed so `packages/hooks/src/hook-runner.ts` achieves `<25ms` cold start.
 */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface AppStorageFastOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly platform?: NodeJS.Platform;
}

export interface AppStorageAccountInfo {
  readonly localIdentityFingerprint: string | null;
  readonly mtimeMs: number | null;
  readonly storagePath: string;
}

export type FastAccountRuntimeMode =
  | "local_only"
  | "signed_out"
  | "personal_bypass"
  | "authorized_family"
  | "restricted_family";

export interface FastActiveIdentitySnapshot {
  readonly localFingerprint: string | null;
  readonly accountBlindId: string | null;
  readonly mode: FastAccountRuntimeMode;
  readonly detectedAtMs: number;
  readonly appStorageMtimeMs: number | null;
  readonly sealMac?: string;
}

const VALID_MODES = new Set<FastAccountRuntimeMode>([
  "local_only",
  "signed_out",
  "personal_bypass",
  "authorized_family",
  "restricted_family",
]);

const MAX_ACTIVE_IDENTITY_BYTES = 16 * 1024;
const ACTIVE_IDENTITY_FILE = "active-identity.json";

function stableStringifyMinimal(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringifyMinimal(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringifyMinimal(v)}`)
    .join(",")}}`;
}

function verifyActiveIdentitySealFast(
  sealKey: Uint8Array | Buffer,
  identity: FastActiveIdentitySnapshot,
): boolean {
  const macHex = identity.sealMac;
  if (typeof macHex !== "string" || !/^[0-9a-f]{64}$/.test(macHex)) {
    return false;
  }
  const fields = {
    localFingerprint: identity.localFingerprint ?? null,
    accountBlindId: identity.accountBlindId ?? null,
    mode: identity.mode,
    detectedAtMs: identity.detectedAtMs,
    appStorageMtimeMs: identity.appStorageMtimeMs ?? null,
  };
  const canonical = `agy-fc-seal-v1|active-identity|${stableStringifyMinimal(fields)}`;
  const expectedHex = createHmac("sha256", sealKey)
    .update(canonical, "utf8")
    .digest("hex");
  try {
    return timingSafeEqual(
      Buffer.from(expectedHex, "hex"),
      Buffer.from(macHex, "hex"),
    );
  } catch {
    return false;
  }
}

/**
 * Resolves the platform-canonical Antigravity `app_storage.json` path without pulling heavy core dependencies.
 */
export function resolveAntigravityAppStoragePathFast(
  opts?: AppStorageFastOptions,
): string {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const envHome =
    platform === "win32"
      ? (env.USERPROFILE?.trim() || env.HOME?.trim())
      : (env.HOME?.trim() || env.USERPROFILE?.trim());
  const home = opts?.userHomeDir ?? envHome ?? os.homedir();

  if (typeof env.AGY_FC_APP_STORAGE_PATH === "string" && env.AGY_FC_APP_STORAGE_PATH.trim().length > 0) {
    return env.AGY_FC_APP_STORAGE_PATH.trim();
  }
  if (opts?.appDataDir) {
    return path.join(opts.appDataDir, "Antigravity", "app_storage.json");
  }
  if (platform === "win32") {
    const appData = env.APPDATA?.trim() || path.join(home, "AppData", "Roaming");
    return path.join(appData, "Antigravity", "app_storage.json");
  }
  if (platform === "darwin") {
    return path.join(
      home,
      "Library",
      "Application Support",
      "Antigravity",
      "app_storage.json",
    );
  }
  const xdgConfig = env.XDG_CONFIG_HOME?.trim() || path.join(home, ".config");
  return path.join(xdgConfig, "Antigravity", "app_storage.json");
}

/**
 * Synchronously reads Antigravity `app_storage.json` (`<0.2ms`) and returns ONLY
 * its salted local SHA-256 fingerprint + `mtimeMs`, immediately zeroing transient buffers.
 */
export function readAppStorageAccountInfoFastSync(
  opts?: AppStorageFastOptions,
): AppStorageAccountInfo {
  const storagePath = resolveAntigravityAppStoragePathFast(opts);
  if (!fs.existsSync(storagePath)) {
    return { localIdentityFingerprint: null, mtimeMs: null, storagePath };
  }

  try {
    const stat = fs.statSync(storagePath);
    const mtimeMs = Number.isFinite(stat.mtimeMs)
      ? Math.trunc(stat.mtimeMs)
      : null;
    const parsed = JSON.parse(fs.readFileSync(storagePath, "utf8")) as Record<
      string,
      unknown
    >;
    const rawUser =
      (typeof parsed["agy.onboarding.lastLoginUsername"] === "string"
        ? parsed["agy.onboarding.lastLoginUsername"]
        : null) ??
      (typeof parsed["jetski.onboarding.lastLoginUsername"] === "string"
        ? parsed["jetski.onboarding.lastLoginUsername"]
        : null);

    if (!rawUser || !rawUser.includes("@")) {
      return { localIdentityFingerprint: null, mtimeMs, storagePath };
    }
    const buf = Buffer.from(
      `agy-fc-local-fp-v1:${rawUser.trim().toLowerCase()}`,
      "utf8",
    );
    try {
      const localIdentityFingerprint = createHash("sha256")
        .update(buf)
        .digest("hex");
      return { localIdentityFingerprint, mtimeMs, storagePath };
    } finally {
      buf.fill(0);
    }
  } catch {
    return { localIdentityFingerprint: null, mtimeMs: null, storagePath };
  }
}

/**
 * Synchronously reads and optionally verifies `${PLUGIN_DATA}/active-identity.json`
 * with zero `zod`, `node:sqlite`, or `node:net` dependencies.
 */
export function readActiveIdentityFastSync(
  pluginDataDir: string,
  sealKey?: Uint8Array | Buffer | null,
): { identity: FastActiveIdentitySnapshot | null; tampered: boolean } {
  try {
    const filePath = path.join(pluginDataDir, ACTIVE_IDENTITY_FILE);
    if (!fs.existsSync(filePath)) {
      return { identity: null, tampered: false };
    }
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > MAX_ACTIVE_IDENTITY_BYTES) {
      return { identity: null, tampered: false };
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<
      string,
      unknown
    > | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { identity: null, tampered: false };
    }
    if (
      typeof parsed.mode !== "string" ||
      !VALID_MODES.has(parsed.mode as FastAccountRuntimeMode) ||
      typeof parsed.detectedAtMs !== "number" ||
      !Number.isFinite(parsed.detectedAtMs)
    ) {
      return { identity: null, tampered: false };
    }
    const identity: FastActiveIdentitySnapshot = {
      localFingerprint:
        typeof parsed.localFingerprint === "string"
          ? parsed.localFingerprint
          : null,
      accountBlindId:
        typeof parsed.accountBlindId === "string" ? parsed.accountBlindId : null,
      mode: parsed.mode as FastAccountRuntimeMode,
      detectedAtMs: Math.trunc(parsed.detectedAtMs),
      appStorageMtimeMs:
        typeof parsed.appStorageMtimeMs === "number" &&
        Number.isFinite(parsed.appStorageMtimeMs)
          ? Math.trunc(parsed.appStorageMtimeMs)
          : null,
      ...(typeof parsed.sealMac === "string" ? { sealMac: parsed.sealMac } : {}),
    };
    if (sealKey && sealKey.byteLength === 32) {
      if (!verifyActiveIdentitySealFast(sealKey, identity)) {
        return { identity: null, tampered: true };
      }
    }
    return { identity, tampered: false };
  } catch {
    return { identity: null, tampered: false };
  }
}
