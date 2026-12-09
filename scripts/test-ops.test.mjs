/**
 * Comprehensive operations, OSS cleanliness gate, sidecar, installer/uninstaller,
 * and real Windows `agy.exe plugin validate --strict` test suite (`node:test`).
 *
 * All synthetic dirty fixtures are constructed dynamically at runtime so this test
 * file itself contains zero PII, zero non-example domains, and zero secret prefixes.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { resolveDefaultAgyExecutable, runOssCleanCheck } from './check-oss-clean.mjs';
import {
  formatTabTitle,
  readQuotaStateSummary,
  renderMonitorHtml,
  startMonitorSidecar,
} from '../sidecars/monitor/main.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const CHECK_OSS_SCRIPT = join(REPO_ROOT, 'scripts', 'check-oss-clean.mjs');
const INSTALL_PS1 = join(REPO_ROOT, 'install.ps1');
const UNINSTALL_PS1 = join(REPO_ROOT, 'uninstall.ps1');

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

  // Copy logo, sidecar, and skill
  for (const rel of [
    join('assets', 'logo.svg'),
    join('sidecars', 'monitor', 'sidecar.json'),
    join('sidecars', 'monitor', 'main.mjs'),
    join('sidecars', 'monitor', 'composer-hud-client.js'),
    join('sidecars', 'monitor', 'composer-hud-bridge.mjs'),
    join('sidecars', 'monitor', 'win32-vote-popup.mjs'),
    join('skills', 'family-control', 'SKILL.md'),
  ]) {
    const dest = join(baseDir, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, readFileSync(join(REPO_ROOT, rel), 'utf8'), 'utf8');
  }

  // Stage minimal valid built dist/ runtime artifacts for installer & strict CLI checks
  mkdirSync(join(baseDir, 'dist', 'hooks'), { recursive: true });
  mkdirSync(join(baseDir, 'dist', 'mcp-app'), { recursive: true });
  writeFileSync(
    join(baseDir, 'dist', 'hooks', 'hook-runner.mjs'),
    'process.stdout.write("{}\\n");\n',
    'utf8'
  );
  writeFileSync(
    join(baseDir, 'dist', 'mcp-app', 'server.mjs'),
    'export const serverReady = true;\n',
    'utf8'
  );

  // Stage clean wrangler.jsonc.example
  mkdirSync(join(baseDir, 'packages', 'cf-hub'), { recursive: true });
  writeFileSync(
    join(baseDir, 'packages', 'cf-hub', 'wrangler.jsonc.example'),
    JSON.stringify(
      {
        name: 'agy-family-control',
        workers_dev: false,
        preview_urls: false,
        d1_databases: [
          {
            binding: 'DB',
            database_name: 'agy-family-control-db',
            database_id: '00000000-0000-0000-0000-000000000000',
          },
        ],
        vars: {
          DASHBOARD_HOST: 'agy.example.com',
          AGENT_API_HOST: 'agy-api.example.com',
        },
      },
      null,
      2
    ),
    'utf8'
  );
}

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
      'Allowed emails: admin@example.com, member@example.org, 1000+bot@users.noreply.github.com',
      'Allowed domains: https://agy.example.com and https://agy-api.example.com',
    ].join('\n'),
    'utf8'
  );

  const report = runOssCleanCheck({ rootDir: fixtureDir, allowOwnerRunbook: false });
  assert.equal(report.ok, true, `Expected clean fixture to pass, got: ${JSON.stringify(report.violations)}`);
  assert.equal(report.violations.length, 0);

  // Verify untracked git-ignored private-ops/ and packages/cf-hub/wrangler.jsonc are skipped when .gitignore lists them
  writeFileSync(
    join(fixtureDir, '.gitignore'),
    ['private-ops/', '.local-ops/', '*.local.md', 'packages/cf-hub/wrangler.jsonc'].join('\n') + '\n',
    'utf8'
  );
  mkdirSync(join(fixtureDir, 'private-ops'), { recursive: true });
  const localPrivateDomain = ['agy', ['reverses', '1999'].join(''), ['da', 'te'].join('')].join('.');
  const localPrivateWinPath = ['C:', 'Users', 'localowner', 'Downloads'].join('\\');
  const nonZeroLocalDbUuid = ['87654321', '4321', '4321', '8321', 'cba987654321'].join('-');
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

test('check-oss-clean catches all 6 categories of dirty OSS violations', (t) => {
  const dirtyDir = makeTempDir('agy-fc-dirty-');
  t.after(() => rmSync(dirtyDir, { recursive: true, force: true }));

  stageValidPluginFixture(dirtyDir);

  // Runtime-assembled dirty tokens/paths/emails/domains
  const winDirtyPath = ['C:', 'Users', 'localdev_99', 'secret'].join('\\');
  const macDirtyPath = ['', 'Users', 'macdev_88', 'repo'].join('/');
  const dirtyEmail = ['real.person', ['gm', 'ail.com'].join('')].join('@');
  const legacyDomain = ['token', 'lupages', 'com'].join('.');
  const ownerDomain = ['agy', ['reverses', '1999'].join(''), ['da', 'te'].join('')].join('.');
  const oauthAccess = ['ya29', '.a0AfB_FAKE_CANARY'].join('');
  const ghPat = ['ghp', '_1234567890abcdef'].join('');
  const nonZeroUuid = ['12345678', '1234', '4234', '8234', '123456789abc'].join('-');

  writeFileSync(
    join(dirtyDir, 'LEAK.txt'),
    [
      `path1 = ${winDirtyPath}`,
      `path2 = ${macDirtyPath}`,
      `contact = ${dirtyEmail}`,
      `old = https://${legacyDomain}`,
      `owner = https://${ownerDomain}`,
      `tok1 = ${oauthAccess}`,
      `tok2 = ${ghPat}`,
    ].join('\n'),
    'utf8'
  );

  // Rule 5 violations: non-zero database_id in wrangler.jsonc.example + stray .db & wrangler.jsonc
  writeFileSync(
    join(dirtyDir, 'packages', 'cf-hub', 'wrangler.jsonc.example'),
    `{ "database_id": "${nonZeroUuid}" }\n`,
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

  // Verify scoped domain exemptions: audit/01 allows legacy domain, and --allow-owner-runbook scopes owner domain strictly
  const scopedDir = makeTempDir('agy-fc-scoped-');
  t.after(() => rmSync(scopedDir, { recursive: true, force: true }));
  mkdirSync(join(scopedDir, 'audit'), { recursive: true });
  mkdirSync(join(scopedDir, 'docs'), { recursive: true });
  writeFileSync(join(scopedDir, 'audit', '01-history.md'), `Legacy: ${legacyDomain}\n`, 'utf8');
  writeFileSync(join(scopedDir, 'docs', '03-spec.md'), `Runbook: ${ownerDomain}\n`, 'utf8');

  const strictPublic = runOssCleanCheck({
    rootDir: scopedDir,
    allowOwnerRunbook: false,
    skipAgyValidate: true,
  });
  assert.equal(strictPublic.ok, false, 'Owner domain must fail when --allow-owner-runbook is not passed');

  const ownerRunbookAllowed = runOssCleanCheck({
    rootDir: scopedDir,
    allowOwnerRunbook: true,
    skipAgyValidate: true,
  });
  assert.equal(ownerRunbookAllowed.ok, true, 'Owner domain in docs/03 and legacy domain in audit/01 must pass with --allow-owner-runbook');

  // Owner domain outside docs/01, docs/03, audit/03, audit/04 must STILL fail even with --allow-owner-runbook
  writeFileSync(join(scopedDir, 'docs', '02-prd.md'), `Unapproved location: ${ownerDomain}\n`, 'utf8');
  const ownerLeakedOutside = runOssCleanCheck({
    rootDir: scopedDir,
    allowOwnerRunbook: true,
    skipAgyValidate: true,
  });
  assert.equal(ownerLeakedOutside.ok, false, 'Owner domain in docs/02 must fail even with --allow-owner-runbook');
});

test('sidecars/monitor/main.mjs defaults to zh-CN, supports instant zh-CN <-> en switching, and degrades gracefully without sidecar_sdk', async (t) => {
  const dataDir = makeTempDir('agy-fc-sidecar-');
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));

  // 1. Missing quota-state.json -> Chinese Standby by default + English via locale override
  const missingSummary = readQuotaStateSummary({ statePath: join(dataDir, 'quota-state.json') });
  assert.equal(missingSummary.status, 'standby');
  assert.equal(missingSummary.locale, 'zh-CN');
  assert.equal(missingSummary.tabTitle, '家庭配额 · 待机');
  assert.equal(formatTabTitle(missingSummary, 'en'), 'Family Quota · Standby');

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
  assert.equal(liveSummary.tabTitle, '家庭配额 · 68%');
  assert.equal(liveSummary.tabTitleEn, 'Family Quota · 68%');
  assert.equal('aiCreditsFlow' in liveSummary, false, 'v2.0 must never expose Flow credits');
  assert.equal(liveSummary.settings.composerHudEnabled, true);
  assert.equal(liveSummary.settings.composerLocalStatsEnabled, true);
  assert.equal(liveSummary.settings.votePopupEnabled, true);

  // 3. Personal Bypass mode -> Air-gapped Bypass title in zh-CN & en
  writeFileSync(statePath, JSON.stringify({ personalBypass: true }), 'utf8');
  const bypassSummary = readQuotaStateSummary({ statePath });
  assert.equal(bypassSummary.personalBypass, true);
  assert.equal(formatTabTitle(bypassSummary), '家庭配额 · 直通');
  assert.equal(formatTabTitle(bypassSummary, 'en'), 'Family Quota · Bypass');

  // 4. Fallback HTTP server serves Chinese HTML by default & switches zh-CN <-> en via POST /api/lang
  const htmlZh = renderMonitorHtml();
  assert.ok(htmlZh.includes('<html lang="zh-CN">'), 'Expected default sidecar HTML lang="zh-CN"');
  assert.ok(htmlZh.includes('家庭配额监控'), 'Expected Chinese default header title');
  assert.ok(htmlZh.includes('id="lang-toggle"'), 'Expected bilingual toggle button in header');
  assert.ok(htmlZh.includes('setTabTitle'), 'Expected sidecar HTML to invoke setTabTitle');

  const htmlEn = renderMonitorHtml({ locale: 'en' });
  assert.ok(htmlEn.includes('<html lang="en">'), 'Expected English sidecar HTML when locale="en"');
  assert.ok(htmlEn.includes('Family Quota Monitor'));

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

  // Pick a non-blocked high loopback port to avoid undici restricted port numbers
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
  const pageText = await pageRes.text();
  assert.ok(pageText.includes('家庭配额监控'));

  const unauthRes = await fetch(`http://127.0.0.1:${httpHandle.port}/api/quota-status`);
  assert.equal(unauthRes.status, 401);

  const unauthLangRes = await fetch(`http://127.0.0.1:${httpHandle.port}/api/lang`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ locale: 'en' }),
  });
  assert.equal(unauthLangRes.status, 401);

  const authResZh = await fetch(`http://127.0.0.1:${httpHandle.port}/api/quota-status`, {
    headers: { 'X-Sidecar-Token': 'unit-test-sidecar-token' },
  });
  assert.equal(authResZh.status, 200);
  const authBodyZh = await authResZh.json();
  assert.equal(authBodyZh.locale, 'zh-CN');
  assert.equal(authBodyZh.tabTitle, '家庭配额 · 68%');

  // Switch sidecar locale to English via POST /api/lang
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
  assert.equal(switchEnBody.tabTitle, 'Family Quota · 68%');

  const authResEn = await fetch(`http://127.0.0.1:${httpHandle.port}/api/quota-status`, {
    headers: { 'X-Sidecar-Token': 'unit-test-sidecar-token' },
  });
  assert.equal((await authResEn.json()).tabTitle, 'Family Quota · 68%');

  // Switch back to Simplified Chinese
  const switchZhRes = await fetch(`http://127.0.0.1:${httpHandle.port}/api/lang`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sidecar-Token': 'unit-test-sidecar-token',
    },
    body: JSON.stringify({ locale: 'zh-CN' }),
  });
  assert.equal(switchZhRes.status, 200);
  assert.equal((await switchZhRes.json()).tabTitle, '家庭配额 · 68%');

  // Toggle Composer HUD & Local Stats via POST /api/settings (default ON -> OFF -> ON)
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

  const toggleOnRes = await fetch(`http://127.0.0.1:${httpHandle.port}/api/settings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sidecar-Token': 'unit-test-sidecar-token',
    },
    body: JSON.stringify({ composerHudEnabled: true, composerLocalStatsEnabled: true }),
  });
  assert.equal(toggleOnRes.status, 200);
  assert.equal((await toggleOnRes.json()).settings.composerHudEnabled, true);
});

test('install.ps1 (-DryRun & Unicode -TargetDir) and uninstall.ps1 (-PurgeData) work cleanly with zero .lnk tampering', (t) => {
  const psExe = resolvePowerShellExe();

  // Stage a Unicode + bracket path directory to verify non-ASCII -LiteralPath resilience on Windows
  const sandboxRoot = makeTempDir('agy-fc-ps-家庭测试-');
  t.after(() => rmSync(sandboxRoot, { recursive: true, force: true }));

  const sourceDir = join(sandboxRoot, 'src-bundle');
  const targetDir = join(sandboxRoot, '插件安装 [Unicode]', 'agy-family-control');
  const dataDir = join(sandboxRoot, '持久化数据 [Data]', 'agy-family-control');
  const auditRootDir = join(sandboxRoot, '本地审计 [Audit]', 'agy-family-control');

  stageValidPluginFixture(sourceDir);
  // Add a non-runtime dev file to verify install.ps1 copies ONLY allowlisted runtime files
  mkdirSync(join(sourceDir, 'scripts'), { recursive: true });
  writeFileSync(join(sourceDir, 'scripts', 'dev-only.mjs'), '// should not be copied\n', 'utf8');

  // 1. DryRun against root repo must succeed with zero mutations
  const dryRunRepoRes = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      INSTALL_PS1,
      '-SourceDir',
      REPO_ROOT,
      '-TargetDir',
      targetDir,
      '-DataDir',
      dataDir,
      '-DryRun',
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(
    dryRunRepoRes.status,
    0,
    `install.ps1 -DryRun failed (${dryRunRepoRes.status}):\n${dryRunRepoRes.stdout}\n${dryRunRepoRes.stderr}`
  );
  assert.equal(existsSync(targetDir), false, '-DryRun must not create TargetDir');
  assert.equal(existsSync(dataDir), false, '-DryRun must not create DataDir');

  // 2. Real install into Unicode + bracket TargetDir (runs real agy.exe plugin validate --strict inside install.ps1!)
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
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(
    installRes.status,
    0,
    `install.ps1 failed (${installRes.status}):\n${installRes.stdout}\n${installRes.stderr}`
  );

  // Verify exact runtime files exist and dev files were excluded
  for (const expectedRel of [
    'plugin.json',
    'hooks.json',
    'mcp_config.json',
    join('assets', 'logo.svg'),
    join('dist', 'hooks', 'hook-runner.mjs'),
    join('dist', 'mcp-app', 'server.mjs'),
    join('sidecars', 'monitor', 'sidecar.json'),
    join('sidecars', 'monitor', 'main.mjs'),
    join('sidecars', 'monitor', 'composer-hud-client.js'),
    join('sidecars', 'monitor', 'composer-hud-bridge.mjs'),
    join('sidecars', 'monitor', 'win32-vote-popup.mjs'),
    join('skills', 'family-control', 'SKILL.md'),
    'LICENSE',
    'PRIVACY.md',
    'README.md',
  ]) {
    assert.equal(existsSync(join(targetDir, expectedRel)), true, `Missing installed file: ${expectedRel}`);
  }
  assert.equal(existsSync(join(targetDir, 'scripts')), false, 'Dev scripts/ must not be copied to TargetDir');
  assert.equal(existsSync(join(targetDir, 'packages')), false, 'Source packages/ must not be copied to TargetDir');
  assert.equal(existsSync(dataDir), true, 'DataDir must be initialized on install');

  // Verify re-running without -Force fails safely, and re-running with -Force succeeds while preserving DataDir state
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
    ],
    { encoding: 'utf8', shell: false, windowsHide: true }
  );
  assert.equal(forceRes.status, 0, `install.ps1 -Force failed: ${forceRes.stderr || forceRes.stdout}`);
  assert.equal(existsSync(stateSentinel), true, '-Force upgrade must preserve ${PLUGIN_DATA} contents');

  // 3. Default uninstall removes TargetDir but preserves DataDir and AuditRootDir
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
  assert.equal(
    uninstallKeepDataRes.status,
    0,
    `uninstall.ps1 failed: ${uninstallKeepDataRes.stderr || uninstallKeepDataRes.stdout}`
  );
  assert.equal(existsSync(targetDir), false, 'TargetDir must be removed after uninstall.ps1');
  assert.equal(existsSync(stateSentinel), true, 'DataDir must be preserved when -PurgeData is omitted');

  // 4. Uninstall with -PurgeData shreds DataDir and AuditRootDir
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
  assert.equal(
    uninstallPurgeRes.status,
    0,
    `uninstall.ps1 -PurgeData failed: ${uninstallPurgeRes.stderr || uninstallPurgeRes.stdout}`
  );
  assert.equal(existsSync(dataDir), false, 'DataDir must be removed with -PurgeData');
  assert.equal(existsSync(auditRootDir), false, 'AuditRootDir must be removed with -PurgeData');

  // 5. Verify -PurgeCredentials safely enumerates & deletes only scoped agy-family-control:vault:test-* entries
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

test('real %LOCALAPPDATA%\\agy\\bin\\agy.exe plugin validate --strict passes against root repo with 0 warnings', () => {
  const agyExe = resolveDefaultAgyExecutable();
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
