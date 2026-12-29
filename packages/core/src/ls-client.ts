import { spawn } from "node:child_process";
import { randomBytes, type webcrypto } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import {
  CLI_PROBE_LOCK_FILENAME,
  CLI_PROBE_TOKEN_ENV,
  extractExplicitCliOrAcpRootFromPluginData,
  hasAliveDesktopHubFileFastSync,
  hasExplicitCliOrAcpEnvHints,
  isRealDirNoSymlinkSync,
  isRealSshConnectionValue,
  readAppStorageAccountInfoFastSync,
  resolveAntigravityAppStoragePathFast,
  resolveCliAndAcpSurfaceDirsFast,
  resolveT3CodeHomeFast,
  type AppStorageAccountInfo,
  type AppStorageSurface,
  type IdeStateRowReader,
} from "./app-storage-fast.ts";
import {
  computeAccountBlindId,
  sha256Hex,
  zeroizeBytes,
} from "./crypto-e2ee.ts";
import {
  classifyModelBucketGroup,
  defaultFiveHourBucketForGroup,
} from "./pricing-catalog.ts";
import {
  normalizeOfficialQuotaBuckets,
  PPM_SCALE,
  type RawLsQuotaSummaryLike,
} from "./quota-engine.ts";
import { loadSqliteSync } from "./quiet-sqlite-warning.ts";
import type {
  AiCreditsSnapshot,
  LocalQuotaBucketState,
} from "./schemas.ts";
import { readConversationSummariesIndex } from "./sqlite-calibrator.ts";
import {
  defaultFastStateRetryDelays,
  readBoundedUtf8FileSync,
  readBoundedUtf8FileWithMetaSync,
} from "./win32-fs-safe.ts";

export type { AppStorageAccountInfo, AppStorageSurface };

export interface LocalLsConnection {
  readonly baseUrl: string;
  readonly csrfToken: string;
  readonly lsVersion: string | null;
  readonly pid: number | null;
  readonly source: "env" | "daemon_hub" | "remote_handoff" | "cli_daemon";
  readonly sourceMtimeMs?: number | null;
}

export interface LsClientOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly localAppDataDir?: string;
  readonly platform?: NodeJS.Platform;
  readonly ideStateDbPath?: string;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly healthTimeoutMs?: number;
  readonly rpcTimeoutMs?: number;
}

function resolveLsHomeDir(opts?: LsClientOptions): string {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const envHome =
    platform === "win32"
      ? (env.USERPROFILE?.trim() || env.HOME?.trim())
      : (env.HOME?.trim() || env.USERPROFILE?.trim());
  return opts?.userHomeDir || envHome || os.homedir();
}

function resolveAntigravityRootDir(opts?: LsClientOptions): string {
  const home = resolveLsHomeDir(opts);
  const configured = (opts?.env ?? process.env).GEMINI_HOME?.trim()?.replace(/^~(?=$|[\\/])/, () => home);
  return path.join(configured && path.isAbsolute(configured) ? configured : path.join(home, ".gemini"), "antigravity");
}

export function resolveAntigravityCliRootDirs(opts?: LsClientOptions): string[] {
  return resolveCliAndAcpSurfaceDirsFast(opts);
}

function resolveDesktopHubRootDirs(opts?: LsClientOptions): string[] {
  const platform = opts?.platform ?? process.platform;
  const home = resolveLsHomeDir(opts);
  const defaultRoot = path.join(home, ".gemini");
  const out: string[] = [];
  for (const dir of [
    resolveAntigravityRootDir(opts),
    path.join(defaultRoot, "antigravity"),
    path.join(defaultRoot, "antigravity-ide"),
    path.join(defaultRoot, "antigravity-remote"),
  ]) {
    const key = platform === "win32" ? dir.toLowerCase() : dir;
    if (!out.some((x) => (platform === "win32" ? x.toLowerCase() : x) === key)) {
      out.push(dir);
    }
  }
  return out;
}

export function resolveLocalCliDaemonCandidatesSync(
  opts?: LsClientOptions,
): Array<{ fullPath: string; mtimeMs: number }> {
  const platform = opts?.platform ?? process.platform;
  const cliFiles: Array<{ fullPath: string; mtimeMs: number }> = [];
  for (const cliRoot of resolveAntigravityCliRootDirs(opts)) {
    if (!isRealDirNoSymlinkSync(cliRoot)) continue;
    const daemonDir = path.join(cliRoot, "daemon");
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
      cliFiles.push({ fullPath, mtimeMs: stat.mtimeMs });
    } catch {
      /* not every host has antigravity-cli/daemon */
    }
  }
  cliFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return cliFiles;
}

export function hasLocalCliDaemonFileSync(opts?: LsClientOptions): boolean {
  return resolveLocalCliDaemonCandidatesSync(opts).length > 0;
}

export const CLI_DAEMON_AUTOSTART_LOCK_FILENAME = ".cli-daemon-autostart.lock";
export const CLI_DAEMON_AUTOSTART_COOLDOWN_MS = 60_000;
export const CLI_DAEMON_AUTOSTART_POLL_TIMEOUT_MS = 2_500;
export const CLI_DAEMON_AUTOSTART_POLL_STEP_MS = 150;

const SHARED_CLI_OAUTH_TOKEN_FILENAMES = [
  "antigravity-oauth-token-unified",
  "antigravity-oauth-token",
] as const;

const T3_SLOT_SEED_OAUTH_TOKEN_FILENAMES = [
  "antigravity-oauth-token-unified",
  "antigravity-oauth-token-unified-session",
  "antigravity-oauth-token",
] as const;

const T3_SLOT_HEX_RE = /^[a-f0-9]{64}$/i;
const T3_SLOT_PATH_PREFIX_RE =
  /^(.*(?:^|[\\/])providers[\\/]antigravity[\\/][a-f0-9]{64})(?:[\\/]|$)/i;
const MAX_OAUTH_TOKEN_SEED_BYTES = 1024 * 1024; // 1 MiB safety cap

export interface AutostartTargetGeminiHome {
  readonly kind: "shared" | "t3_slot";
  readonly geminiHome: string;
  readonly selectionReason: "explicit_t3_env" | "shared_cli_token" | "single_t3_slot";
}

export interface T3SlotOauthStatus {
  readonly hasSharedCliToken: boolean;
  readonly t3SlotDirsWithToken: readonly string[];
  readonly t3SlotTokenCount: number;
  readonly explicitT3SlotDir: string | null;
  readonly autostartTarget: AutostartTargetGeminiHome | null;
  readonly ambiguousT3Slots: boolean;
}

function hasRegularOauthTokenInDirSync(
  dirPath: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (!isRealDirNoSymlinkSync(dirPath)) return false;
  for (const name of SHARED_CLI_OAUTH_TOKEN_FILENAMES) {
    try {
      const st = fs.lstatSync(path.join(dirPath, name), { throwIfNoEntry: false });
      if (!st || !st.isFile() || st.isSymbolicLink()) continue;
      if (platform !== "win32" && process.getuid && st.uid !== process.getuid()) {
        continue;
      }
      return true;
    } catch {
      // Ignore unreadable entry
    }
  }
  return false;
}

function isVerifiedT3SlotWithAcpOauthTokenSync(
  slotDir: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (!slotDir || !path.isAbsolute(slotDir)) return false;
  const resolvedSlot = path.resolve(slotDir);
  if (!T3_SLOT_HEX_RE.test(path.basename(resolvedSlot))) return false;
  const antigravityDir = path.dirname(resolvedSlot);
  const providersDir = path.dirname(antigravityDir);
  if (
    path.basename(antigravityDir).toLowerCase() !== "antigravity" ||
    path.basename(providersDir).toLowerCase() !== "providers"
  ) {
    return false;
  }
  if (
    !isRealDirNoSymlinkSync(providersDir) ||
    !isRealDirNoSymlinkSync(antigravityDir) ||
    !isRealDirNoSymlinkSync(resolvedSlot)
  ) {
    return false;
  }
  return hasRegularOauthTokenInDirSync(
    path.join(resolvedSlot, "antigravity-acp"),
    platform,
  );
}

function extractExplicitT3SlotDirWithTokenSync(opts?: LsClientOptions): string | null {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const home = resolveLsHomeDir(opts);
  const candidates = [
    env.GEMINI_HOME,
    env.AGY_FC_ORIGINAL_PLUGIN_DATA,
    env.PLUGIN_DATA,
  ];
  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const expanded = trimmed.replace(/^~(?=$|[\\/])/, () => home);
    const match = T3_SLOT_PATH_PREFIX_RE.exec(expanded);
    if (!match?.[1]) continue;
    const slotDir = path.resolve(match[1]);
    if (isVerifiedT3SlotWithAcpOauthTokenSync(slotDir, platform)) {
      return slotDir;
    }
  }
  return null;
}

function listT3SlotDirsWithOauthTokenSync(opts?: LsClientOptions): string[] {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const home = resolveLsHomeDir(opts);
  const t3 = resolveT3CodeHomeFast(env, home);
  if (!t3) return [];
  const slots: string[] = [];
  const seen = new Set<string>();
  for (const state of t3.states) {
    const providersDir = path.join(t3.t3Home, state, "providers", "antigravity");
    if (!isRealDirNoSymlinkSync(providersDir)) continue;
    try {
      for (const entry of fs.readdirSync(providersDir, { withFileTypes: true })) {
        if (
          !entry.isDirectory() ||
          entry.isSymbolicLink() ||
          !T3_SLOT_HEX_RE.test(entry.name)
        ) {
          continue;
        }
        const slotDir = path.resolve(path.join(providersDir, entry.name));
        if (!isRealDirNoSymlinkSync(slotDir)) continue;
        const acpDir = path.join(slotDir, "antigravity-acp");
        if (!hasRegularOauthTokenInDirSync(acpDir, platform)) continue;
        const key = platform === "win32" ? slotDir.toLowerCase() : slotDir;
        if (!seen.has(key)) {
          seen.add(key);
          slots.push(slotDir);
        }
      }
    } catch {
      // Ignore unreadable T3 providers dir
    }
  }
  return slots;
}

/**
 * Returns `true` iff the shared `~/.gemini/antigravity-cli` directory exists as a real
 * non-symlink directory and contains a regular non-symlink CLI OAuth token file.
 */
export function hasSharedCliOauthTokenSync(opts?: LsClientOptions): boolean {
  const platform = opts?.platform ?? process.platform;
  const home = resolveLsHomeDir(opts);
  const sharedCliDir = path.join(home, ".gemini", "antigravity-cli");
  return hasRegularOauthTokenInDirSync(sharedCliDir, platform);
}

/**
 * Returns `true` iff any isolated T3 Code `<64-hex>/antigravity-acp` slot contains a regular
 * non-symlink OAuth token file.
 */
export function hasAnyT3SlotOauthTokenSync(opts?: LsClientOptions): boolean {
  return listT3SlotDirsWithOauthTokenSync(opts).length > 0;
}

/**
 * Inspects shared CLI and T3 Code `<64-hex>` OAuth token availability and resolves the
 * deterministic autostart `GEMINI_HOME` target (used by both `tryAutostartCliDaemon` and `doctor`):
 *   (i)  Explicit `GEMINI_HOME` / `AGY_FC_ORIGINAL_PLUGIN_DATA` / `PLUGIN_DATA` inside a real
 *        non-symlink T3 `<64-hex>` slot with a regular ACP OAuth token -> that `<slotDir>`.
 *   (ii) Else if shared `~/.gemini/antigravity-cli` has a regular OAuth token -> `~/.gemini`.
 *   (iii) Else if uniquely 1 T3 `<64-hex>` slot has a regular ACP OAuth token -> that `<slotDir>`.
 *   (iv) Otherwise (0 or >=2 ambiguous T3 slots with no shared token/explicit hint) -> `null` (fail-closed).
 */
export function inspectCliAutostartOauthStatusSync(
  opts?: LsClientOptions,
): T3SlotOauthStatus {
  const home = resolveLsHomeDir(opts);
  const hasSharedCliToken = hasSharedCliOauthTokenSync(opts);
  const explicitT3SlotDir = extractExplicitT3SlotDirWithTokenSync(opts);
  const t3SlotDirsWithToken = listT3SlotDirsWithOauthTokenSync(opts);

  let autostartTarget: AutostartTargetGeminiHome | null = null;
  if (explicitT3SlotDir) {
    autostartTarget = {
      kind: "t3_slot",
      geminiHome: explicitT3SlotDir,
      selectionReason: "explicit_t3_env",
    };
  } else if (hasSharedCliToken) {
    autostartTarget = {
      kind: "shared",
      geminiHome: path.resolve(path.join(home, ".gemini")),
      selectionReason: "shared_cli_token",
    };
  } else if (t3SlotDirsWithToken.length === 1) {
    autostartTarget = {
      kind: "t3_slot",
      geminiHome: t3SlotDirsWithToken[0]!,
      selectionReason: "single_t3_slot",
    };
  }

  return {
    hasSharedCliToken,
    t3SlotDirsWithToken,
    t3SlotTokenCount: t3SlotDirsWithToken.length,
    explicitT3SlotDir,
    autostartTarget,
    ambiguousT3Slots:
      !explicitT3SlotDir && !hasSharedCliToken && t3SlotDirsWithToken.length >= 2,
  };
}

/**
 * Resolves the target `GEMINI_HOME` for lazy `agy server start` autostart, or `null` when
 * no unambiguous OAuth token source exists (fail-closed on 0 tokens or >=2 ambiguous T3 slots).
 */
export function resolveAutostartTargetGeminiHomeSync(
  opts?: LsClientOptions,
): AutostartTargetGeminiHome | null {
  return inspectCliAutostartOauthStatusSync(opts).autostartTarget;
}

function readRegularTokenBytesNoSymlinkSync(
  filePath: string,
  platform: NodeJS.Platform,
): { readonly bytes: Buffer; readonly atime: Date; readonly mtime: Date; readonly mtimeMs: number } | null {
  if (platform !== "win32") {
    let fd: number | undefined;
    try {
      const flags =
        fs.constants.O_RDONLY |
        (fs.constants.O_NOFOLLOW ?? 0) |
        (fs.constants.O_NONBLOCK ?? 0);
      fd = fs.openSync(filePath, flags);
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1 || st.size > MAX_OAUTH_TOKEN_SEED_BYTES) {
        return null;
      }
      if (process.getuid && st.uid !== process.getuid()) {
        return null;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      const buf = Buffer.allocUnsafe(16384);
      while (true) {
        let n: number;
        try {
          n = fs.readSync(fd, buf, 0, buf.length, null);
        } catch (err) {
          if ((err as NodeJS.ErrnoException)?.code === "EINTR") continue;
          throw err;
        }
        if (n === 0) break;
        total += n;
        if (total > MAX_OAUTH_TOKEN_SEED_BYTES) return null;
        chunks.push(Buffer.from(buf.subarray(0, n)));
      }
      return {
        bytes: Buffer.concat(chunks, total),
        atime: st.atime,
        mtime: st.mtime,
        mtimeMs: st.mtimeMs,
      };
    } catch {
      return null;
    } finally {
      if (fd !== undefined) {
        try {
          fs.closeSync(fd);
        } catch {
          // Ignore close error
        }
      }
    }
  }

  try {
    const st = fs.lstatSync(filePath, { throwIfNoEntry: false });
    if (!st || !st.isFile() || st.isSymbolicLink() || st.size > MAX_OAUTH_TOKEN_SEED_BYTES) {
      return null;
    }
    const bytes = fs.readFileSync(filePath);
    if (bytes.length > MAX_OAUTH_TOKEN_SEED_BYTES) return null;
    return {
      bytes,
      atime: st.atime,
      mtime: st.mtime,
      mtimeMs: st.mtimeMs,
    };
  } catch {
    return null;
  }
}

/**
 * Safely seeds regular non-symlink OAuth token files from `<slotDir>/antigravity-acp/` into
 * `<slotDir>/antigravity-cli/` strictly inside the verified T3 `<64-hex>` slot (never writing
 * to global `~/.gemini/antigravity-cli`). Rejects symlinks/junctions on directories and files,
 * enforces `0o700` dir / `0o600` file permissions, and writes atomically only when missing or newer.
 */
export function seedT3SlotCliOauthTokensSync(
  slotDir: string,
  platform: NodeJS.Platform = process.platform,
): { readonly ok: boolean; readonly seeded: number; readonly skippedSymlink: boolean } {
  const resolvedSlot = path.resolve(slotDir);
  if (!isVerifiedT3SlotWithAcpOauthTokenSync(resolvedSlot, platform)) {
    return { ok: false, seeded: 0, skippedSymlink: false };
  }

  const acpDir = path.join(resolvedSlot, "antigravity-acp");
  const cliDir = path.join(resolvedSlot, "antigravity-cli");
  const existingCliStat = fs.lstatSync(cliDir, { throwIfNoEntry: false });
  if (existingCliStat) {
    if (!existingCliStat.isDirectory() || existingCliStat.isSymbolicLink()) {
      return { ok: false, seeded: 0, skippedSymlink: true };
    }
  } else {
    try {
      fs.mkdirSync(cliDir, { mode: 0o700 });
    } catch {
      return { ok: false, seeded: 0, skippedSymlink: false };
    }
  }
  if (platform !== "win32") {
    try {
      fs.chmodSync(cliDir, 0o700);
    } catch {
      // Best-effort permission tightening
    }
  }

  // Containment check: confirm resolved `cliDir` is strictly a direct child of `slotDir`
  try {
    const realSlot = fs.realpathSync(resolvedSlot);
    const realCli = fs.realpathSync(cliDir);
    const normParent =
      platform === "win32"
        ? path.dirname(realCli).toLowerCase()
        : path.dirname(realCli);
    const normSlot = platform === "win32" ? realSlot.toLowerCase() : realSlot;
    if (normParent !== normSlot) {
      return { ok: false, seeded: 0, skippedSymlink: true };
    }
  } catch {
    return { ok: false, seeded: 0, skippedSymlink: false };
  }

  let seeded = 0;
  let skippedSymlink = false;
  for (const fileName of T3_SLOT_SEED_OAUTH_TOKEN_FILENAMES) {
    const srcPath = path.join(acpDir, fileName);
    const dstPath = path.join(cliDir, fileName);
    const srcStat = fs.lstatSync(srcPath, { throwIfNoEntry: false });
    if (!srcStat) continue;
    if (!srcStat.isFile() || srcStat.isSymbolicLink()) {
      skippedSymlink = true;
      continue;
    }

    const dstStat = fs.lstatSync(dstPath, { throwIfNoEntry: false });
    if (dstStat) {
      if (!dstStat.isFile() || dstStat.isSymbolicLink()) {
        skippedSymlink = true;
        continue;
      }
      if (dstStat.mtimeMs >= srcStat.mtimeMs) {
        continue;
      }
    }

    const srcData = readRegularTokenBytesNoSymlinkSync(srcPath, platform);
    if (!srcData) {
      continue;
    }

    const tmpPath = path.join(
      cliDir,
      `.${fileName}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`,
    );
    try {
      const fd = fs.openSync(tmpPath, "wx", 0o600);
      try {
        fs.writeSync(fd, srcData.bytes);
      } finally {
        fs.closeSync(fd);
      }
      try {
        fs.utimesSync(tmpPath, srcData.atime, srcData.mtime);
      } catch {
        // Best-effort mtime preservation
      }
      // Re-verify destination is not a symlink right before atomic rename
      const preRenameDst = fs.lstatSync(dstPath, { throwIfNoEntry: false });
      if (preRenameDst && (!preRenameDst.isFile() || preRenameDst.isSymbolicLink())) {
        skippedSymlink = true;
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // Ignore cleanup error
        }
        continue;
      }
      fs.renameSync(tmpPath, dstPath);
      if (platform !== "win32") {
        try {
          fs.chmodSync(dstPath, 0o600);
        } catch {
          // Best-effort permission tightening
        }
      }
      seeded += 1;
    } catch {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup error
      }
    }
  }

  return {
    ok: hasRegularOauthTokenInDirSync(cliDir, platform),
    seeded,
    skippedSymlink,
  };
}

function tryAcquireAutostartCooldownLockSync(
  pluginDataDir: string,
  cooldownMs: number,
  nowMs: number,
): boolean {
  const lockPath = path.join(pluginDataDir, CLI_DAEMON_AUTOSTART_LOCK_FILENAME);
  const payload = JSON.stringify({ pid: process.pid, startedAtMs: nowMs });
  const createExclusive = (): boolean => {
    try {
      fs.mkdirSync(pluginDataDir, { recursive: true });
      const fd = fs.openSync(lockPath, "wx", 0o600);
      try {
        fs.writeSync(fd, payload, 0, "utf8");
      } finally {
        fs.closeSync(fd);
      }
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "EEXIST") {
        return false;
      }
      return false;
    }
  };

  if (createExclusive()) {
    return true;
  }

  let existingAtMs = nowMs;
  try {
    const raw = readBoundedUtf8FileSync(lockPath, 1024, defaultFastStateRetryDelays());
    const parsed = raw ? (JSON.parse(raw) as { startedAtMs?: unknown } | null) : null;
    if (typeof parsed?.startedAtMs === "number" && Number.isFinite(parsed.startedAtMs)) {
      existingAtMs = parsed.startedAtMs;
    } else {
      existingAtMs = fs.statSync(lockPath).mtimeMs;
    }
  } catch {
    try {
      existingAtMs = fs.statSync(lockPath).mtimeMs;
    } catch {
      existingAtMs = 0;
    }
  }

  if (nowMs - existingAtMs < cooldownMs) {
    return false;
  }

  try {
    fs.unlinkSync(lockPath);
  } catch {
    // Racing cleanup
  }
  return createExclusive();
}

/**
 * Lazily spawns `agy server start` under an atomic 60s cooldown lock when running in a headless
 * CLI / ACP / Remote environment with either a shared `~/.gemini/antigravity-cli` OAuth token
 * or an unambiguous T3 Code `<64-hex>/antigravity-acp` slot OAuth token (seeding tokens strictly
 * intra-slot into `<slotDir>/antigravity-cli/`), then polls `discoverLocalLanguageServer` up to 2.5s.
 *
 * Strictly NEVER called from synchronous `hook-runner.ts`.
 */
export async function tryAutostartCliDaemon(params: {
  readonly pluginDataDir: string;
  readonly lsOptions?: LsClientOptions;
  readonly cooldownMs?: number;
  readonly pollTimeoutMs?: number;
  readonly pollStepMs?: number;
  readonly nowMs?: number;
}): Promise<LocalLsConnection | null> {
  const lsOptions = params.lsOptions;
  const env = lsOptions?.env ?? process.env;
  const platform = lsOptions?.platform ?? process.platform;
  if (env.AGY_FC_AUTOSTART_CLI_DAEMON === "0") {
    return null;
  }
  if (hasAliveDesktopHubFileSync(lsOptions) || hasLocalCliDaemonFileSync(lsOptions)) {
    return null;
  }
  if (!hasExplicitCliOrAcpEnvHints(env) && !isRemoteHost(lsOptions, platform)) {
    return null;
  }
  const autostartTarget = resolveAutostartTargetGeminiHomeSync(lsOptions);
  if (!autostartTarget) {
    return null;
  }

  const exe = resolveAgyCliExecutable(lsOptions);
  if (!exe) {
    return null;
  }

  if (autostartTarget.kind === "t3_slot") {
    const seeded = seedT3SlotCliOauthTokensSync(autostartTarget.geminiHome, platform);
    if (!seeded.ok) {
      return null;
    }
  }

  const nowMs = params.nowMs ?? Date.now();
  const cooldownMs = params.cooldownMs ?? CLI_DAEMON_AUTOSTART_COOLDOWN_MS;
  if (!tryAcquireAutostartCooldownLockSync(params.pluginDataDir, cooldownMs, nowMs)) {
    return null;
  }

  const sanitizedEnv: NodeJS.ProcessEnv = { ...env };
  delete sanitizedEnv.GEMINI_API_KEY;
  delete sanitizedEnv.GOOGLE_GEMINI_BASE_URL;
  delete sanitizedEnv.AGY_FC_INTERNAL_PROBE;
  delete sanitizedEnv[CLI_PROBE_TOKEN_ENV];

  const home = resolveLsHomeDir(lsOptions);
  if (lsOptions?.userHomeDir) {
    if (platform === "win32") {
      sanitizedEnv.USERPROFILE = home;
    } else {
      sanitizedEnv.HOME = home;
    }
  }
  if (autostartTarget.kind === "t3_slot") {
    sanitizedEnv.GEMINI_HOME = autostartTarget.geminiHome;
  } else if (sanitizedEnv.GEMINI_HOME) {
    const defaultGemini = path.resolve(path.join(home, ".gemini"));
    const sharedCli = path.resolve(path.join(defaultGemini, "antigravity-cli"));
    const normGemini = path.resolve(
      sanitizedEnv.GEMINI_HOME.trim().replace(/^~(?=$|[\\/])/, () => home),
    );
    const sameAsDefault =
      platform === "win32"
        ? normGemini.toLowerCase() === defaultGemini.toLowerCase() ||
          normGemini.toLowerCase() === sharedCli.toLowerCase()
        : normGemini === defaultGemini || normGemini === sharedCli;
    if (!sameAsDefault) {
      delete sanitizedEnv.GEMINI_HOME;
    }
  }

  if (
    platform === "linux" &&
    !sanitizedEnv.DISPLAY?.trim() &&
    !sanitizedEnv.WAYLAND_DISPLAY?.trim()
  ) {
    sanitizedEnv.AGY_CLI_FORCE_FILE_TOKEN_STORAGE = "1";
  }

  try {
    const isWinCmdScript = platform === "win32" && /\.(cmd|bat)$/i.test(exe);
    const spawnCmd = isWinCmdScript
      ? (sanitizedEnv.COMSPEC?.trim() || process.env.COMSPEC?.trim() || "cmd.exe")
      : exe;
    const spawnArgs = isWinCmdScript
      ? ["/d", "/s", "/c", exe, "server", "start"]
      : ["server", "start"];
    const child = spawn(spawnCmd, spawnArgs, {
      detached: true,
      shell: false,
      windowsHide: true,
      stdio: "ignore",
      env: sanitizedEnv,
    });
    child.on("error", () => {});
    child.unref();
  } catch {
    return null;
  }

  const pollTimeoutMs = Math.max(0, params.pollTimeoutMs ?? CLI_DAEMON_AUTOSTART_POLL_TIMEOUT_MS);
  const pollStepMs = Math.max(10, params.pollStepMs ?? CLI_DAEMON_AUTOSTART_POLL_STEP_MS);
  const deadline = Date.now() + pollTimeoutMs;

  while (Date.now() < deadline) {
    const waitMs = Math.min(pollStepMs, Math.max(0, deadline - Date.now()));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    const discovered = await discoverLocalLanguageServer(lsOptions).catch(() => null);
    if (discovered) {
      return discovered;
    }
  }

  return await discoverLocalLanguageServer(lsOptions).catch(() => null);
}

/**
 * Checks synchronously whether any Desktop/IDE/Remote `hub_*.json` daemon file currently
 * references a live process PID (used to preserve Desktop precedence & conflict detection).
 */
export function hasAliveDesktopHubFileSync(opts?: LsClientOptions): boolean {
  return hasAliveDesktopHubFileFastSync(opts);
}

function readSafeCliDaemonFileSync(
  fullPath: string,
  platform: NodeJS.Platform = process.platform,
): { content: string; mtimeMs: number } | null {
  const MAX_BYTES = 65536;
  if (platform !== "win32") {
    let fd: number | undefined;
    try {
      const flags =
        fs.constants.O_RDONLY |
        (fs.constants.O_NOFOLLOW ?? 0) |
        (fs.constants.O_NONBLOCK ?? 0);
      fd = fs.openSync(fullPath, flags);
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1) return null;
      if (process.getuid && (st.uid !== process.getuid() || (st.mode & 0o077) !== 0)) {
        return null;
      }
      const buf = Buffer.allocUnsafe(MAX_BYTES + 1);
      let len = 0;
      while (len <= MAX_BYTES) {
        let n: number;
        try {
          n = fs.readSync(fd, buf, len, MAX_BYTES + 1 - len, null);
        } catch (err) {
          if ((err as NodeJS.ErrnoException)?.code === "EINTR") continue;
          throw err;
        }
        if (n === 0) break;
        len += n;
      }
      if (len > MAX_BYTES) return null;
      return {
        content: buf.subarray(0, len).toString("utf8"),
        mtimeMs: Number.isFinite(st.mtimeMs) ? Math.trunc(st.mtimeMs) : 0,
      };
    } catch {
      return null;
    } finally {
      if (fd !== undefined) {
        try {
          fs.closeSync(fd);
        } catch {
          // Ignore close error
        }
      }
    }
  }

  try {
    const lst = fs.lstatSync(fullPath, { throwIfNoEntry: false });
    if (!lst || !lst.isFile()) return null;
    const read = readBoundedUtf8FileWithMetaSync(
      fullPath,
      MAX_BYTES,
      defaultFastStateRetryDelays(platform),
    );
    if (!read) return null;
    return { content: read.content, mtimeMs: read.mtimeMs };
  } catch {
    return null;
  }
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

function normalizeLsBaseUrl(rawAddr: string): string {
  const trimmed = rawAddr.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

function isLoopbackHttpTarget(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return host === "127.0.0.1" || host === "::1" || host === "localhost";
  } catch {
    return false;
  }
}

function isLoopbackHttpsTarget(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return host === "127.0.0.1" || host === "::1" || host === "localhost";
  } catch {
    return false;
  }
}

/**
 * Direct loopback HTTP/HTTPS transport (`agent: false`) for local Antigravity Language Server RPC.
 * Bypasses leaked `NODE_USE_ENV_PROXY=1` / `NODE_OPTIONS=--use-env-proxy` + `HTTP_PROXY` env vars
 * and scopes `rejectUnauthorized: false` STRICTLY to loopback `127.0.0.1` / `::1` / `localhost` (`P2-3`).
 */
async function fetchLoopbackDirect(
  url: string,
  init: {
    method: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<Response> {
  const secure = isLoopbackHttpsTarget(url);
  if (!secure && !isLoopbackHttpTarget(url)) {
    throw new Error(`Refusing direct loopback request on non-loopback URL: ${url}`);
  }
  const parsed = new URL(url);
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  const port = parsed.port ? Number(parsed.port) : secure ? 443 : 80;

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    const finishErr = (err: Error) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    const reqHeaders: Record<string, string> = { ...(init.headers ?? {}) };
    if (init.body !== undefined) {
      reqHeaders["Content-Length"] = String(Buffer.byteLength(init.body, "utf8"));
    }

    const req = secure
      ? https.request(
          {
            host,
            port,
            path: `${parsed.pathname}${parsed.search}`,
            method: init.method,
            headers: reqHeaders,
            agent: false,
            rejectUnauthorized: false,
          },
          onResponse,
        )
      : http.request(
          {
            host,
            port,
            path: `${parsed.pathname}${parsed.search}`,
            method: init.method,
            headers: reqHeaders,
            agent: false,
          },
          onResponse,
        );

    function onResponse(res: http.IncomingMessage) {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.once("end", () => {
        cleanup();
        if (!settled) {
          settled = true;
          const respHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) {
              respHeaders.set(k, v.join(", "));
            } else if (typeof v === "string") {
              respHeaders.set(k, v);
            }
          }
          const status = res.statusCode ?? 0;
          const buf = Buffer.concat(chunks);
          resolve(
            new Response(status === 204 || status === 304 ? null : buf, {
              status,
              headers: respHeaders,
            }),
          );
        }
      });
      res.once("error", (err) => {
        cleanup();
        finishErr(err);
      });
    }

    const onAbort = () => {
      req.destroy(new Error("Loopback request aborted"));
      finishErr(new Error("Loopback request aborted"));
    };
    const cleanup = () => {
      init.signal?.removeEventListener("abort", onAbort);
    };

    if (init.signal?.aborted) {
      onAbort();
      return;
    }
    init.signal?.addEventListener("abort", onAbort, { once: true });

    req.once("error", (err) => {
      cleanup();
      finishErr(err);
    });
    if (init.body !== undefined) {
      req.write(init.body);
    }
    req.end();
  });
}

async function dispatchLsHttpRequest(
  url: string,
  init: {
    method: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
  fetchImpl?: typeof globalThis.fetch,
): Promise<Response> {
  if (!fetchImpl && (isLoopbackHttpsTarget(url) || isLoopbackHttpTarget(url))) {
    return fetchLoopbackDirect(url, init);
  }
  const fetchFn = fetchImpl ?? globalThis.fetch;
  return fetchFn(url, {...init, redirect:"error"});
}

async function checkHealthz(
  baseUrl: string,
  fetchImpl: typeof globalThis.fetch | undefined,
  timeoutMs: number,
): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await dispatchLsHttpRequest(
      `${baseUrl}/healthz`,
      {
        method: "GET",
        signal: ctrl.signal,
      },
      fetchImpl,
    );
    return res.status === 200;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function checkLsGetUserStatusReachable(
  baseUrl: string,
  csrfToken: string,
  fetchImpl: typeof globalThis.fetch | undefined,
  timeoutMs: number,
): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await dispatchLsHttpRequest(
      `${baseUrl}/exa.language_server_pb.LanguageServerService/GetUserStatus`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Connect-Protocol-Version": "1",
          "x-codeium-csrf-token": csrfToken,
        },
        body: "{}",
        signal: ctrl.signal,
      },
      fetchImpl,
    );
    return res.status === 200;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function checkLsEndpointReachable(
  baseUrl: string,
  csrfToken: string,
  fetchImpl: typeof globalThis.fetch | undefined,
  timeoutMs: number,
): Promise<boolean> {
  if (await checkHealthz(baseUrl, fetchImpl, timeoutMs)) {
    return true;
  }
  return checkLsGetUserStatusReachable(baseUrl, csrfToken, fetchImpl, timeoutMs);
}

/** Only a remote host may substitute an authenticated LS identity for desktop storage. */
export function isRemoteHost(opts?: LsClientOptions, platform = process.platform): boolean {
  const env = opts?.env ?? process.env;
  if (isRealSshConnectionValue(env.SSH_CONNECTION) || env.SSH_CLIENT?.trim() || env.SSH_TTY?.trim() ||
      /^hub-/i.test(env.ANTIGRAVITY_LS_VERSION?.trim() ?? "")) return true;
  if (platform !== "linux" || env.DISPLAY?.trim() || env.WAYLAND_DISPLAY?.trim()) return false;
  if (env.ANTIGRAVITY_LS_ADDRESS?.trim()) return true;
  const root = path.join(opts?.userHomeDir ?? os.homedir(), ".antigravity-hub-server");
  try {
    return fs.statSync(root).isDirectory();
  } catch {
    return false;
  }
}

export function missingRemoteLsAuth(opts?: LsClientOptions): boolean {
  const env = opts?.env ?? process.env;
  return isRemoteHost(opts) && (!env.ANTIGRAVITY_LS_ADDRESS?.trim() || !env.ANTIGRAVITY_CSRF_TOKEN?.trim());
}

export function remoteLsAuthHint(en: boolean): string {
  return en
    ? "Remote-SSH has no usable authenticated language server connection. Reconnect from the signed-in window and run /fc doctor on the remote host. Identity and quota remain unverified."
    : "Remote-SSH 缺少可用的语言服务连接或认证。请从已登录的窗口重连，在远端运行 /fc doctor。身份与配额尚未核实。";
}

// Optional, short-lived handoff from a trusted launcher. Never search logs or
// process arguments. An explicit but invalid handoff must not select another login.
function remoteLsHandoff(env: NodeJS.ProcessEnv): LocalLsConnection | null | undefined {
  if (process.platform !== "linux" || !process.getuid) return undefined;
  const uid = process.getuid();
  const runtime = env.XDG_RUNTIME_DIR?.trim() || path.join("/run/user", String(uid));
  if (!path.isAbsolute(runtime)) return undefined;
  const dir = path.join(runtime, "agy-family-control");
  const file = path.join(dir, "remote-ls.json");
  let fd: number | undefined;
  try {
    const entry = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!entry) return undefined;
    const parent = fs.lstatSync(dir);
    if (!parent.isDirectory() || parent.uid !== uid || (parent.mode & 0o077) || !entry.isFile()) return null;
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.uid !== uid || (st.mode & 0o077) || st.nlink !== 1) return null;
    const rawBuf = Buffer.allocUnsafe(8193);
    let rawLen = 0;
    while (rawLen <= 8192) {
      const n = fs.readSync(fd, rawBuf, rawLen, 8193 - rawLen, null);
      if (n === 0) break;
      rawLen += n;
    }
    if (rawLen > 8192) return null;
    const { pid, address, csrfToken, expiresAtMs, lsVersion } = JSON.parse(rawBuf.subarray(0, rawLen).toString("utf8"));
    const now = Date.now();
    if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= now || expiresAtMs > now + 3600000 ||
        typeof address !== "string" || typeof csrfToken !== "string" || !/^[!-~]{1,4096}$/.test(csrfToken) ||
        !isPidAlive(pid)) return null;
    const baseUrl = normalizeLsBaseUrl(address);
    if (!validLsEndpoint(baseUrl) || !matchesAdvertisedSession(baseUrl, csrfToken, env)) return null;
    const version = typeof lsVersion === "string" && /^hub-[\w.-]{1,64}$/.test(lsVersion) ? lsVersion : null;
    if (version && env.ANTIGRAVITY_LS_VERSION?.trim() && version !== env.ANTIGRAVITY_LS_VERSION.trim()) return null;
    return { baseUrl, csrfToken, pid, lsVersion: version, source: "remote_handoff" };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function validLsEndpoint(baseUrl: string): boolean {
  const match = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})$/i.exec(baseUrl);
  return !!match && Number(match[1]) <= 65535;
}

function matchesAdvertisedSession(baseUrl: string, csrfToken: string, env: NodeJS.ProcessEnv): boolean {
  const address = env.ANTIGRAVITY_LS_ADDRESS?.trim();
  const token = env.ANTIGRAVITY_CSRF_TOKEN?.trim();
  const canonical = (url: string) => normalizeLsBaseUrl(url).toLowerCase().replace("//localhost:", "//127.0.0.1:");
  return (!address || canonical(address) === canonical(baseUrl)) && (!token || token === csrfToken);
}

/** Try the advertised session, a private Linux handoff, then authenticated daemon files. */
export async function discoverLocalLanguageServer(
  opts?: LsClientOptions,
): Promise<LocalLsConnection | null> {
  const env = opts?.env ?? process.env;
  const fetchImpl = opts?.fetchImpl;
  const healthTimeoutMs = opts?.healthTimeoutMs ?? 200;

  if (env.ANTIGRAVITY_LS_ADDRESS && env.ANTIGRAVITY_CSRF_TOKEN) {
    const baseUrl = normalizeLsBaseUrl(env.ANTIGRAVITY_LS_ADDRESS);
    const csrfToken = env.ANTIGRAVITY_CSRF_TOKEN.trim();
    if (csrfToken && /^[!-~]{1,4096}$/.test(csrfToken) && validLsEndpoint(baseUrl) &&
        await checkLsEndpointReachable(baseUrl, csrfToken, fetchImpl, healthTimeoutMs)) {
      return {
        baseUrl,
        csrfToken,
        lsVersion: env.ANTIGRAVITY_LS_VERSION?.trim() ?? null,
        pid: null,
        source: "env",
      };
    }
  }

  if (isRemoteHost(opts)) {
    const handoff = remoteLsHandoff(env);
    if (handoff !== undefined) {
      return handoff && await checkLsGetUserStatusReachable(
        handoff.baseUrl, handoff.csrfToken, fetchImpl, healthTimeoutMs,
      ) ? handoff : null;
    }
  }

  const hubFiles: Array<{fullPath:string; mtimeMs:number}> = [];
  for (const root of resolveDesktopHubRootDirs(opts)) {
    const daemonDir = path.join(root, "daemon");
    try {
      for (const file of fs.readdirSync(daemonDir,{withFileTypes:true})) {
        if (!file.isFile() || !/^hub_\d+\.json$/i.test(file.name)) continue;
        const fullPath = path.join(daemonDir, file.name);
        const stat = fs.statSync(fullPath);
        if (process.getuid && stat.uid !== process.getuid()) continue;
        hubFiles.push({fullPath,mtimeMs:stat.mtimeMs});
      }
    } catch { /* not every host has each directory */ }
  }
  hubFiles.sort((a,b) => b.mtimeMs-a.mtimeMs);

  for (const hf of hubFiles) {
    try {
      const content = readBoundedUtf8FileSync(
        hf.fullPath,
        65536,
        defaultFastStateRetryDelays(),
      );
      if (content === null) continue;
      const parsed = JSON.parse(content) as {
        pid?: number;
        httpPort?: number;
        httpsPort?: number;
        lsVersion?: string;
        csrfToken?: string;
      };
      if (
        typeof parsed.pid !== "number" ||
        typeof parsed.csrfToken !== "string" ||
        !parsed.csrfToken
      ) {
        continue;
      }
      if (!isPidAlive(parsed.pid)) {
        continue;
      }
      const candidateUrls: string[] = [];
      if (
        typeof parsed.httpPort === "number" &&
        Number.isInteger(parsed.httpPort) &&
        parsed.httpPort > 0 &&
        parsed.httpPort <= 65535
      ) {
        candidateUrls.push(`http://127.0.0.1:${parsed.httpPort}`);
      }
      if (
        typeof parsed.httpsPort === "number" &&
        Number.isInteger(parsed.httpsPort) &&
        parsed.httpsPort > 0 &&
        parsed.httpsPort <= 65535
      ) {
        candidateUrls.push(`https://127.0.0.1:${parsed.httpsPort}`);
      }
      for (const baseUrl of candidateUrls) {
        // An explicitly advertised Remote-SSH session must never attach to a different login.
        if (!matchesAdvertisedSession(baseUrl, parsed.csrfToken, env)) continue;
        if (
          await checkLsEndpointReachable(
            baseUrl,
            parsed.csrfToken,
            fetchImpl,
            healthTimeoutMs,
          )
        ) {
          return {
            baseUrl,
            csrfToken: parsed.csrfToken,
            lsVersion:
              typeof parsed.lsVersion === "string" ? parsed.lsVersion : null,
            pid: parsed.pid,
            source: "daemon_hub",
            sourceMtimeMs: Math.trunc(hf.mtimeMs) || null,
          };
        }
      }
    } catch {
      // Try next hub file
    }
  }

  const platform = opts?.platform ?? process.platform;
  for (const cf of resolveLocalCliDaemonCandidatesSync(opts)) {
    try {
      const safeRead = readSafeCliDaemonFileSync(cf.fullPath, platform);
      if (!safeRead) continue;
      const parsed = JSON.parse(safeRead.content) as {
        pid?: number;
        port?: number;
        httpPort?: number;
        httpsPort?: number;
        lsVersion?: string;
        version?: string;
        csrfToken?: string;
      };
      const csrfToken =
        typeof parsed.csrfToken === "string" ? parsed.csrfToken.trim() : "";
      if (
        typeof parsed.pid !== "number" ||
        !csrfToken ||
        !/^[!-~]{1,4096}$/.test(csrfToken)
      ) {
        continue;
      }
      if (!isPidAlive(parsed.pid)) {
        continue;
      }
      const candidateUrls: string[] = [];
      const pushUrl = (u: string) => {
        if (!candidateUrls.includes(u)) candidateUrls.push(u);
      };
      if (
        typeof parsed.port === "number" &&
        Number.isInteger(parsed.port) &&
        parsed.port > 0 &&
        parsed.port <= 65535
      ) {
        pushUrl(`http://127.0.0.1:${parsed.port}`);
      }
      if (
        typeof parsed.httpPort === "number" &&
        Number.isInteger(parsed.httpPort) &&
        parsed.httpPort > 0 &&
        parsed.httpPort <= 65535
      ) {
        pushUrl(`http://127.0.0.1:${parsed.httpPort}`);
      }
      if (
        typeof parsed.httpsPort === "number" &&
        Number.isInteger(parsed.httpsPort) &&
        parsed.httpsPort > 0 &&
        parsed.httpsPort <= 65535
      ) {
        pushUrl(`https://127.0.0.1:${parsed.httpsPort}`);
      }
      const lsVersion =
        typeof parsed.lsVersion === "string" && parsed.lsVersion.trim().length > 0
          ? parsed.lsVersion.trim()
          : typeof parsed.version === "string" && parsed.version.trim().length > 0
            ? parsed.version.trim()
            : null;
      for (const baseUrl of candidateUrls) {
        if (!matchesAdvertisedSession(baseUrl, csrfToken, env)) continue;
        // Require CSRF-authenticated GetUserStatus reachability (never unauthenticated /healthz).
        if (
          await checkLsGetUserStatusReachable(
            baseUrl,
            csrfToken,
            fetchImpl,
            healthTimeoutMs,
          )
        ) {
          return {
            baseUrl,
            csrfToken,
            lsVersion,
            pid: parsed.pid,
            source: "cli_daemon",
            sourceMtimeMs: safeRead.mtimeMs || null,
          };
        }
      }
    } catch {
      // Try next cli-server.json candidate
    }
  }

  return null;
}

export const AGY_CLI_MIN_VERSION = "1.5.28";

export interface ParsedAgyCliVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly version: string;
}

/**
 * Parses `agy --version` output (`agy 1.5.28`, `Antigravity CLI version 1.5.30`, `v1.6.0`, etc.).
 */
export function parseAgyCliVersion(raw: string): ParsedAgyCliVersion | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = /^(?:(?:agy|Antigravity CLI)\s+(?:version\s+)?)?v?(\d+)\.(\d+)\.(\d+)\b/im.exec(
    trimmed,
  );
  if (!match) return null;
  const major = Number.parseInt(match[1]!, 10);
  const minor = Number.parseInt(match[2]!, 10);
  const patch = Number.parseInt(match[3]!, 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) {
    return null;
  }
  return { major, minor, patch, version: `${major}.${minor}.${patch}` };
}

/**
 * Enforces strict `agy --version >= 1.5.28` guard before invoking `agy usage --json`,
 * preventing older CLI builds from hanging or returning non-JSON prompts.
 */
export function isSupportedAgyCliVersion(raw: string): boolean {
  const parsed = parseAgyCliVersion(raw);
  if (!parsed) return false;
  if (parsed.major > 1) return true;
  if (parsed.major < 1) return false;
  if (parsed.minor > 5) return true;
  if (parsed.minor < 5) return false;
  return parsed.patch >= 28;
}

/**
 * Resolves `agy` / `agy.exe` across explicit `AGY_BIN`, `PATH`, user install dirs,
 * and Antigravity 2.x IDE-managed binary locations on Windows, macOS, and Linux.
 */
export function resolveAgyCliExecutable(opts?: LsClientOptions): string | null {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const home = opts?.userHomeDir ?? os.homedir();
  const localAppData =
    opts?.localAppDataDir ??
    env.LOCALAPPDATA ??
    path.join(home, "AppData", "Local");
  const binName = platform === "win32" ? "agy.exe" : "agy";
  const pathSep = platform === "win32" ? ";" : ":";
  const joinPath = platform === "win32" ? path.win32.join : path.posix.join;

  const isExistingFile = (cand: string): boolean => {
    try {
      return fs.existsSync(cand) && fs.statSync(cand).isFile();
    } catch {
      return false;
    }
  };

  const explicitBin = env.AGY_BIN?.trim();
  if (explicitBin) {
    return isExistingFile(explicitBin) ? explicitBin : null;
  }

  const candidates: string[] = [];
  const pushUnique = (cand: string) => {
    const key = platform === "win32" ? cand.toLowerCase() : cand;
    if (!candidates.some((x) => (platform === "win32" ? x.toLowerCase() : x) === key)) {
      candidates.push(cand);
    }
  };

  if (env.PATH) {
    for (const dir of env.PATH.split(pathSep)) {
      const trimmed = dir.trim().replace(/^"|"$/g, "");
      if (trimmed) {
        pushUnique(joinPath(trimmed, binName));
      }
    }
  }

  if (platform === "win32") {
    pushUnique(joinPath(localAppData, "agy", "bin", binName));
    pushUnique(joinPath(home, ".gemini", "antigravity-cli", binName));
    pushUnique(joinPath(home, ".gemini", "antigravity-cli", "bin", binName));
    pushUnique(joinPath(home, ".gemini", "bin", binName));
    pushUnique(joinPath(home, ".local", "bin", binName));
    // IDE-managed Antigravity 2.x standalone IDE & Desktop App CLI paths
    pushUnique(joinPath(localAppData, "Programs", "Antigravity IDE", "resources", "app", "bin", binName));
    pushUnique(joinPath(localAppData, "Programs", "Antigravity IDE", "bin", binName));
    pushUnique(joinPath(localAppData, "Programs", "Antigravity", "resources", "app", "bin", binName));
    pushUnique(joinPath(localAppData, "Programs", "Antigravity", "bin", binName));
    pushUnique(joinPath(localAppData, "Programs", "Antigravity", binName));
    pushUnique(joinPath(localAppData, "Programs", "antigravity", binName));
    pushUnique(joinPath(localAppData, "antigravity-cli", binName));
    pushUnique(joinPath(localAppData, "Google", "Antigravity", binName));
  } else if (platform === "darwin") {
    pushUnique(joinPath(home, ".local", "bin", binName));
    pushUnique(joinPath(home, ".gemini", "bin", binName));
    pushUnique(joinPath(home, ".gemini", "antigravity-cli", "bin", binName));
    pushUnique(joinPath(home, ".gemini", "antigravity-cli", binName));
    pushUnique(joinPath(home, "Library", "Application Support", "Antigravity IDE", "bin", binName));
    pushUnique("/Applications/Antigravity IDE.app/Contents/Resources/app/bin/agy");
    pushUnique("/Applications/Antigravity.app/Contents/Resources/app/bin/agy");
    pushUnique("/opt/homebrew/bin/agy");
    pushUnique("/usr/local/bin/agy");
  } else {
    pushUnique(joinPath(home, ".local", "bin", binName));
    pushUnique(joinPath(home, ".gemini", "bin", binName));
    pushUnique(joinPath(home, ".gemini", "antigravity-cli", "bin", binName));
    pushUnique(joinPath(home, ".gemini", "antigravity-cli", binName));
    const agentExe = typeof env.ANTIGRAVITY_AGENTAPI_EXE === "string" ? env.ANTIGRAVITY_AGENTAPI_EXE.trim() : "";
    if (agentExe && agentExe.startsWith("/")) {
      for (let cur = path.posix.dirname(agentExe), depth = 0; depth < 5 && cur && cur !== path.posix.dirname(cur); cur = path.posix.dirname(cur), depth++) {
        pushUnique(joinPath(cur, "resources", "app", "bin", binName));
        pushUnique(joinPath(cur, "resources", "bin", binName));
        pushUnique(joinPath(cur, "bin", binName));
      }
    }
    pushUnique("/usr/share/antigravity/resources/app/bin/agy");
    pushUnique("/usr/share/antigravity/resources/bin/agy");
    pushUnique("/usr/share/antigravity/bin/agy");
    pushUnique("/opt/Antigravity IDE/resources/app/bin/agy");
    pushUnique("/opt/Antigravity/resources/app/bin/agy");
    pushUnique("/usr/local/bin/agy");
    pushUnique("/usr/bin/agy");
  }

  for (const cand of candidates) {
    if (isExistingFile(cand)) {
      return cand;
    }
  }
  return null;
}

export const AGY_CLI_MAX_OUTPUT_BYTES = 256 * 1024; // 256 KiB cap

function runAgyCliSubprocess(
  exe: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  timeoutMs: number,
  maxBytes: number,
): Promise<{ code: number | null; stdout: string; stderr: string } | null> {
  return new Promise((resolve) => {
    const isWinCmdScript = process.platform === "win32" && /\.(cmd|bat)$/i.test(exe);
    const spawnCmd = isWinCmdScript
      ? (env.COMSPEC?.trim() || process.env.COMSPEC?.trim() || "cmd.exe")
      : exe;
    const spawnArgs = isWinCmdScript ? ["/d", "/s", "/c", exe, ...args] : [...args];
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(spawnCmd, spawnArgs, {
        shell: false,
        windowsHide: true,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      resolve(null);
      return;
    }

    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (val: { code: number | null; stdout: string; stderr: string } | null) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(val);
      }
    };

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // Ignore
      }
      finish(null);
    }, timeoutMs);

    const onChunk = (target: Buffer[], chunk: Buffer) => {
      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        try {
          child.kill();
        } catch {
          // Ignore
        }
        finish(null);
        return;
      }
      target.push(chunk);
    };

    child.stdout?.on("data", (chunk: Buffer) => onChunk(outChunks, chunk));
    child.stderr?.on("data", (chunk: Buffer) => onChunk(errChunks, chunk));
    child.on("error", () => finish(null));
    child.on("close", (code) => {
      if (settled) return;
      finish({
        code,
        stdout: Buffer.concat(outChunks).toString("utf8"),
        stderr: Buffer.concat(errChunks).toString("utf8"),
      });
    });
  });
}

/**
 * Secondary offline CLI fallback (`agy.exe usage --json`):
 * Verifies `agy --version >= 1.5.28` first, then runs with `windowsHide: true`, `shell: false`,
 * `GEMINI_API_KEY` & `GOOGLE_GEMINI_BASE_URL` stripped, and 256 KiB cap.
 */
export async function probeQuotaViaAgyCli(
  opts?: LsClientOptions & {
    cliExecutableOverride?: string;
    timeoutMs?: number;
    skipVersionCheck?: boolean;
    pluginDataDir?: string;
  },
): Promise<LocalQuotaBucketState[] | null> {
  const exe = opts?.cliExecutableOverride ?? resolveAgyCliExecutable(opts);
  if (!exe) {
    return null;
  }

  const sanitizedEnv: NodeJS.ProcessEnv = { ...(opts?.env ?? process.env) };
  delete sanitizedEnv.GEMINI_API_KEY;
  delete sanitizedEnv.GOOGLE_GEMINI_BASE_URL;
  delete sanitizedEnv.AGY_FC_INTERNAL_PROBE;
  delete sanitizedEnv[CLI_PROBE_TOKEN_ENV];

  const totalTimeoutMs = opts?.timeoutMs ?? 12_000;
  let probeLockPath: string | null = null;
  let probeToken: string | null = null;
  if (opts?.pluginDataDir && opts.pluginDataDir.trim().length > 0) {
    try {
      const dir = opts.pluginDataDir.trim();
      fs.mkdirSync(dir, { recursive: true });
      probeToken = randomBytes(16).toString("hex");
      probeLockPath = path.join(dir, CLI_PROBE_LOCK_FILENAME);
      fs.writeFileSync(
        probeLockPath,
        JSON.stringify({
          token: probeToken,
          pid: process.pid,
          expiresAtMs: Date.now() + 15_000,
        }),
        { encoding: "utf8", mode: 0o600 },
      );
      sanitizedEnv[CLI_PROBE_TOKEN_ENV] = probeToken;
    } catch {
      probeLockPath = null;
      probeToken = null;
      delete sanitizedEnv[CLI_PROBE_TOKEN_ENV];
    }
  }

  try {
    if (!opts?.skipVersionCheck) {
      const versionRes = await runAgyCliSubprocess(
        exe,
        ["--version"],
        sanitizedEnv,
        Math.min(totalTimeoutMs, 5_000),
        16 * 1024,
      );
      if (!versionRes || versionRes.code !== 0) {
        return null;
      }
      const combinedVersion = `${versionRes.stdout}\n${versionRes.stderr}`.trim();
      if (!isSupportedAgyCliVersion(combinedVersion)) {
        return null;
      }
    }

    const usageRes = await runAgyCliSubprocess(
      exe,
      ["usage", "--json"],
      sanitizedEnv,
      totalTimeoutMs,
      AGY_CLI_MAX_OUTPUT_BYTES,
    );
    if (!usageRes || usageRes.code !== 0) {
      return null;
    }
    try {
      const parsed = JSON.parse(usageRes.stdout) as RawLsQuotaSummaryLike;
      return normalizeOfficialQuotaBuckets(parsed);
    } catch {
      return null;
    }
  } finally {
    if (probeLockPath && probeToken) {
      try {
        const current = fs.readFileSync(probeLockPath, "utf8");
        if (current.includes(probeToken)) {
          fs.unlinkSync(probeLockPath);
        }
      } catch {
        // Already removed or absent
      }
    }
  }
}

export async function callConnectJsonRpc<TRes>(params: {
  conn: LocalLsConnection;
  servicePath: string;
  csrfHeaderName: "x-codeium-csrf-token" | "x-antigravity-csrf-token";
  body?: Record<string, unknown>;
  fetchImpl?: typeof globalThis.fetch;
  timeoutMs?: number;
}): Promise<TRes> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), params.timeoutMs ?? 500);
  try {
    const res = await dispatchLsHttpRequest(
      `${params.conn.baseUrl}${params.servicePath}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Connect-Protocol-Version": "1",
          [params.csrfHeaderName]: params.conn.csrfToken,
        },
        body: JSON.stringify(params.body ?? {}),
        signal: ctrl.signal,
      },
      params.fetchImpl,
    );
    if (!res.ok) {
      throw new Error(`Connect RPC ${params.servicePath} returned HTTP ${res.status}`);
    }
    return (await res.json()) as TRes;
  } finally {
    clearTimeout(timer);
  }
}

export async function retrieveUserQuotaSummary(
  conn: LocalLsConnection,
  opts?: LsClientOptions & { nowMs?: number },
): Promise<LocalQuotaBucketState[]> {
  const raw = await callConnectJsonRpc<RawLsQuotaSummaryLike>({
    conn,
    servicePath:
      "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary",
    csrfHeaderName: "x-codeium-csrf-token",
    fetchImpl: opts?.fetchImpl,
    timeoutMs: opts?.rpcTimeoutMs ?? 2000,
  });
  return normalizeOfficialQuotaBuckets(raw, opts?.nowMs);
}

export const MAX_AVATAR_DATA_URL_CHARS = 49_152;
const SAFE_AVATAR_DATA_URL_RE =
  /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Strictly validates local base64 `data:image/*` avatars returned by local LS `GetUserStatus`.
 * Rejects `http(s)://`, `svg`, oversized strings, or malformed data URIs so zero external requests can ever occur.
 */
export function sanitizeAvatarDataUrl(raw: unknown): string {
  if (typeof raw !== "string") {
    return "";
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > MAX_AVATAR_DATA_URL_CHARS ||
    !SAFE_AVATAR_DATA_URL_RE.test(trimmed)
  ) {
    return "";
  }
  return trimmed;
}

export interface RawUserTierLike {
  readonly id?: string | null;
  readonly name?: string | null;
  readonly description?: string | null;
  readonly multiplier?: number | null;
  readonly upgradeSubscriptionText?: string | null;
  readonly upgradeSubscriptionUri?: string | null;
}

/**
 * Resolves exact subscription tier badge labels (`Ultra 20x`, `Ultra 5x`, `Ultra`, `Pro`, `Plus`, `Team`, `Free`),
 * matching `agy-powertools` `subscriptionIdentity` (`g1-ultra-tier` / `subscribed to the best Google AI plan` vs `ultra-lite` / upgrade prompt).
 */
export function resolveSubscriptionTierLabel(
  tier?: RawUserTierLike | null,
): string {
  if (!tier || typeof tier !== "object") {
    return "";
  }
  const name = typeof tier.name === "string" ? tier.name.trim() : "";
  const id = typeof tier.id === "string" ? tier.id.trim() : "";
  const description =
    typeof tier.description === "string" ? tier.description.trim() : "";
  const values = [name, id, description].filter(Boolean).join(" ");
  if (!values) {
    return "";
  }
  const family = /ultra/i.test(values)
    ? "ultra"
    : /\bpro\b/i.test(values)
      ? "pro"
      : /\bplus\b/i.test(values)
        ? "plus"
        : /\b(?:team|business|enterprise)\b/i.test(values)
          ? "team"
          : /\b(?:free|standard|default)\b/i.test(values)
            ? "free"
            : "unknown";

  if (family === "ultra") {
    const explicitMatch = values.match(
      /(?:\bultra[\s_-]*|\b)(20|5)\s*[x×](?=$|[\W_])/i,
    );
    const explicit =
      tier.multiplier === 20 || tier.multiplier === 5
        ? tier.multiplier
        : Number(explicitMatch?.[1] || 0);
    let multiplier: 20 | 5 | null =
      explicit === 20 || explicit === 5 ? explicit : null;
    if (!multiplier) {
      const upgradeText =
        typeof tier.upgradeSubscriptionText === "string"
          ? tier.upgradeSubscriptionText.trim()
          : "";
      const upgradeUri =
        typeof tier.upgradeSubscriptionUri === "string"
          ? tier.upgradeSubscriptionUri.trim()
          : "";
      if (/\bsubscribed\s+to\s+the\s+best\s+google\s+ai\s+plan\b/i.test(upgradeText)) {
        multiplier = 20;
      } else if (
        /ultra[\s_-]*lite/i.test(values) ||
        /\bupgrade\b[\s\S]*\b(?:higher\s+google\s+ai\s+ultra|highest\s+rate\s+limits)\b/i.test(
          upgradeText,
        ) ||
        Boolean(upgradeUri)
      ) {
        multiplier = 5;
      } else if (/^g1-ultra-tier$/i.test(id)) {
        multiplier = 20;
      }
    }
    return multiplier ? `Ultra ${multiplier}x` : "Ultra";
  }
  if (family === "pro") return "Pro";
  if (family === "plus") return "Plus";
  if (family === "team") return "Team";
  if (family === "free") return "Free";
  return (name || id).slice(0, 64);
}

export interface BlindedUserStatusResult {
  readonly signedIn: boolean;
  /** `HMAC-SHA256(K_blind, email)` when `kBlind` is configured, else local-only `SHA-256` fingerprint. NEVER raw email! */
  readonly accountBlindId: string | null;
  /** Local SHA-256 fingerprint of LS email for `canRecordQuota` cross-checking against `app_storage.json` / `state.vscdb`. */
  readonly localIdentityFingerprint: string | null;
  /** Real SHA-256 fingerprint read from `app_storage.json` or IDE `state.vscdb` (`null` when missing/unreadable, `B-24`). */
  readonly storageConfirmedFingerprint: string | null;
  /** True when neither `app_storage.json` nor IDE `state.vscdb` yielded a verified local fingerprint (`B-24`). */
  readonly storageUnverified: boolean;
  readonly isPreRegisteredPersonalBypass: boolean;
  readonly credits: AiCreditsSnapshot;
  readonly modelCount: number;
  /** Detected active Antigravity surface (`desktop | ide | cli`). */
  readonly activeSurface?: AppStorageSurface;
  /** Per-pool 5h quota hints extracted from `GetUserStatus.cascadeModelConfigData.clientModelConfigs` for dual-RPC drift reconciliation. */
  readonly fiveHourQuotaHints?: readonly LocalQuotaBucketState[];
}

export interface RawClientModelConfigLike {
  readonly label?: string;
  readonly modelId?: string;
  readonly modelOrAlias?: {
    readonly model?: string;
    readonly alias?: string;
  };
  readonly quotaInfo?: {
    readonly remainingFraction?: number;
    readonly remaining_fraction?: number;
    readonly resetTime?: string;
    readonly reset_time?: string;
  };
}

export interface RawGetUserStatusResponse {
  userStatus?: {
    name?: string;
    email?: string;
    profilePictureUrl?: string;
    userTier?: {
      id?: string;
      name?: string;
      description?: string;
      upgradeSubscriptionText?: string;
      upgradeSubscriptionUri?: string;
    };
    planStatus?: {
      planInfo?: {
        monthlyPromptCredits?: number;
        monthlyFlowCredits?: number;
      };
      availablePromptCredits?: number;
      availableFlowCredits?: number;
    };
    cascadeModelConfigData?: {
      clientModelConfigs?: readonly RawClientModelConfigLike[];
    };
  };
}

const IDE_STATE_AUTH_SQL =
  "SELECT key, value FROM ItemTable WHERE key IN ('google.google-antigravity', 'antigravityAuthStatus')";

const readIdeStateItemTableRowsSync: IdeStateRowReader = (dbPath: string) => {
  if (!dbPath || !fs.existsSync(dbPath)) return [];
  let db: { prepare: (sql: string) => { all: () => unknown[] }; close: () => void } | null = null;
  try {
    const { DatabaseSync } = loadSqliteSync();
    db = new DatabaseSync(dbPath, { readOnly: true, timeout: 1500 });
    const rows = db.prepare(IDE_STATE_AUTH_SQL).all() as Array<{ key?: unknown; value?: unknown }>;
    return rows
      .filter((r) => typeof r?.key === "string")
      .map((r) => ({ key: r.key as string, value: r.value }));
  } catch {
    return [];
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close error
    }
  }
};

function classifyClientModelConfigFiveHourBucket(cfg: RawClientModelConfigLike): string | null {
  const combined = [
    cfg.label ?? "",
    cfg.modelId ?? "",
    cfg.modelOrAlias?.model ?? "",
    cfg.modelOrAlias?.alias ?? "",
  ]
    .filter((s) => typeof s === "string" && s.trim().length > 0)
    .join(" ");
  if (!combined) return null;
  if (/\bargon\b/i.test(combined)) return "argon-5h";
  if (/\b(?:claude|opus|sonnet|haiku|fable|gpt|openai|o[134](?:[-_\s]|$))\b/i.test(combined)) {
    return "3p-5h";
  }
  if (
    /\b(?:gemini|orchestrator|neon|carbon|hydrogen)\b/i.test(combined) ||
    /\bMODEL_PLACEHOLDER_M(?:427|437|438|525|526|527|528|532|533|534|535|537|667)\b/i.test(combined)
  ) {
    return "gemini-5h";
  }
  return defaultFiveHourBucketForGroup(classifyModelBucketGroup(combined));
}

/**
 * Extracts per-pool 5-hour quota hints from `GetUserStatus.cascadeModelConfigData.clientModelConfigs`.
 * Used to reconcile fresher `GetUserStatus` readings when `RetrieveUserQuotaSummary` lags or omits 5h reset timestamps.
 */
export function extractFiveHourQuotaHintsFromUserStatus(
  raw: RawGetUserStatusResponse,
  nowMs: number = Date.now(),
): LocalQuotaBucketState[] {
  const cfgs = raw.userStatus?.cascadeModelConfigData?.clientModelConfigs;
  if (!Array.isArray(cfgs) || cfgs.length === 0) return [];

  const byBucket = new Map<string, LocalQuotaBucketState>();
  for (const cfg of cfgs) {
    if (!cfg || typeof cfg !== "object") continue;
    const qi = cfg.quotaInfo;
    if (!qi || typeof qi !== "object") continue;
    const rawFrac = qi.remainingFraction ?? qi.remaining_fraction;
    if (typeof rawFrac !== "number" || !Number.isFinite(rawFrac)) continue;

    const bucketId = classifyClientModelConfigFiveHourBucket(cfg);
    if (!bucketId) continue;

    const remainingFraction = Math.min(1, Math.max(0, rawFrac));
    const remainingPpm = Math.round(remainingFraction * PPM_SCALE);
    const rawReset = qi.resetTime ?? qi.reset_time ?? null;
    const parsedResetMs =
      typeof rawReset === "string" && rawReset.trim().length > 0
        ? Date.parse(rawReset)
        : Number.NaN;
    const resetAtMs = Number.isFinite(parsedResetMs) ? parsedResetMs : null;
    const resetTimeIso = resetAtMs !== null ? new Date(resetAtMs).toISOString() : null;
    const likelyReset = resetAtMs !== null && resetAtMs <= nowMs;
    const untouched = remainingPpm === PPM_SCALE && resetAtMs === null;

    const candidate: LocalQuotaBucketState = {
      bucketId,
      displayName:
        bucketId === "gemini-5h"
          ? "Gemini 5h"
          : bucketId === "argon-5h"
            ? "Argon 5h"
            : "Claude & GPT 5h",
      groupName:
        bucketId === "gemini-5h"
          ? "Gemini"
          : bucketId === "argon-5h"
            ? "Argon"
            : "Claude & GPT",
      window: "5h",
      remainingFraction,
      remainingPpm,
      resetTimeIso,
      resetAtMs,
      untouched,
      likelyReset,
    };

    const existing = byBucket.get(bucketId);
    if (!existing) {
      byBucket.set(bucketId, candidate);
      continue;
    }
    // Prefer active (non-expired) over expired, then lower remaining fraction, then non-null later reset time
    if (existing.likelyReset !== candidate.likelyReset) {
      if (!candidate.likelyReset) byBucket.set(bucketId, candidate);
      continue;
    }
    if (candidate.remainingPpm < existing.remainingPpm) {
      byBucket.set(bucketId, candidate);
      continue;
    }
    if (
      candidate.remainingPpm === existing.remainingPpm &&
      candidate.resetAtMs !== null &&
      (existing.resetAtMs === null || candidate.resetAtMs > existing.resetAtMs)
    ) {
      byBucket.set(bucketId, candidate);
    }
  }

  return [...byBucket.values()];
}

const DUAL_RPC_RESET_MATCH_TOLERANCE_MS = 10 * 60_000; // 10 minutes

/**
 * Reconciles `RetrieveUserQuotaSummary` buckets against fresher 5h hints from `GetUserStatus`:
 * - Uses `Math.min` on `remainingFraction` within the same 5h window so fresher `GetUserStatus` drops
 *   are not masked by a lagging `1.0` reading from `RetrieveUserQuotaSummary`.
 * - Adopts non-null 5h `resetAtMs` / `resetTimeIso` from `GetUserStatus` when `RetrieveUserQuotaSummary` omits it.
 * - Adopts a newer active `GetUserStatus` 5h window when `RetrieveUserQuotaSummary` is still stuck on an expired reset.
 */
export function reconcileFiveHourQuotaWithUserStatus(
  summaryBuckets: readonly LocalQuotaBucketState[],
  userStatusHints: readonly LocalQuotaBucketState[] | null | undefined,
  nowMs: number = Date.now(),
): LocalQuotaBucketState[] {
  if (!userStatusHints || userStatusHints.length === 0 || summaryBuckets.length === 0) {
    return [...summaryBuckets];
  }
  const hintById = new Map<string, LocalQuotaBucketState>();
  for (const h of userStatusHints) {
    hintById.set(h.bucketId, h);
  }

  return summaryBuckets.map((b) => {
    const isFiveHour = b.window === "5h" || b.bucketId.endsWith("-5h");
    if (!isFiveHour) return b;
    const hint = hintById.get(b.bucketId);
    if (!hint) return b;

    const summaryExpired = b.resetAtMs !== null && b.resetAtMs <= nowMs;
    const hintActive = hint.resetAtMs !== null && hint.resetAtMs > nowMs;
    if (summaryExpired && hintActive) {
      return {
        ...b,
        remainingFraction: hint.remainingFraction,
        remainingPpm: hint.remainingPpm,
        resetAtMs: hint.resetAtMs,
        resetTimeIso: hint.resetTimeIso,
        untouched: hint.untouched,
        likelyReset: false,
      };
    }

    const sameOrMissingReset =
      b.resetAtMs === null ||
      hint.resetAtMs === null ||
      Math.abs(b.resetAtMs - hint.resetAtMs) <= DUAL_RPC_RESET_MATCH_TOLERANCE_MS;
    if (!sameOrMissingReset) return b;

    const minFraction = Math.min(b.remainingFraction, hint.remainingFraction);
    const minPpm = Math.round(minFraction * PPM_SCALE);
    const mergedResetAtMs = b.resetAtMs ?? (hintActive ? hint.resetAtMs : hint.resetAtMs);
    const mergedResetIso =
      mergedResetAtMs !== null
        ? (b.resetAtMs !== null ? b.resetTimeIso : hint.resetTimeIso) ?? new Date(mergedResetAtMs).toISOString()
        : null;
    const untouched = minPpm === PPM_SCALE && mergedResetAtMs === null;
    const likelyReset = mergedResetAtMs !== null && mergedResetAtMs <= nowMs;

    if (
      minPpm === b.remainingPpm &&
      mergedResetAtMs === b.resetAtMs &&
      untouched === b.untouched &&
      likelyReset === b.likelyReset
    ) {
      return b;
    }

    return {
      ...b,
      remainingFraction: minFraction,
      remainingPpm: minPpm,
      resetAtMs: mergedResetAtMs,
      resetTimeIso: mergedResetIso,
      untouched,
      likelyReset,
    };
  });
}

export function resolveAntigravityAppStoragePath(opts?: LsClientOptions): string {
  return resolveAntigravityAppStoragePathFast({
    env: opts?.env,
    userHomeDir: opts?.userHomeDir,
    appDataDir: opts?.appDataDir,
    platform: opts?.platform,
    ideStateDbPath: opts?.ideStateDbPath,
  });
}

/**
 * Synchronously reads Antigravity Desktop `app_storage.json` AND Antigravity 2.x standalone IDE
 * `state.vscdb` (strictly read-only SQLite) and returns ONLY its local SHA-256 fingerprint + `mtimeMs` + `activeSurface`.
 */
export function readAppStorageAccountInfoSync(
  opts?: LsClientOptions,
): AppStorageAccountInfo {
  return readAppStorageAccountInfoFastSync({
    env: opts?.env,
    userHomeDir: opts?.userHomeDir,
    appDataDir: opts?.appDataDir,
    platform: opts?.platform,
    ideStateDbPath: opts?.ideStateDbPath,
    ideStateReader: readIdeStateItemTableRowsSync,
  });
}

/**
 * Reads `%APPDATA%\Antigravity\app_storage.json` (`agy.onboarding.lastLoginUsername` / `jetski.onboarding.lastLoginUsername`)
 * and returns ONLY its local SHA-256 fingerprint (immediately zeroing any temporary buffer).
 */
export async function readAppStorageAccountFingerprint(
  opts?: LsClientOptions,
): Promise<string | null> {
  return readAppStorageAccountInfoSync(opts).localIdentityFingerprint;
}

/**
 * Calls `LanguageServerService/GetUserStatus` (`<15ms`, zero Win32 CredMan token unpacking!),
 * computes `accountBlindId` & `localIdentityFingerprint` in transient memory, zeroes raw `email` buffer immediately,
 * and extracts paid AI Credits (`availablePromptCredits` / `availableFlowCredits`).
 *
 * v0.5.0 L3 anti-bypass invariant: `knownFamilyAccountBlindIds` ALWAYS takes strict precedence over `personalAccountBlindIds`.
 */
export async function getUserStatusAndBlindIdentity(
  conn: LocalLsConnection,
  params?: {
    kBlind?: webcrypto.CryptoKey | null;
    personalAccountBlindIds?: readonly string[];
    knownFamilyAccountBlindIds?: readonly string[];
    lsOptions?: LsClientOptions;
    /** Strictly local-only transient callback (e.g. updating local `account-profiles.json`). Never sent to cloud. */
    onLocalIdentityResolved?: (identity: {
      readonly email: string;
      readonly displayName: string | null;
      readonly avatarDataUrl: string | null;
      readonly planTier: string | null;
    }) => void;
  },
): Promise<BlindedUserStatusResult> {
  const raw = await callConnectJsonRpc<RawGetUserStatusResponse>({
    conn,
    servicePath: "/exa.language_server_pb.LanguageServerService/GetUserStatus",
    csrfHeaderName: "x-codeium-csrf-token",
    fetchImpl: params?.lsOptions?.fetchImpl,
    timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 2000,
  });

  const us = raw.userStatus;
  const resolvedPlanTier = resolveSubscriptionTierLabel(us?.userTier ?? null);
  const resolvedAvatarDataUrl = sanitizeAvatarDataUrl(us?.profilePictureUrl);
  // v2.0 strictly records Antigravity quota only — Flow Credits are never collected or displayed
  const credits: AiCreditsSnapshot = {
    userTierId: us?.userTier?.id ?? null,
    userTierName: us?.userTier?.name ?? null,
    availablePromptCredits:
      typeof us?.planStatus?.availablePromptCredits === "number"
        ? us.planStatus.availablePromptCredits
        : null,
    availableFlowCredits: null,
    monthlyPromptCredits:
      typeof us?.planStatus?.planInfo?.monthlyPromptCredits === "number"
        ? us.planStatus.planInfo.monthlyPromptCredits
        : null,
    monthlyFlowCredits: null,
  };

  const modelCount = Array.isArray(
    us?.cascadeModelConfigData?.clientModelConfigs,
  )
    ? us.cascadeModelConfigData.clientModelConfigs.length
    : 0;

  const fiveHourQuotaHints = extractFiveHourQuotaHintsFromUserStatus(raw);
  const storageInfo = readAppStorageAccountInfoSync(params?.lsOptions);
  const storageConfirmedFingerprint = storageInfo.localIdentityFingerprint;
  const activeSurface: AppStorageSurface =
    conn.source === "cli_daemon"
      ? "cli"
      : conn.source === "daemon_hub" && storageInfo.activeSurface === "cli"
        ? (typeof storageInfo.ideMtimeMs === "number" &&
          (storageInfo.mtimeMs === null || storageInfo.ideMtimeMs > storageInfo.mtimeMs)
            ? "ide"
            : "desktop")
        : (storageInfo.activeSurface ?? "desktop");

  if (!us?.email || typeof us.email !== "string" || !us.email.includes("@")) {
    return {
      signedIn: false,
      accountBlindId: null,
      localIdentityFingerprint: null,
      storageConfirmedFingerprint,
      storageUnverified: storageConfirmedFingerprint === null,
      isPreRegisteredPersonalBypass: false,
      credits,
      modelCount,
      activeSurface,
      ...(fiveHourQuotaHints.length > 0 ? { fiveHourQuotaHints } : {}),
    };
  }

  const fpBuf = Buffer.from(
    `agy-fc-local-fp-v1:${us.email.trim().toLowerCase()}`,
    "utf8",
  );
  let localIdentityFingerprint: string;
  try {
    localIdentityFingerprint = await sha256Hex(new Uint8Array(fpBuf));
  } finally {
    zeroizeBytes(fpBuf);
  }

  const accountBlindId = params?.kBlind
    ? await computeAccountBlindId(params.kBlind, us.email)
    : localIdentityFingerprint;

  const knownFamilySet = new Set(
    (params?.knownFamilyAccountBlindIds ?? []).map((id) => id.toLowerCase()),
  );
  const isKnownFamily =
    knownFamilySet.has(accountBlindId.toLowerCase()) ||
    knownFamilySet.has(localIdentityFingerprint.toLowerCase());
  const personalSet = new Set(
    (params?.personalAccountBlindIds ?? []).map((id) => id.toLowerCase()),
  );
  const isPreRegisteredPersonalBypass =
    !isKnownFamily &&
    (personalSet.has(accountBlindId.toLowerCase()) ||
      personalSet.has(localIdentityFingerprint.toLowerCase()));

  if (params?.onLocalIdentityResolved) {
    try {
      params.onLocalIdentityResolved({
        email: us.email.trim().toLowerCase(),
        displayName:
          typeof us.name === "string" && us.name.trim().length > 0
            ? us.name.trim()
            : null,
        avatarDataUrl: resolvedAvatarDataUrl || null,
        planTier:
          resolvedPlanTier ||
          us.userTier?.name?.trim() ||
          us.userTier?.id?.trim() ||
          null,
      });
    } catch {
      // Non-fatal local identity listener failure
    }
  }

  return {
    signedIn: true,
    accountBlindId,
    localIdentityFingerprint,
    storageConfirmedFingerprint,
    storageUnverified: storageConfirmedFingerprint === null,
    isPreRegisteredPersonalBypass,
    credits,
    modelCount,
    activeSurface,
    ...(fiveHourQuotaHints.length > 0 ? { fiveHourQuotaHints } : {}),
  };
}

// ============================================================================
// ConversationService + Swarm/Subagent Full-Tree & Idle Discovery (docs/03 §3.1(2))
// ============================================================================

interface RawConversationItem {
  conversationId?: string;
  id?: string;
  state?: {
    runState?: string;
  };
  metadata?: {
    parentConversationId?: string;
    rootConversationId?: string;
  };
}

interface RawListConversationsResponse {
  conversations?: RawConversationItem[];
}

interface RawGetConversationResponse {
  conversation?: RawConversationItem;
}

export interface SwarmTopologyAndActivitySnapshot {
  readonly lsReachable: boolean;
  readonly activeTopConversationIds: string[];
  readonly activeChildConversationIds: string[];
  readonly activePresenceLockFiles: string[];
  /** Maps any child subagent or Swarm worker `conversationId` -> top-level `rootConversationId`. */
  readonly rootByConversationId: ReadonlyMap<string, string>;
}

function scanSwarmMembersJsonFiles(
  brainDir: string,
  parentMap: Map<string, string>,
): { discoveredChildIds: Set<string>; parentMtimeById: Map<string, number> } {
  const discoveredChildIds = new Set<string>();
  const parentMtimeById = new Map<string, number>();
  if (!fs.existsSync(brainDir)) {
    return { discoveredChildIds, parentMtimeById };
  }

  try {
    // Sort `brain/` directories by `mtimeMs` descending BEFORE inspecting (`B-24`)
    const entries = fs
      .readdirSync(brainDir, { withFileTypes: true })
      .filter((ent) => ent.isDirectory() && !ent.isSymbolicLink())
      .map((ent) => {
        const dirPath = path.join(brainDir, ent.name);
        let mtimeMs = 0;
        try {
          mtimeMs = fs.statSync(dirPath).mtimeMs;
        } catch {
          mtimeMs = 0;
        }
        return { name: ent.name, mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const ent of entries) {
      const rootConvId = ent.name;
      parentMtimeById.set(rootConvId, ent.mtimeMs);
      const membersPath = path.join(
        brainDir,
        rootConvId,
        ".system_generated",
        "swarm",
        "members.json",
      );
      try {
        const membersRead = readBoundedUtf8FileWithMetaSync(
          membersPath,
          512 * 1024,
          defaultFastStateRetryDelays(),
        );
        if (!membersRead) {
          continue;
        }
        if (membersRead.mtimeMs > ent.mtimeMs) {
          parentMtimeById.set(rootConvId, membersRead.mtimeMs);
        }
        const parsed = JSON.parse(membersRead.content) as
          | Array<{ conversationId?: string; sessionId?: string; id?: string }>
          | {
              members?: Array<{
                conversationId?: string;
                sessionId?: string;
                id?: string;
              }>;
            };
        const list = Array.isArray(parsed) ? parsed : (parsed.members ?? []);
        for (const m of list) {
          const childId = m.conversationId ?? m.sessionId ?? m.id;
          if (childId && childId !== rootConvId) {
            parentMap.set(childId, rootConvId);
            discoveredChildIds.add(childId);
          }
        }
      } catch {
        // Ignore malformed members.json
      }
    }
  } catch {
    // Ignore brain scan error
  }

  return { discoveredChildIds, parentMtimeById };
}

function isPresenceLockAlive(lockPath: string, fileName: string): boolean {
  try {
    // Use bounded fd-based read instead of `statSync(lockPath).size <= 4096`:
    // on Windows DLP hosts (`+4096` filter header), a 6-byte live PID lock reports `stat.size = 4102`,
    // while a 0-byte leftover `<uuid>.lock` reports `stat.size = 4096`!
    const raw = readBoundedUtf8FileSync(
      lockPath,
      4096,
      defaultFastStateRetryDelays(),
    );
    // v0.5.0: Antigravity leaves 0-byte `<uuid>.lock` files behind after closing conversations.
    // NEVER use a 24h mtime fallback; require an explicit live PID from non-empty decoded lock content!
    if (raw === null || raw.length === 0) {
      return false;
    }
    let pid: number | null = null;
    const content = raw.trim();
    if (/^\d{1,10}$/.test(content)) {
      pid = Number.parseInt(content, 10);
    } else if (content.startsWith("{")) {
      try {
        const obj = JSON.parse(content) as { pid?: unknown };
        if (typeof obj.pid === "number" && Number.isInteger(obj.pid) && obj.pid > 0) {
          pid = obj.pid;
        }
      } catch {
        // Ignore non-JSON lock payload
      }
    }
    if (pid === null) {
      const nameMatch = fileName.match(/(?:^|[_-])(\d{1,10})\.lock$/i);
      if (nameMatch?.[1]) {
        pid = Number.parseInt(nameMatch[1], 10);
      }
    }
    if (pid !== null) {
      return isPidAlive(pid);
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Combines all 3 authoritative signals (`docs/03` §3.1(2)):
 * 1) `ConversationService/ListConversations({})` for top-level conversations;
 * 2) `ListConversations({ parentConversationId })` / `GetConversation` over child IDs from `.system_generated/swarm/members.json`
 *    and lock-free `conversation_summaries.db` (`conversation_parents`, `not_fully_idle`) — because `ListConversations({})` omits agent-spawned children!
 * 3) `%USERPROFILE%\.gemini\antigravity\presence\*.lock` active file locks.
 */
export async function inspectActiveConversationsAndSwarmTree(params?: {
  conn?: LocalLsConnection | null;
  lsOptions?: LsClientOptions;
}): Promise<SwarmTopologyAndActivitySnapshot> {
  const resolvedConn =
    params?.conn !== undefined
      ? params.conn
      : await discoverLocalLanguageServer(params?.lsOptions);

  const platform = params?.lsOptions?.platform ?? process.platform;
  const env = params?.lsOptions?.env ?? process.env;
  const agyRoot = resolveAntigravityRootDir(params?.lsOptions);
  const rootsToInspect: string[] = [];
  const seenRootKeys = new Set<string>();
  const addInspectRoot = (dir: string) => {
    const resolved = path.resolve(dir);
    const key = platform === "win32" ? resolved.toLowerCase() : resolved;
    if (!seenRootKeys.has(key)) {
      seenRootKeys.add(key);
      rootsToInspect.push(resolved);
    }
  };
  addInspectRoot(agyRoot);

  // Scope CLI/ACP conversation inspection strictly to `cli_daemon` or explicit CLI/ACP `env`
  // surfaces when no Desktop hub is alive — prevents stale CLI/ACP `not_fully_idle` rows from
  // poisoning Desktop/IDE `env` connections and blocking `updater.ts:safeToSwitch()`.
  const includeCliRoots =
    resolvedConn?.source === "cli_daemon" ||
    (resolvedConn?.source === "env" &&
      hasExplicitCliOrAcpEnvHints(env) &&
      !hasAliveDesktopHubFileSync(params?.lsOptions));
  const discoveredCliRoots = resolveAntigravityCliRootDirs(params?.lsOptions);
  const explicitSessionRoots: string[] = [];
  for (const candidate of [
    env.AGY_FC_ORIGINAL_PLUGIN_DATA,
    env.PLUGIN_DATA,
    env.AGY_FC_PLUGIN_DATA,
  ]) {
    const sessionRoot = extractExplicitCliOrAcpRootFromPluginData(candidate);
    if (sessionRoot && path.isAbsolute(sessionRoot) && isRealDirNoSymlinkSync(sessionRoot)) {
      explicitSessionRoots.push(sessionRoot);
    }
  }
  if (includeCliRoots) {
    for (const cliRoot of discoveredCliRoots) {
      addInspectRoot(cliRoot);
    }
    for (const sessionRoot of explicitSessionRoots) {
      addInspectRoot(sessionRoot);
    }
  }

  // Decouple read-only `rootByConversationId` parent-graph discovery from active-surface idle locks:
  // scan `conversation_summaries.db` (`parentByConversationId` ONLY) and `swarm/members.json` across
  // standalone IDE and discovered CLI/T3 roots so subagent attribution always resolves cleanly while
  // keeping `notFullyIdleConversationIds` and `activePresenceLockFiles` strictly restricted to `rootsToInspect`.
  const parentGraphOnlyRoots: string[] = [];
  const seenParentGraphKeys = new Set<string>(seenRootKeys);
  const addParentGraphOnlyRoot = (dir: string) => {
    const resolved = path.resolve(dir);
    const key = platform === "win32" ? resolved.toLowerCase() : resolved;
    if (!seenParentGraphKeys.has(key) && isRealDirNoSymlinkSync(resolved)) {
      seenParentGraphKeys.add(key);
      parentGraphOnlyRoots.push(resolved);
    }
  };
  const homeDir = params?.lsOptions?.userHomeDir ?? os.homedir();
  addParentGraphOnlyRoot(path.join(homeDir, ".gemini", "antigravity-ide"));
  for (const cliRoot of discoveredCliRoots) {
    addParentGraphOnlyRoot(cliRoot);
  }
  for (const sessionRoot of explicitSessionRoots) {
    addParentGraphOnlyRoot(sessionRoot);
  }

  const parentMap = new Map<string, string>();
  const swarmChildIds = new Set<string>();
  const parentMtimeById = new Map<string, number>();
  const notFullyIdleConversationIds = new Set<string>();

  for (const rootDir of rootsToInspect) {
    const summariesSnap = readConversationSummariesIndex(
      path.join(rootDir, "conversation_summaries.db"),
    );
    for (const [childId, parentId] of summariesSnap.parentByConversationId.entries()) {
      if (!parentMap.has(childId)) {
        parentMap.set(childId, parentId);
      }
    }
    for (const id of summariesSnap.notFullyIdleConversationIds) {
      notFullyIdleConversationIds.add(id);
    }
    const scanned = scanSwarmMembersJsonFiles(path.join(rootDir, "brain"), parentMap);
    for (const cid of scanned.discoveredChildIds) {
      swarmChildIds.add(cid);
    }
    for (const [pid, mt] of scanned.parentMtimeById.entries()) {
      const prev = parentMtimeById.get(pid) ?? 0;
      if (mt > prev) parentMtimeById.set(pid, mt);
    }
  }

  for (const rootDir of parentGraphOnlyRoots) {
    const summariesSnap = readConversationSummariesIndex(
      path.join(rootDir, "conversation_summaries.db"),
    );
    for (const [childId, parentId] of summariesSnap.parentByConversationId.entries()) {
      if (!parentMap.has(childId)) {
        parentMap.set(childId, parentId);
      }
    }
    scanSwarmMembersJsonFiles(path.join(rootDir, "brain"), parentMap);
  }

  const activeTopIds = new Set<string>();
  const activeChildIds = new Set<string>();
  const checkedIds = new Set<string>();
  let lsReachable = false;

  const isRunningState = (runState?: string) =>
    runState === "RUN_STATE_RUNNING" || runState === "RUN_STATE_CANCELLING";

  if (resolvedConn) {
    try {
      const topRes = await callConnectJsonRpc<RawListConversationsResponse>({
        conn: resolvedConn,
        servicePath: "/product.v1.ConversationService/ListConversations",
        csrfHeaderName: "x-antigravity-csrf-token",
        body: {},
        fetchImpl: params?.lsOptions?.fetchImpl,
        timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 500,
      });
      lsReachable = true;

      const potentialParents = new Set<string>();
      for (const c of topRes.conversations ?? []) {
        const cid = c.conversationId ?? c.id;
        if (!cid) {
          continue;
        }
        checkedIds.add(cid);
        if (c.metadata?.parentConversationId) {
          parentMap.set(cid, c.metadata.parentConversationId);
        }
        if (isRunningState(c.state?.runState)) {
          if (c.metadata?.parentConversationId) {
            activeChildIds.add(cid);
          } else {
            activeTopIds.add(cid);
            potentialParents.add(cid);
          }
        }
      }

      // Also query parentConversationId for parents referenced in swarm/members.json or not_fully_idle
      for (const [, pId] of parentMap.entries()) {
        potentialParents.add(pId);
      }

      // Sort by active status + brain `mtimeMs` descending BEFORE slicing (`B-24`)!
      const parentsToQuery = [...potentialParents]
        .sort((a, b) => {
          const aAct = activeTopIds.has(a) ? 1 : 0;
          const bAct = activeTopIds.has(b) ? 1 : 0;
          if (bAct !== aAct) return bAct - aAct;
          return (parentMtimeById.get(b) ?? 0) - (parentMtimeById.get(a) ?? 0);
        })
        .slice(0, 16);
      for (const parentConversationId of parentsToQuery) {
        try {
          const childRes =
            await callConnectJsonRpc<RawListConversationsResponse>({
              conn: resolvedConn,
              servicePath: "/product.v1.ConversationService/ListConversations",
              csrfHeaderName: "x-antigravity-csrf-token",
              body: { parentConversationId },
              fetchImpl: params?.lsOptions?.fetchImpl,
              timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 400,
            });
          for (const child of childRes.conversations ?? []) {
            const childId = child.conversationId ?? child.id;
            if (!childId) {
              continue;
            }
            checkedIds.add(childId);
            parentMap.set(
              childId,
              child.metadata?.parentConversationId ?? parentConversationId,
            );
            if (isRunningState(child.state?.runState)) {
              activeChildIds.add(childId);
            }
          }
        } catch {
          // Ignore if parent has no children or method variant differs
        }
      }

      // Point-check any explicit swarm worker / not_fully_idle child IDs not yet seen (most recent first!)
      const uncheckedCandidates = [
        ...swarmChildIds,
        ...notFullyIdleConversationIds,
      ]
        .filter((id) => !checkedIds.has(id))
        .sort((a, b) => {
          const aParent = parentMap.get(a) ?? a;
          const bParent = parentMap.get(b) ?? b;
          return (
            (parentMtimeById.get(bParent) ?? 0) -
            (parentMtimeById.get(aParent) ?? 0)
          );
        })
        .slice(0, 16);

      for (const candidateId of uncheckedCandidates) {
        try {
          const single = await callConnectJsonRpc<RawGetConversationResponse>({
            conn: resolvedConn,
            servicePath: "/product.v1.ConversationService/GetConversation",
            csrfHeaderName: "x-antigravity-csrf-token",
            body: { conversationId: candidateId },
            fetchImpl: params?.lsOptions?.fetchImpl,
            timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 400,
          });
          const conv = single.conversation;
          if (conv && isRunningState(conv.state?.runState)) {
            if (parentMap.has(candidateId) || conv.metadata?.parentConversationId) {
              activeChildIds.add(candidateId);
            } else {
              activeTopIds.add(candidateId);
            }
          }
        } catch {
          // Fallback to SQLite not_fully_idle flag below
        }
      }
    } catch {
      // v0.5.0: On LS v2.39+, `ConversationService/ListConversations` may return 404/error
      // even when the local Language Server is alive! Verify true LS reachability via `/healthz` or `GetUserStatus`.
      const fetchImpl = params?.lsOptions?.fetchImpl;
      const timeoutMs = params?.lsOptions?.healthTimeoutMs ?? params?.lsOptions?.rpcTimeoutMs ?? 300;
      lsReachable = await checkLsEndpointReachable(
        resolvedConn.baseUrl,
        resolvedConn.csrfToken,
        fetchImpl,
        timeoutMs,
      );
    }
  }

  for (const notIdleId of notFullyIdleConversationIds) {
    if (!checkedIds.has(notIdleId)) {
      if (parentMap.has(notIdleId)) {
        activeChildIds.add(notIdleId);
      } else {
        activeTopIds.add(notIdleId);
      }
    }
  }

  const activePresenceLockFiles: string[] = [];
  const seenLockNames = new Set<string>();
  for (const rootDir of rootsToInspect) {
    const presenceDir = path.join(rootDir, "presence");
    if (!fs.existsSync(presenceDir)) continue;
    try {
      for (const name of fs.readdirSync(presenceDir)) {
        if (name.toLowerCase().endsWith(".lock")) {
          const fullLockPath = path.join(presenceDir, name);
          // Validate `.lock` PID liveness (zero-byte & PID-less lock files NEVER count as active!)
          if (isPresenceLockAlive(fullLockPath, name) && !seenLockNames.has(name)) {
            seenLockNames.add(name);
            activePresenceLockFiles.push(name);
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  // Recompute transitive root map across combined parent edges
  const rootMap = new Map<string, string>();
  for (const childId of parentMap.keys()) {
    let curr = childId;
    const seen = new Set<string>([curr]);
    while (parentMap.has(curr)) {
      const p = parentMap.get(curr)!;
      if (seen.has(p)) {
        break;
      }
      seen.add(p);
      curr = p;
    }
    rootMap.set(childId, curr);
  }

  return {
    lsReachable,
    activeTopConversationIds: [...activeTopIds],
    activeChildConversationIds: [...activeChildIds],
    activePresenceLockFiles,
    rootByConversationId: rootMap,
  };
}
