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
import {
  defaultFastStateRetryDelays,
  readBoundedUtf8FileSync,
  readBoundedUtf8FileWithMetaSync,
} from "./win32-fs-safe.ts";

export type AppStorageSurface = "desktop" | "ide" | "cli";

export type IdeStateRowReader = (
  dbPath: string,
) => ReadonlyArray<{ readonly key: string; readonly value: unknown }>;

export interface AppStorageFastOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly platform?: NodeJS.Platform;
  readonly ideStateDbPath?: string;
  /** Optional injected SQLite reader (supplied by `ls-client.ts`, omitted in zero-SQLite `hook-runner.ts`). */
  readonly ideStateReader?: IdeStateRowReader;
}

export interface AppStorageAccountInfo {
  readonly localIdentityFingerprint: string | null;
  readonly mtimeMs: number | null;
  readonly storagePath: string;
  readonly activeSurface?: AppStorageSurface;
  readonly ideStatePath?: string | null;
  readonly ideMtimeMs?: number | null;
  readonly surfaceFingerprints?: {
    readonly desktop: string | null;
    readonly ide: string | null;
  };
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

const IDE_USER_DATA_DIR_NAMES = ["Antigravity IDE", "Antigravity"] as const;
const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmailFast(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.trim().toLowerCase();
  return BASIC_EMAIL_RE.test(clean) ? clean : null;
}

/**
 * Computes the salted local SHA-256 identity fingerprint for a normalized email
 * and immediately zeroes transient UTF-8 buffers.
 */
export function hashLocalIdentityFingerprintSync(rawEmail: unknown): string | null {
  const email = normalizeEmailFast(rawEmail);
  if (!email) return null;
  const buf = Buffer.from(`agy-fc-local-fp-v1:${email}`, "utf8");
  try {
    return createHash("sha256").update(buf).digest("hex");
  } finally {
    buf.fill(0);
  }
}

function safeFileMtimeMs(filePath: string): number | null {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;
    return Number.isFinite(stat.mtimeMs) ? Math.trunc(stat.mtimeMs) : null;
  } catch {
    return null;
  }
}

function safeSqliteWithWalMtimeMs(dbPath: string): number | null {
  const baseMtime = safeFileMtimeMs(dbPath);
  if (baseMtime === null) return null;
  const walMtime = safeFileMtimeMs(`${dbPath}-wal`);
  return walMtime !== null && walMtime > baseMtime ? walMtime : baseMtime;
}

/**
 * Resolves platform-canonical Antigravity 2.x standalone IDE & 1.x VS Code fork
 * `User/globalStorage/state.vscdb` candidate paths (Windows, macOS, Linux).
 */
export function resolveIdeStateDbPathsFast(
  opts?: AppStorageFastOptions,
): string[] {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const envHome =
    platform === "win32"
      ? (env.USERPROFILE?.trim() || env.HOME?.trim())
      : (env.HOME?.trim() || env.USERPROFILE?.trim());
  const home = opts?.userHomeDir ?? envHome ?? os.homedir();

  const out: string[] = [];
  const pushUnique = (p: string | undefined) => {
    if (!p) return;
    const trimmed = p.trim();
    if (!trimmed) return;
    const key = platform === "win32" ? trimmed.toLowerCase() : trimmed;
    if (!out.some((x) => (platform === "win32" ? x.toLowerCase() : x) === key)) {
      out.push(trimmed);
    }
  };

  pushUnique(opts?.ideStateDbPath);
  pushUnique(env.AGY_FC_IDE_STATE_DB_PATH);

  if (opts?.appDataDir) {
    for (const dir of IDE_USER_DATA_DIR_NAMES) {
      pushUnique(path.join(opts.appDataDir, dir, "User", "globalStorage", "state.vscdb"));
    }
    return out;
  }

  if (platform === "win32") {
    const appData = env.APPDATA?.trim() || path.join(home, "AppData", "Roaming");
    for (const dir of IDE_USER_DATA_DIR_NAMES) {
      pushUnique(path.join(appData, dir, "User", "globalStorage", "state.vscdb"));
    }
    return out;
  }

  if (platform === "darwin") {
    for (const dir of IDE_USER_DATA_DIR_NAMES) {
      pushUnique(
        path.join(home, "Library", "Application Support", dir, "User", "globalStorage", "state.vscdb"),
      );
    }
    return out;
  }

  const xdgConfig = env.XDG_CONFIG_HOME?.trim() || path.join(home, ".config");
  for (const dir of IDE_USER_DATA_DIR_NAMES) {
    pushUnique(path.join(xdgConfig, dir, "User", "globalStorage", "state.vscdb"));
  }
  return out;
}

function decodeIdeValueString(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "string") return raw;
  if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) {
    return Buffer.from(raw).toString("utf8");
  }
  return String(raw);
}

/**
 * Extracts normalized active email from Antigravity 2.x standalone IDE `state.vscdb`
 * `ItemTable` keys (`google.google-antigravity` & `antigravityAuthStatus`).
 * Callers must immediately hash and discard the returned string.
 */
export function extractEmailFromIdeStateValues(
  readValue: (key: string) => unknown,
): string | null {
  const parseJsonObj = (key: string): Record<string, unknown> | null => {
    const raw = decodeIdeValueString(readValue(key));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };

  const extState = parseJsonObj("google.google-antigravity");
  if (extState) {
    let storage: Record<string, unknown> | null = null;
    const rawStorage = extState["antigravity-storage"];
    if (typeof rawStorage === "string") {
      try {
        const parsed = JSON.parse(rawStorage) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          storage = parsed as Record<string, unknown>;
        }
      } catch {
        storage = null;
      }
    } else if (rawStorage && typeof rawStorage === "object" && !Array.isArray(rawStorage)) {
      storage = rawStorage as Record<string, unknown>;
    }

    const storageAccount =
      storage?.account && typeof storage.account === "object" && !Array.isArray(storage.account)
        ? (storage.account as Record<string, unknown>)
        : null;
    const extAccount =
      extState.account && typeof extState.account === "object" && !Array.isArray(extState.account)
        ? (extState.account as Record<string, unknown>)
        : null;

    const email = normalizeEmailFast(
      storage?.["agy.onboarding.lastLoginUsername"] ??
        storage?.["jetski.onboarding.lastLoginUsername"] ??
        storage?.["agy.auth.email"] ??
        storage?.email ??
        storage?.userEmail ??
        storageAccount?.email ??
        extState["agy.onboarding.lastLoginUsername"] ??
        extState["jetski.onboarding.lastLoginUsername"] ??
        extState["agy.auth.email"] ??
        extState.email ??
        extAccount?.email,
    );
    if (email) return email;
  }

  const authStatus = parseJsonObj("antigravityAuthStatus");
  if (authStatus) {
    const acc =
      authStatus.account && typeof authStatus.account === "object" && !Array.isArray(authStatus.account)
        ? (authStatus.account as Record<string, unknown>)
        : null;
    const email = normalizeEmailFast(authStatus.email ?? acc?.email);
    if (email) return email;
  }

  return null;
}

export const CLI_PROBE_LOCK_FILENAME = ".cli-probe.lock";
export const CLI_PROBE_TOKEN_ENV = "AGY_FC_CLI_PROBE_TOKEN";

export const SURFACE_SCOPED_PLUGIN_DATA_RE =
  /(?:^|[\\/])(?:antigravity(?:-(?:cli|ide|acp|remote))?|(?:agy-sessions|\.gemini[\\/]sessions)[\\/][a-f0-9]{32})[\\/]plugin_data[\\/]agy-family-control[\\/]*$/i;

const EXPLICIT_CLI_ACP_PLUGIN_DATA_RE =
  /(?:^|[\\/])(?:antigravity-(?:cli|acp)|(?:agy-sessions|\.gemini[\\/]sessions)[\\/][a-f0-9]{32})[\\/]plugin_data(?:[\\/]|$)/i;
const EXPLICIT_CLI_ACP_PLUGIN_DATA_ROOT_RE =
  /^(.*(?:^|[\\/])(?:antigravity-(?:cli|acp)|(?:agy-sessions|\.gemini[\\/]sessions)[\\/][a-f0-9]{32}))[\\/]plugin_data(?:[\\/]|$)/i;
const EXPLICIT_CLI_ACP_GEMINI_HOME_RE =
  /(?:^|[\\/])(?:antigravity-(?:cli|acp)|providers[\\/]antigravity[\\/][a-f0-9]{64}|(?:agy-sessions|\.gemini[\\/]sessions)[\\/][a-f0-9]{32}|antigravity-(?:agy-)?chat)(?:[\\/]|$)/i;
const DIRECT_ORCA_SESSION_GEMINI_HOME_RE =
  /(?:^|[\\/])(?:agy-sessions|\.gemini[\\/]sessions)[\\/][a-f0-9]{32}$/i;
const DIRECT_ANTIGRAVITY_CHAT_GEMINI_HOME_RE =
  /(?:^|[\\/])antigravity-(?:agy-)?chat$/i;
const SYNTHETIC_LOOPBACK_SSH_CONNECTION_RE =
  /^(?:127\.0\.0\.1|::1)\s+0\s+(?:127\.0\.0\.1|::1)\s+0$/;

const CLI_OAUTH_TOKEN_FILENAMES = [
  "antigravity-oauth-token-unified",
  "antigravity-oauth-token",
] as const;
const CLI_OR_ACP_SURFACE_DIRS = ["antigravity-cli", "antigravity-acp"] as const;
const T3_PROVIDER_SLOT_RE = /^[a-f0-9]{64}$/i;
const CLI_PROBE_TOKEN_RE = /^[0-9a-f]{32}$/;
const CLI_PROBE_MAX_TTL_MS = 20_000;

/**
 * Returns `true` for real OpenSSH `SSH_CONNECTION` values while ignoring synthetic loopback
 * port-0 values (e.g. T3 Code's `127.0.0.1 0 127.0.0.1 0` used for `oauth-personal` file storage).
 */
export function isRealSshConnectionValue(raw: string | undefined): boolean {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  return trimmed.length > 0 && !SYNTHETIC_LOOPBACK_SSH_CONNECTION_RE.test(trimmed);
}

/**
 * Returns `true` only when `dirPath` exists as a real non-symlink/non-junction directory.
 */
export function isRealDirNoSymlinkSync(dirPath: string): boolean {
  try {
    const st = fs.lstatSync(dirPath, { throwIfNoEntry: false });
    return Boolean(st && st.isDirectory() && !st.isSymbolicLink());
  } catch {
    return false;
  }
}

function safeRegularFileMtimeNoSymlinkMs(filePath: string): number | null {
  try {
    const st = fs.lstatSync(filePath, { throwIfNoEntry: false });
    if (!st || !st.isFile() || st.isSymbolicLink()) return null;
    return Number.isFinite(st.mtimeMs) ? Math.trunc(st.mtimeMs) : null;
  } catch {
    return null;
  }
}

/**
 * Checks whether `dirPath` is a real non-symlink directory containing at least one regular
 * non-symlink core state file (`config.json`, `quota-state.json`, or `local-state.db`).
 */
export function hasSafeStateFilesSync(dirPath: string): boolean {
  if (!dirPath || !isRealDirNoSymlinkSync(dirPath)) {
    return false;
  }
  for (const name of ["config.json", "quota-state.json", "local-state.db"] as const) {
    if (safeRegularFileMtimeNoSymlinkMs(path.join(dirPath, name)) !== null) {
      return true;
    }
  }
  return false;
}

/**
 * Detects explicit CLI / hosted ACP (T3 Code, Orca, `antigravity-acp`, `antigravity-cli`)
 * environment hints, inspecting `AGY_FC_ORIGINAL_PLUGIN_DATA` alongside `PLUGIN_DATA` and
 * `AGY_FC_PLUGIN_DATA` so redirected child workers preserve their originating surface.
 */
export function hasExplicitCliOrAcpEnvHints(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const explicit = (env.ANTIGRAVITY_SURFACE ?? env.AGY_SURFACE ?? "").trim().toLowerCase();
  if (explicit === "desktop" || explicit === "ide") {
    return false;
  }
  if (
    explicit === "cli" ||
    explicit === "acp" ||
    env.ANTIGRAVITY_CLI === "1" ||
    env.AGY_CLI === "1" ||
    env.ANTIGRAVITY_ACP === "1" ||
    env.AGY_ACP === "1"
  ) {
    return true;
  }
  const pluginDataCandidates = [
    env.AGY_FC_ORIGINAL_PLUGIN_DATA,
    env.PLUGIN_DATA,
    env.AGY_FC_PLUGIN_DATA,
  ];
  for (const candidate of pluginDataCandidates) {
    if (
      typeof candidate === "string" &&
      EXPLICIT_CLI_ACP_PLUGIN_DATA_RE.test(candidate.trim())
    ) {
      return true;
    }
  }
  const geminiHome = env.GEMINI_HOME?.trim() ?? "";
  if (geminiHome && EXPLICIT_CLI_ACP_GEMINI_HOME_RE.test(geminiHome)) {
    return true;
  }
  return false;
}

/**
 * Extracts the session/surface root directory from an explicit CLI/ACP/Orca `PLUGIN_DATA` path
 * (e.g. `<orca>/agy-sessions/<32-hex>` or `<home>/.gemini/sessions/<32-hex>`).
 */
export function extractExplicitCliOrAcpRootFromPluginData(
  raw: string | undefined,
): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = EXPLICIT_CLI_ACP_PLUGIN_DATA_ROOT_RE.exec(trimmed);
  return match?.[1] ? match[1] : null;
}

/**
 * Resolves `T3CODE_HOME` with leading `~` expansion and strict `path.isAbsolute()` validation.
 * Returns `null` when an explicit `T3CODE_HOME` is non-absolute (blocks CWD traversal).
 */
export function resolveT3CodeHomeFast(
  env: NodeJS.ProcessEnv,
  home: string,
): { readonly t3Home: string; readonly states: readonly ("userdata" | "dev")[] } | null {
  const raw = env.T3CODE_HOME?.trim();
  if (raw) {
    const expanded = raw.replace(/^~(?=$|[\\/])/, () => home);
    if (!path.isAbsolute(expanded)) {
      return null;
    }
    return { t3Home: path.resolve(expanded), states: ["userdata"] };
  }
  return { t3Home: path.join(home, ".t3"), states: ["userdata", "dev"] };
}

function resolveFastHomeDir(opts?: AppStorageFastOptions): string {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const envHome =
    platform === "win32"
      ? (env.USERPROFILE?.trim() || env.HOME?.trim())
      : (env.HOME?.trim() || env.USERPROFILE?.trim());
  return opts?.userHomeDir || envHome || os.homedir();
}

function resolveConfiguredGeminiHomeFast(opts?: AppStorageFastOptions): string | null {
  const env = opts?.env ?? process.env;
  const home = resolveFastHomeDir(opts);
  const configured = env.GEMINI_HOME?.trim()?.replace(/^~(?=$|[\\/])/, () => home);
  if (!configured || !path.isAbsolute(configured)) {
    return null;
  }
  return path.resolve(configured);
}

/**
 * Resolves all CLI & hosted ACP surface directories (`antigravity-cli`, `antigravity-acp`, and
 * symlink-safe T3 Code `<64-hex>/antigravity-acp` slots) without doubling `antigravity-{cli,acp}`
 * when `GEMINI_HOME` already points directly at a surface directory.
 */
export function resolveCliAndAcpSurfaceDirsFast(opts?: AppStorageFastOptions): string[] {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const home = resolveFastHomeDir(opts);
  const defaultGemini = path.resolve(path.join(home, ".gemini"));
  const configured = resolveConfiguredGeminiHomeFast(opts);
  const out: string[] = [];
  const pushUnique = (dir: string) => {
    const resolved = path.resolve(dir);
    const key = platform === "win32" ? resolved.toLowerCase() : resolved;
    if (!out.some((x) => (platform === "win32" ? x.toLowerCase() : x) === key)) {
      out.push(resolved);
    }
  };

  if (configured) {
    const baseLower = path.basename(configured).toLowerCase();
    // An explicitly selected provider/session owns its own daemon and identity.
    // A missing marker here must not select the default CLI or another slot.
    const slot = baseLower === "antigravity-acp" || baseLower === "antigravity-cli"
      ? path.dirname(configured) : configured;
    const explicitSlot = T3_PROVIDER_SLOT_RE.test(path.basename(slot)) &&
      /(?:^|[\\/])providers[\\/]antigravity$/i.test(path.dirname(slot));
    if (explicitSlot && !isRealDirNoSymlinkSync(slot)) return [];
    if (
      baseLower === "antigravity-acp" ||
      baseLower === "antigravity-cli" ||
      DIRECT_ORCA_SESSION_GEMINI_HOME_RE.test(configured)
    ) {
      pushUnique(configured);
      if (baseLower === "antigravity-acp") {
        const parentSlot = path.dirname(configured);
        if (
          explicitSlot &&
          isRealDirNoSymlinkSync(parentSlot)
        ) {
          const siblingCliDir = path.join(parentSlot, "antigravity-cli");
          if (isRealDirNoSymlinkSync(siblingCliDir)) {
            pushUnique(siblingCliDir);
          }
        }
      }
    } else if (DIRECT_ANTIGRAVITY_CHAT_GEMINI_HOME_RE.test(configured)) {
      pushUnique(configured);
      pushUnique(path.join(configured, "antigravity-acp"));
    } else {
      for (const surfaceDir of CLI_OR_ACP_SURFACE_DIRS) {
        pushUnique(path.join(configured, surfaceDir));
      }
    }
    if (explicitSlot || DIRECT_ORCA_SESSION_GEMINI_HOME_RE.test(configured) ||
        DIRECT_ANTIGRAVITY_CHAT_GEMINI_HOME_RE.test(configured)) return out;
  }
  for (const surfaceDir of CLI_OR_ACP_SURFACE_DIRS) {
    pushUnique(path.join(defaultGemini, surfaceDir));
  }

  const configuredIsDefault =
    !configured ||
    (platform === "win32"
      ? configured.toLowerCase() === defaultGemini.toLowerCase()
      : configured === defaultGemini);
  if (configuredIsDefault) {
    const t3 = resolveT3CodeHomeFast(env, home);
    if (t3) {
      for (const state of t3.states) {
        const providersDir = path.join(t3.t3Home, state, "providers", "antigravity");
        if (!isRealDirNoSymlinkSync(providersDir)) continue;
        try {
          for (const slot of fs.readdirSync(providersDir, { withFileTypes: true })) {
            if (!slot.isDirectory() || slot.isSymbolicLink() || !T3_PROVIDER_SLOT_RE.test(slot.name)) {
              continue;
            }
            const slotDir = path.join(providersDir, slot.name);
            if (!isRealDirNoSymlinkSync(slotDir)) continue;
            const acpDir = path.join(slotDir, "antigravity-acp");
            if (isRealDirNoSymlinkSync(acpDir)) {
              pushUnique(acpDir);
            }
            const cliDir = path.join(slotDir, "antigravity-cli");
            if (isRealDirNoSymlinkSync(cliDir)) {
              pushUnique(cliDir);
            }
          }
        } catch {
          // Ignore absent or unreadable T3 Code provider directory
        }
      }
    }
  }
  return out;
}

export function hasCliOauthTokenMarkerSync(opts?: AppStorageFastOptions): boolean {
  for (const surfaceDir of resolveCliAndAcpSurfaceDirsFast(opts)) {
    if (!isRealDirNoSymlinkSync(surfaceDir)) continue;
    for (const fileName of CLI_OAUTH_TOKEN_FILENAMES) {
      if (safeRegularFileMtimeNoSymlinkMs(path.join(surfaceDir, fileName)) !== null) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Synchronously reads the latest regular-file `mtimeMs` of `antigravity-cli/daemon/cli-server.json`
 * and `antigravity-acp/daemon/cli-server.json` (including T3 Code slots when applicable)
 * (`<0.1ms`, zero file content reads, rejects symlinks/junctions and non-owner/group-accessible files on POSIX).
 */
export function readCliDaemonMtimeFastSync(opts?: AppStorageFastOptions): number | null {
  const platform = opts?.platform ?? process.platform;
  let latest: number | null = null;
  for (const surfaceDir of resolveCliAndAcpSurfaceDirsFast(opts)) {
    if (!isRealDirNoSymlinkSync(surfaceDir)) continue;
    const daemonDir = path.join(surfaceDir, "daemon");
    if (!isRealDirNoSymlinkSync(daemonDir)) continue;
    const fullPath = path.join(daemonDir, "cli-server.json");
    try {
      const stat = fs.lstatSync(fullPath, { throwIfNoEntry: false });
      if (!stat || !stat.isFile() || stat.isSymbolicLink()) continue;
      if (
        platform !== "win32" &&
        process.getuid &&
        (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0)
      ) {
        continue;
      }
      if (Number.isFinite(stat.mtimeMs)) {
        const mt = Math.trunc(stat.mtimeMs);
        if (latest === null || mt > latest) {
          latest = mt;
        }
      }
    } catch {
      // Ignore absent or unreadable daemon directory
    }
  }
  return latest;
}

function isPidAliveFastSync(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

/**
 * Checks synchronously whether any Desktop/IDE/Remote `hub_*.json` daemon file currently
 * references a live process PID (zero heavy dependencies; safe for `hook-runner.ts` and `ls-client.ts`).
 */
export function hasAliveDesktopHubFileFastSync(opts?: AppStorageFastOptions): boolean {
  const platform = opts?.platform ?? process.platform;
  const home = resolveFastHomeDir(opts);
  const defaultRoot = path.join(home, ".gemini");
  const configured = resolveConfiguredGeminiHomeFast(opts);
  const roots: string[] = [];
  const pushUnique = (dir: string) => {
    const resolved = path.resolve(dir);
    const key = platform === "win32" ? resolved.toLowerCase() : resolved;
    if (!roots.some((x) => (platform === "win32" ? x.toLowerCase() : x) === key)) {
      roots.push(resolved);
    }
  };
  if (configured) {
    const baseLower = path.basename(configured).toLowerCase();
    if (
      baseLower !== "antigravity-acp" &&
      baseLower !== "antigravity-cli" &&
      !DIRECT_ORCA_SESSION_GEMINI_HOME_RE.test(configured) &&
      !DIRECT_ANTIGRAVITY_CHAT_GEMINI_HOME_RE.test(configured)
    ) {
      pushUnique(path.join(configured, "antigravity"));
    }
  }
  pushUnique(path.join(defaultRoot, "antigravity"));
  pushUnique(path.join(defaultRoot, "antigravity-ide"));
  pushUnique(path.join(defaultRoot, "antigravity-remote"));

  for (const root of roots) {
    const daemonDir = path.join(root, "daemon");
    try {
      for (const file of fs.readdirSync(daemonDir, { withFileTypes: true })) {
        if (!file.isFile() || !/^hub_\d+\.json$/i.test(file.name)) continue;
        const fullPath = path.join(daemonDir, file.name);
        const stat = fs.lstatSync(fullPath, { throwIfNoEntry: false });
        if (!stat || !stat.isFile() || stat.isSymbolicLink()) continue;
        if (process.getuid && stat.uid !== process.getuid()) continue;
        const content = readBoundedUtf8FileSync(fullPath, 65536, defaultFastStateRetryDelays());
        if (!content) continue;
        const parsed = JSON.parse(content) as { pid?: unknown };
        if (typeof parsed.pid === "number" && isPidAliveFastSync(parsed.pid)) {
          return true;
        }
      }
    } catch {
      // Ignore missing or unreadable daemon directory
    }
  }
  return false;
}

/**
 * Verifies an ephemeral short-lived `.cli-probe.lock` token created by `probeQuotaViaAgyCli()`
 * for local-only recursion suppression. Rejects static env vars, dead PIDs, mismatched tokens,
 * and expired or far-future TTLs.
 */
export function isValidActiveCliProbeLockSync(
  pluginDataDir: string,
  env: NodeJS.ProcessEnv = process.env,
  nowMs: number = Date.now(),
): boolean {
  const rawToken = typeof env[CLI_PROBE_TOKEN_ENV] === "string" ? env[CLI_PROBE_TOKEN_ENV]!.trim() : "";
  if (!CLI_PROBE_TOKEN_RE.test(rawToken)) {
    return false;
  }
  if (!pluginDataDir) {
    return false;
  }
  try {
    const lockPath = path.join(pluginDataDir, CLI_PROBE_LOCK_FILENAME);
    const raw = readBoundedUtf8FileSync(lockPath, 1024, defaultFastStateRetryDelays());
    if (!raw) {
      return false;
    }
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return false;
    }
    const fileToken = typeof parsed.token === "string" ? parsed.token.trim() : "";
    const pid = typeof parsed.pid === "number" ? parsed.pid : -1;
    const expiresAtMs = typeof parsed.expiresAtMs === "number" ? parsed.expiresAtMs : 0;
    if (
      !CLI_PROBE_TOKEN_RE.test(fileToken) ||
      !Number.isFinite(expiresAtMs) ||
      expiresAtMs <= nowMs ||
      expiresAtMs > nowMs + CLI_PROBE_MAX_TTL_MS ||
      !isPidAliveFastSync(pid)
    ) {
      return false;
    }
    return timingSafeEqual(Buffer.from(fileToken, "hex"), Buffer.from(rawToken, "hex"));
  } catch {
    return false;
  }
}

/**
 * Infers active Antigravity surface (`desktop | ide | cli`) synchronously from env hints and local files.
 */
export function detectActiveSurfaceFastSync(
  opts?: AppStorageFastOptions,
): AppStorageSurface {
  const env = opts?.env ?? process.env;
  const explicitSurface = (env.ANTIGRAVITY_SURFACE ?? env.AGY_SURFACE ?? "").trim().toLowerCase();
  if (explicitSurface === "ide" || explicitSurface === "cli" || explicitSurface === "desktop") {
    return explicitSurface;
  }
  if (hasExplicitCliOrAcpEnvHints(env)) {
    return "cli";
  }
  const desktopMtime = safeFileMtimeMs(resolveAntigravityAppStoragePathFast(opts)) ?? 0;
  let ideMtime = 0;
  for (const p of resolveIdeStateDbPathsFast(opts)) {
    const mt = safeSqliteWithWalMtimeMs(p) ?? 0;
    if (mt > ideMtime) ideMtime = mt;
  }
  if (ideMtime > desktopMtime && ideMtime > 0) {
    return "ide";
  }
  if (desktopMtime > 0) {
    return "desktop";
  }
  if (hasCliOauthTokenMarkerSync(opts)) {
    return "cli";
  }
  return "desktop";
}

/**
 * Synchronously reads Antigravity Desktop `app_storage.json` (`<0.2ms`) and optional
 * Antigravity 2.x standalone IDE `state.vscdb` (via injected read-only reader), returning ONLY
 * salted local SHA-256 fingerprints + `mtimeMs` + `activeSurface`, immediately zeroing transient buffers.
 */
export function readAppStorageAccountInfoFastSync(
  opts?: AppStorageFastOptions,
): AppStorageAccountInfo {
  const env = opts?.env ?? process.env;
  const explicitStoragePath =
    typeof env.AGY_FC_APP_STORAGE_PATH === "string" && env.AGY_FC_APP_STORAGE_PATH.trim().length > 0;
  const storagePath = resolveAntigravityAppStoragePathFast(opts);

  let desktopFp: string | null = null;
  let desktopMtimeMs: number | null = null;
  const desktopRead = readBoundedUtf8FileWithMetaSync(
    storagePath,
    4 * 1024 * 1024,
    defaultFastStateRetryDelays(),
  );
  if (desktopRead !== null) {
    try {
      desktopMtimeMs = desktopRead.mtimeMs;
      const parsed = JSON.parse(desktopRead.content.replace(/^\uFEFF/, "")) as Record<
        string,
        unknown
      >;
      const rawUser =
        (typeof parsed["agy.onboarding.lastLoginUsername"] === "string"
          ? parsed["agy.onboarding.lastLoginUsername"]
          : null) ??
        (typeof parsed["jetski.onboarding.lastLoginUsername"] === "string"
          ? parsed["jetski.onboarding.lastLoginUsername"]
          : null) ??
        (typeof parsed["agy.auth.email"] === "string" ? parsed["agy.auth.email"] : null);
      desktopFp = hashLocalIdentityFingerprintSync(rawUser);
    } catch {
      desktopFp = null;
      desktopMtimeMs = null;
    }
  }

  let ideFp: string | null = null;
  let ideMtimeMs: number | null = null;
  let ideStatePath: string | null = null;
  if (!explicitStoragePath || !desktopFp) {
    for (const candidate of resolveIdeStateDbPathsFast(opts)) {
      const mt = safeSqliteWithWalMtimeMs(candidate);
      if (mt === null) continue;
      if (ideStatePath === null || (ideMtimeMs ?? 0) < mt) {
        if (!opts?.ideStateReader) {
          ideStatePath = candidate;
          ideMtimeMs = mt;
          continue;
        }
      }
      if (opts?.ideStateReader) {
        try {
          const rows = opts.ideStateReader(candidate);
          const byKey = new Map<string, unknown>(rows.map((r) => [r.key, r.value]));
          const email = extractEmailFromIdeStateValues((k) => byKey.get(k));
          const fp = hashLocalIdentityFingerprintSync(email);
          if (fp && (ideFp === null || mt > (ideMtimeMs ?? 0))) {
            ideFp = fp;
            ideMtimeMs = mt;
            ideStatePath = candidate;
          }
        } catch {
          // Ignore unreadable/locked candidate DB and try next
        }
      }
    }
  }

  const explicitSurface = (env.ANTIGRAVITY_SURFACE ?? env.AGY_SURFACE ?? "").trim().toLowerCase();
  const explicitCliOrAcp = hasExplicitCliOrAcpEnvHints(env);
  const preferIde =
    !explicitCliOrAcp &&
    explicitSurface !== "desktop" &&
    Boolean(ideFp) &&
    (!desktopFp ||
      explicitSurface === "ide" ||
      ((ideMtimeMs ?? 0) > (desktopMtimeMs ?? 0) && !explicitStoragePath));

  if (preferIde && ideFp) {
    return {
      localIdentityFingerprint: ideFp,
      mtimeMs: ideMtimeMs,
      storagePath: ideStatePath ?? storagePath,
      activeSurface: "ide",
      ideStatePath,
      ideMtimeMs,
      surfaceFingerprints: { desktop: desktopFp, ide: ideFp },
    };
  }

  const surface: AppStorageSurface =
    explicitSurface === "desktop"
      ? "desktop"
      : explicitSurface === "ide"
        ? "ide"
        : explicitCliOrAcp
          ? "cli"
          : desktopFp
            ? "desktop"
            : ideMtimeMs !== null && (desktopMtimeMs === null || ideMtimeMs > desktopMtimeMs)
              ? "ide"
              : hasCliOauthTokenMarkerSync(opts)
                ? "cli"
                : "desktop";

  return {
    localIdentityFingerprint: desktopFp ?? (explicitCliOrAcp ? ideFp : null),
    mtimeMs: desktopFp ? desktopMtimeMs : (explicitCliOrAcp && ideFp ? ideMtimeMs : desktopMtimeMs),
    storagePath: desktopFp ? storagePath : (explicitCliOrAcp && ideFp && ideStatePath ? ideStatePath : storagePath),
    activeSurface: surface,
    ideStatePath,
    ideMtimeMs,
    surfaceFingerprints: { desktop: desktopFp, ide: ideFp },
  };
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
    const content = readBoundedUtf8FileSync(
      filePath,
      MAX_ACTIVE_IDENTITY_BYTES,
      defaultFastStateRetryDelays(),
    );
    if (content === null) {
      return { identity: null, tampered: false };
    }
    const parsed = JSON.parse(content) as Record<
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
