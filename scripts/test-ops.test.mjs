/**
 * Comprehensive operations, OSS cleanliness gate, sidecar, installer/uninstaller,
 * release archive installer, Cloudflare setup wizard, D1 backup verifier, CI contract,
 * PowerShell AST syntax, and real Windows `agy.exe plugin validate --strict` test suite.
 *
 * All synthetic dirty fixtures are constructed dynamically at runtime so this test
 * file itself contains zero PII, zero real private domains, and zero secret prefixes.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { resolveDefaultAgyExecutable, runOssCleanCheck } from './check-oss-clean.mjs';
import { KNOWN_D1_TABLES, verifyBackupSql } from './verify-backup.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const CHECK_OSS_SCRIPT = join(REPO_ROOT, 'scripts', 'check-oss-clean.mjs');
const VERIFY_BACKUP_SCRIPT = join(REPO_ROOT, 'scripts', 'verify-backup.mjs');
const INSTALL_PS1 = join(REPO_ROOT, 'install.ps1');
const UNINSTALL_PS1 = join(REPO_ROOT, 'uninstall.ps1');
const INSTALL_RELEASE_PS1 = join(REPO_ROOT, 'scripts', 'install-from-release.ps1');
const SETUP_CF_PS1 = join(REPO_ROOT, 'scripts', 'setup-cloudflare.ps1');
const BACKUP_D1_PS1 = join(REPO_ROOT, 'scripts', 'backup-d1.ps1');
const CI_YML = join(REPO_ROOT, '.github', 'workflows', 'ci.yml');

function resolvePowerShellExe() {
  for (const candidate of ['pwsh.exe', 'powershell.exe']) {
    const probe = spawnSync(candidate, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'], {
      encoding: 'utf8',
      shell: false,
      windowsHide: true,
    });
    if (probe.status === 0) return candidate;
  }
  throw new Error('No PowerShell executable (pwsh.exe or powershell.exe) available on Windows.');
}

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function stageValidPluginFixture(baseDir) {
  for (const rel of [
    'plugin.json',
    'hooks.json',
    'mcp_config.json',
    'install.ps1',
    'uninstall.ps1',
    'LICENSE',
    'PRIVACY.md',
    'THIRD_PARTY_NOTICES.md',
    'SECURITY.md',
  ]) {
    const dest = join(baseDir, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, readFileSync(join(REPO_ROOT, rel), 'utf8'), 'utf8');
  }

  // Neutral README for isolated fixture
  writeFileSync(
    join(baseDir, 'README.md'),
    '# agy-family-control\n\nDomain-neutral example deployment: https://agy.example.com and https://agy-api.example.com\n',
    'utf8'
  );

  // Copy assets/logo.svg + add a synthetic preview-*.png to verify install.ps1 excludes it
  mkdirSync(join(baseDir, 'assets'), { recursive: true });
  writeFileSync(join(baseDir, 'assets', 'logo.svg'), readFileSync(join(REPO_ROOT, 'assets', 'logo.svg'), 'utf8'), 'utf8');
  writeFileSync(join(baseDir, 'assets', 'preview-web-dark.png'), 'synthetic-png-bytes', 'utf8');

  // Copy all sidecars/monitor/* files dynamically (including any helper scripts)
  const srcSidecarDir = join(REPO_ROOT, 'sidecars', 'monitor');
  const dstSidecarDir = join(baseDir, 'sidecars', 'monitor');
  mkdirSync(dstSidecarDir, { recursive: true });
  for (const entry of readdirSync(srcSidecarDir, { withFileTypes: true })) {
    if (entry.isFile()) {
      writeFileSync(join(dstSidecarDir, entry.name), readFileSync(join(srcSidecarDir, entry.name)));
    }
  }

  // Copy skill and stage rules/AGENTS.md
  mkdirSync(join(baseDir, 'skills', 'family-control'), { recursive: true });
  writeFileSync(
    join(baseDir, 'skills', 'family-control', 'SKILL.md'),
    readFileSync(join(REPO_ROOT, 'skills', 'family-control', 'SKILL.md'), 'utf8'),
    'utf8'
  );

  mkdirSync(join(baseDir, 'rules'), { recursive: true });
  const repoRulePath = join(REPO_ROOT, 'rules', 'AGENTS.md');
  writeFileSync(
    join(baseDir, 'rules', 'AGENTS.md'),
    existsSync(repoRulePath)
      ? readFileSync(repoRulePath, 'utf8')
      : '# Family Quota Rule\nCheck quota status before heavy /swarm runs.\n',
    'utf8'
  );

  // Stage minimal valid built dist/ runtime artifacts + integrity manifest for installer & strict CLI checks
  mkdirSync(join(baseDir, 'dist', 'hooks'), { recursive: true });
  mkdirSync(join(baseDir, 'dist', 'mcp-app'), { recursive: true });
  writeFileSync(join(baseDir, 'dist', 'hooks', 'hook-runner.mjs'), 'process.stdout.write("{}\\n");\n', 'utf8');
  writeFileSync(join(baseDir, 'dist', 'hooks', 'sync-detached.mjs'), 'process.exit(0);\n', 'utf8');
  writeFileSync(join(baseDir, 'dist', 'mcp-app', 'server.mjs'), 'export const serverReady = true;\n', 'utf8');
  writeFileSync(join(baseDir, 'dist', 'mcp-app', 'app.html'), '<!doctype html><html><body>MCP App</body></html>\n', 'utf8');
  writeFileSync(
    join(baseDir, 'integrity-manifest.json'),
    JSON.stringify(
      {
        version: '0.5.1',
        generatedAtMs: 1765324800000,
        files: {
          'plugin.json': 'a'.repeat(64),
          'hooks.json': 'b'.repeat(64),
          'mcp_config.json': 'c'.repeat(64),
        },
        clientBuildHash: 'd'.repeat(64),
      },
      null,
      2
    ) + '\n',
    'utf8'
  );

  // Stage clean wrangler.jsonc.example
  mkdirSync(join(baseDir, 'packages', 'cf-hub'), { recursive: true });
  writeFileSync(
    join(baseDir, 'packages', 'cf-hub', 'wrangler.jsonc.example'),
    readFileSync(join(REPO_ROOT, 'packages', 'cf-hub', 'wrangler.jsonc.example'), 'utf8'),
    'utf8'
  );
}

test('PowerShell AST parser validates all .ps1 scripts with 0 syntax errors', () => {
  const psExe = resolvePowerShellExe();
  const scriptsToCheck = [INSTALL_PS1, UNINSTALL_PS1, INSTALL_RELEASE_PS1, SETUP_CF_PS1, BACKUP_D1_PS1];
  for (const scriptPath of scriptsToCheck) {
    assert.equal(existsSync(scriptPath), true, `Missing PowerShell script: ${scriptPath}`);
    const cmd = [
      '$tokens = $null; $errors = $null;',
      `[void][System.Management.Automation.Language.Parser]::ParseFile('${scriptPath.replace(/'/g, "''")}', [ref]$tokens, [ref]$errors);`,
      'if ($errors -and $errors.Count -gt 0) {',
      '  $errors | ForEach-Object { Write-Error $_.ToString() };',
      '  exit 1',
      '}',
      'Write-Output "OK"',
    ].join(' ');
    const res = spawnSync(psExe, ['-NoProfile', '-Command', cmd], {
      encoding: 'utf8',
      shell: false,
      windowsHide: true,
    });
    assert.equal(res.status, 0, `PowerShell syntax error in ${scriptPath}:\n${res.stderr || res.stdout}`);
  }
});

test('version consistency across root package.json, plugin.json, and workspace packages (0.5.1)', () => {
  const rootPkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
  const pluginManifest = JSON.parse(readFileSync(join(REPO_ROOT, 'plugin.json'), 'utf8'));

  assert.equal(rootPkg.version, '0.5.1', 'Root package.json must be version 0.5.1');
  assert.equal(pluginManifest.version, '0.5.1', 'plugin.json must be version 0.5.1');
  assert.equal(rootPkg.engines?.node, '>=22.5.0', 'Root package.json must enforce Node >=22.5.0');

  const packagesDir = join(REPO_ROOT, 'packages');
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pkgPath = join(packagesDir, entry.name, 'package.json');
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    assert.equal(
      pkg.version,
      rootPkg.version,
      `Workspace package ${entry.name}/package.json version (${pkg.version}) must match root (${rootPkg.version})`
    );
  }
});

test('check-oss-clean passes 100% on a clean plugin fixture (including real agy.exe --strict)', (t) => {
  const fixtureDir = makeTempDir('agy-fc-clean-');
  t.after(() => rmSync(fixtureDir, { recursive: true, force: true }));

  stageValidPluginFixture(fixtureDir);

  // Allowed placeholders must never false-positive
  writeFileSync(
    join(fixtureDir, 'CLEAN_DOCS.md'),
    [
      'Windows placeholder: C:\\Users\\<user>\\.gemini\\config\\plugins\\agy-family-control',
      'Public profile allowed: C:\\Users\\Public\\Documents',
      'Default profile allowed: C:\\Users\\Default\\NTUSER.DAT',
      'macOS placeholder: /Users/<user>/project and /Users/shared/cache',
      'Allowed emails: admin@example.com, member@example.org, test@example.test, pass@hooks.example.com, 1000+bot@users.noreply.github.com',
      'Allowed domains: https://agy.example.com and https://agy-api.example.com',
    ].join('\n'),
    'utf8'
  );

  const report = runOssCleanCheck({ rootDir: fixtureDir, allowOwnerRunbook: false });
  assert.equal(report.ok, true, `Expected clean fixture to pass, got: ${JSON.stringify(report.violations)}`);
  assert.equal(report.violations.length, 0);

  // Verify untracked git-ignored private-ops/, .local-ops/ and packages/cf-hub/wrangler.jsonc are skipped
  writeFileSync(
    join(fixtureDir, '.gitignore'),
    ['private-ops/', '.local-ops/', '*.local.md', 'packages/cf-hub/wrangler.jsonc'].join('\n') + '\n',
    'utf8'
  );
  mkdirSync(join(fixtureDir, 'private-ops'), { recursive: true });
  mkdirSync(join(fixtureDir, '.local-ops'), { recursive: true });
  const localPrivateDomain = 'hub.synthetic-private.internal';
  const localPrivateWinPath = ['C:', 'Users', 'localowner', 'Downloads'].join('\\');
  const nonZeroLocalDbUuid = ['87654321', '4321', '4321', '8321', 'cba987654321'].join('-');
  writeFileSync(join(fixtureDir, '.local-ops', 'oss-blocklist.txt'), `${localPrivateDomain}\n`, 'utf8');
  writeFileSync(
    join(fixtureDir, 'private-ops', 'cf-deploy-record.json'),
    JSON.stringify({ dashboardUrl: `https://${localPrivateDomain}`, localPath: localPrivateWinPath }),
    'utf8'
  );
  writeFileSync(
    join(fixtureDir, 'packages', 'cf-hub', 'wrangler.jsonc'),
    JSON.stringify({ d1_databases: [{ database_id: nonZeroLocalDbUuid }] }),
    'utf8'
  );
  writeFileSync(join(fixtureDir, 'NOTES.local.md'), `Local path: ${localPrivateWinPath}\n`, 'utf8');

  const withIgnoredLocalOps = runOssCleanCheck({ rootDir: fixtureDir, allowOwnerRunbook: false });
  assert.equal(
    withIgnoredLocalOps.ok,
    true,
    `Expected git-ignored private-ops & wrangler.jsonc to be skipped, got: ${JSON.stringify(withIgnoredLocalOps.violations)}`
  );

  const cliRes = spawnSync(process.execPath, [CHECK_OSS_SCRIPT, '--root', fixtureDir], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
  });
  assert.equal(cliRes.status, 0, `CLI exited non-zero: ${cliRes.stderr || cliRes.stdout}`);
});

test('check-oss-clean catches all 6 categories of dirty OSS violations (incl. local blocklist & Telegram token)', (t) => {
  const dirtyDir = makeTempDir('agy-fc-dirty-');
  t.after(() => rmSync(dirtyDir, { recursive: true, force: true }));

  stageValidPluginFixture(dirtyDir);

  // Runtime-assembled synthetic dirty tokens/paths/emails/domains (zero real private values)
  const winDirtyPath = ['C:', 'Users', 'localdev_99', 'secret'].join('\\');
  const macDirtyPath = ['', 'Users', 'macdev_88', 'repo'].join('/');
  const dirtyEmail = ['real.person', ['gm', 'ail.com'].join('')].join('@');
  const blockedCustomDomain = ['my-private-home', 'customtest'].join('.');
  const liveAccessDomain = ['myrealteam', 'cloudflareaccess', 'com'].join('.');
  const liveWorkersUrl = `https://${['prod-hub', 'myacct', 'workers', 'dev'].join('.')}`;
  const oauthAccess = ['ya29', '.a0AfB_FAKE_CANARY'].join('');
  const ghPat = ['ghp', '_1234567890abcdef'].join('');
  const tgToken = ['123456789', ':AA', 'SyntheticBotTokenExample1234567890ab'].join('');
  const nonZeroUuid = ['12345678', '1234', '4234', '8234', '123456789abc'].join('-');

  mkdirSync(join(dirtyDir, '.local-ops'), { recursive: true });
  writeFileSync(join(dirtyDir, '.local-ops', 'oss-blocklist.txt'), `# custom private domains\n${blockedCustomDomain}\n`, 'utf8');

  writeFileSync(
    join(dirtyDir, 'LEAK.txt'),
    [
      `path1 = ${winDirtyPath}`,
      `path2 = ${macDirtyPath}`,
      `contact = ${dirtyEmail}`,
      `custom = https://api.${blockedCustomDomain}`,
      `access = https://${liveAccessDomain}`,
      `worker = ${liveWorkersUrl}`,
      `tok1 = ${oauthAccess}`,
      `tok2 = ${ghPat}`,
      `tok3 = ${tgToken}`,
    ].join('\n'),
    'utf8'
  );

  // Rule 5 violations: non-zero database_id & CF_ACCESS_AUD in wrangler.jsonc.example + stray .db & wrangler.jsonc
  writeFileSync(
    join(dirtyDir, 'packages', 'cf-hub', 'wrangler.jsonc.example'),
    JSON.stringify({
      vars: {
        DASHBOARD_HOST: 'hub.non-example-site.net',
        CF_ACCESS_AUD: 'a'.repeat(64),
      },
      d1_databases: [{ database_id: nonZeroUuid }],
    }),
    'utf8'
  );
  writeFileSync(join(dirtyDir, 'leaked.db'), 'sqlite-bytes', 'utf8');
  writeFileSync(join(dirtyDir, 'packages', 'cf-hub', 'wrangler.jsonc'), '{}', 'utf8');

  const report = runOssCleanCheck({
    rootDir: dirtyDir,
    allowOwnerRunbook: false,
    skipAgyValidate: true,
  });
  assert.equal(report.ok, false);

  const triggeredRules = new Set(report.violations.map((v) => v.rule));
  assert.ok(triggeredRules.has('Rule 1 (Local User Paths)'), 'Expected Rule 1 to trigger');
  assert.ok(triggeredRules.has('Rule 2 (Email Neutrality)'), 'Expected Rule 2 to trigger');
  assert.ok(triggeredRules.has('Rule 3 (Domain Neutrality)'), 'Expected Rule 3 to trigger');
  assert.ok(triggeredRules.has('Rule 4 (Zero Secret Literals)'), 'Expected Rule 4 to trigger');
  assert.ok(triggeredRules.has('Rule 5 (Wrangler/DB Hygiene)'), 'Expected Rule 5 to trigger');
  assert.ok(
    report.violations.some((v) => v.detail.includes('Telegram Bot token')),
    'Expected Rule 4 to catch Telegram Bot token literal'
  );
  assert.ok(
    report.violations.some((v) => v.detail.includes('local OSS blocklist')),
    'Expected Rule 3 to catch .local-ops/oss-blocklist.txt domain'
  );
  assert.ok(
    report.violations.some((v) => v.detail.includes('CF_ACCESS_AUD')),
    'Expected Rule 5 to catch non-placeholder CF_ACCESS_AUD'
  );
});

test('verify-backup.mjs validates full 0001+0002+0003 D1 SQL dump in :memory: SQLite & rejects checksum tampering', (t) => {
  const backupDir = makeTempDir('agy-fc-d1-backup-');
  t.after(() => rmSync(backupDir, { recursive: true, force: true }));

  const migrationsDir = join(REPO_ROOT, 'packages', 'cf-hub', 'migrations');
  const m1 = readFileSync(join(migrationsDir, '0001_init.sql'), 'utf8');
  const m2 = readFileSync(join(migrationsDir, '0002_v2_family_upgrade.sql'), 'utf8');
  const m3 = readFileSync(join(migrationsDir, '0003_v4_family_upgrade.sql'), 'utf8');
  const dumpSql = `${m1}\n\n${m2}\n\n${m3}\n`;

  const sqlPath = join(backupDir, 'agy-d1-test.sql');
  const shaPath = `${sqlPath}.sha256`;
  writeFileSync(sqlPath, dumpSql, 'utf8');
  const sha = createHash('sha256').update(Buffer.from(dumpSql, 'utf8')).digest('hex');
  writeFileSync(shaPath, `${sha}  agy-d1-test.sql\n`, 'utf8');

  const report = verifyBackupSql({ sqlPath, writeReport: true });
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'ok');
  assert.equal(report.foreignKeys, 'ok');
  assert.equal(report.knownSchemaTablesPresent, KNOWN_D1_TABLES.length);
  assert.deepEqual(report.missingKnownTables, []);
  assert.ok(report.counts.price_catalog >= 20, `Expected seeded price_catalog rows >= 20, got ${report.counts.price_catalog}`);
  assert.equal(existsSync(`${sqlPath}.verified.json`), true);

  // CLI verification pass
  const cliOk = spawnSync(process.execPath, [VERIFY_BACKUP_SCRIPT, sqlPath], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
  });
  assert.equal(cliOk.status, 0, `verify-backup.mjs CLI failed: ${cliOk.stderr || cliOk.stdout}`);

  // Tampered checksum must fail
  writeFileSync(shaPath, `${'0'.repeat(64)}  agy-d1-test.sql\n`, 'utf8');
  assert.throws(() => verifyBackupSql({ sqlPath, writeReport: false }), /checksum mismatch/i);

  // backup-d1.ps1 -DryRun smoke check
  const psExe = resolvePowerShellExe();
  const backupDry = spawnSync(
    psExe,
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', BACKUP_D1_PS1, '-OutputFile', join(backupDir, 'dry.sql'), '-DryRun'],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(backupDry.status, 0, `backup-d1.ps1 -DryRun failed: ${backupDry.stderr || backupDry.stdout}`);
  assert.ok(backupDry.stdout.includes('wrangler d1 export'));

  // v0.5.0 additive migration 0004 applies cleanly on top of 0001+0002+0003
  const m4 = readFileSync(join(migrationsDir, '0004_v5_roster_integrity_fairness.sql'), 'utf8');
  const v5DumpSql = `${m1}\n\n${m2}\n\n${m3}\n\n${m4}\n`;
  const v5SqlPath = join(backupDir, 'agy-d1-v5-test.sql');
  const v5Sha = createHash('sha256').update(Buffer.from(v5DumpSql, 'utf8')).digest('hex');
  writeFileSync(v5SqlPath, v5DumpSql, 'utf8');
  writeFileSync(`${v5SqlPath}.sha256`, `${v5Sha}  agy-d1-v5-test.sql\n`, 'utf8');
  const v5Report = verifyBackupSql({ sqlPath: v5SqlPath, writeReport: false });
  assert.equal(v5Report.ok, true);
  assert.equal(v5Report.integrity, 'ok');
  assert.equal(v5Report.foreignKeys, 'ok');
  assert.equal(Object.prototype.hasOwnProperty.call(v5Report.counts, 'policy_violation_alerts'), true);
});

test('root integrity-manifest.json is present (v0.5.0) and matches actual SHA-256 of all tracked runtime files', () => {
  const manifestPath = join(REPO_ROOT, 'integrity-manifest.json');
  assert.equal(existsSync(manifestPath), true, 'integrity-manifest.json must exist after pnpm build');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.version, '0.5.1');
  assert.match(manifest.clientBuildHash, /^[0-9a-f]{64}$/);
  const entries = Object.entries(manifest.files || {});
  assert.ok(entries.length >= 8, `Expected >= 8 tracked integrity files, got ${entries.length}`);
  for (const [relPath, expectedHash] of entries) {
    const absPath = join(REPO_ROOT, relPath);
    assert.equal(existsSync(absPath), true, `Tracked integrity file missing: ${relPath}`);
    const actualHash = createHash('sha256').update(readFileSync(absPath)).digest('hex');
    assert.equal(actualHash, expectedHash, `SHA-256 mismatch for ${relPath}`);
  }
});

test('setup-cloudflare.ps1 supports lightweight and enterprise modes, whoami preflight, 0001..0003 migrations, RL_DASHBOARD, and deploy-before-secrets ordering', () => {
  const psExe = resolvePowerShellExe();

  // Mode A: Lightweight (Cloudflare Access optional)
  const lightRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      SETUP_CF_PS1,
      '-Mode',
      'lightweight',
      '-DashboardHost',
      'agy.example.com',
      '-AgentApiHost',
      'agy-api.example.com',
      '-DryRun',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(lightRes.status, 0, `setup-cloudflare.ps1 lightweight -DryRun failed:\n${lightRes.stdout}\n${lightRes.stderr}`);
  assert.ok(lightRes.stdout.includes('REQUIRE_CLOUDFLARE_ACCESS_EDGE=false'));
  assert.ok(lightRes.stdout.includes('DASHBOARD_ADMIN_TOKEN'));
  assert.ok(lightRes.stdout.includes('0003_v4_family_upgrade.sql'));
  assert.ok(lightRes.stdout.includes('RL_DASHBOARD'));

  // Mode B: Enterprise (mandatory Cloudflare Access Edge)
  const entRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      SETUP_CF_PS1,
      '-Mode',
      'enterprise',
      '-DashboardHost',
      'agy.example.com',
      '-AgentApiHost',
      'agy-api.example.com',
      '-AccessTeamDomain',
      'example.cloudflareaccess.com',
      '-AccessAud',
      '1'.repeat(64),
      '-DryRun',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(entRes.status, 0, `setup-cloudflare.ps1 enterprise -DryRun failed:\n${entRes.stdout}\n${entRes.stderr}`);
  assert.ok(entRes.stdout.includes('REQUIRE_CLOUDFLARE_ACCESS_EDGE=true'));

  // Legacy non-interactive invocation (without -Mode, with explicit AccessTeamDomain + AccessAud) auto-infers enterprise mode
  const legacyRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      SETUP_CF_PS1,
      '-DashboardHost',
      'agy.example.com',
      '-AgentApiHost',
      'agy-api.example.com',
      '-AccessTeamDomain',
      'example.cloudflareaccess.com',
      '-AccessAud',
      '1111111122222222333333334444444455555555666666667777777788888888',
      '-DryRun',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(legacyRes.status, 0, `setup-cloudflare.ps1 legacy non-interactive -DryRun failed:\n${legacyRes.stdout}\n${legacyRes.stderr}`);
  assert.ok(legacyRes.stdout.includes('REQUIRE_CLOUDFLARE_ACCESS_EDGE=true'));

  // Verify deploy occurs BEFORE secret put in script source
  const setupSrc = readFileSync(SETUP_CF_PS1, 'utf8');
  const whoamiIdx = setupSrc.indexOf('wrangler whoami');
  const deployIdx = setupSrc.indexOf('& npx wrangler deploy');
  const secretIdx = setupSrc.indexOf('& npx wrangler secret put SERVER_ACCESS_PEPPER');
  assert.ok(whoamiIdx > 0, 'setup-cloudflare.ps1 must run wrangler whoami preflight');
  assert.ok(deployIdx > 0 && secretIdx > 0 && deployIdx < secretIdx, 'wrangler deploy must run BEFORE wrangler secret put');
});

test('ci.yml deduplicates tests, dry-runs wrangler, and publishes release assets with contents: write', () => {
  const ciText = readFileSync(CI_YML, 'utf8');
  assert.equal(ciText.includes('node --test scripts/test-ops.test.mjs'), false, 'ci.yml must not duplicate test-ops.test.mjs alongside pnpm test');
  assert.ok(ciText.includes('npx --yes wrangler deploy --dry-run --config $tmpWrangler'), 'ci.yml must dry-run Cloudflare Worker deploy via temporary .jsonc config');
  assert.ok(ciText.includes('wrangler.ci-dryrun.jsonc'), 'ci.yml must stage temporary .jsonc file for Wrangler 4.x compatibility');
  assert.ok(ciText.includes('wrangler.jsonc.example'), 'ci.yml must copy wrangler.jsonc.example into temporary .jsonc config');
  assert.ok(ciText.includes('Remove-Item -LiteralPath $tmpWrangler'), 'ci.yml must clean up temporary wrangler dry-run config in finally');
  assert.ok(ciText.includes('contents: write'), 'release-provenance must grant contents: write');
  assert.ok(ciText.includes('actions/upload-artifact@v4'), 'release-provenance must upload workflow artifact');
  assert.ok(ciText.includes('actions/attest-build-provenance@v2'), 'release-provenance must keep SLSA attestation');
  assert.ok(ciText.includes('gh release'), 'release-provenance must attach zip and SHA256SUMS.txt to GitHub Release');
  assert.ok(ciText.includes('preview-*.png'), 'ci.yml must verify preview-*.png exclusion');
  assert.ok(ciText.includes('rules\\AGENTS.md'), 'ci.yml must verify rules/AGENTS.md inclusion');
  assert.ok(ciText.includes('uninstall.ps1'), 'ci.yml must verify uninstall.ps1 inclusion');
});

test('sidecars/monitor/main.mjs defaults to zh-CN, supports instant zh-CN <-> en switching, and degrades gracefully without sidecar_sdk', async (t) => {
  const {
    formatTabTitle,
    readQuotaStateSummary,
    renderMonitorHtml,
    startMonitorSidecar,
  } = await import('../sidecars/monitor/main.mjs');
  const dataDir = makeTempDir('agy-fc-sidecar-');
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));

  // 1. Missing quota-state.json -> Chinese Standby by default + English via locale override
  const missingSummary = readQuotaStateSummary({ statePath: join(dataDir, 'quota-state.json') });
  assert.equal(missingSummary.status, 'standby');
  assert.equal(missingSummary.locale, 'zh-CN');
  assert.match(missingSummary.tabTitle, /待机/);
  assert.match(formatTabTitle(missingSummary, 'en'), /Standby/);

  // 2. Active multi-bucket quota-state.json -> Live Chinese battery percentage by default
  const statePath = join(dataDir, 'quota-state.json');
  writeFileSync(
    statePath,
    JSON.stringify({
      mode: 'family_synced',
      updatedAtMs: 1765272000000,
      zeroCreditBurnLocked: false,
      aiCredits: { availablePromptCredits: 500, availableFlowCredits: 200 },
      buckets: [
        { bucketId: '3p-5h', displayName: 'Claude & GPT 5h', window: '5h', remainingPpm: 680000, resetAtMs: 1765283700000 },
        { bucketId: 'gemini-5h', displayName: 'Gemini 5h', window: '5h', remainingPpm: 920000, resetAtMs: 1765288200000 },
      ],
      peerActiveLeases: [{ leaseId: '11111111-2222-4333-8444-555555555555', expiresAtMs: Date.now() + 60_000 }],
    }),
    'utf8'
  );
  const liveSummary = readQuotaStateSummary({ statePath });
  assert.equal(liveSummary.status, 'ok');
  assert.equal(liveSummary.locale, 'zh-CN');
  assert.equal(liveSummary.primaryPercent, 68);
  assert.equal(liveSummary.peerLeaseCount, 1);
  assert.match(liveSummary.tabTitle, /68%/);
  assert.match(liveSummary.tabTitleEn, /68%/);
  assert.equal('aiCreditsFlow' in liveSummary, false, 'Must never expose Flow credits');
  assert.equal(liveSummary.settings.composerHudEnabled, true);
  assert.equal(liveSummary.settings.composerLocalStatsEnabled, true);
  assert.equal(liveSummary.settings.votePopupEnabled, true);

  // 3. Personal Bypass mode -> Air-gapped Bypass title in zh-CN & en
  writeFileSync(statePath, JSON.stringify({ personalBypass: true }), 'utf8');
  const bypassSummary = readQuotaStateSummary({ statePath });
  assert.equal(bypassSummary.personalBypass, true);
  assert.match(formatTabTitle(bypassSummary), /直通/);
  assert.match(formatTabTitle(bypassSummary, 'en'), /Bypass/);

  // 4. Fallback HTTP server serves Chinese HTML by default & switches zh-CN <-> en via POST /api/lang
  const htmlZh = renderMonitorHtml();
  assert.ok(htmlZh.includes('<html lang="zh-CN">'), 'Expected default sidecar HTML lang="zh-CN"');
  assert.ok(htmlZh.includes('id="lang-toggle"'), 'Expected bilingual toggle button in header');
  assert.ok(htmlZh.includes('setTabTitle'), 'Expected sidecar HTML to invoke setTabTitle');

  const htmlEn = renderMonitorHtml({ locale: 'en' });
  assert.ok(htmlEn.includes('<html lang="en">'), 'Expected English sidecar HTML when locale="en"');

  const noopHandle = await startMonitorSidecar({
    argv: ['--data-dir', dataDir],
    env: { PLUGIN_DATA: dataDir },
  });
  assert.equal(noopHandle.mode, 'noop');
  await noopHandle.close();

  writeFileSync(
    statePath,
    JSON.stringify({
      mode: 'family_synced',
      buckets: [{ bucketId: '3p-5h', displayName: 'Claude & GPT 5h', window: '5h', remainingFraction: 0.68 }],
    }),
    'utf8'
  );

  const httpHandle = await startMonitorSidecar({
    argv: ['--data-dir', dataDir],
    env: {
      PLUGIN_DATA: dataDir,
      ANTIGRAVITY_SIDECAR_UI_TOKEN: 'unit-test-sidecar-token',
    },
    listenPort: 54879,
  });
  t.after(async () => {
    await httpHandle.close();
  });
  assert.equal(httpHandle.mode, 'fallback_http');
  assert.equal(httpHandle.port, 54879);

  const pageRes = await fetch(`http://127.0.0.1:${httpHandle.port}/`);
  assert.equal(pageRes.status, 200);

  const unauthRes = await fetch(`http://127.0.0.1:${httpHandle.port}/api/quota-status`);
  assert.equal(unauthRes.status, 401);

  const authResZh = await fetch(`http://127.0.0.1:${httpHandle.port}/api/quota-status`, {
    headers: { 'X-Sidecar-Token': 'unit-test-sidecar-token' },
  });
  assert.equal(authResZh.status, 200);
  const authBodyZh = await authResZh.json();
  assert.equal(authBodyZh.locale, 'zh-CN');
  assert.match(authBodyZh.tabTitle, /68%/);

  const switchEnRes = await fetch(`http://127.0.0.1:${httpHandle.port}/api/lang`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sidecar-Token': 'unit-test-sidecar-token',
    },
    body: JSON.stringify({ locale: 'en' }),
  });
  assert.equal(switchEnRes.status, 200);
  const switchEnBody = await switchEnRes.json();
  assert.equal(switchEnBody.locale, 'en');
  assert.match(switchEnBody.tabTitle, /68%/);

  const toggleOffRes = await fetch(`http://127.0.0.1:${httpHandle.port}/api/settings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sidecar-Token': 'unit-test-sidecar-token',
    },
    body: JSON.stringify({ composerHudEnabled: false, composerLocalStatsEnabled: false }),
  });
  assert.equal(toggleOffRes.status, 200);
  const toggleOffBody = await toggleOffRes.json();
  assert.equal(toggleOffBody.settings.composerHudEnabled, false);
  assert.equal(toggleOffBody.settings.composerLocalStatsEnabled, false);
});

test('install.ps1 (Unicode, excludes preview-*.png, includes uninstall.ps1 & rules/, prunes stale files), install-from-release.ps1, and uninstall.ps1 work cleanly', (t) => {
  const psExe = resolvePowerShellExe();

  const sandboxRoot = makeTempDir('agy-fc-ps-家庭测试-');
  t.after(() => rmSync(sandboxRoot, { recursive: true, force: true }));

  const sourceDir = join(sandboxRoot, 'src-bundle');
  const targetDir = join(sandboxRoot, '插件安装 [Unicode]', 'agy-family-control');
  const dataDir = join(sandboxRoot, '持久化数据 [Data]', 'agy-family-control');
  const auditRootDir = join(sandboxRoot, '本地审计 [Audit]', 'agy-family-control');

  stageValidPluginFixture(sourceDir);
  mkdirSync(join(sourceDir, 'scripts'), { recursive: true });
  writeFileSync(join(sourceDir, 'scripts', 'dev-only.mjs'), '// should not be copied\n', 'utf8');

  const unrelated = join(sandboxRoot, 'unrelated');
  mkdirSync(unrelated);
  writeFileSync(join(unrelated, 'keep.txt'), 'preserve');
  const refused = spawnSync(psExe, ['-NoProfile', '-File', INSTALL_PS1, '-SourceDir', sourceDir, '-TargetDir', unrelated, '-DataDir', dataDir, '-Force', '-SkipHotReload'], { encoding: 'utf8' });
  assert.notEqual(refused.status, 0);
  assert.equal(readFileSync(join(unrelated, 'keep.txt'), 'utf8'), 'preserve');

  // 1. DryRun against staged source must succeed with zero mutations
  const dryRunRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      INSTALL_PS1,
      '-SourceDir',
      sourceDir,
      '-TargetDir',
      targetDir,
      '-DataDir',
      dataDir,
      '-DryRun',
      '-SkipHotReload',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(dryRunRes.status, 0, `install.ps1 -DryRun failed:\n${dryRunRes.stdout}\n${dryRunRes.stderr}`);
  assert.equal(existsSync(targetDir), false, '-DryRun must not create TargetDir');
  assert.equal(existsSync(dataDir), false, '-DryRun must not create DataDir');

  // 2. Real install into Unicode + bracket TargetDir
  const installRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      INSTALL_PS1,
      '-SourceDir',
      sourceDir,
      '-TargetDir',
      targetDir,
      '-DataDir',
      dataDir,
      '-SkipHotReload',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(installRes.status, 0, `install.ps1 failed:\n${installRes.stdout}\n${installRes.stderr}`);

  for (const expectedRel of [
    'plugin.json',
    'hooks.json',
    'mcp_config.json',
    'integrity-manifest.json',
    'uninstall.ps1',
    join('assets', 'logo.svg'),
    join('rules', 'AGENTS.md'),
    join('dist', 'hooks', 'hook-runner.mjs'),
    join('dist', 'hooks', 'sync-detached.mjs'),
    join('dist', 'mcp-app', 'server.mjs'),
    join('dist', 'mcp-app', 'app.html'),
    join('sidecars', 'monitor', 'sidecar.json'),
    join('sidecars', 'monitor', 'main.mjs'),
    join('sidecars', 'monitor', 'win32-toast.mjs'),
    join('skills', 'family-control', 'SKILL.md'),
    'LICENSE',
    'PRIVACY.md',
    'README.md',
  ]) {
    assert.equal(existsSync(join(targetDir, expectedRel)), true, `Missing installed file: ${expectedRel}`);
  }
  assert.equal(existsSync(join(targetDir, 'assets', 'preview-web-dark.png')), false, 'preview-*.png must be excluded');
  assert.equal(existsSync(join(targetDir, 'scripts')), false, 'Dev scripts/ must not be copied');
  assert.equal(existsSync(join(targetDir, 'packages')), false, 'Source packages/ must not be copied');
  assert.equal(existsSync(dataDir), true, 'DataDir must be initialized on install');

  // Plant stale files inside target subdirs and verify -Force prunes them while preserving DataDir
  const stalePreview = join(targetDir, 'assets', 'preview-legacy.png');
  const staleDistFile = join(targetDir, 'dist', 'hooks', 'obsolete.mjs');
  writeFileSync(stalePreview, 'old', 'utf8');
  writeFileSync(staleDistFile, 'old', 'utf8');
  const stateSentinel = join(dataDir, 'quota-state.json');
  writeFileSync(stateSentinel, '{"status":"ok"}', 'utf8');

  const noForceRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      INSTALL_PS1,
      '-SourceDir',
      sourceDir,
      '-TargetDir',
      targetDir,
      '-DataDir',
      dataDir,
      '-SkipHotReload',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.notEqual(noForceRes.status, 0, 'Expected install without -Force over existing TargetDir to fail');

  const forceRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      INSTALL_PS1,
      '-SourceDir',
      sourceDir,
      '-TargetDir',
      targetDir,
      '-DataDir',
      dataDir,
      '-Force',
      '-SkipHotReload',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(forceRes.status, 0, `install.ps1 -Force failed: ${forceRes.stderr || forceRes.stdout}`);
  assert.equal(existsSync(stateSentinel), true, '-Force upgrade must preserve ${PLUGIN_DATA}');
  assert.equal(existsSync(stalePreview), false, '-Force upgrade must prune stale assets/preview-*.png');
  assert.equal(existsSync(staleDistFile), false, '-Force upgrade must prune stale files inside subdirs');

  // 3. Test install-from-release.ps1 (SHA-256 verification + offline zip extract + install)
  const releaseDir = join(sandboxRoot, 'release-stage');
  mkdirSync(releaseDir, { recursive: true });
  const zipPath = join(releaseDir, 'agy-family-control-win-x64.zip');
  const shaPath = join(releaseDir, 'SHA256SUMS.txt');
  const releaseTargetDir = join(sandboxRoot, 'release-installed', 'agy-family-control');
  const releaseDataDir = join(sandboxRoot, 'release-data', 'agy-family-control');

  const zipRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${join(sourceDir, '*').replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(zipRes.status, 0, `Failed to build test release zip: ${zipRes.stderr}`);

  const zipHash = createHash('sha256').update(readFileSync(zipPath)).digest('hex');

  // 3a. Tampered checksum MUST fail before touching targetDir
  writeFileSync(shaPath, `${'f'.repeat(64)}  agy-family-control-win-x64.zip\n`, 'utf8');
  const badShaRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      INSTALL_RELEASE_PS1,
      '-AssetZipPath',
      zipPath,
      '-ChecksumsPath',
      shaPath,
      '-TargetDir',
      releaseTargetDir,
      '-DataDir',
      releaseDataDir,
      '-Force',
      '-SkipHotReload',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.notEqual(badShaRes.status, 0, 'install-from-release.ps1 must fail on SHA-256 mismatch');
  assert.equal(existsSync(releaseTargetDir), false, 'Failed SHA-256 check must not create TargetDir');

  // 3b. Valid checksum installs cleanly
  writeFileSync(shaPath, `${zipHash}  agy-family-control-win-x64.zip\n`, 'utf8');
  const goodReleaseRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      INSTALL_RELEASE_PS1,
      '-AssetZipPath',
      zipPath,
      '-ChecksumsPath',
      shaPath,
      '-TargetDir',
      releaseTargetDir,
      '-DataDir',
      releaseDataDir,
      '-Force',
      '-SkipHotReload',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(
    goodReleaseRes.status,
    0,
    `install-from-release.ps1 failed:\n${goodReleaseRes.stdout}\n${goodReleaseRes.stderr}`
  );
  assert.equal(existsSync(join(releaseTargetDir, 'plugin.json')), true);
  assert.equal(existsSync(join(releaseTargetDir, 'integrity-manifest.json')), true);
  assert.equal(existsSync(join(releaseTargetDir, 'uninstall.ps1')), true);
  assert.equal(existsSync(join(releaseTargetDir, 'rules', 'AGENTS.md')), true);
  assert.equal(existsSync(join(releaseTargetDir, 'assets', 'preview-web-dark.png')), false);

  // 4. Default uninstall removes TargetDir but preserves DataDir and AuditRootDir
  mkdirSync(join(auditRootDir, 'audit'), { recursive: true });
  writeFileSync(join(auditRootDir, 'audit', 'outbound-audit.jsonl'), '{}\n', 'utf8');

  const uninstallKeepDataRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      UNINSTALL_PS1,
      '-TargetDir',
      targetDir,
      '-DataDir',
      dataDir,
      '-AuditRootDir',
      auditRootDir,
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(uninstallKeepDataRes.status, 0, `uninstall.ps1 failed: ${uninstallKeepDataRes.stderr || uninstallKeepDataRes.stdout}`);
  assert.equal(existsSync(targetDir), false, 'TargetDir must be removed after uninstall.ps1');
  assert.equal(existsSync(stateSentinel), true, 'DataDir must be preserved when -PurgeData is omitted');

  // 5. Uninstall with -PurgeData shreds DataDir and AuditRootDir
  const uninstallPurgeRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      UNINSTALL_PS1,
      '-TargetDir',
      targetDir,
      '-DataDir',
      dataDir,
      '-AuditRootDir',
      auditRootDir,
      '-PurgeData',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(uninstallPurgeRes.status, 0, `uninstall.ps1 -PurgeData failed: ${uninstallPurgeRes.stderr || uninstallPurgeRes.stdout}`);
  assert.equal(existsSync(dataDir), false, 'DataDir must be removed with -PurgeData');
  assert.equal(existsSync(auditRootDir), false, 'AuditRootDir must be removed with -PurgeData');

  // 6. Verify -PurgeCredentials safely enumerates & deletes only scoped agy-family-control:vault:test-* entries
  const testCredPrefix = 'agy-family-control:vault:unit-test-ops-';
  const testCredTarget = `${testCredPrefix}00000000`;
  const createCredRes = spawnSync(
    'cmdkey.exe',
    [`/generic:${testCredTarget}`, '/user:agy-fc-test', '/pass:ephemeral-test-blob'],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  if (createCredRes.status === 0) {
    t.after(() => {
      spawnSync('cmdkey.exe', [`/delete:${testCredTarget}`], { stdio: 'ignore', shell: false, windowsHide: true });
    });

    const dryCredRes = spawnSync(
      psExe,
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        UNINSTALL_PS1,
        '-TargetDir',
        targetDir,
        '-CredentialPrefix',
        testCredPrefix,
        '-PurgeCredentials',
        '-DryRun',
      ],
      { encoding: 'utf8', shell: false, windowsHide: true }
    );
    assert.equal(dryCredRes.status, 0, `uninstall.ps1 -PurgeCredentials -DryRun failed: ${dryCredRes.stderr}`);
    assert.ok(dryCredRes.stdout.includes(testCredTarget), 'Expected -DryRun to list synthetic vault credential');

    const purgeCredRes = spawnSync(
      psExe,
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        UNINSTALL_PS1,
        '-TargetDir',
        targetDir,
        '-CredentialPrefix',
        testCredPrefix,
        '-PurgeCredentials',
      ],
      { encoding: 'utf8', shell: false, windowsHide: true }
    );
    assert.equal(purgeCredRes.status, 0, `uninstall.ps1 -PurgeCredentials failed: ${purgeCredRes.stderr}`);
    assert.ok(purgeCredRes.stdout.includes(testCredTarget), 'Expected -PurgeCredentials to delete synthetic vault credential');
  }
});

test('real %LOCALAPPDATA%\\agy\\bin\\agy.exe plugin validate --strict passes against root repo with 0 warnings', (t) => {
  const agyExe = resolveDefaultAgyExecutable();
  if ((!agyExe || !existsSync(agyExe)) && process.env.CI) {
    t.skip('agy.exe is not installed on ephemeral CI runners');
    return;
  }
  assert.ok(agyExe && existsSync(agyExe), 'Expected %LOCALAPPDATA%\\agy\\bin\\agy.exe to be installed on this Windows machine');

  const res = spawnSync(agyExe, ['plugin', 'validate', REPO_ROOT, '--strict'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
  });
  const combined = `${res.stdout || ''}${res.stderr || ''}`.trim();
  assert.equal(res.status, 0, `agy.exe plugin validate --strict exited with ${res.status}:\n${combined}`);
  assert.equal(combined.includes('\u26A0'), false, `Expected zero warnings (⚠), got:\n${combined}`);
});
