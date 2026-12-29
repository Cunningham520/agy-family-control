import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { runCli } from '../src/cli.mjs';
import { CLI_VERSION, JOIN_PACKAGE_PREFIX, parseJoinPackageUri, resolveLegacyPluginDataDirs, resolveStateDir } from '../src/state.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BIN_PATH = resolve(__dirname, '..', 'bin', 'agy-family-control.mjs');

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function makeSyntheticJoinUri(overrides = {}) {
  const payload = {
    v: 1,
    endpointUrl: 'https://agy-api.example.com',
    dashboardUrl: 'https://agy.example.com',
    familyId: '11111111-2222-4333-8444-555555555555',
    enrollmentCode: 'FAM-JOIN-2026-OK',
    ...overrides,
  };
  return `${JOIN_PACKAGE_PREFIX}${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`;
}

async function captureCli(argv, ctxOverrides = {}) {
  let stdout = '';
  let stderr = '';
  const code = await runCli(argv, {
    ...ctxOverrides,
    writeOut: (s) => { stdout += s; },
    writeErr: (s) => { stderr += s; },
  });
  return { code, stdout, stderr };
}

test('CLI bin --version, --help, and unknown command handling', () => {
  const ver = spawnSync(process.execPath, [BIN_PATH, '--version'], { encoding: 'utf8', shell: false });
  assert.equal(ver.status, 0);
  assert.equal(ver.stdout.trim(), `agy-family-control v${CLI_VERSION}`);

  const help = spawnSync(process.execPath, [BIN_PATH, '--help'], { encoding: 'utf8', shell: false });
  assert.equal(help.status, 0);
  assert.ok(help.stdout.includes('status'));
  assert.ok(help.stdout.includes('doctor'));
  assert.ok(help.stdout.includes('join'));
  assert.ok(help.stdout.includes('deploy'));
  assert.ok(help.stdout.includes('open'));
  assert.ok(help.stdout.includes('host'));
  assert.ok(help.stdout.includes('install'));

  const bad = spawnSync(process.execPath, [BIN_PATH, 'nonexistent-cmd'], { encoding: 'utf8', shell: false });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Unknown command/);
});

test('status reports local-only standby and active quota buckets (JSON & text)', async (t) => {
  const dir = makeTempDir('agy-cli-status-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const emptyRes = await captureCli(['status', '--data-dir', dir, '--json']);
  assert.equal(emptyRes.code, 0);
  const emptyJson = JSON.parse(emptyRes.stdout);
  assert.equal(emptyJson.mode, 'local_only');
  assert.equal(emptyJson.enrolled, false);
  assert.deepEqual(emptyJson.buckets, []);

  writeFileSync(
    join(dir, 'config.json'),
    JSON.stringify({
      schemaVersion: 2,
      deviceId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      familyId: '11111111-2222-4333-8444-555555555555',
      hubApiBaseUrl: 'https://agy-api.example.com',
      dashboardBaseUrl: 'https://agy.example.com',
      zeroCreditBurnEnabled: true,
    }),
    'utf8'
  );
  writeFileSync(
    join(dir, 'quota-state.json'),
    JSON.stringify({
      mode: 'authorized_family',
      zeroCreditBurnLocked: false,
      buckets: [
        { bucketId: '3p-5h', remainingPpm: 620_000, resetAtMs: Date.now() + 3_600_000 },
        { bucketId: 'gemini-5h', remainingPpm: 910_000, resetAtMs: Date.now() + 7_200_000 },
        { bucketId: 'flow-credits', remainingPpm: 100_000 },
      ],
      peerActiveLeases: [{ leaseId: 'l1', expiresAtMs: Date.now() + 60_000, isOwnOtherDevice: false }],
    }),
    'utf8'
  );

  const liveRes = await captureCli(['status', '--data-dir', dir, '--json']);
  assert.equal(liveRes.code, 0);
  const live = JSON.parse(liveRes.stdout);
  assert.equal(live.enrolled, true);
  assert.equal(live.mode, 'authorized_family');
  assert.equal(live.peerLeaseCount, 1);
  assert.equal(live.buckets.length, 2, 'Flow bucket must be filtered out');
  assert.equal(live.buckets[0].remainingPercent, 62);
});

test('doctor verifies integrity-manifest.json SHA-256 and detects modified plugin files', async (t) => {
  const dir = makeTempDir('agy-cli-doctor-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const pluginDir = join(dir, 'plugin');
  const stateDir = join(dir, 'state');
  mkdirSync(pluginDir, { recursive: true });
  mkdirSync(stateDir, { recursive: true });

  const pluginJsonBytes = JSON.stringify({ name: 'agy-family-control', version: CLI_VERSION });
  writeFileSync(join(pluginDir, 'plugin.json'), pluginJsonBytes, 'utf8');
  const hash = createHash('sha256').update(Buffer.from(pluginJsonBytes, 'utf8')).digest('hex');
  writeFileSync(
    join(pluginDir, 'integrity-manifest.json'),
    JSON.stringify({ version: CLI_VERSION, files: { 'plugin.json': hash } }),
    'utf8'
  );

  const okRes = await captureCli(['doctor', '--target', pluginDir, '--data-dir', stateDir, '--json']);
  assert.equal(okRes.code, 0);
  const okReport = JSON.parse(okRes.stdout);
  const intCheck = okReport.checks.find((c) => c.id === 'plugin_integrity');
  assert.equal(intCheck?.status, 'ok');

  // Tamper with tracked file -> doctor must fail with error
  writeFileSync(join(pluginDir, 'plugin.json'), '{"name":"agy-family-control","version":"tampered"}', 'utf8');
  const badRes = await captureCli(['doctor', '--target', pluginDir, '--data-dir', stateDir, '--json']);
  assert.equal(badRes.code, 1);
  const badReport = JSON.parse(badRes.stdout);
  assert.equal(badReport.overallStatus, 'error');
  assert.equal(badReport.checks.find((c) => c.id === 'plugin_integrity')?.status, 'error');
});

test('join validates agy-join://v1/... URIs, rejects unsafe payloads, and stages host + pending-join.json', async (t) => {
  const dir = makeTempDir('agy-cli-join-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // Reject non-https and unexpected secret fields
  assert.throws(() => parseJoinPackageUri('https://example.com'), /agy-join:\/\/v1\//);
  assert.throws(() => parseJoinPackageUri(makeSyntheticJoinUri({ endpointUrl: 'http://agy-api.example.com' })), /https:\/\//);
  assert.throws(
    () => parseJoinPackageUri(makeSyntheticJoinUri({ familyPasskey: 'should-never-be-embedded' })),
    /Unexpected field/
  );

  const validUri = makeSyntheticJoinUri();
  const joinRes = await captureCli(['join', validUri, '--label', 'HomeHub', '--data-dir', dir, '--json']);
  assert.equal(joinRes.code, 0, joinRes.stderr);
  const parsed = JSON.parse(joinRes.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.label, 'HomeHub');
  assert.equal(parsed.passkeyRequiredOutOfBand, true);

  const staged = JSON.parse(readFileSync(join(dir, 'pending-join.json'), 'utf8'));
  assert.equal(staged.endpointUrl, 'https://agy-api.example.com');
  assert.equal('familyPasskey' in staged, false);

  // host ls / add / use / open --print / rm lifecycle
  const ls1 = await captureCli(['host', 'ls', '--data-dir', dir, '--json']);
  assert.equal(ls1.code, 0);
  assert.equal(JSON.parse(ls1.stdout).hosts.length, 1);

  const add2 = await captureCli([
    'host', 'add', 'WorkHub',
    '--api', 'https://work-api.example.org',
    '--dashboard', 'https://work.example.org',
    '--data-dir', dir,
    '--json',
  ]);
  assert.equal(add2.code, 0, add2.stderr);

  const openRes = await captureCli(['open', '--print', '--data-dir', dir]);
  assert.equal(openRes.code, 0);
  assert.equal(openRes.stdout.trim(), 'https://work.example.org');

  const use1 = await captureCli(['host', 'use', 'HomeHub', '--data-dir', dir, '--json']);
  assert.equal(use1.code, 0);
  const open1 = await captureCli(['open', '--print', '--data-dir', dir]);
  assert.equal(open1.stdout.trim(), 'https://agy.example.com');

  const rmRes = await captureCli(['host', 'rm', 'WorkHub', '--data-dir', dir, '--json']);
  assert.equal(rmRes.code, 0);
  const ls2 = await captureCli(['host', 'ls', '--data-dir', dir, '--json']);
  assert.equal(JSON.parse(ls2.stdout).hosts.length, 1);
});

test('deploy and install generate clean cross-OS plans for cloudflare, docker, node, win32, darwin, and linux', async () => {
  for (const target of ['cloudflare', 'docker', 'node']) {
    const res = await captureCli(['deploy', '--target', target, '--dry-run', '--json']);
    assert.equal(res.code, 0, `deploy --target ${target} failed: ${res.stderr}`);
    const body = JSON.parse(res.stdout);
    assert.equal(body.ok, true);
    assert.equal(body.target, target);
  }

  for (const platform of ['win32', 'darwin', 'linux']) {
    const res = await captureCli(['install', '--dry-run', '--force', '--json'], { platform });
    assert.equal(res.code, 0, `install --dry-run on ${platform} failed: ${res.stderr}`);
    const body = JSON.parse(res.stdout);
    assert.equal(body.ok, true);
    assert.equal(body.platform, platform);
    assert.equal(body.command, platform === 'win32' ? 'powershell.exe' : 'bash');
    assert.equal(existsSync(BIN_PATH), true);
  }
});

test('resolveStateDir redirects surface-scoped PLUGIN_DATA to canonical dir and handles empty canonical + populated legacy fallback', (t) => {
  const dir = makeTempDir('agy-cli-statedir-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const fakeHome = join(dir, 'home');
  const fakeLocalAppData = join(fakeHome, 'AppData', 'Local');
  const fakeCanonical = join(fakeLocalAppData, 'agy-family-control', 'state');
  const fakeLegacy = join(fakeHome, '.gemini', 'antigravity', 'plugin_data', 'agy-family-control');
  const fakeCliSurface = join(fakeHome, '.gemini', 'antigravity-cli', 'plugin_data', 'agy-family-control');
  const fakeIdeSurface = join(fakeHome, '.gemini', 'antigravity-ide', 'plugin_data', 'agy-family-control');
  const fakeAcpSurface = join(fakeHome, '.gemini', 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const fakeRemoteSurface = join(fakeHome, '.gemini', 'antigravity-remote', 'plugin_data', 'agy-family-control');
  const fakeT3CodeSlot = '0123456789abcdef'.repeat(4);
  const fakeT3CodeSurface = join(fakeHome, '.t3', 'userdata', 'providers', 'antigravity', fakeT3CodeSlot, 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const fakeT3CodeDevSurface = join(fakeHome, '.t3', 'dev', 'providers', 'antigravity', fakeT3CodeSlot, 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const fakeCustomGeminiAcp = join(dir, 'custom-gemini-home', 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const fakeOrcaSessionId = 'abcdef0123456789'.repeat(2);
  const fakeOrcaSessionSurface = join(fakeHome, '.config', 'orca', 'agy-sessions', fakeOrcaSessionId, 'plugin_data', 'agy-family-control');
  const fakeOrcaWinCrossDriveSurface = join(fakeHome, '.gemini', 'sessions', fakeOrcaSessionId, 'plugin_data', 'agy-family-control');
  const fakeOrcaChatAcpSurface = join(fakeHome, '.config', 'orca', 'antigravity-chat', 'antigravity-acp', 'plugin_data', 'agy-family-control');
  const customSandbox = join(dir, 'custom-sandbox');
  const tmpPluginDataSandbox = join(dir, 'tmp', 'plugin_data');
  const customNamedPluginData = join(dir, 'my-sandbox', 'plugin_data', 'agy-family-control');
  const badOrcaSessionSandbox = join(fakeHome, '.config', 'orca', 'agy-sessions', 'not-a-32-hex-id', 'plugin_data', 'agy-family-control');
  const overrideDir = join(dir, 'override-dir');
  const baseEnv = { USERPROFILE: fakeHome, HOME: fakeHome, LOCALAPPDATA: fakeLocalAppData };

  // resolveLegacyPluginDataDirs covers Desktop, CLI, IDE, ACP, and Remote-SSH
  const legacyDirs = resolveLegacyPluginDataDirs(baseEnv);
  assert.ok(legacyDirs.includes(fakeAcpSurface));
  assert.ok(legacyDirs.includes(fakeRemoteSurface));

  // Surface-scoped Desktop/CLI/IDE/ACP/Remote/T3 Code/Orca plugin_data env vars redirect to canonical dir
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeLegacy }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeCliSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeIdeSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, AGY_FC_PLUGIN_DATA: fakeAcpSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeRemoteSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeT3CodeSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, AGY_FC_PLUGIN_DATA: fakeT3CodeDevSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeCustomGeminiAcp }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeOrcaSessionSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeOrcaWinCrossDriveSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeOrcaChatAcpSurface }, platform: 'win32' }), fakeCanonical);
  assert.equal(
    resolveStateDir({
      env: { ...baseEnv, PLUGIN_DATA: 'C:\\TestHome\\.gemini\\sessions\\ABCDEF0123456789ABCDEF0123456789\\plugin_data\\agy-family-control\\' },
      platform: 'win32',
    }),
    fakeCanonical,
  );

  // Populated pre-v0.9.0 Remote-SSH / T3 Code dir is preserved when canonical & default legacy are empty (symlink-safe)
  mkdirSync(fakeRemoteSurface, { recursive: true });
  writeFileSync(join(fakeRemoteSurface, 'config.json'), '{}', 'utf8');
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeRemoteSurface }, platform: 'win32' }), resolve(fakeRemoteSurface));
  const symlinkedT3Parent = join(fakeHome, '.t3', 'dev', 'providers', 'antigravity', fakeT3CodeSlot, 'antigravity-acp', 'plugin_data');
  mkdirSync(symlinkedT3Parent, { recursive: true });
  symlinkSync(fakeRemoteSurface, fakeT3CodeDevSurface, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeT3CodeDevSurface }, platform: 'win32' }), fakeCanonical);

  // Empty canonical dir must not mask populated legacy dir (default legacy still precedes redirected dir)
  mkdirSync(fakeCanonical, { recursive: true });
  mkdirSync(fakeLegacy, { recursive: true });
  writeFileSync(join(fakeLegacy, 'config.json'), '{}', 'utf8');
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeCliSurface }, platform: 'win32' }), fakeLegacy);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeT3CodeSurface }, platform: 'win32' }), fakeLegacy);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeRemoteSurface }, platform: 'win32' }), fakeLegacy);

  // Once canonical has config.json or quota-state.json, canonical wins
  writeFileSync(join(fakeCanonical, 'quota-state.json'), '{}', 'utf8');
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeLegacy }, platform: 'win32' }), fakeCanonical);
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: fakeT3CodeSurface }, platform: 'win32' }), fakeCanonical);

  // Explicit overrides and custom non-surface PLUGIN_DATA sandboxes are preserved
  assert.equal(resolveStateDir({ env: { ...baseEnv, AGY_FC_DATA_DIR_OVERRIDE: overrideDir, PLUGIN_DATA: customSandbox }, platform: 'win32' }), resolve(overrideDir));
  assert.equal(resolveStateDir({ env: { ...baseEnv, AGY_FC_STATE_DIR: overrideDir, PLUGIN_DATA: fakeT3CodeSurface }, platform: 'win32' }), resolve(overrideDir));
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: customSandbox }, platform: 'win32' }), resolve(customSandbox));
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: tmpPluginDataSandbox }, platform: 'win32' }), resolve(tmpPluginDataSandbox));
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: customNamedPluginData }, platform: 'win32' }), resolve(customNamedPluginData));
  assert.equal(resolveStateDir({ env: { ...baseEnv, PLUGIN_DATA: badOrcaSessionSandbox }, platform: 'win32' }), resolve(badOrcaSessionSandbox));
});

test('overview isolates authorizations, denied hosts and offline hosts, without leaking credentials', async()=>{
  const {queryViews}=await import('../src/views.mjs');
  const hosts=['one','two','three','four'].map((label,i)=>({label,dashboardUrl:`https://${label}.example.test`,familyId:`${i}1111111-2222-4333-8444-555555555555`}));
  const views=await queryViews(hosts,async (_origin,id)=>'fcv1-'+id,async(url,init)=>{
    const id=init.headers['X-Agy-View-Family'];
    const host=hosts.find(h=>h.familyId===id);
    assert.equal(url,host.dashboardUrl+'/api/v1/dashboard/usage-preview');
    assert.equal(init.headers['X-Agy-View-Code'],'fcv1-'+id);
    assert.equal(init.redirect,'error');
    if(host.label==='three') throw new Error('offline');
    if(host.label==='four') return Response.json({familyId:hosts[0].familyId,buckets:[]});
    return Response.json({familyId:id,buckets:[],tokens:host.label==='one'?11:22,private:'forbidden'});
  });
  assert.deepEqual(views.map(v=>v.tokens??v.error),[11,22,'unavailable','scope_mismatch']);
  assert.doesNotMatch(JSON.stringify(views),/fcv1-|forbidden/);
});

test('doctor distinguishes the hook clock, a live idle sidecar and an unattached HUD',async t=>{
  const dir=makeTempDir('fc-cli-health-');
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:50}));
  writeFileSync(join(dir,'hook-heartbeat.json'),JSON.stringify({lastTriggeredAtMs:Date.now()-10000}));
  writeFileSync(join(dir,'sidecar-heartbeat.json'),JSON.stringify({pid:process.pid,heartbeatMs:Date.now()-3600000,hudAttached:false,hudReason:'no_eligible_workbench'}));
  const {stdout}=await captureCli(['doctor','--json','--data-dir',dir]);
  const checks=JSON.parse(stdout).checks;
  assert.match(checks.find(c => c.id === 'composer_hud').detail, /without an eligible workbench/);
  assert.deepEqual(['hook_heartbeat','sidecar_liveness','composer_hud'].map(id=>checks.find(c=>c.id===id).status),['ok','ok','warn']);
});

test('doctor local_ls_discovery probes antigravity-acp cli-server.json under GEMINI_HOME', async (t) => {
  const dir = makeTempDir('fc-cli-doctor-acp-');
  const srv = createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const port = await new Promise((resolvePort, reject) => {
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => resolvePort(srv.address().port));
  });
  t.after(async () => {
    await new Promise((r) => srv.close(r));
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const customGemini = join(dir, 't3-profile');
  const acpDaemonDir = join(customGemini, 'antigravity-acp', 'daemon');
  mkdirSync(acpDaemonDir, { recursive: true });
  writeFileSync(join(acpDaemonDir, 'cli-server.json'), JSON.stringify({ pid: process.pid, port }), 'utf8');

  const res = await captureCli(['doctor', '--json', '--data-dir', dir], {
    env: { USERPROFILE: dir, HOME: dir, GEMINI_HOME: customGemini },
  });
  const report = JSON.parse(res.stdout);
  const lsCheck = report.checks.find((c) => c.id === 'local_ls_discovery');
  assert.equal(lsCheck?.status, 'ok');
  assert.match(lsCheck?.detail ?? '', /1 healthy Language Server endpoint/);
});

test('enroll & join --enroll reject secret argv flags, support --stdin-json / 2-line --stdin / TTY hidden prompts, link T3 slots, doctor T3 OAuth single-vs-multi slot, and bundled dist/cli works', async (t) => {
  const { InMemoryVaultProvider } = await import('../../core/src/index.ts');
  const DIST_CLI_PATH = resolve(__dirname, '..', '..', '..', 'dist', 'cli', 'agy-family-control.mjs');
  const dir = makeTempDir('fc-cli-enroll-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const validUri = makeSyntheticJoinUri();
  const secretPasskey = 'FamilyPasskey2026UltraSafe!';

  // 1. Strictly REJECT --passkey, --family-key, --family-passkey, --code on argv (both enroll and join)
  for (const badFlag of [
    ['--passkey', secretPasskey],
    [`--passkey=${secretPasskey}`],
    ['--family-key', secretPasskey],
    ['--family-passkey', secretPasskey],
    ['--code', 'FAM-JOIN-2026-OK'],
  ]) {
    const r1 = await captureCli(['enroll', validUri, ...badFlag, '--data-dir', dir]);
    assert.equal(r1.code, 1, `enroll must reject ${badFlag[0]}`);
    assert.match(r1.stderr, /\[security\]/i);
    assert.equal(r1.stdout.includes(secretPasskey), false);

    const r2 = await captureCli(['join', validUri, '--enroll', ...badFlag, '--data-dir', dir]);
    assert.equal(r2.code, 1, `join must reject ${badFlag[0]}`);
    assert.match(r2.stderr, /\[security\]/i);
  }

  // 2. End-to-end enroll via --stdin-json with mock hub + T3 Code slot auto-linking
  const homeDir = join(dir, 'home');
  const pluginDir = join(homeDir, '.gemini', 'config', 'plugins', 'agy-family-control');
  const stateDir1 = join(dir, 'state-json');
  const t3Slot = 'c'.repeat(64);
  const t3SlotDir = join(homeDir, '.t3', 'userdata', 'providers', 'antigravity', t3Slot);
  mkdirSync(pluginDir, { recursive: true });
  mkdirSync(t3SlotDir, { recursive: true });
  mkdirSync(stateDir1, { recursive: true });
  writeFileSync(join(pluginDir, 'plugin.json'), JSON.stringify({ name: 'agy-family-control', version: CLI_VERSION }), 'utf8');
  writeFileSync(join(stateDir1, 'pending-join.json'), '{"version":1}', 'utf8');

  let enrollRequests = 0;
  const mockFetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('/api/v1/agent/enroll')) {
      enrollRequests += 1;
      return new Response(JSON.stringify({ enrolled: true, familyId: '11111111-2222-4333-8444-555555555555' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 404 });
  };

  const vault1 = new InMemoryVaultProvider();
  const jsonEnroll = await captureCli(
    ['enroll', '--stdin-json', '--data-dir', stateDir1, '--target', pluginDir, '--json'],
    {
      env: { HOME: homeDir, USERPROFILE: homeDir },
      isStdinTty: false,
      readStdin: async () =>
        JSON.stringify({
          joinPackage: validUri,
          familyPasskey: secretPasskey,
          deviceLabel: 'Headless-Linux-Box',
        }),
      fetchImpl: mockFetch,
      vaultProvider: vault1,
    },
  );
  assert.equal(jsonEnroll.code, 0, jsonEnroll.stderr);
  assert.equal(jsonEnroll.stdout.includes(secretPasskey), false, 'Passkey must never appear in stdout');
  assert.equal(jsonEnroll.stderr.includes(secretPasskey), false, 'Passkey must never appear in stderr');
  const jsonOut = JSON.parse(jsonEnroll.stdout);
  assert.equal(jsonOut.ok, true);
  assert.equal(jsonOut.enrolled, true);
  assert.equal(jsonOut.deviceLabel, 'Headless-Linux-Box');
  assert.equal(jsonOut.t3SlotLinks?.linked, 1);
  assert.equal(enrollRequests, 1);
  assert.equal(existsSync(join(stateDir1, 'pending-join.json')), false, 'Staged pending-join.json should be cleared after enroll');
  assert.equal(existsSync(join(t3SlotDir, 'config', 'plugins', 'agy-family-control', 'plugin.json')), true);

  // 3. End-to-end join <uri> --enroll with plain 2-line bundle via --stdin
  const stateDir2 = join(dir, 'state-plain');
  const vault2 = new InMemoryVaultProvider();
  const plainEnroll = await captureCli(
    ['join', '--enroll', '--stdin', '--label', 'TwoLineNode', '--data-dir', stateDir2, '--target', pluginDir, '--json'],
    {
      env: { HOME: homeDir, USERPROFILE: homeDir },
      isStdinTty: false,
      readStdin: async () => `${validUri}\n${secretPasskey}\n`,
      fetchImpl: mockFetch,
      vaultProvider: vault2,
    },
  );
  assert.equal(plainEnroll.code, 0, plainEnroll.stderr);
  const plainOut = JSON.parse(plainEnroll.stdout);
  assert.equal(plainOut.ok, true);
  assert.equal(plainOut.enrolled, true);
  assert.equal(plainOut.deviceLabel, 'TwoLineNode');

  // 4. Interactive TTY hidden prompt: URI-only first paste -> prompts for Family Passkey
  const stateDir3 = join(dir, 'state-tty');
  const promptsSeen = [];
  const ttyEnroll = await captureCli(
    ['enroll', '--data-dir', stateDir3, '--target', pluginDir, '--json'],
    {
      env: { HOME: homeDir, USERPROFILE: homeDir },
      isStdinTty: true,
      promptHidden: async (promptText) => {
        promptsSeen.push(promptText);
        return promptsSeen.length === 1 ? validUri : secretPasskey;
      },
      fetchImpl: mockFetch,
      vaultProvider: new InMemoryVaultProvider(),
    },
  );
  assert.equal(ttyEnroll.code, 0, ttyEnroll.stderr);
  assert.equal(promptsSeen.length, 2);
  assert.match(promptsSeen[1], /Family Passkey:/);

  // 4b. 3-line bundle with `label:` via --stdin and TTY auto-populates deviceLabel without --label flag
  const stateDir3b = join(dir, 'state-3line');
  const threeLineRes = await captureCli(
    ['enroll', '--stdin', '--data-dir', stateDir3b, '--target', pluginDir, '--json'],
    {
      env: { HOME: homeDir, USERPROFILE: homeDir },
      isStdinTty: false,
      readStdin: async () => `${validUri}\n${secretPasskey}\nlabel: CT310-T3Dev\n`,
      fetchImpl: mockFetch,
      vaultProvider: new InMemoryVaultProvider(),
    },
  );
  assert.equal(threeLineRes.code, 0, threeLineRes.stderr);
  assert.equal(JSON.parse(threeLineRes.stdout).deviceLabel, 'CT310-T3Dev');

  const stateDir3c = join(dir, 'state-3line-tty');
  const tty3Prompts = [];
  const tty3Res = await captureCli(
    ['enroll', '--data-dir', stateDir3c, '--target', pluginDir, '--json'],
    {
      env: { HOME: homeDir, USERPROFILE: homeDir },
      isStdinTty: true,
      promptHidden: async (promptText) => {
        tty3Prompts.push(promptText);
        return `${validUri}\n${secretPasskey}\nlabel: 天选4-WSL\n`;
      },
      fetchImpl: mockFetch,
      vaultProvider: new InMemoryVaultProvider(),
    },
  );
  assert.equal(tty3Res.code, 0, tty3Res.stderr);
  assert.equal(tty3Prompts.length, 1);
  assert.equal(JSON.parse(tty3Res.stdout).deviceLabel, '天选4-WSL');

  // 5a. doctor checks t3_slot_links & cli_oauth_shared: uniquely 1 T3 slot reports 'ok' (single-slot auto-bridge ready)
  const docHome = join(dir, 'doc-home');
  const docPlugin = join(docHome, '.gemini', 'config', 'plugins', 'agy-family-control');
  const docSlot1 = join(docHome, '.t3', 'userdata', 'providers', 'antigravity', 'd'.repeat(64));
  mkdirSync(docPlugin, { recursive: true });
  mkdirSync(join(docSlot1, 'antigravity-acp'), { recursive: true });
  writeFileSync(join(docSlot1, 'antigravity-acp', 'antigravity-oauth-token-unified'), 'tok', 'utf8');

  const docRes1 = await captureCli(['doctor', '--target', docPlugin, '--data-dir', join(dir, 'doc-state'), '--json'], {
    env: { HOME: docHome, USERPROFILE: docHome },
  });
  const docReport1 = JSON.parse(docRes1.stdout);
  assert.equal(docReport1.checks.find((c) => c.id === 't3_slot_links')?.status, 'warn');
  const oauthSingle = docReport1.checks.find((c) => c.id === 'cli_oauth_shared');
  assert.equal(oauthSingle?.status, 'ok', 'Uniquely 1 T3 OAuth slot must report ok (single-slot auto-bridge ready)');
  assert.match(oauthSingle?.detail ?? '', /auto-bridge ready/i);

  // 5b. >=2 T3 slots without shared ~/.gemini/antigravity-cli login reports 'warn' (ambiguous)
  const docSlot2 = join(docHome, '.t3', 'userdata', 'providers', 'antigravity', 'e'.repeat(64));
  mkdirSync(join(docSlot2, 'antigravity-acp'), { recursive: true });
  writeFileSync(join(docSlot2, 'antigravity-acp', 'antigravity-oauth-token-unified'), 'tok2', 'utf8');

  const docRes2 = await captureCli(['doctor', '--target', docPlugin, '--data-dir', join(dir, 'doc-state'), '--json'], {
    env: { HOME: docHome, USERPROFILE: docHome },
  });
  const docReport2 = JSON.parse(docRes2.stdout);
  const oauthMulti = docReport2.checks.find((c) => c.id === 'cli_oauth_shared');
  assert.equal(oauthMulti?.status, 'warn', '>=2 T3 OAuth slots without shared CLI login must report warn');
  assert.match(oauthMulti?.detail ?? '', /agy login/);

  // 6. Bundled standalone dist/cli/agy-family-control.mjs executes cleanly with zero node_modules lookup
  assert.equal(existsSync(DIST_CLI_PATH), true, 'dist/cli/agy-family-control.mjs must exist after build');
  const distVer = spawnSync(process.execPath, [DIST_CLI_PATH, '--version'], { encoding: 'utf8', shell: false });
  assert.equal(distVer.status, 0, distVer.stderr);
  assert.equal(distVer.stdout.trim(), `agy-family-control v${CLI_VERSION}`);

  const distSec = spawnSync(process.execPath, [DIST_CLI_PATH, 'enroll', validUri, '--passkey', 'nope'], {
    encoding: 'utf8',
    shell: false,
  });
  assert.equal(distSec.status, 1);
  assert.match(distSec.stderr, /\[security\]/i);
});
