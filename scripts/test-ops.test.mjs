/**
 * Comprehensive operations, OSS cleanliness gate, sidecar, installer/uninstaller,
 * release archive installer, Cloudflare setup wizard, D1 backup verifier, CI contract,
 * PowerShell AST syntax, and real Windows `agy.exe plugin validate --strict` test suite.
 *
 * All synthetic dirty fixtures are constructed dynamically at runtime so this test
 * file itself contains zero PII, zero real private domains, and zero secret prefixes.
 */

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { resolveDefaultAgyExecutable, runOssCleanCheck } from './check-oss-clean.mjs';
import { checkVersions, syncVersions } from './sync-version.mjs';
import { discoverMigrationFiles, KNOWN_D1_TABLES, verifyBackupSql } from './verify-backup.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const IS_WIN = process.platform === 'win32';
const CHECK_OSS_SCRIPT = join(REPO_ROOT, 'scripts', 'check-oss-clean.mjs');
const VERIFY_BACKUP_SCRIPT = join(REPO_ROOT, 'scripts', 'verify-backup.mjs');
const INSTALL_PS1 = join(REPO_ROOT, 'install.ps1');
const UNINSTALL_PS1 = join(REPO_ROOT, 'uninstall.ps1');
const INSTALL_SH = join(REPO_ROOT, 'scripts', 'install.sh');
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
  mkdirSync(join(baseDir, 'dist', 'cli'), { recursive: true });
  writeFileSync(join(baseDir, 'dist', 'hooks', 'hook-runner.mjs'), 'process.stdout.write("{}\\n");\n', 'utf8');
  writeFileSync(join(baseDir, 'dist', 'hooks', 'sync-detached.mjs'), 'process.exit(0);\n', 'utf8');
  writeFileSync(join(baseDir, 'dist', 'mcp-app', 'server.mjs'), 'export const serverReady = true;\n', 'utf8');
  writeFileSync(join(baseDir, 'dist', 'mcp-app', 'app.html'), '<!doctype html><html><body>MCP App</body></html>\n', 'utf8');
  writeFileSync(join(baseDir, 'dist', 'cli', 'agy-family-control.mjs'), '#!/usr/bin/env node\nprocess.exit(0);\n', 'utf8');
  writeFileSync(
    join(baseDir, 'integrity-manifest.json'),
    JSON.stringify(
      {
        version: '0.7.0',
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

test('PowerShell AST parser validates all .ps1 scripts and generated Win32 vote/toast scripts with 0 syntax errors', async (t) => {
  if (!IS_WIN) {
    t.skip('PowerShell AST check runs on Windows runners');
    return;
  }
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

  // Also parse-check dynamically generated Win32 vote popup & toast PowerShell scripts
  const { buildWin32VotePopupScript } = await import('../sidecars/monitor/win32-vote-popup.mjs');
  const { buildWin32ToastScript } = await import('../sidecars/monitor/win32-toast.mjs');
  const tmpDir = makeTempDir('agy-fc-ps-ast-');
  t.after(() => rmSync(tmpDir, { recursive: true, force: true }));
  const generatedScripts = [
    ['vote-popup.ps1', buildWin32VotePopupScript({ locale: 'zh-CN', grantId: 'g1', requesterName: 'Alex', bucketId: '3p-5h', currentRemainingPct: 12, extraPct: 20, reason: 'Run tests' })],
    ['toast.ps1', buildWin32ToastScript({ title: 'Quota Alert', body: 'Test body', tag: 'test-1' })],
  ];
  for (const [name, content] of generatedScripts) {
    const p = join(tmpDir, name);
    writeFileSync(p, content, 'utf8');
    const cmd = `$tokens = $null; $errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('${p.replace(/'/g, "''")}', [ref]$tokens, [ref]$errors); if ($errors -and $errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_.ToString() }; exit 1 }; Write-Output "OK"`;
    const res = spawnSync(psExe, ['-NoProfile', '-Command', cmd], { encoding: 'utf8', shell: false, windowsHide: true });
    assert.equal(res.status, 0, `Generated PowerShell syntax error in ${name}:\n${res.stderr || res.stdout}`);
  }
});

test('version consistency (0.7.0) and scripts/sync-version.mjs check + sync logic', (t) => {
  const rootPkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
  const pluginManifest = JSON.parse(readFileSync(join(REPO_ROOT, 'plugin.json'), 'utf8'));
  const cliPkg = JSON.parse(readFileSync(join(REPO_ROOT, 'packages', 'cli', 'package.json'), 'utf8'));

  assert.equal(rootPkg.version, '0.9.1', 'Root package.json must be version 0.9.1');
  assert.equal(pluginManifest.version, '0.9.1', 'plugin.json must be version 0.9.1');
  assert.equal(cliPkg.version, '0.9.1', 'packages/cli/package.json must be version 0.9.1');
  assert.equal(rootPkg.engines?.node, '>=22.5.0', 'Root package.json must enforce Node >=22.5.0');
  assert.equal(typeof rootPkg.scripts?.['version:check'], 'string');
  assert.equal(typeof rootPkg.scripts?.['version:sync'], 'string');

  // Test sync-version.mjs checkVersions & syncVersions end-to-end on an isolated workspace fixture
  const fixture = makeTempDir('agy-fc-ver-sync-');
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  mkdirSync(join(fixture, 'packages', 'cli', 'src'), { recursive: true });
  mkdirSync(join(fixture, 'packages', 'cf-hub', 'src'), { recursive: true });
  mkdirSync(join(fixture, 'sidecars', 'monitor'), { recursive: true });
  mkdirSync(join(fixture, 'skills', 'family-control'), { recursive: true });
  mkdirSync(join(fixture, 'scripts'), { recursive: true });

  writeFileSync(join(fixture, 'package.json'), JSON.stringify({ name: 'root', version: '0.7.0' }, null, 2));
  writeFileSync(join(fixture, 'plugin.json'), JSON.stringify({ name: 'agy-family-control', version: '0.5.1' }, null, 2));
  writeFileSync(join(fixture, 'packages', 'cli', 'package.json'), JSON.stringify({ name: '@agy-family-control/cli', version: '0.5.1' }, null, 2));
  writeFileSync(join(fixture, 'packages', 'cli', 'src', 'state.mjs'), "export const CLI_VERSION = '0.5.1';\n");
  writeFileSync(join(fixture, 'sidecars', 'monitor', 'main.mjs'), "export const SIDECAR_VERSION = '0.5.1';\n// 配额简栏 · v0.5.1\n// Quota Mini · v0.5.1\n");
  writeFileSync(join(fixture, 'sidecars', 'monitor', 'composer-hud-client.js'), "var HUD_VERSION = '0.5.1';\n");
  writeFileSync(join(fixture, 'sidecars', 'monitor', 'sidecar.json'), JSON.stringify({ description: '测试（v0.5.1）' }));
  writeFileSync(join(fixture, 'skills', 'family-control', 'SKILL.md'), 'Antigravity v0.5.1\n# (`family-control` · `v0.5.1`)\n');
  writeFileSync(join(fixture, 'install.ps1'), 'Antigravity plugin (v0.5.1)\nagy-family-control v0.5.1\n');
  writeFileSync(join(fixture, 'uninstall.ps1'), 'Antigravity plugin (v0.5.1)\n');
  writeFileSync(join(fixture, 'scripts', 'install.sh'), 'VERSION_LABEL="0.5.1"\n');
  writeFileSync(join(fixture, 'scripts', 'install-from-release.ps1'), 'Release Installer (v0.5.1)\n-Version v0.5.1\n');
  writeFileSync(join(fixture, 'scripts', 'setup-cloudflare.ps1'), 'agy-family-control v0.5.1\n');
  writeFileSync(join(fixture, 'scripts', 'backup-d1.ps1'), 'Verification (v0.5.1)\n');
  writeFileSync(join(fixture, 'scripts', 'generate-integrity-manifest.mjs'), "export const INTEGRITY_VERSION = '0.5.1';\n");
  writeFileSync(
    join(fixture, 'packages', 'cf-hub', 'src', 'web-assets.ts'),
    'footerNote: "agy-family-control v0.5.0 · 零知识双密钥家庭配额协同中心"\nfooterNote: "agy-family-control v0.5.0 · Zero-Knowledge Dual-Key Hub"\n'
  );

  const before = checkVersions({ rootDir: fixture });
  assert.equal(before.ok, false, 'Expected stale fixture versions to be detected');
  assert.ok(before.mismatches.length >= 10);

  const synced = syncVersions({ rootDir: fixture, targetVersion: '0.7.0' });
  assert.equal(synced.ok, true, `Expected syncVersions to reconcile all targets, got: ${JSON.stringify(synced.mismatches)}`);
  const after = checkVersions({ rootDir: fixture });
  assert.equal(after.ok, true, `Expected checkVersions to pass after sync, got: ${JSON.stringify(after.mismatches)}`);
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

test('verify-backup.mjs dynamically discovers and validates ALL 0001..latest D1 migrations (incl. 0004, 0005, 0006) & rejects checksum tampering', (t) => {
  const backupDir = makeTempDir('agy-fc-d1-backup-');
  t.after(() => rmSync(backupDir, { recursive: true, force: true }));

  const migrationsDir = join(REPO_ROOT, 'packages', 'cf-hub', 'migrations');
  const discovered = discoverMigrationFiles(migrationsDir);
  assert.ok(discovered.length >= 6, `Expected >= 6 migrations (0001..0006+), found ${discovered.length}`);
  assert.ok(discovered.some((m) => m.name.startsWith('0004_')), 'Must discover 0004 migration');
  assert.ok(discovered.some((m) => m.name.startsWith('0005_')), 'Must discover 0005 migration');
  assert.ok(discovered.some((m) => m.name.startsWith('0006_')), 'Must discover 0006 migration');

  const dumpSql = discovered.map((m) => readFileSync(m.path, 'utf8')).join('\n\n') + '\n';
  const sqlPath = join(backupDir, 'agy-d1-full-test.sql');
  const shaPath = `${sqlPath}.sha256`;
  writeFileSync(sqlPath, dumpSql, 'utf8');
  const sha = createHash('sha256').update(Buffer.from(dumpSql, 'utf8')).digest('hex');
  writeFileSync(shaPath, `${sha}  agy-d1-full-test.sql\n`, 'utf8');

  const report = verifyBackupSql({ sqlPath, writeReport: true });
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'ok');
  assert.equal(report.foreignKeys, 'ok');
  assert.equal(report.knownSchemaTablesPresent, KNOWN_D1_TABLES.length);
  assert.deepEqual(report.missingKnownTables, []);
  assert.ok(report.counts.price_catalog >= 20, `Expected seeded price_catalog rows >= 20, got ${report.counts.price_catalog}`);
  assert.equal(Object.prototype.hasOwnProperty.call(report.counts, 'policy_violation_alerts'), true, '0004 table must be present');
  assert.equal(Object.prototype.hasOwnProperty.call(report.counts, 'family_key_epochs'), true, '0006 family_key_epochs must be present');
  assert.equal(Object.prototype.hasOwnProperty.call(report.counts, 'forensics_events'), true, '0006 forensics_events must be present');
  assert.equal(Object.prototype.hasOwnProperty.call(report.counts, 'usage_bucket_high_water'), true, '0006 usage_bucket_high_water must be present');
  assert.equal(Object.prototype.hasOwnProperty.call(report.counts, 'session_watermarks'), true, '0006 session_watermarks must be present');
  assert.equal(Object.prototype.hasOwnProperty.call(report.counts, 'usage_rollups_hourly'), true, '0006 usage_rollups_hourly must be present');
  assert.equal(existsSync(`${sqlPath}.verified.json`), true);

  // CLI verification pass
  const cliOk = spawnSync(process.execPath, [VERIFY_BACKUP_SCRIPT, sqlPath], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
  });
  assert.equal(cliOk.status, 0, `verify-backup.mjs CLI failed: ${cliOk.stderr || cliOk.stdout}`);

  // Tampered checksum must fail
  writeFileSync(shaPath, `${'0'.repeat(64)}  agy-d1-full-test.sql\n`, 'utf8');
  assert.throws(() => verifyBackupSql({ sqlPath, writeReport: false }), /checksum mismatch/i);

  // backup-d1.ps1 -DryRun smoke check (Windows)
  if (IS_WIN) {
    const psExe = resolvePowerShellExe();
    const backupDry = spawnSync(
      psExe,
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', BACKUP_D1_PS1, '-OutputFile', join(backupDir, 'dry.sql'), '-DryRun'],
      { encoding: 'utf8', shell: false, windowsHide: true }
    );
    assert.equal(backupDry.status, 0, `backup-d1.ps1 -DryRun failed: ${backupDry.stderr || backupDry.stdout}`);
    assert.ok(backupDry.stdout.includes('wrangler d1 export'));
  }
});

test('root integrity-manifest.json is present (v0.7.0) and matches actual SHA-256 of all tracked runtime files', () => {
  const manifestPath = join(REPO_ROOT, 'integrity-manifest.json');
  assert.equal(existsSync(manifestPath), true, 'integrity-manifest.json must exist after pnpm build');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.version, '0.9.1');
  assert.match(manifest.clientBuildHash, /^[0-9a-f]{64}$/);
  const entries = Object.entries(manifest.files || {});
  assert.equal(entries.length, 14, `Expected 14 tracked integrity files, got ${entries.length}`);
  assert.equal(typeof manifest.files['dist/cli/agy-family-control.mjs'], 'string', 'dist/cli/agy-family-control.mjs must be tracked in integrity-manifest.json');
  for (const [relPath, expectedHash] of entries) {
    const absPath = join(REPO_ROOT, relPath);
    assert.equal(existsSync(absPath), true, `Tracked integrity file missing: ${relPath}`);
    const actualHash = createHash('sha256').update(readFileSync(absPath)).digest('hex');
    assert.equal(actualHash, expectedHash, `SHA-256 mismatch for ${relPath}`);
  }
});

test('setup-cloudflare.ps1 supports lightweight and enterprise modes, dynamic 0001..latest migrations, RL_DASHBOARD, and deploy-before-secrets ordering', (t) => {
  if (!IS_WIN) {
    t.skip('setup-cloudflare.ps1 execution check runs on Windows runners');
    return;
  }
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
  assert.ok(lightRes.stdout.includes('0004_v5_roster_integrity_fairness.sql'));
  assert.ok(lightRes.stdout.includes('0005_key_continuity.sql'));
  assert.ok(lightRes.stdout.includes('0006_v7_hardening_forensics.sql'));
  assert.ok(lightRes.stdout.includes('RL_DASHBOARD'));
  assert.ok(lightRes.stdout.includes('Sync & Safety'));
  assert.ok(lightRes.stdout.includes('workers.dev'));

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

test('ci.yml runs cross-OS matrix, pnpm version:check, dry-runs wrangler, and publishes release installers + SHA256SUMS', () => {
  const ciText = readFileSync(CI_YML, 'utf8');
  assert.equal(ciText.includes('node --test scripts/test-ops.test.mjs'), false, 'ci.yml must not duplicate test-ops.test.mjs alongside pnpm test');
  assert.ok(ciText.includes('ubuntu-latest'), 'ci.yml must include ubuntu-latest cross-OS job');
  assert.ok(ciText.includes('macos-latest'), 'ci.yml must include macos-latest cross-OS job');
  assert.ok(ciText.includes('pnpm version:check'), 'ci.yml must enforce pnpm version:check');
  assert.ok(ciText.includes('install-from-release.ps1'), 'ci.yml must publish install-from-release.ps1 as GitHub Release asset');
  assert.ok(ciText.includes('install.sh'), 'ci.yml must publish install.sh as GitHub Release asset');
  assert.ok(ciText.includes('npx --yes wrangler deploy --dry-run --config $tmpWrangler'), 'ci.yml must dry-run Cloudflare Worker deploy via temporary .jsonc config');
  assert.ok(ciText.includes('wrangler.ci-dryrun.jsonc'), 'ci.yml must stage temporary .jsonc file for Wrangler 4.x compatibility');
  assert.ok(ciText.includes('wrangler.jsonc.example'), 'ci.yml must copy wrangler.jsonc.example into temporary .jsonc config');
  assert.ok(ciText.includes('Remove-Item -LiteralPath $tmpWrangler'), 'ci.yml must clean up temporary wrangler dry-run config in finally');
  assert.ok(ciText.includes('contents: write'), 'release-provenance must grant contents: write');
  assert.ok(ciText.includes('actions/upload-artifact@v4'), 'release-provenance must upload workflow artifact');
  assert.ok(ciText.includes('actions/attest-build-provenance@v2'), 'release-provenance must keep SLSA attestation');
  assert.ok(ciText.includes('gh release'), 'release-provenance must attach zip, installers and SHA256SUMS.txt to GitHub Release');
  assert.ok(ciText.includes('preview-*.png'), 'ci.yml must verify preview-*.png exclusion');
  assert.ok(ciText.includes('rules\\AGENTS.md'), 'ci.yml must verify rules/AGENTS.md inclusion');
  assert.ok(ciText.includes('uninstall.ps1'), 'ci.yml must verify uninstall.ps1 inclusion');
  assert.equal(existsSync(INSTALL_SH), true, 'scripts/install.sh must exist');
  const installShText = readFileSync(INSTALL_SH, 'utf8');
  assert.ok(installShText.includes('VERSION_LABEL="0.9.1"'));
  assert.ok(installShText.includes('antigravity-acp/plugin_data/agy-family-control'));
  assert.ok(installShText.includes('antigravity-remote/plugin_data/agy-family-control'));
  const uninstallPsText = readFileSync(join(REPO_ROOT, 'uninstall.ps1'), 'utf8');
  assert.ok(uninstallPsText.includes('antigravity-acp\\plugin_data\\agy-family-control'));
  assert.ok(uninstallPsText.includes('antigravity-remote\\plugin_data\\agy-family-control'));
  assert.ok(installShText.includes('Sync & Safety'));
});

test('install.sh accepts LF and CRLF digests and rejects corrupt or unrelated entries', t => {
  const bash = IS_WIN ? join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe') : 'bash';
  if (IS_WIN && !existsSync(bash)) return t.skip('Git Bash unavailable');
  const dir = makeTempDir('agy-fc-sh-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // Use an unsupported archive so successful verification stops before installing anything.
  const name = 'fixture.bin';
  writeFileSync(join(dir, name), 'fixture');
  const hash = createHash('sha256').update('fixture').digest('hex');
  function check(line, expected) {
    writeFileSync(join(dir, 'SHA256SUMS.txt'), line);
    const result = spawnSync(bash, ['--noprofile', '--norc', INSTALL_SH, '--archive', name,
      '--checksums', 'SHA256SUMS.txt', '--target', 'plugin', '--data-dir', 'state'],
      { cwd: dir, encoding: 'utf8', timeout: 15000 });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout + result.stderr, expected);
  }
  check(hash + '  ' + name + '\n', /SHA-256 verified OK/);
  check(hash.toUpperCase() + ' *release/' + name + '\r\n', /SHA-256 verified OK/);
  check('0'.repeat(64) + '  ' + name + '\r\n', /SHA-256 mismatch/);
  check([hash.slice(1), hash + '0', 'z' + hash.slice(1)].map(h => h + '  ' + name + '\r\n').join('') +
    hash + '  other-' + name + '\r\n', /Could not find SHA-256 entry/);
});

test('P0-6 CDP bridge security, email masking, closure token schema, safe Node resolver & HUD client invariants', async () => {
  const {
    isAllowedAntigravityCdpTarget,
    maskEmailPrefix3,
    resolveSafeNodeExecutable,
    sanitizeAccountProfilesForCdp,
    validateClientBridgeEnvelope,
  } = await import('../sidecars/monitor/composer-hud-bridge.mjs');

  // 1. Strict CDP target allowlist (rejects localhost, 127.0.0.1, external title wildcards, webviews, remote WS)
  assert.equal(
    isAllowedAntigravityCdpTarget(
      {
        type: 'page',
        url: 'vscode-file://vscode-app/c:/Program%20Files/Antigravity/resources/app/out/vs/code/electron-sandbox/workbench/workbench.html',
        title: 'Workspace',
        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/abc',
      },
      9222
    ),
    true
  );
  assert.equal(
    isAllowedAntigravityCdpTarget(
      {
        type: 'page',
        url: 'http://localhost:3000/',
        title: 'Antigravity Dev App',
        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/abc',
      },
      9222
    ),
    false,
    'http://localhost:* must be rejected even if title contains Antigravity'
  );
  assert.equal(
    isAllowedAntigravityCdpTarget(
      {
        type: 'page',
        url: 'https://127.0.0.1:8443/app',
        title: 'Antigravity',
        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/abc',
      },
      9222
    ),
    false,
    'https://127.0.0.1:* must be rejected'
  );
  assert.equal(
    isAllowedAntigravityCdpTarget(
      {
        type: 'page',
        url: 'https://evil.example/phish',
        title: 'Antigravity Portal',
        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/abc',
      },
      9222
    ),
    false,
    'Title wildcard must be rejected'
  );
  assert.equal(
    isAllowedAntigravityCdpTarget(
      {
        type: 'page',
        url: 'vscode-webview://1234/index.html',
        title: 'Antigravity Webview',
        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/abc',
      },
      9222
    ),
    false
  );
  assert.equal(
    isAllowedAntigravityCdpTarget(
      {
        type: 'page',
        url: 'vscode-file://vscode-app/out/vs/code/electron-sandbox/workbench/workbench.html',
        title: 'Antigravity',
        webSocketDebuggerUrl: 'ws://evil.example:9222/devtools/page/abc',
      },
      9222
    ),
    false,
    'Non-loopback WS debugger URL must be rejected'
  );

  // 2. Prefix-3 email masking before CDP push
  assert.equal(maskEmailPrefix3('alice.smith@example.com'), 'ali***@example.com');
  assert.equal(maskEmailPrefix3('bob@example.com'), 'bo***@example.com');
  assert.equal(maskEmailPrefix3('ab@example.com'), 'a***@example.com');
  assert.equal(maskEmailPrefix3('ali***@example.com'), 'ali***@example.com');
  const sanitizedProfiles = sanitizeAccountProfilesForCdp({
    activeProfileKey: 'abcd1234',
    profiles: [
      { profileKey: 'abcd1234', email: 'alice.smith@example.com', rawEmail: 'alice.smith@example.com', displayName: 'Alice' },
    ],
  });
  assert.equal(sanitizedProfiles.profiles[0].email, 'ali***@example.com');
  assert.equal('rawEmail' in sanitizedProfiles.profiles[0], false);

  // 3. Per-session closure token & closed schema validation
  const tok = '0123456789abcdef0123456789abcdef';
  assert.equal(validateClientBridgeEnvelope(JSON.stringify({ action: 'refresh' }), tok), null, 'Unauthenticated payload must be rejected');
  assert.equal(validateClientBridgeEnvelope(JSON.stringify({ __agyFcToken: 'wrongtoken0000000000000000000000', payload: { action: 'refresh' } }), tok), null);
  assert.deepEqual(
    validateClientBridgeEnvelope(JSON.stringify({ __agyFcToken: tok, payload: { action: 'vote_grant', grantId: 'grant-1234', vote: 'approve' } }), tok),
    { action: 'vote_grant', grantId: 'grant-1234', vote: 'approve' }
  );
  assert.equal(
    validateClientBridgeEnvelope(JSON.stringify({ __agyFcToken: tok, payload: { action: 'vote_grant', grantId: 'grant-1234', vote: 'evil' } }), tok),
    null,
    'Invalid vote enum must be rejected (never default to approve)'
  );
  assert.equal(
    validateClientBridgeEnvelope(JSON.stringify({ __agyFcToken: tok, payload: { action: 'refresh', extraKey: 1 } }), tok),
    null,
    'Unknown extra keys must be rejected'
  );

  // 4. Safe Node executable resolver prefers standalone node over Electron host binary on both Win32 & POSIX
  const resolvedNode = resolveSafeNodeExecutable({
    execPathOverride: 'C:\\Program Files\\Antigravity\\Antigravity.exe',
    envOverride: { ProgramFiles: 'C:\\Program Files', PATH: 'C:\\Program Files\\nodejs' },
    platformOverride: 'win32',
    existsSyncImpl: (p) => p.toLowerCase().endsWith('\\nodejs\\node.exe'),
  });
  assert.equal(resolvedNode.toLowerCase().endsWith('\\nodejs\\node.exe'), true);

  const resolvedPosixNode = resolveSafeNodeExecutable({
    execPathOverride: '/Applications/Antigravity.app/Contents/MacOS/Antigravity',
    envOverride: { PATH: '/opt/custom/bin:/usr/bin' },
    platformOverride: 'darwin',
    existsSyncImpl: (p) => p === '/opt/custom/bin/node',
  });
  assert.equal(resolvedPosixNode, '/opt/custom/bin/node');

  // 5. Composer HUD client invariants: ZERO innerHTML/eval, ZERO window.__agyFcSend, WCAG AA light tokens, reduced motion, Local-Only banner, 100% zh-CN/en parity
  const hudSrc = readFileSync(join(REPO_ROOT, 'sidecars', 'monitor', 'composer-hud-client.js'), 'utf8');
  assert.equal(hudSrc.includes("HUD_VERSION = '0.9.1'"), true);
  assert.equal(/\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/.test(hudSrc), false, 'HUD must have zero innerHTML/DOM XSS sinks');
  assert.equal(/\beval\s*\(/.test(hudSrc), false, 'HUD must have zero eval() calls');
  assert.equal(hudSrc.includes('window.__agyFcSend'), false, 'HUD must not reference global window.__agyFcSend');
  assert.equal(hudSrc.includes('--agyfc-tier-l3-ink:#854D0E'), true, 'Light theme L3 ink must meet WCAG AA >= 4.5:1');
  assert.equal(hudSrc.includes('prefers-reduced-motion: reduce'), true, 'HUD must support prefers-reduced-motion');
  assert.equal(hudSrc.includes('localOnlyEnrollTitle'), true, 'HUD must include clickable Local-Only enrollment hint');

  // Verify 100% zh-CN / en COPY key parity in composer-hud-client.js
  const zhStart = hudSrc.indexOf("    'zh-CN': {");
  const enStart = hudSrc.indexOf('    en: {', zhStart);
  const copyEnd = hudSrc.indexOf('  var state = {', enStart);
  assert.ok(zhStart > 0 && enStart > zhStart && copyEnd > enStart);
  const extractKeys = (block) =>
    new Set(
      [...block.matchAll(/^\s{6}([A-Za-z0-9_]+)\s*:/gm)].map((m) => m[1])
    );
  const zhKeys = extractKeys(hudSrc.slice(zhStart, enStart));
  const enKeys = extractKeys(hudSrc.slice(enStart, copyEnd));
  assert.deepEqual([...zhKeys].sort(), [...enKeys].sort(), 'composer-hud-client.js zh-CN and en COPY keys must have 100% parity');
});

test('cross-OS notifications (win32-toast & win32-vote-popup): absolute SystemRoot powershell, macOS/Linux args, HiDPI Add_Shown & Light theme', async () => {
  const {
    buildLinuxNotifySendArgs,
    buildMacOsNotificationArgs,
    resolveWin32PowerShellExecutable,
    showWin32Toast,
  } = await import('../sidecars/monitor/win32-toast.mjs');
  const { buildWin32VotePopupScript, showWin32VotePopup } = await import('../sidecars/monitor/win32-vote-popup.mjs');

  const psResolved = resolveWin32PowerShellExecutable(
    { SystemRoot: 'C:\\Windows' },
    (p) => p.toLowerCase().endsWith('\\system32\\windowspowershell\\v1.0\\powershell.exe')
  );
  assert.equal(psResolved.toLowerCase(), 'c:\\windows\\system32\\windowspowershell\\v1.0\\powershell.exe');

  const macArgs = buildMacOsNotificationArgs({ title: 'Quota "Warning"', body: '5h left 10%', silent: false });
  assert.equal(macArgs[0], '-e');
  assert.ok(macArgs[1].includes('display notification'));
  assert.ok(macArgs[1].includes('\\"Warning\\"'));

  const linuxArgs = buildLinuxNotifySendArgs({ title: 'Quota Warning', body: '5h left 10%', silent: true });
  assert.ok(linuxArgs.includes('--urgency'));
  assert.ok(linuxArgs.includes('low'));
  assert.ok(linuxArgs.includes('--'));

  // DND suppresses notifications on all platforms
  const dndRes = await showWin32Toast({
    platformOverride: 'darwin',
    title: 'Test',
    dndUntilMs: Date.now() + 60_000,
  });
  assert.equal(dndRes.shown, false);
  assert.equal(dndRes.reason, 'dnd_suppressed');

  // Win32 vote popup uses post-DPI Add_Shown positioning & AppsUseLightTheme
  const popupScript = buildWin32VotePopupScript({ locale: 'en', grantId: 'g-1', extraPct: 20 });
  assert.ok(popupScript.includes('$f.Add_Shown('), 'Vote popup must position inside Add_Shown post-DPI');
  assert.ok(popupScript.includes('$wa.Right - $f.Width - 16'), 'Vote popup must compute X from post-DPI $f.Width');
  assert.ok(popupScript.includes('$wa.Bottom - $f.Height - 16'), 'Vote popup must compute Y from post-DPI $f.Height');
  assert.ok(popupScript.includes('AppsUseLightTheme'), 'Vote popup must respect Windows Light/Dark theme');

  // Non-Win32 vote popup degrades cleanly without spawning WinForms
  const nonWinChoice = await showWin32VotePopup({ platformOverride: 'linux', skipNonWin32Toast: true });
  assert.equal(nonWinChoice, 'dismiss_session');
});

test('composer diagnostics distinguish an unavailable host from a host with only an MCP panel', { skip: !IS_WIN }, async t => {
  const { startComposerHudBridge } = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const dir = makeTempDir('agy-fc-hud-state-');
  const host = join(dir, 'Antigravity');
  mkdirSync(host);
  writeFileSync(join(host, 'DevToolsActivePort'), '9222');
  const originalFetch = globalThis.fetch;
  let available = false;
  globalThis.fetch = async () => {
    if (!available) throw new Error('offline');
    return Response.json([{ type: 'page', title: 'Antigravity',
      url: 'https://127.0.0.1:4443/view/mcp-app%2Fpanel',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/fixture' }]);
  };
  const bridge = startComposerHudBridge({ pluginDataDir: dir, pluginRootDir: dir, userDataDir: host, disableBackgroundSync: true,
    env: { APPDATA: dir }, getHudPayload: () => ({ summary: { personalBypass: true } }) });
  t.after(() => { bridge.stop(); globalThis.fetch = originalFetch; rmSync(dir, { recursive: true, force: true }); });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bridge.getStatus().hudReason, 'host_unreachable');
  available = true;
  bridge.pushNow();
  for (let i = 0; i < 50 && bridge.getStatus().hudReason !== 'no_eligible_workbench'; i++) {
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  assert.equal(bridge.getStatus().hudReason, 'no_eligible_workbench');
  assert.equal(bridge.getStatus().hudAttached, false);
  assert.equal(bridge.getStatus().activeTargets, 0);
});

test('HUD keeps looking for a late workbench on the same port with bounded backoff, then stops', { skip: !IS_WIN }, async t => {
  const { startComposerHudBridge } = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const dir = makeTempDir('agy-hud-late-');
  const host = join(dir, 'Antigravity');
  mkdirSync(host);
  writeFileSync(join(host, 'DevToolsActivePort'), '9222');
  t.mock.timers.enable({apis: ['setTimeout']});
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return {ok: true, json: async () => []};
  });
  const bridge = startComposerHudBridge({pluginDataDir: dir, pluginRootDir: dir, userDataDir: host, disableBackgroundSync: true,
    env: {APPDATA: dir}, getHudPayload: () => ({summary: {personalBypass: true}})});
  t.after(() => {bridge.stop(); rmSync(dir, {recursive: true, force: true});});
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  assert.equal(calls, 1);
  for (const delay of [500, 1000, 2000, 3000, 3000, 3000, 3000, 3000]) {
    const before = calls;
    t.mock.timers.tick(delay - 1);
    await flush();
    assert.equal(calls, before);
    t.mock.timers.tick(1);
    await flush();
    assert.equal(calls, before + 1);
  }
  assert.equal(bridge.getStatus().hudReason, 'no_eligible_workbench');
  bridge.stop();
  t.mock.timers.tick(120_000);
  await flush();
  assert.equal(calls, 9);
});

test('HUD retries when a lease refresh loses its last page, even without file or port events', {skip: !IS_WIN}, async t => {
  const {startComposerHudBridge} = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const dir = makeTempDir('agy-hud-lease-');
  mkdirSync(join(dir, 'Antigravity'));
  writeFileSync(join(dir, 'Antigravity', 'DevToolsActivePort'), '9222');
  const item = {type: 'page', id: 'ac01', url: 'antigravity://workbench/index.html',
    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/ac01'};
  let present = true, injections = 0;
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  t.mock.method(globalThis, 'fetch', async () => ({ok: true, json: async () => present ? [item] : []}));
  const WS = globalThis.WebSocket;
  globalThis.WebSocket = class extends EventTarget {
    constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('open'))); }
    send(json) {
      const {id, method, params} = JSON.parse(json);
      if (method === 'Runtime.evaluate' && !params.returnByValue) injections++;
      const data = JSON.stringify({id, result:{result:{value:'visible'}}});
      queueMicrotask(() => this.dispatchEvent(new MessageEvent('message',{data})));
    }
    close() { queueMicrotask(() => this.dispatchEvent(new Event('close'))); }
  };
  const bridge = startComposerHudBridge({pluginDataDir:dir, pluginRootDir:dir, userDataDir:join(dir,'Antigravity'), env:{APPDATA:dir}, disableBackgroundSync:true,
    getHudPayload:()=>({summary:{personalBypass:true}, settings:{composerLocalStatsEnabled:false}})});
  t.after(() => {bridge.stop(); globalThis.WebSocket = WS; rmSync(dir,{recursive:true,force:true});});
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  assert.equal(bridge.isAttached(), true);
  present = false;
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(bridge.isAttached(), false);
  present = true;
  t.mock.timers.tick(1000);
  await flush();
  assert.equal(bridge.getAttachedTargetCount(), 1);
  assert.equal(injections, 2);
});

test('HUD follows visible WAL writes without a Stop button or binding event and pauses when disabled', {skip: !IS_WIN}, async t => {
  const {startComposerHudBridge} = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const {DatabaseSync} = await import('node:sqlite');
  const {setTimeout: sleep} = await import('node:timers/promises');
  const dir = makeTempDir('agy-hud-live-');
  const id = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';
  const folder = join(dir, '.gemini', 'antigravity', 'conversations');
  mkdirSync(folder, {recursive:true});
  mkdirSync(join(dir, 'Antigravity'));
  writeFileSync(join(dir, 'Antigravity', 'DevToolsActivePort'), '9222');
  const db = new DatabaseSync(join(folder,id+'.db'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
    CREATE TABLE steps(step_type INTEGER); INSERT INTO steps VALUES(1),(2);
    CREATE TABLE gen_metadata(idx INTEGER, data BLOB)`);
  const unrelated = new DatabaseSync(join(folder,other+'.db'));
  unrelated.exec('CREATE TABLE steps(step_type INTEGER); INSERT INTO steps VALUES(1)');
  unrelated.close();
  const cache = join(dir,'local-session-telemetry.json');
  const read = () => existsSync(cache) ? JSON.parse(readFileSync(cache,'utf8')) : null;
  const item = {type:'page',id:'ac01',url:'antigravity://workbench/index.html',
    webSocketDebuggerUrl:'ws://127.0.0.1:9222/devtools/page/ac01'};
  const WS = globalThis.WebSocket;
  let enabled = true, watching = false, pushedSteps = 0;
  t.mock.timers.enable({apis:['setTimeout','Date'], now:Date.now()});
  t.mock.method(globalThis,'fetch', async () => ({ok:true,json:async () => [item]}));
  globalThis.WebSocket = class extends EventTarget {
    constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('open'))); }
    send(json) {
      const {id:seq,method,params} = JSON.parse(json);
      if (method === 'Runtime.evaluate' && params.returnByValue) {
        pushedSteps = Number(params.expression.match(/"stepsCount":(\d+)/)?.[1] ?? 0);
      }
      const value = {visibility:'visible',ids:enabled ? [id] : [],running:false,watching};
      const data = JSON.stringify({id:seq,result:{result:{value}}});
      queueMicrotask(() => this.dispatchEvent(new MessageEvent('message',{data})));
    }
    close() { queueMicrotask(() => this.dispatchEvent(new Event('close'))); }
  };
  const bridge = startComposerHudBridge({pluginDataDir:dir,pluginRootDir:REPO_ROOT,userDataDir:join(dir,'Antigravity'),disableBackgroundSync:true,
    env:{...process.env,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,AGY_FC_STATE_DIR:dir,AGY_FC_DATA_DIR_OVERRIDE:dir},
    getHudPayload:()=>({summary:{personalBypass:true},settings:{composerLocalStatsEnabled:enabled},localTelemetry:read()})});
  t.after(() => {bridge.stop();globalThis.WebSocket = WS;db.close();rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
  async function waitForStep(n) {
    for (let i=0;i<120 && pushedSteps!==n;i++) await sleep(50);
    assert.equal(pushedSteps,n);
    assert.deepEqual(Object.keys(read().byConversation),[id]);
  }
  const tick = async ms => {t.mock.timers.tick(ms);await new Promise(resolve => setImmediate(resolve));};
  await tick(0);
  await waitForStep(2);
  db.exec('INSERT INTO steps VALUES (2),(3)');
  await tick(2000);await tick(2000);
  await waitForStep(4);
  db.exec("INSERT INTO steps VALUES (3); INSERT INTO gen_metadata VALUES(1,X'00')");
  await tick(2000);await tick(2000);
  await waitForStep(5);
  assert.equal(read().generationCount,1);
  const previous = read().updatedAtMs;
  await tick(12000);await sleep(350);
  assert.equal(read().updatedAtMs,previous,'idle page did not launch another read');
  watching = true;
  await tick(10000); // 30s lease acknowledges the open card
  await tick(2000);
  for (let i=0;i<120 && read().updatedAtMs===previous;i++) await sleep(50);
  assert.notEqual(read().updatedAtMs,previous);
  await sleep(150);
  const opened = read().updatedAtMs;
  await tick(12000);
  for (let i=0;i<120 && read().updatedAtMs===opened;i++) await sleep(50);
  assert.notEqual(read().updatedAtMs,opened,'open card verifies activity even with unchanged metadata');
  enabled = false;
  await sleep(150);
  db.exec('INSERT INTO steps VALUES (4)');
  await tick(6000);await tick(6000);await sleep(450);
  assert.equal(read().stepsCount,5);
});

test('monitor follows the Core fingerprint through login, no-op rewrites and logout without repeated probes', async t => {
  const { startLightweightIdentityWatcher } = await import('../sidecars/monitor/main.mjs');
  const dir = makeTempDir('agy-sidecar-switch-');
  const storage = join(dir, 'Antigravity', 'app_storage.json');
  const active = join(dir, 'active-identity.json');
  mkdirSync(dirname(storage));
  mkdirSync(join(dir, 'dist', 'hooks'), { recursive: true });
  const login = value => writeFileSync(storage, JSON.stringify({ 'agy.onboarding.lastLoginUsername': value }));
  login('USER@example.test');
  writeFileSync(active, JSON.stringify({ localFingerprint: null }));
  writeFileSync(join(dir, 'quota-state.json'), JSON.stringify({ pendingSwitch: false }));
  writeFileSync(join(dir, 'dist', 'hooks', 'sync-detached.mjs'), `
    import {readFileSync,writeFileSync} from 'node:fs';
    import {join} from 'node:path';
    import {createHash} from 'node:crypto';
    const dir = process.env.PLUGIN_DATA;
    const user = JSON.parse(readFileSync(join(dir,'Antigravity','app_storage.json')))["agy.onboarding.lastLoginUsername"];
    const localFingerprint = user ? createHash('sha256').update('agy-fc-local-fp-v1:' + user.toLowerCase()).digest('hex') : null;
    writeFileSync(join(dir, 'active-identity.json'), JSON.stringify({localFingerprint}));
  `);
  let completed = 0;
  const watcher = startLightweightIdentityWatcher({ pluginDataDir: dir, pluginRootDir: dir,
    env: { APPDATA: dir, ANTIGRAVITY_USER_DATA_DIR: join(dir, 'Antigravity') }, onIdentityChanged: () => { completed++; } });
  t.after(() => { watcher.stop(); rmSync(dir, {recursive: true, force: true}); });
  const waitFor = async n => {
    for (let i = 0; i < 100 && completed < n; i++) await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(completed, n);
  };
  await waitFor(1);
  assert.ok(JSON.parse(readFileSync(active)).localFingerprint);
  login('user@example.test');
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.equal(completed, 1);
  login('');
  await waitFor(2);
  assert.equal(JSON.parse(readFileSync(active)).localFingerprint, null);
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.equal(completed, 2);
});

test('sidecars/monitor/main.mjs defaults to zh-CN, supports instant zh-CN <-> en switching, and degrades gracefully without sidecar_sdk', async (t) => {
  const {
    formatTabTitle,
    readQuotaStateSummary,
    renderMonitorHtml,
    resolvePluginDataDir,
    startMonitorSidecar,
  } = await import('../sidecars/monitor/main.mjs');
  const dataDir = makeTempDir('agy-fc-sidecar-');
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));

  // 0. Canonical state dir & surface-scoped PLUGIN_DATA redirect (`P1-L3` anti-split-brain parity with hooks/mcp-app)
  const fakeHome = join(dataDir, 'fake-home');
  const fakeLocalAppData = join(fakeHome, 'AppData', 'Local');
  const fakeCanonical = join(fakeLocalAppData, 'agy-family-control', 'state');
  const fakeLegacy = join(fakeHome, '.gemini', 'antigravity', 'plugin_data', 'agy-family-control');
  const fakeCliSurface = join(fakeHome, '.gemini', 'antigravity-cli', 'plugin_data', 'agy-family-control');
  const fakeIdeSurface = join(fakeHome, '.gemini', 'antigravity-ide', 'plugin_data', 'agy-family-control');
  const fakeAcpSurface = join(fakeHome, '.gemini', 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const fakeRemoteSurface = join(fakeHome, '.gemini', 'antigravity-remote', 'plugin_data', 'agy-family-control');
  const fakeT3CodeSurface = join(fakeHome, '.t3', 'userdata', 'providers', 'antigravity', '0123456789abcdef'.repeat(4), 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const fakeT3CodeDevSurface = join(fakeHome, '.t3', 'dev', 'providers', 'antigravity', '0123456789abcdef'.repeat(4), 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const fakeCustomGeminiAcp = join(dataDir, 'custom-gemini-home', 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const fakeOrcaSessionSurface = join(fakeHome, '.config', 'orca', 'agy-sessions', 'abcdef0123456789'.repeat(2), 'plugin_data', 'agy-family-control');
  const fakeOrcaWinCrossDrive = join(fakeHome, '.gemini', 'sessions', 'abcdef0123456789'.repeat(2), 'plugin_data', 'agy-family-control');
  const fakeOrcaChatAcp = join(fakeHome, '.config', 'orca', 'antigravity-chat', 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const fakeBadOrcaSession = join(fakeHome, '.config', 'orca', 'agy-sessions', 'not-a-32-hex', 'plugin_data', 'agy-family-control');
  const fakeCustomSandbox = join(dataDir, 'custom-sandbox');
  const fakeTmpPluginData = join(dataDir, 'tmp', 'plugin_data');
  const fakeOverrideDir = join(dataDir, 'explicit-override');
  const baseEnv = { USERPROFILE: fakeHome, HOME: fakeHome, LOCALAPPDATA: fakeLocalAppData };

  // Surface-scoped PLUGIN_DATA / AGY_FC_PLUGIN_DATA must redirect to canonical state dir when neither dir is populated
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeLegacy }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeCliSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeIdeSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, AGY_FC_PLUGIN_DATA: fakeAcpSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeRemoteSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeT3CodeSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeT3CodeDevSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeCustomGeminiAcp }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeOrcaSessionSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeOrcaWinCrossDrive }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeOrcaChatAcp }, platform: 'win32' }), fakeCanonical);
  assert.equal(
    resolvePluginDataDir({
      env: { ...baseEnv, PLUGIN_DATA: 'C:\\TestHome\\.gemini\\sessions\\ABCDEF0123456789ABCDEF0123456789\\plugin_data\\agy-family-control\\' },
      platform: 'win32',
    }),
    fakeCanonical,
  );
  // Pre-v0.9.0 populated Remote-SSH dir falls back cleanly when canonical & default legacy are empty
  mkdirSync(fakeRemoteSurface, { recursive: true });
  writeFileSync(join(fakeRemoteSurface, 'config.json'), '{}', 'utf8');
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeRemoteSurface }, platform: 'win32' }), resolve(fakeRemoteSurface));

  // Empty canonical dir + populated legacy dir -> must fall back to legacy dir until canonical gets config/quota-state
  mkdirSync(fakeCanonical, { recursive: true });
  mkdirSync(fakeLegacy, { recursive: true });
  writeFileSync(join(fakeLegacy, 'config.json'), '{}', 'utf8');
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeCliSurface }, platform: 'win32' }), fakeLegacy);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeT3CodeSurface }, platform: 'win32' }), fakeLegacy);
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeRemoteSurface }, platform: 'win32' }), fakeLegacy);

  // Populated canonical dir -> prefers canonical over legacy
  writeFileSync(join(fakeCanonical, 'quota-state.json'), '{}', 'utf8');
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeLegacy }, platform: 'win32' }), fakeCanonical);

  // Explicit AGY_FC_DATA_DIR_OVERRIDE, AGY_FC_STATE_DIR, and non-surface custom PLUGIN_DATA are honored
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, AGY_FC_DATA_DIR_OVERRIDE: fakeOverrideDir, PLUGIN_DATA: fakeCustomSandbox }, platform: 'win32' }), resolve(fakeOverrideDir));
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, AGY_FC_STATE_DIR: fakeOverrideDir, PLUGIN_DATA: fakeT3CodeSurface }, platform: 'win32' }), resolve(fakeOverrideDir));
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeCustomSandbox }, platform: 'win32' }), resolve(fakeCustomSandbox));
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeTmpPluginData }, platform: 'win32' }), resolve(fakeTmpPluginData));
  assert.equal(resolvePluginDataDir({ env: { ...baseEnv, PLUGIN_DATA: fakeBadOrcaSession }, platform: 'win32' }), resolve(fakeBadOrcaSession));

  // Composer HUD visibleDatabaseStamp & probeConversationActivityStamp include antigravity-acp & GEMINI_HOME
  const { visibleDatabaseStamp, probeConversationActivityStamp } = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const hudGemini = join(dataDir, 'hud-acp-gemini');
  const hudAcpConvDir = join(hudGemini, 'antigravity-acp', 'conversations');
  mkdirSync(hudAcpConvDir, { recursive: true });
  const hudConvId = '11111111-2222-4333-8444-555555555577';
  const beforeStamp = visibleDatabaseStamp([hudConvId], { USERPROFILE: fakeHome, HOME: fakeHome, GEMINI_HOME: hudGemini });
  const beforeAct = probeConversationActivityStamp({ env: { USERPROFILE: fakeHome, HOME: fakeHome, GEMINI_HOME: hudGemini } });
  writeFileSync(join(hudAcpConvDir, `${hudConvId}.db`), 'sqlite-bytes', 'utf8');
  const afterStamp = visibleDatabaseStamp([hudConvId], { USERPROFILE: fakeHome, HOME: fakeHome, GEMINI_HOME: hudGemini });
  const afterAct = probeConversationActivityStamp({ env: { USERPROFILE: fakeHome, HOME: fakeHome, GEMINI_HOME: hudGemini } });
  assert.notEqual(beforeStamp, afterStamp, 'visibleDatabaseStamp must detect antigravity-acp DB mutations under GEMINI_HOME');
  assert.notEqual(beforeAct, afterAct, 'probeConversationActivityStamp must detect antigravity-acp activity under GEMINI_HOME');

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
  const liveSummary = readQuotaStateSummary({ statePath, nowMs: 1765272000000 });
  assert.equal(readQuotaStateSummary({ statePath, nowMs:1765288200001 }).primaryPercent,null);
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

  // Query-string ?token= MUST be rejected (X-Sidecar-Token header only!)
  const queryTokenRes = await fetch(`http://127.0.0.1:${httpHandle.port}/api/quota-status?token=unit-test-sidecar-token`);
  assert.equal(queryTokenRes.status, 401, 'Query-string ?token= must be rejected');

  // Cross-origin POST MUST be rejected with 403 origin_forbidden even with valid token
  const crossOriginRes = await fetch(`http://127.0.0.1:${httpHandle.port}/api/settings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sidecar-Token': 'unit-test-sidecar-token',
      Origin: 'https://evil.example',
      'Sec-Fetch-Site': 'cross-site',
    },
    body: JSON.stringify({ composerHudEnabled: false }),
  });
  assert.equal(crossOriginRes.status, 403, 'Cross-origin POST must be rejected with 403');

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
  if (!IS_WIN) {
    t.skip('Windows PowerShell installer tests run on Windows runners');
    return;
  }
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

  // Plant stale root & subdir files (including legacy README.en.md) and verify -Force prunes them while preserving DataDir
  const stalePreview = join(targetDir, 'assets', 'preview-legacy.png');
  const staleDistFile = join(targetDir, 'dist', 'hooks', 'obsolete.mjs');
  const staleReadmeEn = join(targetDir, 'README.en.md');
  writeFileSync(stalePreview, 'old', 'utf8');
  writeFileSync(staleDistFile, 'old', 'utf8');
  writeFileSync(staleReadmeEn, 'legacy readme', 'utf8');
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

  const syntheticJoinUri =
    'agy-join://v1/' +
    Buffer.from(
      JSON.stringify({
        v: 1,
        endpointUrl: 'https://agy-api.example.com',
        dashboardUrl: 'https://agy.example.com',
        familyId: '11111111-2222-4333-8444-555555555555',
        enrollmentCode: 'FAM-TEST-JOIN-01',
      }),
      'utf8'
    ).toString('base64url');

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
      '-JoinPackage',
      syntheticJoinUri,
      '-Force',
      '-SkipHotReload',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(forceRes.status, 0, `install.ps1 -Force failed: ${forceRes.stderr || forceRes.stdout}`);
  assert.equal(existsSync(stateSentinel), true, '-Force upgrade must preserve ${PLUGIN_DATA}');
  assert.equal(existsSync(stalePreview), false, '-Force upgrade must prune stale assets/preview-*.png');
  assert.equal(existsSync(staleDistFile), false, '-Force upgrade must prune stale files inside subdirs');
  assert.equal(existsSync(staleReadmeEn), false, '-Force upgrade must prune stale root files like README.en.md');
  assert.equal(existsSync(join(dataDir, 'pending-join.json')), true, '-JoinPackage must stage pending-join.json');
  assert.ok(forceRes.stdout.includes('Sync & Safety'), 'install.ps1 [Next] must reference Sync & Safety / 绑定与安全');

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
  if (!IS_WIN) {
    t.skip('agy.exe validation check runs on Windows');
    return;
  }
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


test('2.41 workbench requires a verified desktop origin and matching debugger target', async () => {
  const {isAllowedAntigravityCdpTarget, desktopWorkbenchOrigin} = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const item = {type:'page', id:'ABC123', url:'http://127.0.0.1:10946/',webSocketDebuggerUrl:'ws://127.0.0.1:9222/devtools/page/ABC123'};
  const origin = desktopWorkbenchOrigin(item);
  const projected = {...item, url:item.url+'?project=fixture-no-project'};
  assert.equal(desktopWorkbenchOrigin(projected), origin);
  assert.equal(isAllowedAntigravityCdpTarget(projected,9222), false);
  assert.equal(isAllowedAntigravityCdpTarget(projected,9222,origin), true);
  const chat = 'c/11111111-1111-4111-8111-111111111111';
  const taskTab = 'detail__'+chat.slice(2)+'%2Ftask-123';
  const preview = 'file__file%3A%2F%2F%2FC%253A%2Fsample%2F' + '%25E6%2596%2587'.repeat(18) + '%2520example.md';
  for (const suffix of ['', '?project=demo', '?tab=tab-1', '?project=demo&tab=tab-1', '?project=demo&tab='+preview, '?project=demo&tab='+taskTab]) {
    const conversation = {...item,url:item.url+chat+suffix};
    assert.equal(desktopWorkbenchOrigin(conversation),origin);
    assert.equal(isAllowedAntigravityCdpTarget(conversation,9222),false);
    assert.equal(isAllowedAntigravityCdpTarget(conversation,9222,origin),true);
  }
  for (const path of ['c/not-a-uuid', chat+'/view',chat+'#page',chat+'?tab=x&tab=y',
      chat+'?project=demo&tab='+taskTab.replace('1111','2222'),chat+'?tab='+taskTab+'%2Fmore',
      chat+'?project=demo&tab='+preview+'&redirect=x',chat+'?tab='+preview.replace('file__file','file__https'),
      chat+'?tab='+preview+'%2F..%2Fnext',chat+'?tab='+preview+'%250A',chat+'?tab='+preview+'a'.repeat(2048),
      chat+'?project=demo&redirect=x',chat+'?project=demo&tab=x%2Fy','?tab=abc','x/../'+chat]) {
    assert.equal(desktopWorkbenchOrigin({...item,url:item.url+path}),null);
  }
  for (const path of ['?project=', '?project=x&project=y', '?project=x&redirect=y',
      '?project=x#page', '?project=%2F', '?project='+'a'.repeat(129), 'view/mcp-app%2Ffixture',
      '?project=x/other','?redirect=x','?project=abc?x=1']) {
    assert.equal(desktopWorkbenchOrigin({...item,url:item.url+path}),null);
    assert.equal(isAllowedAntigravityCdpTarget({...item,url:item.url+path},9222,origin),false);
  }
  assert.equal(isAllowedAntigravityCdpTarget(item,9222), false);
  assert.equal(isAllowedAntigravityCdpTarget(item,9222,origin), true);
  for (const change of [{url:item.url+'webview'},{url:item.url+'?redirect=x'},{id:'DEF'},{url:'http://127.0.0.1:9001/'},{type:'iframe'}]) {
    assert.equal(isAllowedAntigravityCdpTarget({...item,...change},9222,origin), false);
  }
});


test('personal alerts at 80 and 95 percent only once per window and ceiling', async () => {
  const {nextPersonalWarning, personalMeter} = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const b = {allocatedPpm:250000, windowResetAtMs:2000, poolOfficialRemainingPpm:200000, myUsedPpm:199999};
  assert.equal(nextPersonalWarning(b,null,1000),null);
  const over = {...b,myUsedPpm:258489};
  const live = {resetAtMs:2000, remainingPpm:923876};
  const meter = personalMeter(over,1000,live);
  assert.equal(meter.percent,30.4);
  assert.equal(nextPersonalWarning(over,null,1000,live),null);
  assert.equal(nextPersonalWarning(over,null,1000,{personalMeter:meter}),null);
  const first=nextPersonalWarning({...b,myUsedPpm:200000},null,1000);
  assert.equal(first.tier,80);
  assert.equal(nextPersonalWarning({...b,myUsedPpm:230000},first,1000),null);
  const next=nextPersonalWarning({...b,myUsedPpm:237500},first,1000);
  assert.equal(next.tier,95);
  assert.equal(nextPersonalWarning({...b,myUsedPpm:238000},next,1000),null);
  assert.equal(nextPersonalWarning({...b,myUsedPpm:238000,approvedExtraPpm:250000},next,1000),null);
  assert.equal(nextPersonalWarning({...b,myUsedPpm:238000,windowResetAtMs:5000},next,3000).tier,95);
});


test('upgrading sidecar automatically resumes when the previous live owner releases the HUD', async t => {
  const {startComposerHudBridge} = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const dir = makeTempDir('agy-hud-handoff-');
  const file = join(dir,'composer-hud.lock');
  writeFileSync(file,JSON.stringify({pid:process.ppid}));
  const bridge = startComposerHudBridge({pluginDataDir:dir,pluginRootDir:dir,userDataDir:join(dir,'Antigravity'),env:{APPDATA:dir},disableBackgroundSync:true,
    getHudPayload:()=>({summary:{personalBypass:true}})});
  t.after(()=>{bridge.stop();rmSync(dir,{recursive:true,force:true});});
  assert.equal(bridge.getStatus().hudReason,'waiting_for_previous_sidecar');
  writeFileSync(file,JSON.stringify({pid:0}));
  for(let i=0;i<50 && bridge.getStatus().hudReason==='waiting_for_previous_sidecar';i++) await new Promise(r=>setTimeout(r,30));
  assert.equal(JSON.parse(readFileSync(file,'utf8')).pid,process.pid);
  assert.equal(bridge.getStatus().hudReason,'host_not_exposed');
});


test('sidebar shows the pool separately from personal exhaustion and a reset invalidates the old share', async t => {
  const {readQuotaStateSummary} = await import('../sidecars/monitor/main.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'agy-personal-hud-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const statePath = join(dir,'quota-state.json');
  const nowMs = Date.now();
  const bucketId = 'gemini-5h';
  const resetAtMs = nowMs + 3_600_000;
  function read(myUsedPpm, approvedExtraPpm = 0, next = false) {
    writeFileSync(statePath, JSON.stringify({mode:'authorized_family', activeAccountBlindId:'member',
      buckets:[{bucketId, remainingPpm:next ? 1_000_000 : 600_000, resetAtMs:next ? null : resetAtMs}],
      myBucketBudgets:[{bucketId, allocatedPpm:250_000, approvedExtraPpm, myUsedPpm,
        poolOfficialRemainingPpm:600_000, windowResetAtMs:resetAtMs}]}));
    return readQuotaStateSummary({statePath,nowMs});
  }
  assert.equal(read(100_000).primaryPercent,60);
  assert.equal(read(200_000).primaryPercent,60);
  assert.equal(read(200_000).buckets[0].personalRemainingPercent,20);
  assert.equal(read(249_999).buckets[0].personalRemainingPercent,0.1);
  assert.equal(read(250_000).buckets[0].personalRemainingPercent,0);
  assert.equal(read(250_000).zeroCreditBurnLocked,false);
  assert.equal(read(250_000).buckets[0].poolRemainingPercent,60);
  assert.equal(read(250_000,250_000).buckets[0].personalRemainingPercent,50);
  assert.equal(read(250_000,250_000,true).primaryPercent,100);
});

test('a verified newer installation hands the HUD back to the host once, stale or mismatched signals do not', async t => {
  const {verifiedSidecarUpgrade, watchSidecarUpgrade} = await import('../sidecars/monitor/main.mjs');
  const dir = makeTempDir('agy-sidecar-release-');
  const manifest = JSON.parse(readFileSync(join(REPO_ROOT,'integrity-manifest.json'),'utf8'));
  const signal = {at:Date.now(),version:manifest.version,build:manifest.clientBuildHash};
  assert.equal(verifiedSidecarUpgrade(REPO_ROOT,signal),false);
  const prior = {...manifest,generatedAtMs:manifest.generatedAtMs-1,clientBuildHash:'a'.repeat(64)};
  assert.equal(verifiedSidecarUpgrade(REPO_ROOT,signal,manifest.version,prior),true);
  assert.equal(verifiedSidecarUpgrade(REPO_ROOT,signal,manifest.version,manifest),false);
  assert.equal(verifiedSidecarUpgrade(REPO_ROOT,signal,manifest.version,{...prior,generatedAtMs:manifest.generatedAtMs+1}),false);
  assert.equal(verifiedSidecarUpgrade(REPO_ROOT,signal,'99.0.0'),false);
  for (const patch of [{build:'0'.repeat(64)},{at:Date.now()-70000},{version:'1.0.0-beta'}]) {
    assert.equal(verifiedSidecarUpgrade(REPO_ROOT,{...signal,...patch},'0.0.1'),false);
  }
  assert.equal(verifiedSidecarUpgrade(REPO_ROOT,signal,'0.0.1'),true);
  let count=0;
  const stop = watchSidecarUpgrade(REPO_ROOT,dir,()=>{count++;},'0.0.1');
  t.after(()=>{stop();rmSync(dir,{recursive:true,force:true});});
  await new Promise(resolve=>setImmediate(resolve));
  const file=join(dir,'sidecar-reload.json');
  writeFileSync(file, JSON.stringify(signal));
  for(let i=0;!count && i<50;i++)await new Promise(resolve=>setTimeout(resolve,40));
  writeFileSync(file, JSON.stringify(signal));
  await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(count,1);
});

test('HUD activity only accepts bounded conversation IDs and known action fields', async () => {
  const {validateClientBridgeEnvelope} = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const key = 'a'.repeat(64);
  const parse = payload => validateClientBridgeEnvelope(JSON.stringify({__agyFcToken:key, payload}), key);
  const activity = {action:'conversation_activity', ids:['11111111-1111-4111-8111-111111111111'],running:true};
  assert.deepEqual(parse(activity),activity);
  assert.equal(parse({...activity,watching:1}),null);
  assert.equal(parse({...activity,ids:['../sample']}),null);
  assert.equal(parse({...activity,ids:Array(13).fill(activity.ids[0])}),null);
  assert.equal(parse({...activity,text:'extra'}),null);
  const selection = {action:'select_target', profileKey:'a'.repeat(16)};
  assert.deepEqual(parse(selection), selection);
  assert.equal(parse({...selection,profileKey:'../sample'}),null);
  assert.deepEqual(parse({action:'switch_account', profileKey:'B'.repeat(16)}), {action:'switch_account', profileKey:'b'.repeat(16)});
  assert.equal(parse({action:'switch_account', profileKey:'bad-key'}), null);
  assert.deepEqual(parse({action:'prepare_add_account', alias:'  主号  '}), {action:'prepare_add_account', alias:'主号'});
  assert.deepEqual(parse({action:'complete_add_account'}), {action:'complete_add_account'});
  assert.equal(parse({action:'complete_add_account', extra:true}), null);
});

test('HUD CDP sanitizer preserves valid base64 data:image avatars while stripping remote URLs and credential hashes', async () => {
  const {sanitizeAccountProfilesForCdp} = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const validPng = 'data:image/png;base64,' + Buffer.from('png').toString('base64');
  const sanitized = sanitizeAccountProfilesForCdp({
    version: 1,
    activeProfileKey: 'a'.repeat(16),
    profiles: [
      {
        profileKey: 'a'.repeat(16),
        email: 'alice.user@example.com',
        avatarDataUrl: validPng,
        hasCredential: true,
        credHash: 'ABCDEF012345',
        refreshHash: '012345abcdef',
      },
      {
        profileKey: 'b'.repeat(16),
        email: 'bob.user@example.com',
        avatarDataUrl: 'https://example.com/leak.png',
        hasCredential: false,
      },
    ],
  });
  assert.equal(sanitized.profiles[0].email, 'ali***@example.com');
  assert.equal(sanitized.profiles[0].avatarDataUrl, validPng);
  assert.equal('credHash' in sanitized.profiles[0], false);
  assert.equal('refreshHash' in sanitized.profiles[0], false);
  assert.equal('avatarDataUrl' in sanitized.profiles[1], false);
});

test('HUD preserves tenths and does not turn a state write into an official reading', async t => {
  const {readQuotaStateSummary} = await import('../sidecars/monitor/main.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'agy-sample-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const statePath = join(dir,'quota-state.json');
  writeFileSync(statePath,JSON.stringify({mode:'authorized_family',updatedAtMs:Date.now(),buckets:[
    {bucketId:'gemini-weekly',remainingPpm:816033},{bucketId:'gemini-5h',remainingPpm:889935}]}));
  const summary = readQuotaStateSummary({statePath});
  assert.equal(summary.quotaUpdatedAtMs,null);
  assert.deepEqual(summary.buckets.map(b => b.remainingPercent),[81.6,89]);
});

test('v0.8.1 Cross-OS Antigravity user-data dir resolution & dynamic elastic/tail-window HUD meter', async (t) => {
  const { personalMeter, resolveAntigravityUserDataDir } = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const { readQuotaStateSummary } = await import('../sidecars/monitor/main.mjs');

  assert.equal(
    resolveAntigravityUserDataDir({}, 'darwin', '/home/macfixture'),
    join('/home/macfixture', 'Library', 'Application Support', 'Antigravity'),
  );
  assert.equal(
    resolveAntigravityUserDataDir({ XDG_CONFIG_HOME: '/tmp/xdg-cfg' }, 'linux', '/home/linuxfixture'),
    join('/tmp/xdg-cfg', 'Antigravity'),
  );

  const dir = mkdtempSync(join(tmpdir(), 'agy-v081-dynamic-hud-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const statePath = join(dir, 'quota-state.json');
  const nowMs = 1_781_000_000_000;

  // Tail-window precedence: 30m before 5h reset with 55% pool (>50% tailPoolFloor, <60% normal freezeFloor) -> 40% ceiling!
  const tailMeter = personalMeter(
    {
      bucketId: '3p-5h',
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      tailBurstMaxPpm: 400_000,
      tailPoolFloorPpm: 500_000,
      elasticFreezeFloorPpm: 600_000,
      tailWindowMinutes: 45,
      approvedExtraPpm: 0,
      myUsedPpm: 200_000,
      poolOfficialRemainingPpm: 550_000,
      windowResetAtMs: nowMs + 30 * 60_000,
    },
    nowMs,
  );
  assert.equal(tailMeter.tailReleaseActive, true);
  assert.equal(tailMeter.elasticFrozen, false);
  assert.equal(tailMeter.cap, 400_000);
  assert.equal(tailMeter.remaining, 50);

  // Custom Web-Admin policy synced to quota-state.json reflects dynamic 48% burst immediately in summary
  writeFileSync(
    statePath,
    JSON.stringify({
      mode: 'authorized_family',
      realtimeAvailable: false,
      activeAccountBlindId: 'a'.repeat(64),
      buckets: [{ bucketId: 'gemini-5h', remainingPpm: 720_000, resetAtMs: nowMs + 120 * 60_000 }],
      myBucketBudgets: [
        {
          bucketId: 'gemini-5h',
          allocatedPpm: 250_000,
          burstMaxPpm: 480_000,
          elasticFreezeFloorPpm: 550_000,
          tailBurstMaxPpm: 600_000,
          tailPoolFloorPpm: 450_000,
          tailWindowMinutes: 45,
          approvedExtraPpm: 0,
          myUsedPpm: 240_000,
          poolOfficialRemainingPpm: 720_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
          windowResetAtMs: nowMs + 120 * 60_000,
        },
      ],
    }),
    'utf8',
  );
  const summary = readQuotaStateSummary({ statePath, nowMs });
  assert.equal(summary.realtimeAvailable, false);
  assert.equal(summary.buckets[0].personalCapPercent, 48);
  assert.equal(summary.buckets[0].personalBurstPercent, 48);
  assert.equal(summary.buckets[0].personalRemainingPercent, 50);
  assert.equal(summary.buckets[0].personalElasticFrozen, false);
});

test('v0.8.1 HUD bridge blocks temp-sandbox / test-context CDP attachment to real user data dir & prevents local_only [家庭共享] flicker', async (t) => {
  const { startComposerHudBridge } = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const dir = makeTempDir('agy-fc-hud-isolation-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // 1) Explicit AGY_FC_DISABLE_HUD_BRIDGE=1 disables attachment cleanly
  const bDisabled = startComposerHudBridge({
    pluginDataDir: dir,
    pluginRootDir: REPO_ROOT,
    env: { AGY_FC_DISABLE_HUD_BRIDGE: '1' },
  });
  assert.equal(bDisabled.isAttached(), false);
  assert.equal(bDisabled.getStatus().hudReason, 'disabled');
  bDisabled.stop();

  // 2) NODE_TEST_CONTEXT without explicit userDataDir isolates from real DevToolsActivePort
  const bTestCtx = startComposerHudBridge({
    pluginDataDir: dir,
    pluginRootDir: REPO_ROOT,
    env: { NODE_TEST_CONTEXT: 'child-v8' },
  });
  assert.equal(bTestCtx.isAttached(), false);
  assert.equal(bTestCtx.getStatus().hudReason, 'test_context_isolated');
  bTestCtx.stop();

  // 3) Temp pluginDataDir paired with non-temp userDataDir refuses to attach to real desktop Antigravity
  const nonTempAppData = process.platform === 'win32' ? 'C:\\NonTempRealProfile\\Roaming' : '/opt/non-temp-profile';
  const bTempMismatch = startComposerHudBridge({
    pluginDataDir: dir,
    pluginRootDir: REPO_ROOT,
    env: { APPDATA: nonTempAppData, ANTIGRAVITY_USER_DATA_DIR: join(nonTempAppData, 'Antigravity') },
  });
  assert.equal(bTempMismatch.isAttached(), false);
  assert.equal(bTempMismatch.getStatus().hudReason, 'temp_sandbox_isolated');
  bTempMismatch.stop();
});

test('v0.8.2 monotonic 80/95/100% alert state machine, Q24 persist-only-after-delivery, elastic limitReason notice & account-scoped dedupe', async (t) => {
  const {
    buildPersonalAlertStateKey,
    buildPoolWarnDedupeKey,
    dispatchPersonalAlertWithPersist,
    evaluatePersonalAlertTransition,
    nextPersonalWarning,
    personalMeter,
    validateClientBridgeEnvelope,
  } = await import('../sidecars/monitor/composer-hud-bridge.mjs');

  const dir = mkdtempSync(join(tmpdir(), 'agy-v082-alerts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const warningsPath = join(dir, 'personal-warnings.json');
  const nowMs = 1_782_000_000_000;
  const resetAtMs = nowMs + 3_600_000;

  // 1) Near-limit rounding (<100%), exact-limit (never "exceeded"), and true exceeded
  const nearMeter = personalMeter(
    {
      bucketId: 'gemini-5h',
      allocatedPpm: 250_000,
      myUsedPpm: 249_999,
      poolOfficialRemainingPpm: 700_000,
      windowResetAtMs: resetAtMs,
    },
    nowMs,
  );
  assert.equal(nearMeter.limitStatus, 'near_limit');
  assert.equal(nearMeter.displayUsedPercent, 99.9);
  assert.equal(nearMeter.displayRemainingPercent, 0.1);

  const exactMeter = personalMeter(
    {
      bucketId: 'gemini-5h',
      allocatedPpm: 250_000,
      myUsedPpm: 250_000,
      poolOfficialRemainingPpm: 700_000,
      windowResetAtMs: resetAtMs,
    },
    nowMs,
  );
  assert.equal(exactMeter.limitStatus, 'at_exact_limit');
  assert.equal(exactMeter.displayRemainingPercent, 0);

  const overMeter = personalMeter(
    {
      bucketId: 'gemini-5h',
      allocatedPpm: 250_000,
      myUsedPpm: 275_000,
      poolOfficialRemainingPpm: 700_000,
      windowResetAtMs: resetAtMs,
    },
    nowMs,
  );
  assert.equal(overMeter.limitStatus, 'exceeded');

  // 2) Monotonic upward 80 -> 95 -> 100 and NO downward-crossing warning after 35% -> 50% boost (100% -> 82%)
  const elasticBucket = {
    bucketId: 'gemini-5h',
    allocatedPpm: 250_000,
    burstMaxPpm: 350_000,
    elasticFreezeFloorPpm: 600_000,
    approvedExtraPpm: 0,
    poolOfficialRemainingPpm: 650_000,
    windowResetAtMs: resetAtMs,
  };
  const w80 = nextPersonalWarning({ ...elasticBucket, myUsedPpm: 280_000 }, null, nowMs);
  assert.equal(w80.tier, 80);
  assert.equal(w80.highestNotifiedTier, 80);
  assert.equal(nextPersonalWarning({ ...elasticBucket, myUsedPpm: 295_000 }, w80, nowMs + 1000), null);

  const w95 = nextPersonalWarning({ ...elasticBucket, myUsedPpm: 332_500 }, w80, nowMs + 2000);
  assert.equal(w95.tier, 95);
  assert.equal(w95.highestNotifiedTier, 95);

  const w100 = nextPersonalWarning({ ...elasticBucket, myUsedPpm: 350_000 }, w95, nowMs + 3000);
  assert.equal(w100.tier, 100);
  assert.equal(w100.limitStatus, 'at_exact_limit');
  assert.equal(w100.blocked, true);

  // Boost raises ceiling 35% -> 50% (+150k extra); user now at 410k/500k = 82% -> MUST recover cleanly, NEVER fire downward 80% warning!
  const boosted = {
    ...elasticBucket,
    approvedExtraPpm: 150_000,
    myUsedPpm: 410_000,
    poolOfficialRemainingPpm: 590_000,
    // Pool >= freezeFloor or tail still gives 50% if freezeFloor is lower; keep pool at 650k for 35% + 15% = 50%
    elasticFreezeFloorPpm: 500_000,
  };
  const boostedTransition = evaluatePersonalAlertTransition(boosted, w100, nowMs + 4000);
  assert.equal(boostedTransition.kind, 'recovered');
  assert.equal(boostedTransition.reason, 'cap_raised');
  assert.equal(boostedTransition.nextState.blocked, false);
  assert.equal(boostedTransition.nextState.highestNotifiedTier, 100);
  assert.equal(nextPersonalWarning(boosted, w100, nowMs + 4000), null);
  // Subsequent tick at 82% after recovery stays completely silent (neither duplicate recovery nor downward 80% alert!)
  assert.equal(evaluatePersonalAlertTransition(boosted, boostedTransition.nextState, nowMs + 5000).kind, 'none');

  // 3) Material limitReason change (normal -> elastic_frozen) fires ONE concise notice, then stays silent
  const frozenBucket = {
    ...elasticBucket,
    poolOfficialRemainingPpm: 550_000, // below 600k freezeFloor -> elastic reclaimed!
    myUsedPpm: 205_000, // 82% of 250k base
  };
  const elasticNotice = evaluatePersonalAlertTransition(frozenBucket, w80, nowMs + 6000);
  assert.equal(elasticNotice.kind, 'alert');
  assert.equal(elasticNotice.warning.limitReason, 'elastic_frozen');
  assert.equal(elasticNotice.warning.reasonChanged, true);
  assert.equal(evaluatePersonalAlertTransition(frozenBucket, elasticNotice.nextState, nowMs + 7000).kind, 'none');

  // 4) Deferred personal lock suppresses red 100% hard-block alert
  const deferredTransition = evaluatePersonalAlertTransition(
    {
      bucketId: 'gemini-5h',
      allocatedPpm: 250_000,
      myUsedPpm: 250_000,
      poolOfficialRemainingPpm: 700_000,
      windowResetAtMs: resetAtMs,
      deferredPersonalLock: true,
    },
    null,
    nowMs,
  );
  assert.equal(deferredTransition.kind, 'alert');
  assert.equal(deferredTransition.warning.tier, 95);
  assert.equal(deferredTransition.warning.blocked, false);

  // 5) Q24: Persist warning state ONLY AFTER HUD or OS delivery confirms success
  const store = {};
  const alertKey = buildPersonalAlertStateKey('acct-alpha', 'gemini-5h', resetAtMs);
  const failedDelivery = await dispatchPersonalAlertWithPersist({
    warning: w80,
    key: alertKey,
    personalWarnings: store,
    warningsPath,
    nowMs,
    deliverHud: async () => false,
    deliverOs: async () => ({ shown: false, reason: 'disabled' }),
  });
  assert.equal(failedDelivery.delivered, false);
  assert.equal(failedDelivery.persisted, false);
  assert.equal(alertKey in store, false);
  assert.equal(existsSync(warningsPath), false);

  const okDelivery = await dispatchPersonalAlertWithPersist({
    warning: w80,
    key: alertKey,
    personalWarnings: store,
    warningsPath,
    nowMs,
    deliverHud: async () => true,
    deliverOs: async () => {
      throw new Error('OS toast should not be called when HUD delivered');
    },
  });
  assert.equal(okDelivery.delivered, true);
  assert.equal(okDelivery.channel, 'hud');
  assert.equal(okDelivery.persisted, true);
  assert.equal(store[alertKey].tier, 80);
  assert.equal(JSON.parse(readFileSync(warningsPath, 'utf8'))[alertKey].tier, 80);

  // 6) Account-scoped pool dedupe key isolates Account A from Account B
  assert.notEqual(
    buildPoolWarnDedupeKey('acct-a', 'gemini-5h', 'L5', resetAtMs),
    buildPoolWarnDedupeKey('acct-b', 'gemini-5h', 'L5', resetAtMs),
  );

  // 7) Closed-schema `self_boost` client bridge action validation
  const tok = 'b'.repeat(64);
  const parseMsg = (payload) => validateClientBridgeEnvelope(JSON.stringify({ __agyFcToken: tok, payload }), tok);
  assert.deepEqual(parseMsg({ action: 'self_boost', bucketId: 'gemini-5h' }), { action: 'self_boost', bucketId: 'gemini-5h' });
  assert.deepEqual(parseMsg({ action: 'self_boost', bucketId: '3P-5H' }), { action: 'self_boost', bucketId: '3p-5h' });
  assert.equal(parseMsg({ action: 'self_boost', bucketId: 'gemini-weekly' }), null);
  assert.equal(parseMsg({ action: 'self_boost', bucketId: '*' }), null);
  assert.equal(parseMsg({ action: 'self_boost', bucketId: 'gemini-5h', extra: 1 }), null);
});

test('v0.8.2 Composer HUD 1-line status answers, prioritized popover, safe fallback hint, recovery dismissal & account-switch purge', async () => {
  const vm = await import('node:vm');
  const { computeHudModelStatus, prioritizePopoverBuckets } = await import('../sidecars/monitor/composer-hud-bridge.mjs');

  const nowMs = 1_782_100_000_000;
  const reset5h = nowMs + 3_600_000;
  const reset7d = nowMs + 5 * 86_400_000;
  const baseSummary = {
    mode: 'authorized_family',
    personalBypass: false,
    zeroCreditBurnLocked: false,
    activeAccountBlindId: 'acct-1',
    quotaUpdatedAtMs: nowMs - 60_000,
    geminiFallbackHint: null,
    lastSelfBoostReceipt: null,
  };

  // 1) Pure canonical 1-line status checks across all required states
  const usableBuckets = [
    { bucketId: 'gemini-5h', window: '5h', remainingPercent: 80, poolRemainingPercent: 80, personalRemainingPercent: 60, personalDisplayRemainingPercent: 60, personalCapPercent: 35, limitStatus: 'usable', resetAtMs: reset5h },
    { bucketId: 'gemini-weekly', window: '7d', remainingPercent: 85, poolRemainingPercent: 85, personalRemainingPercent: 70, personalDisplayRemainingPercent: 70, personalCapPercent: 25, limitStatus: 'usable', resetAtMs: reset7d },
  ];
  assert.equal(
    computeHudModelStatus({ modelLabel: 'Gemini 2.5 Pro', buckets: usableBuckets, summary: baseSummary, locale: 'zh-CN', nowMs }).line,
    'Gemini 可用，个人额度还剩 60%',
  );
  assert.equal(
    computeHudModelStatus({ modelLabel: 'Gemini 2.5 Pro', buckets: usableBuckets, summary: baseSummary, locale: 'en', nowMs }).line,
    'Gemini ready · 60% left',
  );

  // Elastic reclaimed
  const frozenBuckets = [
    { ...usableBuckets[0], personalRemainingPercent: 0, personalDisplayRemainingPercent: 0, personalElasticFrozen: true, limitStatus: 'elastic_frozen' },
    usableBuckets[1],
  ];
  const frozenSt = computeHudModelStatus({ modelLabel: 'Gemini 2.5 Pro', buckets: frozenBuckets, summary: baseSummary, locale: 'zh-CN', nowMs });
  assert.equal(frozenSt.line, 'Gemini 暂停，弹性额度已收回');
  assert.equal(frozenSt.primaryCta?.action, 'self_boost');

  // Boosted / recovered receipt
  const boostedSummary = {
    ...baseSummary,
    lastSelfBoostReceipt: {
      ok: true,
      grantId: 'g-boost-1',
      selfBoosted: true,
      accountBlindId: 'acct-1',
      bucketId: 'gemini-5h',
      windowResetAtMs: reset5h,
      previousCeilingPpm: 350_000,
      effectiveCeilingPpm: 500_000,
      approvedExtraPpm: 150_000,
      usableNow: true,
      blockingReason: 'none',
    },
  };
  const boostedBuckets = [
    { ...usableBuckets[0], personalRemainingPercent: 30, personalDisplayRemainingPercent: 30, personalCapPercent: 50, limitStatus: 'usable' },
    usableBuckets[1],
  ];
  assert.equal(
    computeHudModelStatus({ modelLabel: 'Gemini 2.5 Pro', buckets: boostedBuckets, summary: boostedSummary, locale: 'zh-CN', nowMs }).line,
    'Gemini 已恢复，个人额度还剩 30%',
  );

  // Peer-sync deferred (neutral wording, ZERO teammate names)
  const deferredBuckets = [
    { ...usableBuckets[0], personalRemainingPercent: 0, personalDisplayRemainingPercent: 0, limitStatus: 'at_exact_limit', deferredPersonalLock: true },
    usableBuckets[1],
  ];
  const deferredSt = computeHudModelStatus({ modelLabel: 'Gemini 2.5 Pro', buckets: deferredBuckets, summary: baseSummary, locale: 'zh-CN', nowMs });
  assert.equal(deferredSt.usable, true);
  assert.equal(deferredSt.line, 'Gemini 可用（部分设备待同步，暂估）');

  // Exact-limit -> NEVER "已超用"
  const exactBuckets = [
    { ...usableBuckets[0], personalRemainingPercent: 0, personalDisplayRemainingPercent: 0, limitStatus: 'at_exact_limit' },
    usableBuckets[1],
  ];
  const exactSt = computeHudModelStatus({ modelLabel: 'Gemini 2.5 Pro', buckets: exactBuckets, summary: baseSummary, locale: 'zh-CN', nowMs });
  assert.equal(exactSt.line, 'Gemini 暂停，本轮份额已用完');
  assert.equal(exactSt.line.includes('已超用'), false);

  // Near-limit -> usable, clamped < 100%, "接近用完"
  const nearBuckets = [
    { ...usableBuckets[0], personalRemainingPercent: 0.1, personalDisplayRemainingPercent: 0.1, personalUsedPercent: 99.9, limitStatus: 'near_limit' },
    usableBuckets[1],
  ];
  const nearSt = computeHudModelStatus({ modelLabel: 'Gemini 2.5 Pro', buckets: nearBuckets, summary: baseSummary, locale: 'zh-CN', nowMs });
  assert.equal(nearSt.usable, true);
  assert.equal(nearSt.line, 'Gemini 可用，接近用完（余 0.1%）');

  // Exceeded
  const exceededBuckets = [
    { ...usableBuckets[0], personalRemainingPercent: 0, personalDisplayRemainingPercent: 0, limitStatus: 'exceeded' },
    usableBuckets[1],
  ];
  assert.equal(
    computeHudModelStatus({ modelLabel: 'Gemini 2.5 Pro', buckets: exceededBuckets, summary: baseSummary, locale: 'zh-CN', nowMs }).line,
    'Gemini 暂停，已超出本轮份额',
  );

  // Paired weekly exhausted -> prioritizes weekly window FIRST and CTA `[申请周提额]`, NEVER wastes 5h boost!
  const weeklyBlockedBuckets = [
    { bucketId: '3p-5h', window: '5h', remainingPercent: 90, poolRemainingPercent: 90, personalRemainingPercent: 90, personalCapPercent: 35, limitStatus: 'usable', resetAtMs: reset5h },
    { bucketId: 'gemini-5h', window: '5h', remainingPercent: 75, poolRemainingPercent: 75, personalRemainingPercent: 0, personalCapPercent: 35, limitStatus: 'at_exact_limit', resetAtMs: reset5h },
    { bucketId: 'gemini-weekly', window: '7d', remainingPercent: 70, poolRemainingPercent: 70, personalRemainingPercent: 0, personalCapPercent: 25, limitStatus: 'at_exact_limit', resetAtMs: reset7d },
  ];
  const weeklySt = computeHudModelStatus({ modelLabel: 'Gemini 2.5 Pro', buckets: weeklyBlockedBuckets, summary: baseSummary, locale: 'zh-CN', nowMs });
  assert.equal(weeklySt.limitingWindow, 'weekly');
  assert.equal(weeklySt.primaryCta?.action, 'focus_weekly_grant');
  assert.equal(weeklySt.primaryCta?.label, '申请周提额');
  const ordered = prioritizePopoverBuckets({ modelLabel: 'Gemini 2.5 Pro', buckets: weeklyBlockedBuckets, summary: baseSummary, nowMs });
  assert.deepEqual(ordered.map((b) => b.bucketId), ['gemini-weekly', 'gemini-5h', '3p-5h']);

  // 2) End-to-end VM DOM harness test on the actual injected `composer-hud-client.js`
  function makeMockDom() {
    class MockEl {
      constructor(tag) {
        this.tagName = String(tag || 'DIV').toUpperCase();
        this.nodeType = 1;
        this.children = [];
        this.parentNode = null;
        this.attributes = Object.create(null);
        this.style = {};
        this.className = '';
        this.id = '';
        this.textContent = '';
        this.value = '';
        this.title = '';
        this.type = '';
        this.disabled = false;
        this.listeners = Object.create(null);
        this.scrollTop = 0;
        this.offsetWidth = 360;
        this.offsetParent = {};
      }
      get parentElement() { return this.parentNode; }
      get nextElementSibling() {
        if (!this.parentNode) return null;
        const idx = this.parentNode.children.indexOf(this);
        return idx >= 0 && idx + 1 < this.parentNode.children.length ? this.parentNode.children[idx + 1] : null;
      }
      get previousElementSibling() {
        if (!this.parentNode) return null;
        const idx = this.parentNode.children.indexOf(this);
        return idx > 0 ? this.parentNode.children[idx - 1] : null;
      }
      get firstElementChild() { return this.children[0] || null; }
      get isConnected() {
        let cur = this;
        while (cur) {
          if (cur === doc.documentElement || cur === doc.body || cur === doc.head) return true;
          cur = cur.parentNode;
        }
        return false;
      }
      getRootNode() { return doc; }
      getClientRects() { return [{ width: 120, height: 28 }]; }
      getBoundingClientRect() { return { left: 20, top: 400, right: 140, bottom: 428, width: 120, height: 28 }; }
      setAttribute(k, v) {
        this.attributes[k] = String(v);
        if (k === 'class') this.className = String(v);
        if (k === 'id') this.id = String(v);
      }
      getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; }
      hasAttribute(k) { return k in this.attributes; }
      appendChild(child) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        this.children.push(child);
        return child;
      }
      insertBefore(child, ref) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        const idx = ref ? this.children.indexOf(ref) : -1;
        if (idx === -1) this.children.push(child);
        else this.children.splice(idx, 0, child);
        return child;
      }
      removeChild(child) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) {
          this.children.splice(idx, 1);
          child.parentNode = null;
        }
        return child;
      }
      replaceChildren(...nodes) {
        for (const c of this.children) c.parentNode = null;
        this.children = [];
        for (const n of nodes) {
          if (n && typeof n === 'object') this.appendChild(n);
        }
      }
      remove() { if (this.parentNode) this.parentNode.removeChild(this); }
      addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
      removeEventListener(ev, fn) {
        if (!this.listeners[ev]) return;
        this.listeners[ev] = this.listeners[ev].filter((f) => f !== fn);
      }
      click() {
        for (const fn of (this.listeners.click || []).slice()) {
          fn({ stopPropagation: () => {}, preventDefault: () => {}, target: this });
        }
      }
      focus() { doc.activeElement = this; }
      matches(sel) {
        return String(sel).split(',').some((part) => {
          const s = part.trim();
          if (!s) return false;
          if (s === '*') return true;
          if (s.startsWith('#')) return this.id === s.slice(1);
          if (s.startsWith('.')) {
            return s.slice(1).split('.').every((cls) => this.className.split(/\s+/).includes(cls));
          }
          const m = s.match(/^\[([a-z0-9_-]+)(?:="([^"]*)")?\]$/i);
          if (m) return m[2] !== undefined ? this.getAttribute(m[1]) === m[2] : this.hasAttribute(m[1]);
          return false;
        });
      }
      closest(sel) {
        let cur = this;
        while (cur) {
          if (cur.matches(sel)) return cur;
          cur = cur.parentNode;
        }
        return null;
      }
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children) {
            if (c.matches(sel)) out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      }
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
      contains(node) {
        let cur = node;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentNode;
        }
        return false;
      }
    }
    const doc = {
      hidden: false,
      activeElement: null,
      head: new MockEl('HEAD'),
      body: new MockEl('BODY'),
      documentElement: new MockEl('HTML'),
      createElement: (tag) => new MockEl(tag),
      createElementNS: (_ns, tag) => new MockEl(tag),
      getElementById: (id) => doc.documentElement.querySelector('#' + id),
      querySelector: (sel) => doc.documentElement.querySelector(sel),
      querySelectorAll: (sel) => doc.documentElement.querySelectorAll(sel),
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    doc.documentElement.appendChild(doc.head);
    doc.documentElement.appendChild(doc.body);
    return { doc, MockEl };
  }

  const { doc } = makeMockDom();
  const card = doc.createElement('div');
  card.setAttribute('data-testid', 'composer-card');
  const toolbar = doc.createElement('div');
  toolbar.style.display = 'flex';
  const modelBtn = doc.createElement('button');
  modelBtn.setAttribute('data-testid', 'model-selector-trigger');
  modelBtn.textContent = 'Gemini 2.5 Pro';
  toolbar.appendChild(modelBtn);
  card.appendChild(toolbar);
  doc.body.appendChild(card);

  const sentToHost = [];
  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    location: { pathname: '/', hash: '' },
    getComputedStyle: (el) => ({ display: el?.style?.display || 'flex', flexDirection: 'row', backgroundColor: 'rgb(12, 14, 18)' }),
    matchMedia: () => ({ matches: true }),
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
    __testBinding: (raw) => sentToHost.push(JSON.parse(raw)),
  };
  win.window = win;

  const clientSrc = readFileSync(join(REPO_ROOT, 'sidecars', 'monitor', 'composer-hud-client.js'), 'utf8');
  const bootstrap = JSON.stringify({ bindingName: '__testBinding', sessionToken: 't'.repeat(32) });
  vm.runInNewContext(`(function(__agyFcBootstrap){\n${clientSrc}\n})(${bootstrap});`, win);
  assert.ok(win.__agyFcHud && typeof win.__agyFcHud.update === 'function');

  try {
    const collectText = (node) =>
      (node.textContent || '') + (node.children || []).map(collectText).join(' ');

    // Step A: Blocked exact-limit on Gemini 5h + stale fallback hint -> pill shows "本轮份额已用完" (NEVER "已超用"), popover shows "另一池待刷新"
    win.__agyFcHud.update({
      locale: 'zh-CN',
      settings: { composerHudEnabled: true, composerLocalStatsEnabled: false, sidebarAccountSwitcherEnabled: false },
      summary: {
        ...baseSummary,
        quotaUpdatedAtMs: Date.now() - 30_000,
        geminiFallbackHint: { recommended: false, needsRefresh: true, targetFresh: false, reasonZh: 'should not show', reasonEn: 'should not show' },
        buckets: exactBuckets.map((b) => ({ ...b, resetAtMs: Date.now() + 3_600_000 })),
      },
      pendingGrants: [],
      reconciliation: [],
      reminders: [],
    });
    const quotaBtn = doc.querySelector('[data-agyfc-trigger-key="quota-0"]');
    assert.ok(quotaBtn, 'HUD quota button must mount');
    assert.equal(collectText(quotaBtn).includes('Gemini 暂停，本轮份额已用完'), true);
    assert.equal(collectText(quotaBtn).includes('已超用'), false);

    // Open popover -> verify hero card + [一键提额 50%] CTA + neutral "另一池待刷新"
    quotaBtn.click();
    const pop = doc.querySelector('[data-agyfc-root="popover"]');
    assert.ok(pop, 'Quota popover must open on click');
    const popText = collectText(pop);
    assert.equal(popText.includes('另一池待刷新'), true);
    assert.equal(popText.includes('一键提额 50%'), true);
    assert.equal(popText.includes('should not show'), false);

    // Step B: Trigger red quota_alert toast, then recover bucket -> alert toast immediately dismissed & pill shows "已恢复"!
    win.__agyFcHud.notify({
      ok: true,
      action: 'quota_alert',
      bucketId: 'gemini-5h',
      tier: 100,
      limitStatus: 'at_exact_limit',
      message: 'Gemini 5小时 · 本轮份额已用完',
    });
    assert.ok(doc.querySelector('[data-agyfc-root="toast"]'), 'Quota alert toast should appear');

    win.__agyFcHud.update({
      locale: 'zh-CN',
      settings: { composerHudEnabled: true, composerLocalStatsEnabled: false, sidebarAccountSwitcherEnabled: false },
      summary: {
        ...baseSummary,
        quotaUpdatedAtMs: Date.now() - 10_000,
        buckets: boostedBuckets.map((b) => ({ ...b, resetAtMs: Date.now() + 3_600_000 })),
      },
      pendingGrants: [],
      reconciliation: [],
      reminders: [],
    });
    assert.equal(doc.querySelector('[data-agyfc-root="toast"]'), null, 'Expired red alert toast MUST be dismissed immediately on recovery');
    const recoveredBtn = doc.querySelector('[data-agyfc-trigger-key="quota-0"]');
    assert.equal(collectText(recoveredBtn).includes('Gemini 已恢复，个人额度还剩 30%'), true);

    // Step C: Open popover + show toast, then switch account -> MUST purge popover AND toast immediately!
    win.__agyFcHud.notify({ ok: true, action: 'quota_alert', bucketId: 'gemini-5h', tier: 95, message: 'Account 1 alert' });
    assert.ok(doc.querySelector('[data-agyfc-root="toast"]'));
    assert.ok(doc.querySelector('[data-agyfc-root="popover"]'));

    win.__agyFcHud.update({
      locale: 'zh-CN',
      settings: { composerHudEnabled: true, composerLocalStatsEnabled: false, sidebarAccountSwitcherEnabled: false },
      summary: {
        ...baseSummary,
        activeAccountBlindId: null,
        mode: 'personal_bypass',
        personalBypass: true,
        buckets: [],
      },
      pendingGrants: [],
      reconciliation: [],
      reminders: [],
    });
    assert.equal(doc.querySelector('[data-agyfc-root="toast"]'), null, 'Account switch MUST purge prior account toast');
    assert.equal(doc.querySelector('[data-agyfc-root="popover"]'), null, 'Account switch MUST close prior account popover');
  } finally {
    win.__agyFcHud.destroy();
  }
});

test('v0.8.2 Node background remote-refresh poller gating & zero-cloud personal_bypass isolation', async (t) => {
  const {
    NODE_REFRESH_POLL_INTERVAL_MS,
    readQuotaStateSummary,
    shouldPollNodeRefreshJob,
    startNodeRefreshJobPoller,
  } = await import('../sidecars/monitor/main.mjs');

  const nowMs = 1_782_200_000_000;
  const jobId = '11111111-2222-4333-8444-555555555555';

  // 1) Pure gating rules
  assert.equal(shouldPollNodeRefreshJob(null, nowMs).shouldPoll, false);
  assert.equal(
    shouldPollNodeRefreshJob({ mode: 'personal_bypass', personalBypass: true, realtimeAvailable: false }, nowMs).reason,
    'personal_bypass',
  );
  assert.equal(
    shouldPollNodeRefreshJob({ mode: 'signed_out', personalBypass: false, realtimeAvailable: false }, nowMs).shouldPoll,
    false,
  );
  assert.equal(
    shouldPollNodeRefreshJob({ mode: 'local_only', personalBypass: false, realtimeAvailable: false }, nowMs).shouldPoll,
    false,
  );
  assert.equal(
    shouldPollNodeRefreshJob({ mode: 'authorized_family', personalBypass: false, pendingSwitch: true, realtimeAvailable: false }, nowMs).reason,
    'pending_switch',
  );
  assert.equal(
    shouldPollNodeRefreshJob({ mode: 'authorized_family', personalBypass: false, realtimeAvailable: true }, nowMs).reason,
    'realtime_available',
  );

  // Authorized family + Node mode (realtimeAvailable === false) -> polls periodically AND immediately on pendingRefreshJob
  const periodic = shouldPollNodeRefreshJob(
    { mode: 'authorized_family', personalBypass: false, pendingSwitch: false, realtimeAvailable: false, pendingRefreshJob: null },
    nowMs,
    { lastPollAtMs: 0 },
  );
  assert.deepEqual(periodic, { shouldPoll: true, reason: 'periodic_node_poll', jobId: null });

  const waiting = shouldPollNodeRefreshJob(
    { mode: 'authorized_family', personalBypass: false, pendingSwitch: false, realtimeAvailable: false, pendingRefreshJob: null },
    nowMs + 5_000,
    { lastPollAtMs: nowMs, intervalMs: NODE_REFRESH_POLL_INTERVAL_MS },
  );
  assert.equal(waiting.shouldPoll, false);
  assert.equal(waiting.reason, 'interval_wait');

  const urgentJob = shouldPollNodeRefreshJob(
    {
      mode: 'authorized_family',
      personalBypass: false,
      pendingSwitch: false,
      realtimeAvailable: false,
      pendingRefreshJob: { jobId, requestedAtMs: nowMs - 1000, expiresAtMs: nowMs + 60_000 },
    },
    nowMs + 5_000,
    { lastPollAtMs: nowMs, intervalMs: NODE_REFRESH_POLL_INTERVAL_MS },
  );
  assert.deepEqual(urgentJob, { shouldPoll: true, reason: 'pending_refresh_job', jobId });

  // 2) Live poller spawn isolation (mock spawn, zero real processes)
  const spawnedCalls = [];
  let currentSummary = {
    mode: 'personal_bypass',
    personalBypass: true,
    realtimeAvailable: false,
    pendingRefreshJob: { jobId, requestedAtMs: nowMs, expiresAtMs: nowMs + 60_000 },
  };
  let fakeNow = nowMs;
  let exitHandlers = [];
  const poller = startNodeRefreshJobPoller({
    pluginDataDir: tmpdir(),
    pluginRootDir: REPO_ROOT,
    readSummary: () => currentSummary,
    existsSyncImpl: () => true,
    nowImpl: () => fakeNow,
    watchStateDir: false,
    spawnImpl: (exe, args) => {
      spawnedCalls.push({ exe, args });
      return {
        once: (ev, fn) => {
          if (ev === 'exit') exitHandlers.push(fn);
        },
        kill: () => {},
        unref: () => {},
      };
    },
  });
  t.after(() => poller.stop());

  // Personal bypass MUST produce 0 spawns even if stale pendingRefreshJob object was present
  assert.equal(poller.tick(fakeNow).triggered, false);
  assert.equal(spawnedCalls.length, 0);

  // Switch to authorized_family + realtimeAvailable: false with pendingRefreshJob -> spawns execute-refresh-job <jobId>
  currentSummary = {
    mode: 'authorized_family',
    personalBypass: false,
    pendingSwitch: false,
    realtimeAvailable: false,
    pendingRefreshJob: { jobId, requestedAtMs: fakeNow, expiresAtMs: fakeNow + 60_000 },
  };
  const r1 = poller.tick(fakeNow);
  assert.equal(r1.triggered, true);
  assert.equal(r1.jobId, jobId);
  assert.equal(spawnedCalls.length, 1);
  assert.deepEqual(spawnedCalls[0].args.slice(-3), ['--action', 'execute-refresh-job', jobId]);

  // While inFlight -> zero duplicate spawns
  assert.equal(poller.tick(fakeNow + 1000).reason, 'in_flight');
  assert.equal(spawnedCalls.length, 1);

  // Finish child -> 25s later without pendingRefreshJob spawns periodic claim without jobId
  exitHandlers.forEach((fn) => fn());
  exitHandlers = [];
  currentSummary = {
    mode: 'authorized_family',
    personalBypass: false,
    pendingSwitch: false,
    realtimeAvailable: false,
    pendingRefreshJob: null,
  };
  fakeNow += NODE_REFRESH_POLL_INTERVAL_MS + 1000;
  const r2 = poller.tick(fakeNow);
  assert.equal(r2.triggered, true);
  assert.equal(r2.jobId, null);
  assert.equal(spawnedCalls.length, 2);
  assert.deepEqual(spawnedCalls[1].args.slice(-2), ['--action', 'execute-refresh-job']);
  exitHandlers.forEach((fn) => fn());

  // 3) readQuotaStateSummary exposes additive Wave 0 fields cleanly & zeroes them in personal_bypass
  const dir = mkdtempSync(join(tmpdir(), 'agy-v082-summary-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const statePath = join(dir, 'quota-state.json');
  writeFileSync(
    statePath,
    JSON.stringify({
      mode: 'authorized_family',
      realtimeAvailable: false,
      activeAccountBlindId: 'acct-node-1',
      pendingRefreshJob: { jobId, requestedAtMs: nowMs, expiresAtMs: nowMs + 60_000 },
      buckets: [{ bucketId: 'gemini-5h', remainingPpm: 700_000, resetAtMs: nowMs + 3_600_000 }],
      myBucketBudgets: [
        {
          bucketId: 'gemini-5h',
          allocatedPpm: 250_000,
          myUsedPpm: 250_000,
          poolOfficialRemainingPpm: 700_000,
          windowResetAtMs: nowMs + 3_600_000,
          deferredPersonalLock: true,
        },
      ],
    }),
    'utf8',
  );
  const famSummary = readQuotaStateSummary({ statePath, nowMs });
  assert.equal(famSummary.pendingRefreshJob?.jobId, jobId);
  assert.equal(famSummary.buckets[0].limitStatus, 'at_exact_limit');
  assert.equal(famSummary.buckets[0].deferredPersonalLock, true);

  writeFileSync(
    statePath,
    JSON.stringify({
      mode: 'personal_bypass',
      personalBypass: true,
      pendingRefreshJob: { jobId, requestedAtMs: nowMs, expiresAtMs: nowMs + 60_000 },
    }),
    'utf8',
  );
  const bypassSummary = readQuotaStateSummary({ statePath, nowMs });
  assert.equal(bypassSummary.personalBypass, true);
  assert.equal(bypassSummary.pendingRefreshJob, null);
  assert.equal(bypassSummary.realtimeAvailable, false);
});

test('uninstall.ps1 and scripts/install.sh --uninstall --purge-data isolate custom DataDir and never touch default live user state', (t) => {
  const rootTmp = makeTempDir('agy-fc-uninstall-iso-');
  t.after(() => rmSync(rootTmp, { recursive: true, force: true }));

  if (IS_WIN) {
    // 1) Windows: decoy live %LOCALAPPDATA%\agy-family-control\state MUST survive custom -DataDir -PurgeData!
    const fakeLocalAppData = join(rootTmp, 'fake-local');
    const fakeUserProfile = join(rootTmp, 'fake-home');
    const decoyLiveState = join(fakeLocalAppData, 'agy-family-control', 'state');
    const decoyLiveConfig = join(decoyLiveState, 'config.json');
    const decoyLiveAudit = join(fakeLocalAppData, 'agy-family-control', 'audit', 'outbound.jsonl');
    const customTarget = join(rootTmp, 'custom-target', 'agy-family-control');
    const customData = join(rootTmp, 'custom-data', 'state');
    const customAudit = join(rootTmp, 'custom-data', 'audit');

    mkdirSync(decoyLiveState, { recursive: true });
    mkdirSync(join(fakeLocalAppData, 'agy-family-control', 'audit'), { recursive: true });
    mkdirSync(customTarget, { recursive: true });
    mkdirSync(customData, { recursive: true });
    mkdirSync(customAudit, { recursive: true });
    writeFileSync(decoyLiveConfig, '{"familyId":"decoy-keep-me"}', 'utf8');
    writeFileSync(decoyLiveAudit, '{"keep":true}\n', 'utf8');
    writeFileSync(join(customTarget, 'plugin.json'), '{"name":"agy-family-control"}', 'utf8');
    writeFileSync(join(customData, 'config.json'), '{"temp":true}', 'utf8');
    writeFileSync(join(customAudit, 'outbound.jsonl'), '{"temp":true}\n', 'utf8');

    const res = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        join(REPO_ROOT, 'uninstall.ps1'),
        '-TargetDir',
        customTarget,
        '-DataDir',
        customData,
        '-PurgeData',
      ],
      {
        encoding: 'utf8',
        windowsHide: true,
        env: {
          ...process.env,
          LOCALAPPDATA: fakeLocalAppData,
          USERPROFILE: fakeUserProfile,
        },
      },
    );
    assert.equal(res.status, 0, `uninstall.ps1 failed: ${res.stderr || res.stdout}`);
    assert.equal(existsSync(customTarget), false, 'Custom TargetDir must be removed');
    assert.equal(existsSync(customData), false, 'Custom DataDir must be purged');
    assert.equal(existsSync(customAudit), false, 'Derived custom audit dir must be purged');
    assert.equal(existsSync(decoyLiveConfig), true, 'Live %LOCALAPPDATA%\\agy-family-control\\state\\config.json MUST remain untouched!');
    assert.equal(existsSync(decoyLiveAudit), true, 'Live %LOCALAPPDATA%\\agy-family-control\\audit MUST remain untouched!');
  }

  // 2) Unix / Git Bash: install.sh --uninstall --purge-data with custom --data-dir MUST leave decoy $HOME state untouched!
  const bashBin = IS_WIN ? join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe') : 'bash';
  if (!IS_WIN || existsSync(bashBin)) {
    const fakeHome = join(rootTmp, 'unix-home');
    const decoyState = join(fakeHome, '.local', 'state', 'agy-family-control');
    const decoyMacState = join(fakeHome, 'Library', 'Application Support', 'agy-family-control', 'state');
    const decoyLegacy = join(fakeHome, '.gemini', 'antigravity', 'plugin_data', 'agy-family-control');
    const customTarget = join(rootTmp, 'unix-custom-target', 'agy-family-control');
    const customData = join(rootTmp, 'unix-custom-data', 'state');

    mkdirSync(decoyState, { recursive: true });
    mkdirSync(decoyMacState, { recursive: true });
    mkdirSync(decoyLegacy, { recursive: true });
    mkdirSync(customTarget, { recursive: true });
    mkdirSync(customData, { recursive: true });
    writeFileSync(join(decoyState, 'keep.txt'), 'keep', 'utf8');
    writeFileSync(join(decoyMacState, 'keep.txt'), 'keep', 'utf8');
    writeFileSync(join(decoyLegacy, 'keep.txt'), 'keep', 'utf8');
    writeFileSync(join(customTarget, 'plugin.json'), '{}', 'utf8');
    writeFileSync(join(customData, 'temp.txt'), 'temp', 'utf8');

    const toPosix = (p) => (IS_WIN ? p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`) : p);
    const shRes = spawnSync(
      bashBin,
      [
        toPosix(INSTALL_SH),
        '--uninstall',
        '--purge-data',
        '--target',
        toPosix(customTarget),
        '--data-dir',
        toPosix(customData),
      ],
      {
        encoding: 'utf8',
        windowsHide: true,
        env: {
          ...process.env,
          HOME: toPosix(fakeHome),
          XDG_STATE_HOME: toPosix(join(fakeHome, '.local', 'state')),
        },
      },
    );
    assert.equal(shRes.status, 0, `install.sh --uninstall failed: ${shRes.stderr || shRes.stdout}`);
    assert.equal(existsSync(customTarget), false, 'Unix custom target must be removed');
    assert.equal(existsSync(customData), false, 'Unix custom data must be purged');
    assert.equal(existsSync(join(decoyState, 'keep.txt')), true, 'Decoy ~/.local/state MUST remain untouched');
    assert.equal(existsSync(join(decoyMacState, 'keep.txt')), true, 'Decoy macOS Application Support state MUST remain untouched');
    assert.equal(existsSync(join(decoyLegacy, 'keep.txt')), true, 'Decoy ~/.gemini legacy plugin_data MUST remain untouched');
  }
});

test('scripts/install.sh links T3 Code <64-hex> slots on install and --uninstall removes only agy-family-control symlinks', (t) => {
  const bashBin = IS_WIN ? join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe') : 'bash';
  if (IS_WIN && !existsSync(bashBin)) return t.skip('Git Bash unavailable');
  const rootTmp = makeTempDir('agy-fc-sh-t3-');
  t.after(() => rmSync(rootTmp, { recursive: true, force: true }));

  const sourceDir = join(rootTmp, 'src-bundle');
  stageValidPluginFixture(sourceDir);

  const fakeHome = join(rootTmp, 'home');
  const targetDir = join(fakeHome, '.gemini', 'config', 'plugins', 'agy-family-control');
  const dataDir = join(fakeHome, '.local', 'state', 'agy-family-control');
  const t3Home = join(rootTmp, 'custom-t3');
  const providersDir = join(t3Home, 'userdata', 'providers', 'antigravity');
  const slotLink = join(providersDir, 'a'.repeat(64));
  const slotRealDir = join(providersDir, 'b'.repeat(64));
  const slotOtherLink = join(providersDir, 'c'.repeat(64));
  const unrelatedTarget = join(rootTmp, 'unrelated-plugin');

  mkdirSync(slotLink, { recursive: true });
  mkdirSync(join(slotRealDir, 'config', 'plugins', 'agy-family-control'), { recursive: true });
  writeFileSync(join(slotRealDir, 'config', 'plugins', 'agy-family-control', 'sentinel.txt'), 'keep', 'utf8');
  mkdirSync(join(slotOtherLink, 'config', 'plugins'), { recursive: true });
  mkdirSync(unrelatedTarget, { recursive: true });

  const toPosix = (p) => (IS_WIN ? p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`) : p);
  const env = {
    ...process.env,
    HOME: toPosix(fakeHome),
    XDG_STATE_HOME: toPosix(join(fakeHome, '.local', 'state')),
    T3CODE_HOME: toPosix(t3Home),
  };

  if (!IS_WIN) {
    const otherLinkPath = join(slotOtherLink, 'config', 'plugins', 'agy-family-control');
    symlinkSync(unrelatedTarget, otherLinkPath, 'dir');

    const installRes = spawnSync(
      bashBin,
      ['--noprofile', '--norc', toPosix(INSTALL_SH), '--source', toPosix(sourceDir), '--target', toPosix(targetDir), '--data-dir', toPosix(dataDir), '--force'],
      { encoding: 'utf8', env },
    );
    assert.equal(installRes.status, 0, `install.sh failed:\n${installRes.stdout}\n${installRes.stderr}`);
    assert.equal(existsSync(join(slotLink, 'config', 'plugins', 'agy-family-control', 'plugin.json')), true, 'T3 slot must be linked on install');
    assert.equal(readFileSync(join(slotRealDir, 'config', 'plugins', 'agy-family-control', 'sentinel.txt'), 'utf8'), 'keep', 'Real directory must not be overwritten');
    assert.equal(lstatSync(otherLinkPath).isSymbolicLink(), true, 'Unrelated symlink must not be overwritten');

    const uninstallRes = spawnSync(
      bashBin,
      ['--noprofile', '--norc', toPosix(INSTALL_SH), '--uninstall', '--target', toPosix(targetDir), '--data-dir', toPosix(dataDir)],
      { encoding: 'utf8', env },
    );
    assert.equal(uninstallRes.status, 0, `install.sh --uninstall failed:\n${uninstallRes.stdout}\n${uninstallRes.stderr}`);
    assert.equal(existsSync(join(slotLink, 'config', 'plugins', 'agy-family-control')), false, 'T3 slot symlink must be removed on uninstall');
    assert.equal(readFileSync(join(slotRealDir, 'config', 'plugins', 'agy-family-control', 'sentinel.txt'), 'utf8'), 'keep', 'Real directory must be preserved on uninstall');
    assert.equal(lstatSync(otherLinkPath).isSymbolicLink(), true, 'Unrelated symlink must be preserved on uninstall');
  }
});

test('Bug #3 cross-OS CLI PATH shim parity: install.sh manages both agy-fc & agy-family-control symlinks and install.ps1/uninstall.ps1 implement safe .cmd shims', (t) => {
  // 1. Static contract checks for Windows install.ps1 & uninstall.ps1 CLI shims (runs on all platforms)
  const installPsSrc = readFileSync(INSTALL_PS1, 'utf8');
  const uninstallPsSrc = readFileSync(UNINSTALL_PS1, 'utf8');
  assert.ok(installPsSrc.includes('function Sync-CliCommandShims'), 'install.ps1 must define Sync-CliCommandShims');
  assert.ok(installPsSrc.includes('REM agy-family-control-cli-shim'), 'install.ps1 must embed shim marker');
  assert.ok(installPsSrc.includes("'agy-fc.cmd'") && installPsSrc.includes("'agy-family-control.cmd'"), 'install.ps1 must emit both agy-fc.cmd and agy-family-control.cmd');
  assert.ok(installPsSrc.includes("'agy\\bin'") && installPsSrc.includes("'.local\\bin'") && installPsSrc.includes("'npm'"), 'install.ps1 must inspect all 3 candidate shim dirs');
  assert.equal(/HKCU:|Set-ItemProperty.*Environment|SetEnvironmentVariable/i.test(installPsSrc), false, 'install.ps1 must NEVER modify Windows Registry or HKCU\\Environment');

  assert.ok(uninstallPsSrc.includes('function Remove-CliCommandShims'), 'uninstall.ps1 must define Remove-CliCommandShims');
  assert.ok(uninstallPsSrc.includes('REM agy-family-control-cli-shim'), 'uninstall.ps1 must verify shim marker before deleting');
  assert.ok(uninstallPsSrc.includes("'agy-fc.cmd'") && uninstallPsSrc.includes("'agy-family-control.cmd'"), 'uninstall.ps1 must inspect both agy-fc.cmd and agy-family-control.cmd');
  assert.equal(/HKCU:|Set-ItemProperty.*Environment|SetEnvironmentVariable/i.test(uninstallPsSrc), false, 'uninstall.ps1 must NEVER modify Windows Registry or HKCU\\Environment');

  // 2. Live isolated-HOME test for scripts/install.sh on POSIX (creates & removes BOTH agy-fc and agy-family-control symlinks)
  if (!IS_WIN) {
    const rootTmp = makeTempDir('agy-fc-cli-shims-');
    t.after(() => rmSync(rootTmp, { recursive: true, force: true }));

    const sourceDir = join(rootTmp, 'src-bundle');
    stageValidPluginFixture(sourceDir);

    const fakeHome = join(rootTmp, 'home');
    const defaultTarget = join(fakeHome, '.gemini', 'config', 'plugins', 'agy-family-control');
    const expectedCliEntry = join(defaultTarget, 'dist', 'cli', 'agy-family-control.mjs');
    const binDir = join(fakeHome, '.local', 'bin');
    const fcLink = join(binDir, 'agy-fc');
    const fullLink = join(binDir, 'agy-family-control');

    const env = {
      ...process.env,
      HOME: fakeHome,
      XDG_STATE_HOME: join(fakeHome, '.local', 'state'),
    };

    // Install with default target (CUSTOM_TARGET_DIR == 0) -> creates BOTH symlinks
    const installRes = spawnSync(
      'bash',
      ['--noprofile', '--norc', INSTALL_SH, '--source', sourceDir, '--force'],
      { encoding: 'utf8', env },
    );
    assert.equal(installRes.status, 0, `install.sh failed:\n${installRes.stdout}\n${installRes.stderr}`);
    assert.equal(lstatSync(fcLink).isSymbolicLink(), true, 'agy-fc symlink must be created');
    assert.equal(lstatSync(fullLink).isSymbolicLink(), true, 'agy-family-control symlink must be created');
    assert.equal(readlinkSync(fcLink), expectedCliEntry, 'agy-fc symlink must point to bundled CLI');
    assert.equal(readlinkSync(fullLink), expectedCliEntry, 'agy-family-control symlink must point to bundled CLI');

    // Uninstall --dry-run preserves both symlinks and prints DryRun notices
    const dryRes = spawnSync(
      'bash',
      ['--noprofile', '--norc', INSTALL_SH, '--uninstall', '--dry-run'],
      { encoding: 'utf8', env },
    );
    assert.equal(dryRes.status, 0, dryRes.stderr);
    assert.equal(lstatSync(fcLink).isSymbolicLink(), true, '--dry-run must preserve agy-fc');
    assert.equal(lstatSync(fullLink).isSymbolicLink(), true, '--dry-run must preserve agy-family-control');

    // Real uninstall removes BOTH symlinks
    const uninstallRes = spawnSync(
      'bash',
      ['--noprofile', '--norc', INSTALL_SH, '--uninstall'],
      { encoding: 'utf8', env },
    );
    assert.equal(uninstallRes.status, 0, `install.sh --uninstall failed:\n${uninstallRes.stdout}\n${uninstallRes.stderr}`);
    assert.equal(existsSync(fcLink), false, 'agy-fc symlink must be removed on uninstall');
    assert.equal(existsSync(fullLink), false, 'agy-family-control symlink must be removed on uninstall');

    // Safety: never clobber an unrelated regular file at ~/.local/bin/agy-fc or unrelated symlink at ~/.local/bin/agy-family-control
    const foreignTarget = join(rootTmp, 'foreign-cli');
    writeFileSync(foreignTarget, '#!/bin/sh\necho foreign\n', 'utf8');
    mkdirSync(binDir, { recursive: true });
    writeFileSync(fcLink, '#!/bin/sh\necho custom-user-file\n', 'utf8');
    symlinkSync(foreignTarget, fullLink);

    const installSafeRes = spawnSync(
      'bash',
      ['--noprofile', '--norc', INSTALL_SH, '--source', sourceDir, '--force'],
      { encoding: 'utf8', env },
    );
    assert.equal(installSafeRes.status, 0, installSafeRes.stderr);
    assert.equal(lstatSync(fcLink).isSymbolicLink(), false, 'Regular file at agy-fc must not be clobbered');
    assert.equal(readFileSync(fcLink, 'utf8').includes('custom-user-file'), true);
    assert.equal(readlinkSync(fullLink), foreignTarget, 'Unrelated symlink at agy-family-control must not be clobbered');

    const uninstallSafeRes = spawnSync(
      'bash',
      ['--noprofile', '--norc', INSTALL_SH, '--uninstall'],
      { encoding: 'utf8', env },
    );
    assert.equal(uninstallSafeRes.status, 0, uninstallSafeRes.stderr);
    assert.equal(existsSync(fcLink), true, 'Unrelated regular file at agy-fc must survive uninstall');
    assert.equal(readlinkSync(fullLink), foreignTarget, 'Unrelated symlink at agy-family-control must survive uninstall');
  }
});

test('v0.8.3 guards sidecar semver comparison against invalid current versions and supports POSIX 2.42 workbench & loopback fetch', async () => {
  const { compareStrictSemver, verifiedSidecarUpgrade } = await import('../sidecars/monitor/main.mjs');
  const {
    desktopWorkbenchOrigin,
    detectLeakedEnvProxyConfig,
    fetchLoopbackJsonDirect,
    verifyPosixWorkbenchOwnership,
  } = await import('../sidecars/monitor/composer-hud-bridge.mjs');
  const http = await import('node:http');

  assert.deepEqual(detectLeakedEnvProxyConfig({}, []), []);
  assert.deepEqual(
    detectLeakedEnvProxyConfig({ NODE_USE_ENV_PROXY: '1', NODE_OPTIONS: '--use-env-proxy --max-old-space-size=4096' }, []),
    ['NODE_OPTIONS=--use-env-proxy', 'NODE_USE_ENV_PROXY=1'],
  );

  // 1. Strict semver comparison never treats invalid/non-semver versions as ordered
  assert.equal(compareStrictSemver('0.8.3', '0.8.2'), 1);
  assert.equal(compareStrictSemver('0.8.3', '0.8.3'), 0);
  assert.equal(compareStrictSemver('0.8.2', '0.8.3'), -1);
  for (const invalid of ['dev', '01.2.3', '0.8.3-beta', '', null, undefined]) {
    assert.equal(compareStrictSemver(invalid, '0.8.3'), null);
    assert.equal(compareStrictSemver('0.8.3', invalid), null);
  }

  const manifest = JSON.parse(readFileSync(join(REPO_ROOT, 'integrity-manifest.json'), 'utf8'));
  const signal = { at: Date.now(), version: manifest.version, build: manifest.clientBuildHash };
  for (const invalidCurrent of ['dev', '01.0.0', '0.8.2-rc.1', '']) {
    assert.equal(
      verifiedSidecarUpgrade(REPO_ROOT, signal, invalidCurrent),
      false,
      `verifiedSidecarUpgrade must fail closed for invalid current=${invalidCurrent}`,
    );
  }

  // 2. POSIX local file preview routes are accepted while traversal stays blocked
  const baseItem = {
    type: 'page',
    id: 'ABC123',
    url: 'http://127.0.0.1:10946/',
    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/ABC123',
  };
  const chat = 'c/11111111-1111-4111-8111-111111111111';
  const posixPreview = 'file__file%3A%2F%2F%2Fhome%2Fdev%2Fproject%2FREADME.md';
  assert.equal(
    desktopWorkbenchOrigin({ ...baseItem, url: `${baseItem.url}${chat}?project=demo&tab=${posixPreview}` }),
    'http://127.0.0.1:10946',
  );
  assert.equal(
    desktopWorkbenchOrigin({
      ...baseItem,
      url: `${baseItem.url}${chat}?tab=file__file%3A%2F%2F%2Fhome%2F..%2Fetc%2Fpasswd`,
    }),
    null,
  );

  // 3. Linux 2.42.0 antigravity-app, legacy antigravity, and macOS Antigravity.app workbench ownership verifier
  assert.equal(
    verifyPosixWorkbenchOwnership({
      platform: 'linux',
      hostExe: '/usr/share/antigravity/antigravity-app',
      hostPid: 1001,
      lsExe: '/usr/share/antigravity/resources/bin/language_server_linux_x64',
      lsPid: 1002,
      lsPpid: 1001,
    }),
    true,
  );
  assert.equal(
    verifyPosixWorkbenchOwnership({
      platform: 'linux',
      hostExe: '/opt/Antigravity/antigravity (deleted)',
      hostPid: 1001,
      lsExe: '/opt/Antigravity/resources/app/bin/language_server_linux_arm64',
      lsPid: 1002,
      lsPpid: 1001,
    }),
    true,
  );
  assert.equal(
    verifyPosixWorkbenchOwnership({
      platform: 'linux',
      hostExe: '/usr/share/antigravity/antigravity-app',
      hostPid: 1001,
      lsExe: '/tmp/spoofed/language_server_linux_x64',
      lsPid: 1002,
      lsPpid: 1001,
    }),
    false,
  );
  assert.equal(
    verifyPosixWorkbenchOwnership({
      platform: 'linux',
      hostExe: '/usr/share/antigravity/antigravity-app',
      hostPid: 1001,
      lsExe: '/usr/share/antigravity/resources/bin/language_server_linux_x64',
      lsPid: 1002,
      lsPpid: 9999,
    }),
    false,
  );
  assert.equal(
    verifyPosixWorkbenchOwnership({
      platform: 'darwin',
      hostExe: '/Applications/Antigravity.app/Contents/MacOS/Antigravity',
      hostPid: 2001,
      lsExe: '/Applications/Antigravity.app/Contents/Resources/bin/language_server_macos_arm64',
      lsPid: 2002,
      lsPpid: 2001,
    }),
    true,
  );
  assert.equal(
    verifyPosixWorkbenchOwnership({
      platform: 'darwin',
      hostExe: '/Applications/Antigravity.app/Contents/Frameworks/Antigravity Helper.app/Contents/MacOS/Antigravity Helper',
      hostPid: 2001,
      lsExe: '/Applications/Antigravity.app/Contents/Resources/bin/language_server_macos_arm64',
      lsPid: 2002,
      lsPpid: 2001,
    }),
    false,
  );

  // 4. Direct loopback JSON fetcher bypasses globalThis.fetch proxy hijacks
  const srv = http.createServer((req, res) => {
    if (req.url === '/json/list') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify([{ id: 't1', type: 'page' }]));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('simulated env proxy intercept');
  };
  try {
    const targets = await fetchLoopbackJsonDirect(`http://127.0.0.1:${port}/json/list`, 1500);
    assert.deepEqual(targets, [{ id: 't1', type: 'page' }]);
    await assert.rejects(fetchLoopbackJsonDirect('http://example.com:80/json/list', 500), /non_loopback_url/);
  } finally {
    globalThis.fetch = origFetch;
    await new Promise((r) => srv.close(r));
  }
});

test('v0.8.5 HUD lock prevents PID reuse across Windows, Linux, and macOS and reclaims stale/reused locks', async (t) => {
  const {
    HUD_LOCK_TTL_MS,
    evaluateHudLockOwner,
    isMatchingSidecarCommandLine,
    isSidecarProcessImageName,
    parseLinuxProcStatFields,
    parseMacPsProcessInfo,
    parseWin32ProcessInspection,
    startComposerHudBridge,
  } = await import('../sidecars/monitor/composer-hud-bridge.mjs');

  // 1. Image & command-line matchers across Windows / Linux / macOS
  assert.equal(isSidecarProcessImageName('Antigravity.exe'), true);
  assert.equal(isSidecarProcessImageName('node.exe'), true);
  assert.equal(isSidecarProcessImageName('/usr/share/antigravity/antigravity-app'), true);
  assert.equal(isSidecarProcessImageName('/Applications/Antigravity.app/Contents/MacOS/Antigravity'), true);
  assert.equal(isSidecarProcessImageName('svchost.exe'), false);
  assert.equal(isSidecarProcessImageName('systemd'), false);
  assert.equal(
    isMatchingSidecarCommandLine('"D:\\FixtureApps\\Antigravity\\Antigravity.exe" --import=file:///D:/FixtureProfile/.gemini/antigravity/lib/node_modules/sidecar_sdk/register_loader.js main.mjs'),
    true,
  );
  assert.equal(isMatchingSidecarCommandLine('/usr/bin/node /opt/fixture-home/.gemini/config/plugins/agy-family-control/sidecars/monitor/main.mjs'), true);
  assert.equal(isMatchingSidecarCommandLine('node vite.js'), false);

  const nowMs = 1_800_000_000_000;

  // 2. Windows: PID 3236 reused by svchost.exe (Issue #3 exact scenario) -> immediately reclaimed
  const winSvchost = parseWin32ProcessInspection(
    JSON.stringify({ exists: true, cimOk: true, name: 'svchost.exe', cmd: '', hasCmd: false, startMs: nowMs - 2000 }),
  );
  assert.deepEqual(
    evaluateHudLockOwner({
      lockRecord: { pid: 3236, startedAtMs: nowMs - 5000 },
      processInfo: winSvchost,
      signalState: 'eperm',
      ownPid: 9999,
      ownUid: null,
      nowMs,
    }),
    { ownerAlive: false, reason: 'image_mismatch' },
  );

  // 3. Windows: PID reused by unrelated node.exe -> immediately reclaimed
  const winOtherNode = parseWin32ProcessInspection(
    JSON.stringify({ exists: true, cimOk: true, name: 'node.exe', cmd: 'node C:\\proj\\dev-server.js', hasCmd: true, startMs: nowMs - 3000 }),
  );
  assert.deepEqual(
    evaluateHudLockOwner({
      lockRecord: { pid: 3236, startedAtMs: nowMs - 5000, heartbeatMs: nowMs - 2000 },
      processInfo: winOtherNode,
      signalState: 'alive',
      ownPid: 9999,
      ownUid: null,
      nowMs,
    }),
    { ownerAlive: false, reason: 'cmdline_mismatch' },
  );

  // 4. Windows: PID reused by a newer Antigravity sidecar created AFTER lock -> reclaimed
  const winNewerSidecar = parseWin32ProcessInspection(
    JSON.stringify({
      exists: true,
      cimOk: true,
      name: 'Antigravity.exe',
      cmd: '"C:\\Antigravity.exe" --import=loader.js main.mjs',
      hasCmd: true,
      startMs: nowMs - 1000,
    }),
  );
  assert.deepEqual(
    evaluateHudLockOwner({
      lockRecord: { pid: 3236, startedAtMs: nowMs - 30_000, procStartMs: nowMs - 40_000, heartbeatMs: nowMs - 2000 },
      processInfo: winNewerSidecar,
      signalState: 'alive',
      ownPid: 9999,
      ownUid: null,
      nowMs,
    }),
    { ownerAlive: false, reason: 'start_time_mismatch' },
  );

  // 5. Windows: genuine live sidecar with fresh heartbeat -> respected; expired heartbeat (>60s) -> reclaimed
  const winRealSidecar = parseWin32ProcessInspection(
    JSON.stringify({
      exists: true,
      cimOk: true,
      name: 'Antigravity.exe',
      cmd: '"C:\\Antigravity.exe" --import=loader.js main.mjs',
      hasCmd: true,
      startMs: nowMs - 120_000,
    }),
  );
  assert.deepEqual(
    evaluateHudLockOwner({
      lockRecord: {
        pid: 3236,
        startedAtMs: nowMs - 115_000,
        procStartMs: nowMs - 120_000,
        procStartToken: `win32:${nowMs - 120_000}`,
        heartbeatMs: nowMs - 5_000,
      },
      processInfo: winRealSidecar,
      signalState: 'alive',
      ownPid: 9999,
      ownUid: null,
      nowMs,
    }),
    { ownerAlive: true, reason: 'confirmed_owner' },
  );
  assert.deepEqual(
    evaluateHudLockOwner({
      lockRecord: {
        pid: 3236,
        startedAtMs: nowMs - 115_000,
        procStartMs: nowMs - 120_000,
        heartbeatMs: nowMs - (HUD_LOCK_TTL_MS + 1000),
      },
      processInfo: winRealSidecar,
      signalState: 'alive',
      ownPid: 9999,
      ownUid: null,
      nowMs,
    }),
    { ownerAlive: false, reason: 'heartbeat_expired' },
  );

  // 6. Linux: /proc/<pid>/stat parser handles spaces/parens in comm, zombie state, UID mismatch & boot/starttime token
  const linuxStat = parseLinuxProcStatFields('4321 (Antigravity (Main)) S 1 4321 4321 0 -1 4194304 100 0 0 0 10 2 0 0 20 0 12 0 987654 12345 100');
  assert.deepEqual(linuxStat, { state: 'S', ppid: 1, startTicks: '987654', isZombie: false });
  const linuxZombie = parseLinuxProcStatFields('4321 (node) Z 1 4321 4321 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 987654 0 0');
  assert.equal(linuxZombie.isZombie, true);
  assert.deepEqual(
    evaluateHudLockOwner({
      lockRecord: { pid: 4321, procStartToken: 'linux:boot-a:111111', heartbeatMs: nowMs - 1000 },
      processInfo: {
        exists: true,
        uid: 1000,
        isZombie: false,
        name: '/usr/bin/node',
        cmdline: '/usr/bin/node /home/dev/.gemini/config/plugins/agy-family-control/sidecars/monitor/main.mjs',
        hasCmd: true,
        startMs: 0,
        procStartToken: 'linux:boot-b:987654',
      },
      signalState: 'alive',
      ownPid: 9999,
      ownUid: 1000,
      nowMs,
    }),
    { ownerAlive: false, reason: 'start_token_mismatch' },
  );
  assert.deepEqual(
    evaluateHudLockOwner({
      lockRecord: { pid: 4321, heartbeatMs: nowMs - 1000 },
      processInfo: {
        exists: true,
        uid: 0,
        isZombie: false,
        name: '/usr/bin/node',
        cmdline: '/usr/bin/node main.mjs',
        hasCmd: true,
        startMs: 0,
        procStartToken: 'linux:boot-a:987654',
      },
      signalState: 'eperm',
      ownPid: 9999,
      ownUid: 1000,
      nowMs,
    }),
    { ownerAlive: false, reason: 'uid_mismatch' },
  );

  // 7. macOS: LC_ALL=C ps parser & owner evaluation
  const macInfo = parseMacPsProcessInfo('501 S Mon Dec 21 10:00:00 2026 /Applications/Antigravity.app/Contents/MacOS/Antigravity --import=loader.js main.mjs');
  assert.equal(macInfo.uid, 501);
  assert.equal(macInfo.isZombie, false);
  assert.equal(macInfo.procStartToken, 'darwin:Mon Dec 21 10:00:00 2026');
  assert.deepEqual(
    evaluateHudLockOwner({
      lockRecord: { pid: 5555, procStartToken: 'darwin:Mon Dec 21 10:00:00 2026', heartbeatMs: nowMs - 1000 },
      processInfo: macInfo,
      signalState: 'alive',
      ownPid: 9999,
      ownUid: 501,
      nowMs,
    }),
    { ownerAlive: true, reason: 'confirmed_owner' },
  );
  assert.deepEqual(
    evaluateHudLockOwner({
      lockRecord: { pid: 5555, procStartToken: 'darwin:Sun Dec 20 09:00:00 2026', heartbeatMs: nowMs - 1000 },
      processInfo: macInfo,
      signalState: 'alive',
      ownPid: 9999,
      ownUid: 501,
      nowMs,
    }),
    { ownerAlive: false, reason: 'start_token_mismatch' },
  );

  // 8. Live integration: expired heartbeat TTL is reclaimed immediately on startup
  const dirExpired = makeTempDir('agy-hud-ttl-');
  const lockExpired = join(dirExpired, 'composer-hud.lock');
  writeFileSync(lockExpired, JSON.stringify({ pid: process.ppid, startedAtMs: Date.now() - 120_000, heartbeatMs: Date.now() - 90_000 }));
  const bridgeExpired = startComposerHudBridge({
    pluginDataDir: dirExpired,
    pluginRootDir: dirExpired,
    userDataDir: join(dirExpired, 'Antigravity'),
    env: { APPDATA: dirExpired },
    disableBackgroundSync: true,
    getHudPayload: () => ({ summary: { personalBypass: true } }),
  });
  t.after(() => { bridgeExpired.stop(); rmSync(dirExpired, { recursive: true, force: true }); });
  assert.notEqual(bridgeExpired.getStatus().hudReason, 'waiting_for_previous_sidecar');
  const reclaimed = JSON.parse(readFileSync(lockExpired, 'utf8'));
  assert.equal(reclaimed.pid, process.pid);
  assert.equal(typeof reclaimed.heartbeatMs, 'number');
  assert.equal(typeof reclaimed.token, 'string');

  // 9. Live integration: PID reused by a live non-sidecar process is automatically reclaimed on first retry
  const dirReused = makeTempDir('agy-hud-reused-');
  const decoy = spawn(process.execPath, ['-e', 'setInterval(() => {}, 5000)'], { stdio: 'ignore', windowsHide: true });
  t.after(() => {
    try { decoy.kill(); } catch {}
  });
  const lockReused = join(dirReused, 'composer-hud.lock');
  writeFileSync(lockReused, JSON.stringify({ pid: decoy.pid, startedAtMs: Date.now() - 2000 }));
  const bridgeReused = startComposerHudBridge({
    pluginDataDir: dirReused,
    pluginRootDir: dirReused,
    userDataDir: join(dirReused, 'Antigravity'),
    env: { APPDATA: dirReused },
    disableBackgroundSync: true,
    getHudPayload: () => ({ summary: { personalBypass: true } }),
  });
  t.after(() => { bridgeReused.stop(); rmSync(dirReused, { recursive: true, force: true }); });
  for (let i = 0; i < 80 && bridgeReused.getStatus().hudReason === 'waiting_for_previous_sidecar'; i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.notEqual(
    bridgeReused.getStatus().hudReason,
    'waiting_for_previous_sidecar',
    'Bridge must reclaim lock held by a live non-sidecar decoy process without hanging',
  );
  assert.equal(JSON.parse(readFileSync(lockReused, 'utf8')).pid, process.pid);
});

test('node-ops-ci Tasks 6/7/8: CLI POSIX HOME-first precedence, install.sh multi-node/Zip-Slip/self-uninstall, and release supply-chain parity', async (t) => {
  // Task 6: CLI state HOME-first precedence on POSIX/WSL2 vs USERPROFILE-first on win32
  const {
    getUserHome,
    resolveAuditLogPath,
    resolveCanonicalStateDir,
    resolveLegacyPluginDataDirs,
    resolvePluginInstallDir,
  } = await import('../packages/cli/src/state.mjs');

  const winProfile = ['C:', 'Users', 'win_fixture'].join('\\');
  const winLocalAppData = [winProfile, 'AppData', 'Local'].join('\\');
  const mixedEnv = {
    HOME: '/home/wsluser',
    USERPROFILE: winProfile,
    LOCALAPPDATA: winLocalAppData,
    XDG_STATE_HOME: '/home/wsluser/.state',
  };
  assert.equal(getUserHome(mixedEnv, 'linux'), '/home/wsluser');
  assert.equal(getUserHome(mixedEnv, 'darwin'), '/home/wsluser');
  assert.equal(getUserHome(mixedEnv, 'win32'), winProfile);
  assert.equal(
    getUserHome({ USERPROFILE: winProfile }, 'linux') === winProfile,
    false,
    'POSIX/WSL2 must not fall back to leaked Windows USERPROFILE when HOME is unset',
  );
  assert.equal(resolveCanonicalStateDir(mixedEnv, 'linux'), '/home/wsluser/.state/agy-family-control');
  assert.equal(
    resolveCanonicalStateDir(mixedEnv, 'darwin'),
    '/home/wsluser/Library/Application Support/agy-family-control/state',
  );
  assert.ok(resolveLegacyPluginDataDirs(mixedEnv, 'linux')[0].startsWith('/home/wsluser/.gemini/'));
  assert.ok(resolvePluginInstallDir({ env: mixedEnv, platform: 'linux' }).startsWith('/home/wsluser/.gemini/'));
  assert.equal(
    resolveAuditLogPath(mixedEnv, 'linux'),
    '/home/wsluser/.state/agy-family-control/audit/outbound-audit.jsonl',
  );

  // Task 8: ci.yml & install-from-release.ps1 supply-chain contract
  const ciText = readFileSync(CI_YML, 'utf8');
  assert.ok(ciText.includes('agy-family-control-portable.tar.gz'));
  assert.ok(ciText.includes('RELEASE_SIGNING_PRIVATE_KEY_PEM'));
  assert.ok(ciText.includes('SHA256SUMS.txt.sig'));
  assert.ok(ciText.includes('SHA256SUMS.txt*'));
  const psRelText = readFileSync(INSTALL_RELEASE_PS1, 'utf8');
  assert.ok(psRelText.includes('[switch]$VerifyAttestation'));
  assert.ok(psRelText.includes('AGY_FC_RELEASE_PUBKEY_SPKI_B64'));
  assert.ok(psRelText.includes('attestation verify'));

  // Task 7 & 8: Live bash tests for scripts/install.sh
  const bash = IS_WIN ? join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe') : 'bash';
  if (IS_WIN && !existsSync(bash)) return t.skip('Git Bash unavailable');

  const tmp = makeTempDir('agy-fc-install-sh-ops-');
  t.after(() => rmSync(tmp, { recursive: true, force: true }));

  // 7a) Multi-node probe skips older node 20.11.0 first on PATH and picks real Node >= 22.5.0
  const fakeOldBin = join(tmp, 'old-bin');
  mkdirSync(fakeOldBin, { recursive: true });
  writeFileSync(join(fakeOldBin, 'node'), '#!/usr/bin/env sh\necho 20.11.0\n', { mode: 0o755 });
  const fixture = join(tmp, 'src-fixture');
  mkdirSync(fixture, { recursive: true });
  stageValidPluginFixture(fixture);
  const targetDir = join(tmp, 'installed-plugin');
  const dataDir = join(tmp, 'installed-data');

  const multiNodeRes = spawnSync(
    bash,
    ['--noprofile', '--norc', INSTALL_SH, '--source', fixture, '--target', `${targetDir}///`, '--data-dir', `${dataDir}/`, '--force'],
    {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${fakeOldBin}:${dirname(process.execPath)}:${process.env.PATH || ''}` },
      timeout: 30_000,
    },
  );
  assert.equal(multiNodeRes.status, 0, `install.sh failed:\n${multiNodeRes.stdout}\n${multiNodeRes.stderr}`);
  assert.ok(multiNodeRes.stdout.includes(`"${targetDir}/install.sh" --uninstall`), `Expected clean uninstall hint in:\n${multiNodeRes.stdout}`);
  assert.equal(existsSync(join(targetDir, 'install.sh')), true, 'install.sh must be copied into TARGET_DIR');

  // 7b) Self-uninstall directly from ${TARGET_DIR}/install.sh removes TARGET_DIR cleanly
  const uninstRes = spawnSync(
    bash,
    ['--noprofile', '--norc', join(targetDir, 'install.sh'), '--uninstall', '--target', `${targetDir}//`, '--data-dir', dataDir, '--purge-data'],
    { encoding: 'utf8', timeout: 20_000 },
  );
  assert.equal(uninstRes.status, 0, `self-uninstall failed:\n${uninstRes.stdout}\n${uninstRes.stderr}`);
  assert.equal(existsSync(targetDir), false);

  // 7c) Zip-Slip precheck rejects unsafe tar.gz and zip archives before extraction
  const pyCheck = spawnSync('python3', ['--version'], { encoding: 'utf8' });
  if (pyCheck.status === 0) {
    // Craft genuine traversal members via Python tarfile (GNU tar strips ../ at creation time)
    for (const badMember of ['../escape.txt', '/etc/escape.txt', 'dir\\\\escape.txt']) {
      const badTar = join(tmp, `evil-${badMember.replace(/[^a-z0-9]/gi, '_')}.tar.gz`);
      spawnSync(
        'python3',
        [
          '-c',
          'import io,sys,tarfile; tf=tarfile.open(sys.argv[1],"w:gz"); ti=tarfile.TarInfo(sys.argv[2]); ti.size=1; tf.addfile(ti,io.BytesIO(b"x")); tf.close()',
          badTar,
          badMember,
        ],
        { encoding: 'utf8' },
      );
      const badTarHash = createHash('sha256').update(readFileSync(badTar)).digest('hex');
      const tarSums = join(tmp, 'TAR_SHA256SUMS.txt');
      writeFileSync(tarSums, `${badTarHash}  ${badTar.split(/[\\/]/).pop()}\n`);
      const badTarRes = spawnSync(
        bash,
        ['--noprofile', '--norc', INSTALL_SH, '--archive', badTar, '--checksums', tarSums, '--target', join(tmp, 't1'), '--data-dir', join(tmp, 'd1')],
        { encoding: 'utf8', timeout: 15_000 },
      );
      assert.notEqual(badTarRes.status, 0, `Expected tar member '${badMember}' to be rejected`);
      assert.match(badTarRes.stderr, /Unsafe archive entry/i);
    }

    for (const badMember of ['../escape.txt', '/etc/escape.txt', 'dir\\\\escape.txt']) {
      const badZip = join(tmp, `evil-${badMember.replace(/[^a-z0-9]/gi, '_')}.zip`);
      spawnSync(
        'python3',
        ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr(sys.argv[2],"x"); z.close()', badZip, badMember],
      );
      const badZipHash = createHash('sha256').update(readFileSync(badZip)).digest('hex');
      const zipSums = join(tmp, 'ZIP_SHA256SUMS.txt');
      writeFileSync(zipSums, `${badZipHash}  ${badZip.split(/[\\/]/).pop()}\n`);
      const badZipRes = spawnSync(
        bash,
        ['--noprofile', '--norc', INSTALL_SH, '--archive', badZip, '--checksums', zipSums, '--target', join(tmp, 't2'), '--data-dir', join(tmp, 'd2')],
        { encoding: 'utf8', timeout: 15_000 },
      );
      assert.notEqual(badZipRes.status, 0, `Expected zip member '${badMember}' to be rejected`);
      assert.match(badZipRes.stderr + badZipRes.stdout, /Unsafe (archive|zip) entry/i);
    }
  }

  // 8a) Ed25519 signature verification in install.sh accepts valid sig and rejects tampered sig
  const { generateKeyPairSync, sign } = await import('node:crypto');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pubSpkiB64 = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const sigFixtureArchive = join(tmp, 'sigtest.bin');
  writeFileSync(sigFixtureArchive, 'hello-supply-chain');
  const sigArchiveHash = createHash('sha256').update('hello-supply-chain').digest('hex');
  const sumsFile = join(tmp, 'SIG_SHA256SUMS.txt');
  const sumsBytes = Buffer.from(`${sigArchiveHash}  sigtest.bin\n`, 'utf8');
  writeFileSync(sumsFile, sumsBytes);
  const sigFile = `${sumsFile}.sig`;
  writeFileSync(sigFile, sign(null, sumsBytes, privateKey).toString('base64') + '\n', 'utf8');

  const sigOk = spawnSync(
    bash,
    ['--noprofile', '--norc', INSTALL_SH, '--archive', sigFixtureArchive, '--checksums', sumsFile, '--sig', sigFile, '--target', join(tmp, 't3'), '--data-dir', join(tmp, 'd3')],
    { encoding: 'utf8', env: { ...process.env, AGY_FC_RELEASE_PUBKEY_SPKI_B64: pubSpkiB64 }, timeout: 15_000 },
  );
  // Stops at unsupported format AFTER verifying Ed25519 signature and SHA-256
  assert.match(sigOk.stdout + sigOk.stderr, /Ed25519 signature verified OK/);
  assert.match(sigOk.stdout + sigOk.stderr, /SHA-256 verified OK/);

  writeFileSync(sigFile, Buffer.alloc(64, 0xaa).toString('base64') + '\n', 'utf8');
  const sigBad = spawnSync(
    bash,
    ['--noprofile', '--norc', INSTALL_SH, '--archive', sigFixtureArchive, '--checksums', sumsFile, '--sig', sigFile, '--target', join(tmp, 't4'), '--data-dir', join(tmp, 'd4')],
    { encoding: 'utf8', env: { ...process.env, AGY_FC_RELEASE_PUBKEY_SPKI_B64: pubSpkiB64 }, timeout: 15_000 },
  );
  assert.notEqual(sigBad.status, 0);
  assert.match(sigBad.stderr, /Ed25519 signature verification FAILED/);
});
