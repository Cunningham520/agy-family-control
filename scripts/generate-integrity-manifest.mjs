#!/usr/bin/env node
/**
 * Build-time Plugin Integrity Manifest Generator (v0.7.0 · L1 Anti-Tamper).
 *
 * Computes SHA-256 digests of core runtime files and emits `<root>/integrity-manifest.json`:
 *   { version: "0.7.0", generatedAtMs, files: Record<relPath, sha256>, clientBuildHash }
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = resolve(__dirname, '..');

export const INTEGRITY_VERSION = '0.9.1';

export const TRACKED_INTEGRITY_FILES = [
  'plugin.json',
  'hooks.json',
  'mcp_config.json',
  'dist/hooks/hook-runner.mjs',
  'dist/hooks/sync-detached.mjs',
  'dist/mcp-app/server.mjs',
  'dist/mcp-app/app.html',
  'dist/cli/agy-family-control.mjs',
  'sidecars/monitor/main.mjs',
  'sidecars/monitor/composer-hud-bridge.mjs',
  'sidecars/monitor/composer-hud-client.js',
  'sidecars/monitor/win32-toast.mjs',
  'sidecars/monitor/win32-vote-popup.mjs',
  'sidecars/monitor/sidecar.json',
];

export function computeClientBuildHash(filesMap) {
  const canonical = Object.keys(filesMap)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((relPath) => `${relPath}:${String(filesMap[relPath]).toLowerCase()}\n`)
    .join('');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function generateIntegrityManifest(options = {}) {
  const rootDir = resolve(options.rootDir ?? DEFAULT_REPO_ROOT);
  const allowMissing = Boolean(options.allowMissing);
  const generatedAtMs =
    typeof options.generatedAtMs === 'number' && Number.isFinite(options.generatedAtMs)
      ? Math.trunc(options.generatedAtMs)
      : Date.now();

  let version = options.version ?? INTEGRITY_VERSION;
  const pluginJsonPath = resolve(rootDir, 'plugin.json');
  if (!options.version && existsSync(pluginJsonPath)) {
    try {
      const pj = JSON.parse(readFileSync(pluginJsonPath, 'utf8'));
      if (typeof pj?.version === 'string' && pj.version.trim()) {
        version = pj.version.trim();
      }
    } catch {
      // Keep default version
    }
  }

  const files = {};
  const missing = [];
  for (const relPath of TRACKED_INTEGRITY_FILES) {
    const absPath = resolve(rootDir, ...relPath.split('/'));
    if (!existsSync(absPath)) {
      missing.push(relPath);
      continue;
    }
    const content = readFileSync(absPath);
    files[relPath] = createHash('sha256').update(content).digest('hex');
  }

  if (missing.length > 0 && !allowMissing) {
    throw new Error(
      `Cannot generate integrity-manifest.json: missing required build artifacts: ${missing.join(', ')}`,
    );
  }

  const clientBuildHash = computeClientBuildHash(files);
  const manifest = {
    version,
    generatedAtMs,
    files,
    clientBuildHash,
  };

  const outPath = resolve(rootDir, 'integrity-manifest.json');
  writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return { outPath, manifest, missing };
}

function runCli() {
  const argv = process.argv.slice(2);
  let rootDir = DEFAULT_REPO_ROOT;
  let allowMissing = false;
  let version = INTEGRITY_VERSION;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--root' && argv[i + 1]) {
      rootDir = resolve(argv[++i]);
    } else if (arg === '--allow-missing') {
      allowMissing = true;
    } else if (arg === '--version' && argv[i + 1]) {
      version = argv[++i];
    }
  }

  const { outPath, manifest } = generateIntegrityManifest({
    rootDir,
    allowMissing,
    version,
  });
  console.log(
    `[integrity] Generated ${outPath} (version=${manifest.version}, files=${Object.keys(manifest.files).length}, clientBuildHash=${manifest.clientBuildHash})`,
  );
}

const isMain =
  process.argv[1] &&
  resolve(fileURLToPath(import.meta.url)).toLowerCase() ===
    resolve(process.argv[1]).toLowerCase();

if (isMain) {
  runCli();
}
