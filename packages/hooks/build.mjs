#!/usr/bin/env node
/**
 * Bundles `@agy-family-control/hooks` into standalone single-file ESM entrypoints:
 *   - `../../dist/hooks/hook-runner.mjs`   (<20ms synchronous lifecycle hook runner)
 *   - `../../dist/hooks/sync-detached.mjs` (detached background incremental sync worker)
 */

import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const OUT_DIR = resolve(REPO_ROOT, 'dist', 'hooks');

mkdirSync(OUT_DIR, { recursive: true });

const targets = [
  {
    entryPoint: resolve(__dirname, 'src', 'hook-runner.ts'),
    outfile: resolve(OUT_DIR, 'hook-runner.mjs'),
  },
  {
    entryPoint: resolve(__dirname, 'src', 'sync-detached.ts'),
    outfile: resolve(OUT_DIR, 'sync-detached.mjs'),
  },
];

for (const target of targets) {
  await build({
    entryPoints: [target.entryPoint],
    outfile: target.outfile,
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
  const sizeKiB = (statSync(target.outfile).size / 1024).toFixed(1);
  console.log(`[hooks:build] Emitted ${target.outfile} (${sizeKiB} KiB)`);
}
