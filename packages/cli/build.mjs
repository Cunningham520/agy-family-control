#!/usr/bin/env node
/**
 * Bundles `@agy-family-control/cli` into a standalone zero-dependency single-file ESM CLI:
 *   - `../../dist/cli/agy-family-control.mjs`
 *
 * Keeps all `node:*` built-ins (including `node:sqlite`) external so the bundled CLI runs
 * cleanly across Node 22 / 24 / 26 without `node_modules` inside installed plugin directories.
 */

import { chmodSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const OUT_DIR = resolve(REPO_ROOT, 'dist', 'cli');
const OUT_FILE = resolve(OUT_DIR, 'agy-family-control.mjs');

mkdirSync(OUT_DIR, { recursive: true });

await build({
  entryPoints: [resolve(__dirname, 'bin', 'agy-family-control.mjs')],
  outfile: OUT_FILE,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: ['node:*'],
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'warning',
});

try {
  chmodSync(OUT_FILE, 0o755);
} catch {
  // Best-effort POSIX executable bit
}

const sizeKiB = (statSync(OUT_FILE).size / 1024).toFixed(1);
console.log(`[cli:build] Emitted ${OUT_FILE} (${sizeKiB} KiB)`);
