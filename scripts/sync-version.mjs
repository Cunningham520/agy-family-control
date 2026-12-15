#!/usr/bin/env node
/**
 * Unified Version Check & Sync Utility (`v0.7.0`).
 *
 * Keeps the release version strictly synchronized across:
 *   - `package.json` (root)
 *   - `plugin.json`
 *   - `packages/<pkg>/package.json`
 *   - `sidecars/monitor/main.mjs`
 *   - `sidecars/monitor/composer-hud-client.js`
 *   - `sidecars/monitor/sidecar.json`
 *   - `skills/family-control/SKILL.md`
 *   - `install.ps1`
 *   - `uninstall.ps1`
 *   - `scripts/install.sh`
 *   - `scripts/install-from-release.ps1`
 *   - `scripts/setup-cloudflare.ps1`
 *   - `scripts/backup-d1.ps1`
 *   - `scripts/generate-integrity-manifest.mjs`
 *   - `packages/cf-hub/src/web-assets.ts`
 *
 * Usage:
 *   node ./scripts/sync-version.mjs --check               # verify all files match root package.json
 *   node ./scripts/sync-version.mjs --sync                # sync all files to root package.json version
 *   node ./scripts/sync-version.mjs --sync 0.7.0          # set root & all targets to 0.7.0
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(__dirname, '..');
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?$/;

function buildFileRules(version) {
  return [
    {
      relPath: 'plugin.json',
      required: true,
      check(text) {
        const parsed = JSON.parse(text);
        return parsed.version === version ? null : `plugin.json version=${parsed.version} (expected ${version})`;
      },
      sync(text) {
        return text.replace(/("version"\s*:\s*")[^"]+(")/, `$1${version}$2`);
      },
    },
    {
      relPath: 'sidecars/monitor/main.mjs',
      required: true,
      check(text) {
        const issues = [];
        if (!text.includes(`export const SIDECAR_VERSION = '${version}';`)) {
          issues.push(`SIDECAR_VERSION != '${version}'`);
        }
        if (!text.includes(`配额简栏 · v${version}`) || !text.includes(`Quota Mini · v${version}`)) {
          issues.push(`Sidecar HTML subTag != v${version}`);
        }
        return issues.length ? issues.join('; ') : null;
      },
      sync(text) {
        return text
          .replace(/export const SIDECAR_VERSION = '[^']+';/, `export const SIDECAR_VERSION = '${version}';`)
          .replace(/配额简栏 · v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?/g, `配额简栏 · v${version}`)
          .replace(/Quota Mini · v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?/g, `Quota Mini · v${version}`);
      },
    },
    {
      relPath: 'sidecars/monitor/composer-hud-client.js',
      required: true,
      check(text) {
        return text.includes(`var HUD_VERSION = '${version}';`)
          ? null
          : `HUD_VERSION != '${version}'`;
      },
      sync(text) {
        return text.replace(/var HUD_VERSION = '[^']+';/, `var HUD_VERSION = '${version}';`);
      },
    },
    {
      relPath: 'sidecars/monitor/sidecar.json',
      required: false,
      check(text) {
        return text.includes(`v${version}`) ? null : `sidecar.json description missing v${version}`;
      },
      sync(text) {
        return text.replace(/（v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?/g, `（v${version}`);
      },
    },
    {
      relPath: 'skills/family-control/SKILL.md',
      required: true,
      check(text) {
        const headingOk = text.includes(`(\`family-control\` · \`v${version}\``);
        const descOk = text.includes(`Antigravity v${version}`);
        if (headingOk && descOk) return null;
        return `SKILL.md version mismatch (expected v${version})`;
      },
      sync(text) {
        return text
          .replace(/Antigravity v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?/g, `Antigravity v${version}`)
          .replace(/`family-control` · `v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?`/g, `\`family-control\` · \`v${version}\``);
      },
    },
    {
      relPath: 'install.ps1',
      required: true,
      check(text) {
        const synOk = text.includes(`Antigravity plugin (v${version})`);
        const msgOk = text.includes(`agy-family-control v${version}`);
        return synOk && msgOk ? null : `install.ps1 version mismatch (expected v${version})`;
      },
      sync(text) {
        return text
          .replace(/Antigravity plugin \(v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?\)/g, `Antigravity plugin (v${version})`)
          .replace(/agy-family-control v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?/g, `agy-family-control v${version}`);
      },
    },
    {
      relPath: 'uninstall.ps1',
      required: true,
      check(text) {
        return text.includes(`Antigravity plugin (v${version})`)
          ? null
          : `uninstall.ps1 .SYNOPSIS missing v${version}`;
      },
      sync(text) {
        return text.replace(
          /Antigravity plugin \(v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?\)/g,
          `Antigravity plugin (v${version})`
        );
      },
    },
    {
      relPath: 'scripts/install.sh',
      required: false,
      check(text) {
        return text.includes(`VERSION_LABEL="${version}"`)
          ? null
          : `scripts/install.sh VERSION_LABEL != "${version}"`;
      },
      sync(text) {
        return text
          .replace(/VERSION_LABEL="[^"]+"/, `VERSION_LABEL="${version}"`)
          .replace(/\(v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?\)/g, `(v${version})`);
      },
    },
    {
      relPath: 'scripts/install-from-release.ps1',
      required: true,
      check(text) {
        return text.includes(`Release Installer (v${version})`)
          ? null
          : `install-from-release.ps1 banner missing v${version}`;
      },
      sync(text) {
        return text
          .replace(/Release Installer \(v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?\)/g, `Release Installer (v${version})`)
          .replace(/-Version v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?/g, `-Version v${version}`)
          .replace(/semver tag like 'v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?'/g, `semver tag like 'v${version}'`);
      },
    },
    {
      relPath: 'scripts/setup-cloudflare.ps1',
      required: true,
      check(text) {
        return text.includes(`agy-family-control v${version}`)
          ? null
          : `setup-cloudflare.ps1 missing v${version}`;
      },
      sync(text) {
        return text.replace(/agy-family-control v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?/g, `agy-family-control v${version}`);
      },
    },
    {
      relPath: 'scripts/backup-d1.ps1',
      required: false,
      check(text) {
        return text.includes(`v${version}`) ? null : `backup-d1.ps1 missing v${version}`;
      },
      sync(text) {
        return text
          .replace(/agy-family-control v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?/g, `agy-family-control v${version}`)
          .replace(/Verification \(v\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?\)/g, `Verification (v${version})`);
      },
    },
    {
      relPath: 'scripts/generate-integrity-manifest.mjs',
      required: true,
      check(text) {
        return text.includes(`export const INTEGRITY_VERSION = '${version}';`)
          ? null
          : `INTEGRITY_VERSION != '${version}'`;
      },
      sync(text) {
        return text.replace(
          /export const INTEGRITY_VERSION = '[^']+';/,
          `export const INTEGRITY_VERSION = '${version}';`
        );
      },
    },
    {
      relPath: 'packages/cli/src/state.mjs',
      required: false,
      check(text) {
        return text.includes(`export const CLI_VERSION = '${version}';`)
          ? null
          : `packages/cli/src/state.mjs CLI_VERSION != '${version}'`;
      },
      sync(text) {
        return text.replace(
          /export const CLI_VERSION = '[^']+';/,
          `export const CLI_VERSION = '${version}';`
        );
      },
    },
    ...[
      ['packages/core/src/integrity.ts', 'CORE_CLIENT_VERSION = "'],
      ['packages/hooks/src/hook-runner.ts', 'HOOK_CLIENT_VERSION = "'],
      ['packages/mcp-app/src/types.ts', 'APP_VERSION = "'],
      ['packages/mcp-app/src/server.ts', '打开家庭配额与护栏控制面板（v'],
      ['packages/cf-hub/src/security.ts', 'HUB_VERSION = "'],
      ['packages/cf-hub/src/pricing-sync.ts', 'agy-family-control-pricing-sync/'],
      ['packages/cf-hub/web/index.html', 'agy-family-control v'],
    ].map(([relPath, prefix]) => ({
      relPath,
      required: false,
      check(text) {
        return text.includes(prefix) && this.sync(text) === text ? null : `Expected ${prefix}${version}`;
      },
      sync(text) {
        const at = text.indexOf(prefix);
        if (at === -1) return text;
        const pos = at + prefix.length;
        return text.slice(0, pos) + text.slice(pos).replace(/^\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?/, version);
      },
    })),
    {
      relPath: 'packages/cf-hub/src/web-assets.ts',
      required: false,
      check(text) {
        const footerMatches = text.match(/agy-family-control v(\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?)\s*·\s*(?:家庭 AI 配额协同控制台|Family AI Quota Console|零知识双密钥家庭配额协同中心|Zero-Knowledge Dual-Key Hub)/g) || [];
        if (footerMatches.length === 0) {
          return 'web-assets.ts footer version marker not found';
        }
        const stale = footerMatches.filter((m) => !m.includes(`v${version}`));
        return stale.length === 0
          ? null
          : `web-assets.ts footer has ${stale.length} stale version string(s) (expected v${version})`;
      },
      sync(text) {
        return text
          .replace(
            /(agy-family-control v)\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?(\s*·\s*(?:家庭 AI 配额协同控制台|Family AI Quota Console|零知识双密钥家庭配额协同中心|Zero-Knowledge Dual-Key Hub))/g,
            `$1${version}$2`
          )
          .replace(
            /(agy-family-control v)\d+\.\d+\.\d+(?:-[A-Za-z0-9_.-]+)?( Offline Zero-Knowledge Key Backup Card)/g,
            `$1${version}$2`
          );
      },
    },
  ];
}

function collectWorkspacePackageJsons(rootDir) {
  const packagesDir = join(rootDir, 'packages');
  if (!existsSync(packagesDir)) return [];
  const results = [];
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pkgPath = join(packagesDir, entry.name, 'package.json');
    if (existsSync(pkgPath)) {
      results.push({
        relPath: `packages/${entry.name}/package.json`,
        absPath: pkgPath,
      });
    }
  }
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

export function checkVersions({ rootDir = DEFAULT_ROOT, expectedVersion = '' } = {}) {
  const resolvedRoot = resolve(rootDir);
  const rootPkgPath = join(resolvedRoot, 'package.json');
  const rootPkg = JSON.parse(readFileSync(rootPkgPath, 'utf8'));
  const targetVersion = (expectedVersion || rootPkg.version || '').trim();
  if (!SEMVER_RE.test(targetVersion)) {
    throw new Error(`Invalid target semver version: '${targetVersion}'`);
  }

  const mismatches = [];
  const checked = ['package.json'];

  if (rootPkg.version !== targetVersion) {
    mismatches.push({
      file: 'package.json',
      detail: `root version=${rootPkg.version} (expected ${targetVersion})`,
    });
  }

  for (const pkg of collectWorkspacePackageJsons(resolvedRoot)) {
    checked.push(pkg.relPath);
    const parsed = JSON.parse(readFileSync(pkg.absPath, 'utf8'));
    if (parsed.version !== targetVersion) {
      mismatches.push({
        file: pkg.relPath,
        detail: `version=${parsed.version} (expected ${targetVersion})`,
      });
    }
  }

  for (const rule of buildFileRules(targetVersion)) {
    const absPath = join(resolvedRoot, ...rule.relPath.split('/'));
    if (!existsSync(absPath)) {
      if (rule.required) {
        mismatches.push({ file: rule.relPath, detail: 'required file missing' });
      }
      continue;
    }
    checked.push(rule.relPath);
    const text = readFileSync(absPath, 'utf8');
    const err = rule.check(text);
    if (err) {
      mismatches.push({ file: rule.relPath, detail: err });
    }
  }

  return {
    ok: mismatches.length === 0,
    version: targetVersion,
    checkedCount: checked.length,
    checked,
    mismatches,
  };
}

export function syncVersions({ rootDir = DEFAULT_ROOT, targetVersion = '' } = {}) {
  const resolvedRoot = resolve(rootDir);
  const rootPkgPath = join(resolvedRoot, 'package.json');
  const rootPkgRaw = readFileSync(rootPkgPath, 'utf8');
  const rootPkg = JSON.parse(rootPkgRaw);
  const version = (targetVersion || rootPkg.version || '').trim();
  if (!SEMVER_RE.test(version)) {
    throw new Error(`Invalid target semver version: '${version}'`);
  }

  const updatedFiles = [];

  if (rootPkg.version !== version) {
    const nextRoot = rootPkgRaw.replace(/("version"\s*:\s*")[^"]+(")/, `$1${version}$2`);
    writeFileSync(rootPkgPath, nextRoot, 'utf8');
    updatedFiles.push('package.json');
  }

  for (const pkg of collectWorkspacePackageJsons(resolvedRoot)) {
    const raw = readFileSync(pkg.absPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed.version !== version) {
      const next = raw.replace(/("version"\s*:\s*")[^"]+(")/, `$1${version}$2`);
      writeFileSync(pkg.absPath, next, 'utf8');
      updatedFiles.push(pkg.relPath);
    }
  }

  for (const rule of buildFileRules(version)) {
    const absPath = join(resolvedRoot, ...rule.relPath.split('/'));
    if (!existsSync(absPath)) continue;
    const raw = readFileSync(absPath, 'utf8');
    const next = rule.sync(raw);
    if (next !== raw) {
      writeFileSync(absPath, next, 'utf8');
      updatedFiles.push(rule.relPath);
    }
  }

  const verification = checkVersions({ rootDir: resolvedRoot, expectedVersion: version });
  return {
    ok: verification.ok,
    version,
    updatedFiles,
    mismatches: verification.mismatches,
  };
}

const isDirectCli = (() => {
  if (!process.argv[1]) return false;
  return resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(process.argv[1]).toLowerCase();
})();

if (isDirectCli) {
  const argv = process.argv.slice(2);
  const modeSync = argv.includes('--sync') || argv.includes('--write');
  const jsonOutput = argv.includes('--json');
  let rootDir = DEFAULT_ROOT;
  let explicitVersion = '';

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--root' && argv[i + 1]) {
      rootDir = resolve(argv[++i]);
    } else if (a === '--version' && argv[i + 1]) {
      explicitVersion = argv[++i];
    } else if (!a.startsWith('-') && SEMVER_RE.test(a)) {
      explicitVersion = a;
    }
  }

  try {
    if (modeSync) {
      const result = syncVersions({ rootDir, targetVersion: explicitVersion });
      if (jsonOutput) {
        console.log(JSON.stringify(result, null, 2));
      } else if (result.ok) {
        console.log(
          `[sync-version] OK: Synced to v${result.version} (${result.updatedFiles.length} file(s) updated)`
        );
      } else {
        console.error(`[sync-version] FAIL: ${result.mismatches.length} mismatch(es) remain after sync:`);
        for (const m of result.mismatches) console.error(`  - ${m.file}: ${m.detail}`);
      }
      process.exit(result.ok ? 0 : 1);
    } else {
      const result = checkVersions({ rootDir, expectedVersion: explicitVersion });
      if (jsonOutput) {
        console.log(JSON.stringify(result, null, 2));
      } else if (result.ok) {
        console.log(
          `[sync-version] PASS: All ${result.checkedCount} version targets match v${result.version}`
        );
      } else {
        console.error(`[sync-version] FAIL: ${result.mismatches.length} version drift(s) vs v${result.version}:`);
        for (const m of result.mismatches) console.error(`  - ${m.file}: ${m.detail}`);
      }
      process.exit(result.ok ? 0 : 1);
    }
  } catch (err) {
    console.error(`[sync-version] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
