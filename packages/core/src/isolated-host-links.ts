/**
 * Cross-OS isolated host plugin auto-linker for T3 Code `<64-hex>` Antigravity provider slots.
 *
 * T3 Code isolates each Antigravity provider slot under:
 *   `<T3CODE_HOME>/<state>/providers/antigravity/<64-hex>/`
 * where Antigravity CLI/ACP discovers plugins under `<slot>/config/plugins/agy-family-control`.
 *
 * This module safely links (`'junction'` on win32, `'dir'` symlink on POSIX) each real `<64-hex>`
 * slot to the installed `pluginRootDir`, never overwriting real non-link directories and only
 * removing links that target `agy-family-control`.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  isRealDirNoSymlinkSync,
  resolveT3CodeHomeFast,
} from "./app-storage-fast.ts";

const T3_PROVIDER_SLOT_RE = /^[a-f0-9]{64}$/i;
const DEFAULT_PLUGIN_DIR_NAME = "agy-family-control";

export interface IsolatedHostPluginLinksOptions {
  readonly pluginRootDir: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
  readonly userHomeDir?: string;
  readonly pluginDirName?: string;
}

export interface RemoveIsolatedHostPluginLinksOptions {
  readonly pluginRootDir?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
  readonly userHomeDir?: string;
  readonly pluginDirName?: string;
}

export interface IsolatedHostPluginLinksResult {
  readonly scannedSlots: number;
  readonly linked: readonly string[];
  readonly alreadyLinked: readonly string[];
  readonly skippedRealDir: readonly string[];
  readonly errors: readonly { readonly slotDir: string; readonly error: string }[];
}

export interface RemoveIsolatedHostPluginLinksResult {
  readonly scannedSlots: number;
  readonly removed: readonly string[];
  readonly skippedRealDir: readonly string[];
  readonly skippedOtherTarget: readonly string[];
  readonly errors: readonly { readonly slotDir: string; readonly error: string }[];
}

export interface InspectIsolatedHostPluginLinksResult {
  readonly scannedSlots: number;
  readonly linked: readonly string[];
  readonly missing: readonly string[];
  readonly realDir: readonly string[];
  readonly wrongTarget: readonly string[];
  readonly providersDirs: readonly string[];
}

function resolveUserHome(opts: {
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
  readonly userHomeDir?: string;
}): string {
  const env = opts.env ?? process.env;
  const platform = opts.platform ?? process.platform;
  const envHome =
    platform === "win32"
      ? (env.USERPROFILE?.trim() || env.HOME?.trim())
      : (env.HOME?.trim() || env.USERPROFILE?.trim());
  return opts.userHomeDir || envHome || os.homedir();
}

function normalizePathForCompare(rawPath: string, platform: NodeJS.Platform): string {
  let clean = rawPath.trim();
  if (platform === "win32") {
    clean = clean.replace(/^\\\\\?\\/, "");
  }
  const resolved = path.resolve(clean).replace(/[\\/]+$/, "");
  return platform === "win32" ? resolved.toLowerCase() : resolved;
}

function resolveLinkTargetPath(linkPath: string): string | null {
  try {
    const rawTarget = fs.readlinkSync(linkPath);
    if (!rawTarget) return null;
    return path.resolve(path.dirname(linkPath), rawTarget);
  } catch {
    return null;
  }
}

function linkTargetsPlugin(
  resolvedTarget: string,
  expectedPluginRoot: string | null,
  pluginDirName: string,
  platform: NodeJS.Platform,
): boolean {
  const normTarget = normalizePathForCompare(resolvedTarget, platform);
  if (expectedPluginRoot) {
    const normExpected = normalizePathForCompare(expectedPluginRoot, platform);
    if (normTarget === normExpected) {
      return true;
    }
    try {
      const realTarget = normalizePathForCompare(fs.realpathSync(resolvedTarget), platform);
      const realExpected = normalizePathForCompare(fs.realpathSync(expectedPluginRoot), platform);
      if (realTarget === realExpected) {
        return true;
      }
    } catch {
      // Fall through to basename check when target does not exist
    }
  }
  return path.basename(normTarget).toLowerCase() === pluginDirName.toLowerCase();
}

function removeSymlinkOrJunctionOnlySync(linkPath: string, platform: NodeJS.Platform): void {
  const st = fs.lstatSync(linkPath, { throwIfNoEntry: false });
  if (!st || !st.isSymbolicLink()) {
    return;
  }
  try {
    fs.unlinkSync(linkPath);
  } catch (err) {
    if (platform === "win32") {
      fs.rmdirSync(linkPath);
      return;
    }
    throw err;
  }
}

function discoverT3ProviderSlots(opts: {
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
  readonly userHomeDir?: string;
}): { readonly providersDirs: string[]; readonly slotDirs: string[] } {
  const env = opts.env ?? process.env;
  const home = resolveUserHome(opts);
  const t3 = resolveT3CodeHomeFast(env, home);
  const providersDirs: string[] = [];
  const slotDirs: string[] = [];
  if (!t3) {
    return { providersDirs, slotDirs };
  }

  for (const state of t3.states) {
    const providersDir = path.join(t3.t3Home, state, "providers", "antigravity");
    if (!isRealDirNoSymlinkSync(providersDir)) {
      continue;
    }
    providersDirs.push(providersDir);
    try {
      for (const entry of fs.readdirSync(providersDir, { withFileTypes: true })) {
        if (
          !entry.isDirectory() ||
          entry.isSymbolicLink() ||
          !T3_PROVIDER_SLOT_RE.test(entry.name)
        ) {
          continue;
        }
        const slotDir = path.join(providersDir, entry.name);
        if (!isRealDirNoSymlinkSync(slotDir)) {
          continue;
        }
        slotDirs.push(slotDir);
      }
    } catch {
      // Ignore unreadable T3 providers directory
    }
  }
  return { providersDirs, slotDirs };
}

/**
 * Read-only inspection of T3 Code `<64-hex>` provider slot plugin links (for `doctor` and throttling).
 */
export function inspectIsolatedHostPluginLinks(
  opts: IsolatedHostPluginLinksOptions,
): InspectIsolatedHostPluginLinksResult {
  const platform = opts.platform ?? process.platform;
  const pluginDirName = (opts.pluginDirName?.trim() || DEFAULT_PLUGIN_DIR_NAME);
  const resolvedPluginRoot = opts.pluginRootDir?.trim()
    ? path.resolve(opts.pluginRootDir.trim())
    : "";
  const { providersDirs, slotDirs } = discoverT3ProviderSlots(opts);

  const linked: string[] = [];
  const missing: string[] = [];
  const realDir: string[] = [];
  const wrongTarget: string[] = [];

  for (const slotDir of slotDirs) {
    const linkPath = path.join(slotDir, "config", "plugins", pluginDirName);
    const st = fs.lstatSync(linkPath, { throwIfNoEntry: false });
    if (!st) {
      missing.push(linkPath);
      continue;
    }
    if (!st.isSymbolicLink()) {
      realDir.push(linkPath);
      continue;
    }
    const target = resolveLinkTargetPath(linkPath);
    if (
      target &&
      resolvedPluginRoot &&
      normalizePathForCompare(target, platform) ===
        normalizePathForCompare(resolvedPluginRoot, platform) &&
      fs.existsSync(target)
    ) {
      linked.push(linkPath);
    } else {
      wrongTarget.push(linkPath);
    }
  }

  return {
    scannedSlots: slotDirs.length,
    linked,
    missing,
    realDir,
    wrongTarget,
    providersDirs,
  };
}

/**
 * Ensures every discovered T3 Code `<64-hex>` provider slot has a directory link
 * (`'junction'` on `win32`, `'dir'` symlink on POSIX) at `<slot>/config/plugins/agy-family-control`
 * pointing to `pluginRootDir`. Never overwrites real non-link directories.
 */
export function syncIsolatedHostPluginLinks(
  opts: IsolatedHostPluginLinksOptions,
): IsolatedHostPluginLinksResult {
  const platform = opts.platform ?? process.platform;
  const pluginDirName = (opts.pluginDirName?.trim() || DEFAULT_PLUGIN_DIR_NAME);
  const rawRoot = opts.pluginRootDir?.trim() ?? "";
  if (!rawRoot) {
    return {
      scannedSlots: 0,
      linked: [],
      alreadyLinked: [],
      skippedRealDir: [],
      errors: [],
    };
  }
  const resolvedRoot = path.resolve(rawRoot);
  if (!isRealDirNoSymlinkSync(resolvedRoot)) {
    return {
      scannedSlots: 0,
      linked: [],
      alreadyLinked: [],
      skippedRealDir: [],
      errors: [],
    };
  }

  const { slotDirs } = discoverT3ProviderSlots(opts);
  const linked: string[] = [];
  const alreadyLinked: string[] = [];
  const skippedRealDir: string[] = [];
  const errors: { slotDir: string; error: string }[] = [];

  for (const slotDir of slotDirs) {
    const configDir = path.join(slotDir, "config");
    const pluginsDir = path.join(configDir, "plugins");
    const linkPath = path.join(pluginsDir, pluginDirName);

    try {
      const configStat = fs.lstatSync(configDir, { throwIfNoEntry: false });
      if (configStat && (!configStat.isDirectory() || configStat.isSymbolicLink())) {
        skippedRealDir.push(linkPath);
        continue;
      }
      const pluginsStat = fs.lstatSync(pluginsDir, { throwIfNoEntry: false });
      if (pluginsStat && (!pluginsStat.isDirectory() || pluginsStat.isSymbolicLink())) {
        skippedRealDir.push(linkPath);
        continue;
      }

      const existingStat = fs.lstatSync(linkPath, { throwIfNoEntry: false });
      if (existingStat) {
        if (!existingStat.isSymbolicLink()) {
          skippedRealDir.push(linkPath);
          continue;
        }
        const currentTarget = resolveLinkTargetPath(linkPath);
        if (
          currentTarget &&
          normalizePathForCompare(currentTarget, platform) ===
            normalizePathForCompare(resolvedRoot, platform)
        ) {
          alreadyLinked.push(linkPath);
          continue;
        }
        if (
          currentTarget &&
          !linkTargetsPlugin(currentTarget, resolvedRoot, pluginDirName, platform) &&
          fs.existsSync(currentTarget)
        ) {
          skippedRealDir.push(linkPath);
          continue;
        }
        removeSymlinkOrJunctionOnlySync(linkPath, platform);
      } else {
        fs.mkdirSync(pluginsDir, { recursive: true });
      }

      fs.symlinkSync(
        resolvedRoot,
        linkPath,
        platform === "win32" ? "junction" : "dir",
      );
      linked.push(linkPath);
    } catch (err) {
      errors.push({
        slotDir,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    scannedSlots: slotDirs.length,
    linked,
    alreadyLinked,
    skippedRealDir,
    errors,
  };
}

/**
 * Removes T3 Code `<64-hex>` provider slot links at `<slot>/config/plugins/agy-family-control`
 * ONLY when they are symlinks/junctions targeting `agy-family-control`. Never deletes real directories
 * or links pointing to unrelated targets.
 */
export function removeIsolatedHostPluginLinks(
  opts: RemoveIsolatedHostPluginLinksOptions = {},
): RemoveIsolatedHostPluginLinksResult {
  const platform = opts.platform ?? process.platform;
  const pluginDirName = (opts.pluginDirName?.trim() || DEFAULT_PLUGIN_DIR_NAME);
  const expectedRoot = opts.pluginRootDir?.trim()
    ? path.resolve(opts.pluginRootDir.trim())
    : null;
  const { slotDirs } = discoverT3ProviderSlots(opts);

  const removed: string[] = [];
  const skippedRealDir: string[] = [];
  const skippedOtherTarget: string[] = [];
  const errors: { slotDir: string; error: string }[] = [];

  for (const slotDir of slotDirs) {
    const linkPath = path.join(slotDir, "config", "plugins", pluginDirName);
    try {
      const st = fs.lstatSync(linkPath, { throwIfNoEntry: false });
      if (!st) {
        continue;
      }
      if (!st.isSymbolicLink()) {
        skippedRealDir.push(linkPath);
        continue;
      }
      const target = resolveLinkTargetPath(linkPath);
      if (!target || !linkTargetsPlugin(target, expectedRoot, pluginDirName, platform)) {
        skippedOtherTarget.push(linkPath);
        continue;
      }
      removeSymlinkOrJunctionOnlySync(linkPath, platform);
      removed.push(linkPath);
    } catch (err) {
      errors.push({
        slotDir,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    scannedSlots: slotDirs.length,
    removed,
    skippedRealDir,
    skippedOtherTarget,
    errors,
  };
}
