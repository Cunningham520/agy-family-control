import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  CLI_DAEMON_AUTOSTART_LOCK_FILENAME,
  computeAccountBlindId,
  decodeJoinPackage,
  deriveFamilyKeys,
  discoverAntigravityUsageRoots,
  encodeJoinPackage,
  FamilyControlRuntime,
  formatEnrollmentPasteBundle,
  generateDeviceEd25519KeyPair,
  hasAnyT3SlotOauthTokenSync,
  hasExplicitCliOrAcpEnvHints,
  hasSharedCliOauthTokenSync,
  InMemoryVaultProvider,
  inspectCliAutostartOauthStatusSync,
  inspectIsolatedHostPluginLinks,
  LocalConfigSchema,
  LocalStateDatabase,
  parseEnrollmentPasteInput,
  PERSONAL_BYPASS_ACCOUNT,
  removeIsolatedHostPluginLinks,
  resolveAutostartTargetGeminiHomeSync,
  resolveCliAndAcpSurfaceDirsFast,
  safeRemoveRecursiveSync,
  seedT3SlotCliOauthTokensSync,
  syncIsolatedHostPluginLinks,
  tryAutostartCliDaemon,
} from "../src/index.ts";

const FAMILY_ID = "11111111-2222-4333-8444-555555555555";
const FAMILY_PASSKEY = "super-secret-family-passkey-2026";
const DEVICE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createMockLsServer(state: {
  csrfToken: string;
  email: string | null;
  remainingFraction: number;
  bucketId?: string;
  window?: string;
  resetTimeIso?: string;
  down?: boolean;
  onGetUserStatus?: () => void;
}) {
  const server = http.createServer((req, res) => {
    if (state.down) {
      req.socket.destroy();
      return;
    }
    if (req.url === "/healthz") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ok");
      return;
    }
    if (req.headers["x-codeium-csrf-token"] !== state.csrfToken) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "bad_csrf" }));
      return;
    }
    if (req.url?.includes("GetUserStatus")) {
      state.onGetUserStatus?.();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          userStatus: state.email
            ? {
                email: state.email,
                name: "Test Family Member",
                userTier: { id: "g1-ultra-tier", name: "Google AI Ultra" },
              }
            : {},
        }),
      );
      return;
    }
    if (req.url?.includes("RetrieveUserQuotaSummary")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          response: {
            groups: [
              {
                buckets: [
                  {
                    bucketId: state.bucketId ?? "3p-5h",
                    displayName:
                      state.bucketId === "gemini-weekly"
                        ? "Gemini Weekly"
                        : "Claude & GPT 5h",
                    groupName:
                      state.bucketId === "gemini-weekly"
                        ? "Gemini"
                        : "Claude & GPT",
                    window: state.window ?? "5h",
                    remainingFraction: state.remainingFraction,
                    resetTime:
                      state.resetTimeIso ??
                      new Date(Date.now() + 3_600_000).toISOString(),
                  },
                ],
              },
            ],
          },
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  return {
    listen: () =>
      new Promise<number>((resolve) => {
        server.listen(0, "127.0.0.1", () => {
          const addr = server.address();
          resolve(typeof addr === "object" && addr ? addr.port : 0);
        });
      }),
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

function writeFakeAgyServerStub(params: {
  binDir: string;
  capturePath: string;
  lsPort: number;
  csrfToken: string;
  defaultHomeDir: string;
}): string {
  const fakeAgy = path.join(params.binDir, "agy");
  const scriptBody = [
    `#!${process.execPath}`,
    `const fs = require("node:fs");`,
    `const path = require("node:path");`,
    `const geminiHome = process.env.GEMINI_HOME || path.join(${JSON.stringify(params.defaultHomeDir)}, ".gemini");`,
    `const cliDaemonDir = path.join(geminiHome, "antigravity-cli", "daemon");`,
    `const cliDaemonFile = path.join(cliDaemonDir, "cli-server.json");`,
    `fs.appendFileSync(${JSON.stringify(params.capturePath)}, JSON.stringify({`,
    `  argv: process.argv.slice(2),`,
    `  hasApiKey: "GEMINI_API_KEY" in process.env,`,
    `  hasBaseUrl: "GOOGLE_GEMINI_BASE_URL" in process.env,`,
    `  forceFileToken: process.env.AGY_CLI_FORCE_FILE_TOKEN_STORAGE || null,`,
    `  geminiHome: process.env.GEMINI_HOME || null,`,
    `  daemonFile: cliDaemonFile,`,
    `}) + "\\n");`,
    `fs.mkdirSync(cliDaemonDir, { recursive: true });`,
    `fs.writeFileSync(cliDaemonFile, JSON.stringify({`,
    `  pid: ${process.pid},`,
    `  port: ${params.lsPort},`,
    `  csrfToken: ${JSON.stringify(params.csrfToken)},`,
    `  version: "1.6.9",`,
    `}), { mode: 0o600 });`,
  ].join("\n");
  fs.writeFileSync(fakeAgy, scriptBody, { mode: 0o755 });
  return fakeAgy;
}

describe("Deliverable 1: parseEnrollmentPasteInput (1-paste enrollment bundle parser)", () => {
  it("extracts join URI and optional passkey across 2-line, CRLF, labeled, and whitespace formats while keeping encode/decode strict", () => {
    const uri = encodeJoinPackage({
      endpointUrl: "https://agy-api.example.com",
      dashboardUrl: "https://agy.example.com",
      familyId: FAMILY_ID,
      enrollmentCode: "JOIN-CODE-2026",
    });

    // Strict encode/decode still never embed familyPasskey
    const decoded = decodeJoinPackage(uri);
    assert.equal(decoded.familyId, FAMILY_ID);
    assert.equal("familyPasskey" in decoded, false);

    // 1. Canonical 2-line bundle
    assert.deepEqual(parseEnrollmentPasteInput(`${uri}\nMyPasskey2026!!`), {
      joinPackage: uri,
      familyPasskey: "MyPasskey2026!!",
      deviceLabel: null,
    });

    // 2. CRLF + blank line + surrounding whitespace
    assert.deepEqual(
      parseEnrollmentPasteInput(`  ${uri}  \r\n\r\n  Passphrase With Spaces 2026  \r\n`),
      {
        joinPackage: uri,
        familyPasskey: "Passphrase With Spaces 2026",
        deviceLabel: null,
      },
    );

    // 3. Single-line whitespace-separated
    assert.deepEqual(parseEnrollmentPasteInput(`${uri}   SingleLineKey123`), {
      joinPackage: uri,
      familyPasskey: "SingleLineKey123",
      deviceLabel: null,
    });

    // 4. Labeled lines (EN & ZH) and backticked URI
    assert.deepEqual(
      parseEnrollmentPasteInput(`Join: \`${uri}\`\nFamily Passkey: LabeledKey2026!`),
      {
        joinPackage: uri,
        familyPasskey: "LabeledKey2026!",
        deviceLabel: null,
      },
    );
    assert.deepEqual(
      parseEnrollmentPasteInput(`${uri}\n家庭口令：ZhLabeledKey2026`),
      {
        joinPackage: uri,
        familyPasskey: "ZhLabeledKey2026",
        deviceLabel: null,
      },
    );

    // 4b. 3-line bundle with device label (CJK & long ASCII >= 12 chars) + formatEnrollmentPasteBundle
    const formatted3Line = formatEnrollmentPasteBundle(uri, "MyPasskey2026!!", "天选4工作站");
    assert.equal(formatted3Line, `${uri}\nMyPasskey2026!!\nlabel: 天选4工作站`);
    assert.deepEqual(parseEnrollmentPasteInput(formatted3Line), {
      joinPackage: uri,
      familyPasskey: "MyPasskey2026!!",
      deviceLabel: "天选4工作站",
    });
    assert.deepEqual(
      parseEnrollmentPasteInput(`${uri}\nMyPasskey2026!!\nlabel: PaperCrane-WSL-DevBox-2026`),
      {
        joinPackage: uri,
        familyPasskey: "MyPasskey2026!!",
        deviceLabel: "PaperCrane-WSL-DevBox-2026",
      },
    );
    // Label-only line (even >= 12 chars) without passkey must NEVER be misclassified as familyPasskey
    assert.deepEqual(
      parseEnrollmentPasteInput(`${uri}\nlabel: CT310-T3Dev-Headless`),
      {
        joinPackage: uri,
        familyPasskey: null,
        deviceLabel: "CT310-T3Dev-Headless",
      },
    );

    // 5. URI-only and short (<12 char) second line return familyPasskey: null
    assert.deepEqual(parseEnrollmentPasteInput(uri), {
      joinPackage: uri,
      familyPasskey: null,
      deviceLabel: null,
    });
    assert.deepEqual(parseEnrollmentPasteInput(`${uri}\nshort11char`), {
      joinPackage: uri,
      familyPasskey: null,
      deviceLabel: null,
    });

    // 6. Empty or unrelated text returns empty joinPackage
    assert.deepEqual(parseEnrollmentPasteInput(""), { joinPackage: "", familyPasskey: null, deviceLabel: null });
    assert.deepEqual(parseEnrollmentPasteInput("hello world"), {
      joinPackage: "",
      familyPasskey: null,
      deviceLabel: null,
    });
  });
});

describe("Deliverable 3A & Bug #2: Headless agy server Lazy Auto-Start (Shared CLI + Pure T3 Slot OAuth)", () => {
  it("auto-starts agy server on Turn 1 with shared CLI OAuth, sanitized env, opt-out, and 60s cooldown lock", async (t) => {
    if (process.platform === "win32") {
      t.skip("Uses POSIX executable stub for fake agy binary");
      return;
    }
    const tmpRoot = makeTempDir("fc-autostart-shared-");
    const lsState = {
      csrfToken: "autostart-csrf-1",
      email: "headless.family@example.test",
      remainingFraction: 0.75,
    };
    const lsSrv = createMockLsServer(lsState);
    const lsPort = await lsSrv.listen();
    let runtime: FamilyControlRuntime | null = null;
    t.after(async () => {
      runtime?.close();
      await lsSrv.close();
      safeRemoveRecursiveSync(tmpRoot);
    });

    const homeDir = path.join(tmpRoot, "home");
    const pluginDataDir = path.join(tmpRoot, "state");
    const binDir = path.join(tmpRoot, "bin");
    const capturePath = path.join(tmpRoot, "spawn-capture.jsonl");
    const sharedCliDir = path.join(homeDir, ".gemini", "antigravity-cli");
    const cliDaemonFile = path.join(sharedCliDir, "daemon", "cli-server.json");

    fs.mkdirSync(sharedCliDir, { recursive: true });
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.mkdirSync(binDir, { recursive: true });

    const fakeAgy = writeFakeAgyServerStub({
      binDir,
      capturePath,
      lsPort,
      csrfToken: lsState.csrfToken,
      defaultHomeDir: homeDir,
    });

    const baseEnv: NodeJS.ProcessEnv = {
      HOME: homeDir,
      AGY_BIN: fakeAgy,
      ANTIGRAVITY_CLI: "1",
      GEMINI_HOME: path.join(homeDir, "custom-non-t3-home"),
      GEMINI_API_KEY: "should-be-stripped",
      GOOGLE_GEMINI_BASE_URL: "https://evil.example.test",
    };

    // Guard 0: 0 OAuth tokens anywhere -> fail-closed
    assert.equal(resolveAutostartTargetGeminiHomeSync({ userHomeDir: homeDir, env: baseEnv }), null);
    assert.equal(
      await tryAutostartCliDaemon({
        pluginDataDir,
        lsOptions: { userHomeDir: homeDir, env: baseEnv, platform: "linux", healthTimeoutMs: 500 },
        pollTimeoutMs: 300,
        pollStepMs: 50,
      }),
      null,
    );
    assert.equal(fs.existsSync(capturePath), false);

    // Add shared ~/.gemini/antigravity-cli OAuth token
    fs.writeFileSync(path.join(sharedCliDir, "antigravity-oauth-token-unified"), "tok", { mode: 0o600 });
    assert.equal(hasSharedCliOauthTokenSync({ userHomeDir: homeDir, env: baseEnv }), true);

    // Guard 1: AGY_FC_AUTOSTART_CLI_DAEMON=0 disables autostart
    assert.equal(
      await tryAutostartCliDaemon({
        pluginDataDir,
        lsOptions: {
          userHomeDir: homeDir,
          env: { ...baseEnv, AGY_FC_AUTOSTART_CLI_DAEMON: "0" },
          platform: "linux",
          healthTimeoutMs: 500,
        },
        pollTimeoutMs: 300,
        pollStepMs: 50,
      }),
      null,
    );
    assert.equal(fs.existsSync(capturePath), false);

    // Guard 2: Turn 1 through FamilyControlRuntime.refreshNow() auto-starts agy server and connects!
    runtime = new FamilyControlRuntime({
      pluginDataDir,
      userHomeDir: homeDir,
      env: baseEnv,
      vaultProvider: new InMemoryVaultProvider(),
      enableRealtimeWs: false,
    });

    const snap = await runtime.refreshNow();
    assert.equal(snap.mode, "local_only");
    assert.equal(snap.quotaSource, "cli");
    assert.equal(snap.buckets[0]?.remainingPpm, 750_000);
    assert.equal(
      fs.existsSync(path.join(pluginDataDir, CLI_DAEMON_AUTOSTART_LOCK_FILENAME)),
      true,
      "Cooldown lock file must exist after autostart",
    );

    const spawns = fs
      .readFileSync(capturePath, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(spawns.length, 1);
    assert.deepEqual(spawns[0].argv, ["server", "start"]);
    assert.equal(spawns[0].hasApiKey, false);
    assert.equal(spawns[0].hasBaseUrl, false);
    assert.equal(spawns[0].forceFileToken, process.platform === "linux" ? "1" : null);
    assert.equal(spawns[0].geminiHome, null, "Non-T3 custom GEMINI_HOME must be cleared so shared CLI token is used");

    // Guard 3: Cooldown lock suppresses second spawn within 60s even if cli-server.json disappears
    fs.unlinkSync(cliDaemonFile);
    assert.equal(
      await tryAutostartCliDaemon({
        pluginDataDir,
        lsOptions: { userHomeDir: homeDir, env: baseEnv, platform: "linux", healthTimeoutMs: 500 },
        cooldownMs: 60_000,
        pollTimeoutMs: 300,
        pollStepMs: 50,
      }),
      null,
    );
    const spawnsAfterCooldown = fs.readFileSync(capturePath, "utf8").trim().split("\n");
    assert.equal(spawnsAfterCooldown.length, 1, "60s cooldown must suppress second spawn");

    // Guard 4: Explicit Linux headless platform check verifies AGY_CLI_FORCE_FILE_TOKEN_STORAGE="1" on all host OSes (including macOS)
    const linuxConn = await tryAutostartCliDaemon({
      pluginDataDir: path.join(tmpRoot, "state-linux-explicit"),
      lsOptions: {
        userHomeDir: homeDir,
        env: { ...baseEnv, DISPLAY: "", WAYLAND_DISPLAY: "" },
        platform: "linux",
        healthTimeoutMs: 500,
      },
      pollTimeoutMs: 1_500,
      pollStepMs: 50,
    });
    assert.ok(linuxConn, "Expected explicit Linux headless autostart to connect");
    assert.equal(linuxConn.source, "cli_daemon");
    const spawnsAfterLinux = fs
      .readFileSync(capturePath, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(spawnsAfterLinux.length, 2);
    assert.equal(spawnsAfterLinux[1].forceFileToken, "1");
  });

  it("Bug #2: auto-starts pure T3 Code single-slot OAuth via intra-slot seed without writing global ~/.gemini/antigravity-cli", async (t) => {
    if (process.platform === "win32") {
      t.skip("Uses POSIX executable stub and mode assertions");
      return;
    }
    const tmpRoot = makeTempDir("fc-autostart-t3-single-");
    const lsState = {
      csrfToken: "t3-single-csrf",
      email: "t3.family@example.test",
      remainingFraction: 0.65,
    };
    const lsSrv = createMockLsServer(lsState);
    const lsPort = await lsSrv.listen();
    let runtime: FamilyControlRuntime | null = null;
    t.after(async () => {
      runtime?.close();
      await lsSrv.close();
      safeRemoveRecursiveSync(tmpRoot);
    });

    const homeDir = path.join(tmpRoot, "home");
    const pluginDataDir = path.join(tmpRoot, "state");
    const binDir = path.join(tmpRoot, "bin");
    const capturePath = path.join(tmpRoot, "spawn-capture.jsonl");
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.mkdirSync(binDir, { recursive: true });

    const fakeAgy = writeFakeAgyServerStub({
      binDir,
      capturePath,
      lsPort,
      csrfToken: lsState.csrfToken,
      defaultHomeDir: homeDir,
    });

    const slotHex = "a".repeat(64);
    const slotDir = path.join(homeDir, ".t3", "userdata", "providers", "antigravity", slotHex);
    const t3AcpDir = path.join(slotDir, "antigravity-acp");
    fs.mkdirSync(t3AcpDir, { recursive: true });
    fs.writeFileSync(path.join(t3AcpDir, "antigravity-oauth-token-unified"), "t3-unified-secret", { mode: 0o600 });
    fs.writeFileSync(path.join(t3AcpDir, "antigravity-oauth-token-unified-session"), "t3-session-secret", { mode: 0o600 });

    // NO shared ~/.gemini/antigravity-cli token and NO GEMINI_HOME set!
    const env: NodeJS.ProcessEnv = {
      HOME: homeDir,
      AGY_BIN: fakeAgy,
      ANTIGRAVITY_ACP: "1",
    };

    assert.equal(hasSharedCliOauthTokenSync({ userHomeDir: homeDir, env }), false);
    assert.equal(hasAnyT3SlotOauthTokenSync({ userHomeDir: homeDir, env }), true);

    const status = inspectCliAutostartOauthStatusSync({ userHomeDir: homeDir, env });
    assert.equal(status.t3SlotTokenCount, 1);
    assert.equal(status.ambiguousT3Slots, false);
    assert.deepEqual(status.autostartTarget, {
      kind: "t3_slot",
      geminiHome: path.resolve(slotDir),
      selectionReason: "single_t3_slot",
    });

    runtime = new FamilyControlRuntime({
      pluginDataDir,
      userHomeDir: homeDir,
      env,
      vaultProvider: new InMemoryVaultProvider(),
      enableRealtimeWs: false,
    });

    const snap = await runtime.refreshNow();
    assert.equal(snap.mode, "local_only");
    assert.equal(snap.quotaSource, "cli");
    assert.equal(snap.buckets[0]?.remainingPpm, 650_000);

    // Intra-slot tokens seeded into <slotDir>/antigravity-cli with 0o700 dir / 0o600 file
    const seededCliDir = path.join(slotDir, "antigravity-cli");
    assert.equal(fs.lstatSync(seededCliDir).mode & 0o777, 0o700);
    const seededUnified = path.join(seededCliDir, "antigravity-oauth-token-unified");
    const seededSession = path.join(seededCliDir, "antigravity-oauth-token-unified-session");
    assert.equal(fs.readFileSync(seededUnified, "utf8"), "t3-unified-secret");
    assert.equal(fs.readFileSync(seededSession, "utf8"), "t3-session-secret");
    assert.equal(fs.lstatSync(seededUnified).mode & 0o777, 0o600);

    // Global ~/.gemini/antigravity-cli was NEVER created or written!
    assert.equal(fs.existsSync(path.join(homeDir, ".gemini", "antigravity-cli")), false);

    // resolveCliAndAcpSurfaceDirsFast discovers <slotDir>/antigravity-cli automatically
    const discoveredDirs = resolveCliAndAcpSurfaceDirsFast({ userHomeDir: homeDir, env });
    assert.ok(discoveredDirs.includes(path.resolve(seededCliDir)));

    const spawns = fs
      .readFileSync(capturePath, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(spawns.length, 1);
    assert.equal(spawns[0].geminiHome, path.resolve(slotDir));
    assert.equal(
      spawns[0].daemonFile,
      path.join(path.resolve(slotDir), "antigravity-cli", "daemon", "cli-server.json"),
    );
  });

  it("Bug #2: selects explicit GEMINI_HOME T3 slot when >=2 slots exist, fails closed when ambiguous, and rejects symlinks", async (t) => {
    if (process.platform === "win32") {
      t.skip("Uses POSIX executable stub and symlinks");
      return;
    }
    const tmpRoot = makeTempDir("fc-autostart-t3-multi-");
    const lsState = {
      csrfToken: "t3-multi-csrf",
      email: "t3.slot2@example.test",
      remainingFraction: 0.9,
    };
    const lsSrv = createMockLsServer(lsState);
    const lsPort = await lsSrv.listen();
    t.after(async () => {
      await lsSrv.close();
      safeRemoveRecursiveSync(tmpRoot);
    });

    const homeDir = path.join(tmpRoot, "home");
    const pluginDataDir = path.join(tmpRoot, "state");
    const binDir = path.join(tmpRoot, "bin");
    const capturePath = path.join(tmpRoot, "spawn-capture.jsonl");
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.mkdirSync(binDir, { recursive: true });

    const fakeAgy = writeFakeAgyServerStub({
      binDir,
      capturePath,
      lsPort,
      csrfToken: lsState.csrfToken,
      defaultHomeDir: homeDir,
    });

    const providersDir = path.join(homeDir, ".t3", "userdata", "providers", "antigravity");
    const slot1 = path.join(providersDir, "1".repeat(64));
    const slot2 = path.join(providersDir, "2".repeat(64));
    fs.mkdirSync(path.join(slot1, "antigravity-acp"), { recursive: true });
    fs.mkdirSync(path.join(slot2, "antigravity-acp"), { recursive: true });
    fs.writeFileSync(path.join(slot1, "antigravity-acp", "antigravity-oauth-token-unified"), "tok-slot1", { mode: 0o600 });
    fs.writeFileSync(path.join(slot2, "antigravity-acp", "antigravity-oauth-token-unified"), "tok-slot2", { mode: 0o600 });

    // 1. >=2 slots with NO explicit GEMINI_HOME / PLUGIN_DATA and NO shared CLI token -> fail-closed!
    const ambiguousEnv: NodeJS.ProcessEnv = {
      HOME: homeDir,
      AGY_BIN: fakeAgy,
      ANTIGRAVITY_ACP: "1",
    };
    const ambStatus = inspectCliAutostartOauthStatusSync({ userHomeDir: homeDir, env: ambiguousEnv });
    assert.equal(ambStatus.t3SlotTokenCount, 2);
    assert.equal(ambStatus.ambiguousT3Slots, true);
    assert.equal(ambStatus.autostartTarget, null);
    assert.equal(
      await tryAutostartCliDaemon({
        pluginDataDir,
        lsOptions: { userHomeDir: homeDir, env: ambiguousEnv, platform: "linux", healthTimeoutMs: 500 },
        pollTimeoutMs: 300,
        pollStepMs: 50,
      }),
      null,
    );
    assert.equal(fs.existsSync(capturePath), false, "Must fail closed when >=2 T3 slots exist without disambiguation");

    // 2. Explicit GEMINI_HOME pointing inside slot2 -> selects slot2 cleanly and leaves slot1 untouched!
    const explicitEnv: NodeJS.ProcessEnv = {
      HOME: homeDir,
      AGY_BIN: fakeAgy,
      GEMINI_HOME: path.join(slot2, "antigravity-acp"),
    };
    const expTarget = resolveAutostartTargetGeminiHomeSync({ userHomeDir: homeDir, env: explicitEnv });
    assert.deepEqual(expTarget, {
      kind: "t3_slot",
      geminiHome: path.resolve(slot2),
      selectionReason: "explicit_t3_env",
    });

    const conn = await tryAutostartCliDaemon({
      pluginDataDir,
      lsOptions: { userHomeDir: homeDir, env: explicitEnv, platform: "linux", healthTimeoutMs: 500 },
      pollTimeoutMs: 1_500,
      pollStepMs: 50,
    });
    assert.ok(conn, "Expected explicit GEMINI_HOME T3 slot autostart to discover spawned daemon");
    assert.equal(conn.source, "cli_daemon");
    assert.equal(
      fs.readFileSync(path.join(slot2, "antigravity-cli", "antigravity-oauth-token-unified"), "utf8"),
      "tok-slot2",
    );
    assert.equal(fs.existsSync(path.join(slot1, "antigravity-cli")), false, "Unselected slot1 must not be seeded");

    // 3. Symlink rejection: if <slot1>/antigravity-cli is a symlink, seeding MUST refuse and fail closed
    const outsideDir = path.join(tmpRoot, "outside-escape");
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.symlinkSync(outsideDir, path.join(slot1, "antigravity-cli"), "dir");
    const symlinkRes = seedT3SlotCliOauthTokensSync(slot1, "linux");
    assert.equal(symlinkRes.ok, false);
    assert.equal(symlinkRes.skippedSymlink, true);
    assert.equal(fs.existsSync(path.join(outsideDir, "antigravity-oauth-token-unified")), false);
  });
});

describe("Deliverable 3B: pendingSwitch Scan Cursor Hold & account_timeline Protection", () => {
  it("holds transcript scan cursors and avoids poisoning account_timeline on transient !userStatus, then recovers cleanly", async (t) => {
    const tmpRoot = makeTempDir("fc-cursor-hold-");
    const familyEmail = "family.member@example.test";
    const lsState = {
      csrfToken: "cursor-csrf",
      email: familyEmail as string | null,
      remainingFraction: 0.8,
      down: false,
    };
    const lsSrv = createMockLsServer(lsState);
    const lsPort = await lsSrv.listen();

    const homeDir = path.join(tmpRoot, "home");
    const appDataDir = path.join(tmpRoot, "appdata");
    const pluginDataDir = path.join(tmpRoot, "state");
    fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
    fs.mkdirSync(path.join(homeDir, ".gemini", "antigravity", "daemon"), { recursive: true });
    fs.mkdirSync(pluginDataDir, { recursive: true });

    const appStoragePath = path.join(appDataDir, "Antigravity", "app_storage.json");
    fs.writeFileSync(
      appStoragePath,
      JSON.stringify({ "agy.onboarding.lastLoginUsername": familyEmail }),
      "utf8",
    );
    fs.writeFileSync(
      path.join(homeDir, ".gemini", "antigravity", "daemon", `hub_${process.pid}.json`),
      JSON.stringify({ pid: process.pid, httpPort: lsPort, csrfToken: lsState.csrfToken, lsVersion: "1.30.0" }),
      "utf8",
    );

    const derived = await deriveFamilyKeys(FAMILY_PASSKEY, FAMILY_ID);
    const kp = await generateDeviceEd25519KeyPair();
    const familyBlindId = await computeAccountBlindId(derived.kBlind, familyEmail);
    const vault = new InMemoryVaultProvider();
    vault.saveFamilyVault(FAMILY_ID, {
      kMasterRaw: derived.kMasterRaw,
      ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
      createdAtMs: Date.now() - 60_000,
    });
    derived.zeroizeMasterKey();
    kp.zeroizePrivateKey();

    let probeShouldFail = false;
    const hubFetch: typeof globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(`http://127.0.0.1:${lsPort}`)) {
        return globalThis.fetch(input, init);
      }
      if (url.includes("/api/v1/agent/identity-probe")) {
        if (probeShouldFail) {
          throw new Error("simulated network outage");
        }
        return new Response(
          JSON.stringify({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            realtimeAvailable: false,
            serverTimeMs: Date.now(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/agent/sync-pulse")) {
        return new Response(
          JSON.stringify({
            ok: true,
            serverTimeMs: Date.now(),
            accountMatched: true,
            accessPolicy: "authorized",
            policyRevision: 1,
            myBucketBudgets: [],
            peerActiveLeases: [],
            reconciliation: [],
            pendingGrants: [],
            slotQueue: [],
            unreadChatCount: 0,
            ackedEventIds: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("not found", { status: 404 });
    };

    let stateDb: LocalStateDatabase | null = null;
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      userHomeDir: homeDir,
      appDataDir,
      env: { HOME: homeDir, USERPROFILE: homeDir },
      vaultProvider: vault,
      fetchImpl: hubFetch,
      enableRealtimeWs: false,
    });
    t.after(async () => {
      stateDb?.close();
      runtime.close();
      await lsSrv.close();
      safeRemoveRecursiveSync(tmpRoot);
    });

    fs.writeFileSync(
      path.join(pluginDataDir, "config.json"),
      JSON.stringify(
        LocalConfigSchema.parse({
          schemaVersion: 2,
          deviceId: DEVICE_ID,
          familyId: FAMILY_ID,
          hubApiBaseUrl: "https://agy-api.example.com",
        }),
        null,
        2,
      ),
      "utf8",
    );

    // Pulse 1: Confirm authorized_family
    const p1 = await runtime.refreshNow({ enrollmentAtMs: Date.now() - 5_000 });
    assert.equal(p1.mode, "authorized_family");
    assert.equal(p1.pendingSwitch, false);
    assert.equal(p1.activeAccountBlindId, familyBlindId);

    // Write a new session transcript while LS goes transiently down
    const sessionId = randomUUID();
    const transcriptDir = path.join(homeDir, ".gemini", "antigravity", "brain", sessionId, ".system_generated", "logs");
    fs.mkdirSync(transcriptDir, { recursive: true });
    const transcriptPath = path.join(transcriptDir, "transcript_full.jsonl");
    const stepTs = Date.now();
    fs.writeFileSync(
      transcriptPath,
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 1,
        created_at: new Date(stepTs).toISOString(),
        model: "claude-sonnet-4-5",
        input_tokens: 1200,
        output_tokens: 300,
      }) + "\n",
      "utf8",
    );

    // Pulse 2: Transient LS unavailable (!userStatus, !changed, storedFp === previousFp)
    lsState.down = true;
    const p2 = await runtime.refreshNow({ transcriptPath, conversationId: sessionId, includeFullDirectoryScan: true });
    assert.equal(p2.pendingSwitch, true);
    assert.equal(p2.identityError, "ls_unavailable");

    // Verify account_timeline was NOT poisoned with PERSONAL_BYPASS_ACCOUNT and scan cursor was HELD!
    stateDb = new LocalStateDatabase(pluginDataDir);
    assert.equal(
      stateDb.resolveAccountAtTimestamp(stepTs + 100, familyBlindId),
      familyBlindId,
      "Transient !userStatus must not write PERSONAL_BYPASS_ACCOUNT to account_timeline",
    );
    assert.equal(
      stateDb.queryLocalTotalSummary(familyBlindId).stepsCount,
      0,
      "Scan cursor must be held during pendingSwitch",
    );
    assert.equal(
      stateDb.queryLocalTotalSummary(PERSONAL_BYPASS_ACCOUNT).stepsCount,
      0,
      "Held steps must not be dropped into PERSONAL_BYPASS_ACCOUNT",
    );

    // Pulse 3: LS comes back, probe fails transiently -> still holds cursor!
    lsState.down = false;
    probeShouldFail = true;
    const p3 = await runtime.refreshNow({ transcriptPath, conversationId: sessionId, includeFullDirectoryScan: true });
    assert.equal(p3.pendingSwitch, true);
    assert.equal(p3.identityError, "probe_unavailable");
    assert.equal(stateDb.queryLocalTotalSummary(familyBlindId).stepsCount, 0);

    // Pulse 4: Hub recovers -> held cursor advances and attributes the step to familyBlindId!
    probeShouldFail = false;
    const p4 = await runtime.refreshNow({ transcriptPath, conversationId: sessionId, includeFullDirectoryScan: true });
    assert.equal(p4.pendingSwitch, false);
    assert.equal(p4.mode, "authorized_family");
    assert.equal(
      stateDb.queryLocalTotalSummary(familyBlindId).stepsCount,
      1,
      "Held transcript step must be attributed to family account once verified",
    );
  });
});

describe("Bug #1 (Client): Pending Peer Sync Must Not Block Solo Calibration Sample Emission", () => {
  it("emits calibrationSamples on gemini-weekly even when prevSnapshot.poolVerification reports pending_peer_sync", async (t) => {
    const tmpRoot = makeTempDir("fc-bug1-client-cal-");
    const familyEmail = "active.member@example.test";
    const weekResetIso = new Date(Date.now() + 6 * 86_400_000).toISOString();
    const lsState = {
      csrfToken: "bug1-cal-csrf",
      email: familyEmail,
      remainingFraction: 0.9,
      bucketId: "gemini-weekly",
      window: "weekly",
      resetTimeIso: weekResetIso,
    };
    const lsSrv = createMockLsServer(lsState);
    const lsPort = await lsSrv.listen();

    const homeDir = path.join(tmpRoot, "home");
    const appDataDir = path.join(tmpRoot, "appdata");
    const pluginDataDir = path.join(tmpRoot, "state");
    fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
    fs.mkdirSync(path.join(homeDir, ".gemini", "antigravity", "daemon"), { recursive: true });
    fs.mkdirSync(pluginDataDir, { recursive: true });

    fs.writeFileSync(
      path.join(appDataDir, "Antigravity", "app_storage.json"),
      JSON.stringify({ "agy.onboarding.lastLoginUsername": familyEmail }),
      "utf8",
    );
    fs.writeFileSync(
      path.join(homeDir, ".gemini", "antigravity", "daemon", `hub_${process.pid}.json`),
      JSON.stringify({ pid: process.pid, httpPort: lsPort, csrfToken: lsState.csrfToken, lsVersion: "1.30.0" }),
      "utf8",
    );

    const derived = await deriveFamilyKeys(FAMILY_PASSKEY, FAMILY_ID);
    const kp = await generateDeviceEd25519KeyPair();
    const vault = new InMemoryVaultProvider();
    vault.saveFamilyVault(FAMILY_ID, {
      kMasterRaw: derived.kMasterRaw,
      ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
      createdAtMs: Date.now() - 60_000,
    });
    derived.zeroizeMasterKey();
    kp.zeroizePrivateKey();

    const capturedPulseSamples: Array<Array<{ bucketId: string; deltaRemainingPpm: number; deltaCostMicroUsd: number }>> = [];
    const hubFetch: typeof globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(`http://127.0.0.1:${lsPort}`)) {
        return globalThis.fetch(input, init);
      }
      if (url.includes("/api/v1/agent/identity-probe")) {
        return new Response(
          JSON.stringify({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            realtimeAvailable: false,
            serverTimeMs: Date.now(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/sync/pulse")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          calibrationSamples?: Array<{ bucketId: string; deltaRemainingPpm: number; deltaCostMicroUsd: number }>;
        };
        capturedPulseSamples.push(body.calibrationSamples ?? []);
        return new Response(
          JSON.stringify({
            serverTimeMs: Date.now(),
            accountMatched: true,
            accessPolicy: "authorized",
            policyRevision: 1,
            ack: {
              inserted: 0,
              updated: 0,
              unchanged: 0,
            },
            myBucketBudgets: [],
            peerActiveLeases: [],
            reconciliation: [],
            pendingGrants: [],
            slotQueue: [],
            unreadChatCount: 0,
            // Hub returns pending_peer_sync because a 2nd laptop is asleep!
            poolVerification: [
              {
                bucketId: "gemini-weekly",
                state: "pending_peer_sync",
                coveredDeviceCount: 1,
                expectedDeviceCount: 2,
                unverifiedDeviceCount: 1,
                verifiedThroughAtMs: null,
                officialSampleAtMs: Date.now(),
                lastUploadAtMs: Date.now(),
                calibrationMode: "provisional_default",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("not found", { status: 404 });
    };

    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      userHomeDir: homeDir,
      appDataDir,
      env: { HOME: homeDir, USERPROFILE: homeDir },
      vaultProvider: vault,
      fetchImpl: hubFetch,
      enableRealtimeWs: false,
    });
    t.after(async () => {
      runtime.close();
      await lsSrv.close();
      safeRemoveRecursiveSync(tmpRoot);
    });

    fs.writeFileSync(
      path.join(pluginDataDir, "config.json"),
      JSON.stringify(
        LocalConfigSchema.parse({
          schemaVersion: 2,
          deviceId: DEVICE_ID,
          familyId: FAMILY_ID,
          hubApiBaseUrl: "https://agy-api.example.com",
        }),
        null,
        2,
      ),
      "utf8",
    );

    // Pulse 1: establishes baseline checkpoint (90% remaining) and receives poolVerification = pending_peer_sync
    const p1 = await runtime.refreshNow({ enrollmentAtMs: Date.now() - 10_000 });
    assert.equal(p1.mode, "authorized_family");
    assert.equal(p1.poolVerification?.[0]?.state, "pending_peer_sync");
    assert.equal(p1.poolVerification?.[0]?.unverifiedDeviceCount, 1);

    // Write 3 Gemini steps totaling ~$16 (~2% of $800 weekly pool) and drop LS remainingFraction 0.90 -> 0.88 (20,000 ppm)
    const sessionId = randomUUID();
    const transcriptDir = path.join(homeDir, ".gemini", "antigravity", "brain", sessionId, ".system_generated", "logs");
    fs.mkdirSync(transcriptDir, { recursive: true });
    const transcriptPath = path.join(transcriptDir, "transcript_full.jsonl");
    const stepTs = Date.now();
    const lines = [1, 2, 3].map((idx) =>
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: idx,
        created_at: new Date(stepTs + idx * 100).toISOString(),
        model: "gemini-2.5-pro",
        input_tokens: 1_200_000,
        output_tokens: 300_000,
      }),
    );
    fs.writeFileSync(transcriptPath, lines.join("\n") + "\n", "utf8");
    lsState.remainingFraction = 0.88;

    // Pulse 2: Even though prevSnapshot.poolVerification had pending_peer_sync / unverifiedDeviceCount=1,
    // the active device MUST emit a calibration sample for Hub Q37 authoritative verification!
    const p2 = await runtime.refreshNow({
      transcriptPath,
      conversationId: sessionId,
      includeFullDirectoryScan: true,
    });
    assert.equal(p2.mode, "authorized_family");
    const lastSamples = capturedPulseSamples[capturedPulseSamples.length - 1] ?? [];
    assert.equal(lastSamples.length, 1, "Expected 1 gemini-weekly calibration sample despite pending_peer_sync");
    assert.equal(lastSamples[0]?.bucketId, "gemini-weekly");
    assert.equal(lastSamples[0]?.deltaRemainingPpm, 20_000);
    assert.ok((lastSamples[0]?.deltaCostMicroUsd ?? 0) > 0);
  });
});

describe("Deliverable 4: T3 Code Isolated Slot Auto-Linker + PR #10 Micro-Touches", () => {
  it("syncIsolatedHostPluginLinks and removeIsolatedHostPluginLinks handle real dirs, unrelated targets, T3CODE_HOME, and idempotency", (t) => {
    const tmpRoot = makeTempDir("fc-t3-links-");
    t.after(() => safeRemoveRecursiveSync(tmpRoot));

    const homeDir = path.join(tmpRoot, "home");
    const pluginRootDir = path.join(homeDir, ".gemini", "config", "plugins", "agy-family-control");
    const unrelatedDir = path.join(tmpRoot, "other-plugin");
    fs.mkdirSync(pluginRootDir, { recursive: true });
    fs.mkdirSync(unrelatedDir, { recursive: true });
    fs.writeFileSync(path.join(pluginRootDir, "plugin.json"), '{"name":"agy-family-control"}', "utf8");

    const slotA = "1".repeat(64);
    const slotB = "2".repeat(64);
    const slotC = "3".repeat(64);
    const notHexSlot = "not-a-64-hex-slot";

    const providersUserdata = path.join(homeDir, ".t3", "userdata", "providers", "antigravity");
    const providersDev = path.join(homeDir, ".t3", "dev", "providers", "antigravity");
    fs.mkdirSync(path.join(providersUserdata, slotA), { recursive: true });
    fs.mkdirSync(path.join(providersUserdata, slotB, "config", "plugins", "agy-family-control"), { recursive: true });
    fs.writeFileSync(
      path.join(providersUserdata, slotB, "config", "plugins", "agy-family-control", "keep.txt"),
      "real-dir-keep",
      "utf8",
    );
    fs.mkdirSync(path.join(providersUserdata, notHexSlot), { recursive: true });
    fs.mkdirSync(path.join(providersDev, slotC), { recursive: true });

    const beforeInspect = inspectIsolatedHostPluginLinks({ pluginRootDir, userHomeDir: homeDir, env: { HOME: homeDir } });
    assert.equal(beforeInspect.scannedSlots, 3);
    assert.equal(beforeInspect.missing.length, 2);
    assert.equal(beforeInspect.realDir.length, 1);

    // 1. Sync links slotA & slotC, skips real directory slotB
    const firstSync = syncIsolatedHostPluginLinks({ pluginRootDir, userHomeDir: homeDir, env: { HOME: homeDir } });
    assert.equal(firstSync.scannedSlots, 3);
    assert.equal(firstSync.linked.length, 2);
    assert.equal(firstSync.skippedRealDir.length, 1);
    assert.equal(firstSync.errors.length, 0);

    const slotALink = path.join(providersUserdata, slotA, "config", "plugins", "agy-family-control");
    const slotCLink = path.join(providersDev, slotC, "config", "plugins", "agy-family-control");
    assert.equal(fs.lstatSync(slotALink).isSymbolicLink(), true);
    assert.equal(fs.lstatSync(slotCLink).isSymbolicLink(), true);
    assert.equal(fs.existsSync(path.join(slotALink, "plugin.json")), true);
    assert.equal(
      fs.readFileSync(path.join(providersUserdata, slotB, "config", "plugins", "agy-family-control", "keep.txt"), "utf8"),
      "real-dir-keep",
    );

    // 2. Second sync is idempotent
    const secondSync = syncIsolatedHostPluginLinks({ pluginRootDir, userHomeDir: homeDir, env: { HOME: homeDir } });
    assert.equal(secondSync.linked.length, 0);
    assert.equal(secondSync.alreadyLinked.length, 2);
    assert.equal(secondSync.skippedRealDir.length, 1);

    // 3. Add a 4th slot whose symlink points to an unrelated directory -> remove must NOT touch it!
    const slotD = "4".repeat(64);
    const slotDPlugins = path.join(providersUserdata, slotD, "config", "plugins");
    fs.mkdirSync(slotDPlugins, { recursive: true });
    const slotDLink = path.join(slotDPlugins, "agy-family-control");
    fs.symlinkSync(unrelatedDir, slotDLink, process.platform === "win32" ? "junction" : "dir");

    const removed = removeIsolatedHostPluginLinks({ pluginRootDir, userHomeDir: homeDir, env: { HOME: homeDir } });
    assert.equal(removed.removed.length, 2);
    assert.equal(removed.skippedRealDir.length, 1);
    assert.equal(removed.skippedOtherTarget.length, 1);
    assert.equal(fs.existsSync(slotALink), false);
    assert.equal(fs.existsSync(slotCLink), false);
    assert.equal(fs.lstatSync(slotDLink).isSymbolicLink(), true, "Unrelated symlink target must not be removed");
    assert.equal(fs.existsSync(path.join(pluginRootDir, "plugin.json")), true, "Target pluginRootDir must remain intact");
  });

  it("PR #10 micro-touches: Orca <32-hex> & antigravity-(agy-)?chat GEMINI_HOME + env_headless mid-refresh Desktop hub guard", async (t) => {
    const tmpRoot = makeTempDir("fc-pr10-micro-");
    let lsSrv: ReturnType<typeof createMockLsServer> | null = null;
    let runtime: FamilyControlRuntime | null = null;
    t.after(async () => {
      runtime?.close();
      await lsSrv?.close();
      safeRemoveRecursiveSync(tmpRoot);
    });

    // Micro-touch (b): EXPLICIT_CLI_ACP_GEMINI_HOME_RE, resolveCliAndAcpSurfaceDirsFast & discoverAntigravityUsageRoots
    const orcaHex = "abcdef0123456789".repeat(2);
    const orcaSessionHome = path.join(tmpRoot, ".config", "orca", "agy-sessions", orcaHex);
    const orcaWinSessionHome = path.join(tmpRoot, ".gemini", "sessions", orcaHex);
    const orcaChatHome = path.join(tmpRoot, ".config", "orca", "antigravity-chat");
    const orcaAgyChatHome = path.join(tmpRoot, ".config", "orca", "antigravity-agy-chat");

    for (const gh of [orcaSessionHome, orcaWinSessionHome, orcaChatHome, orcaAgyChatHome]) {
      assert.equal(hasExplicitCliOrAcpEnvHints({ GEMINI_HOME: gh }), true, `Expected CLI/ACP hint for ${gh}`);
    }

    const orcaSessionDirs = resolveCliAndAcpSurfaceDirsFast({
      userHomeDir: tmpRoot,
      env: { GEMINI_HOME: orcaSessionHome },
    });
    assert.ok(orcaSessionDirs.includes(path.resolve(orcaSessionHome)));
    assert.equal(
      orcaSessionDirs.some((d) => d.startsWith(path.resolve(orcaSessionHome) + path.sep)),
      false,
      "Orca <32-hex> GEMINI_HOME must not append antigravity-acp underneath itself",
    );

    const orcaUsageRoots = discoverAntigravityUsageRoots({
      userHomeDir: tmpRoot,
      env: { GEMINI_HOME: orcaSessionHome },
    });
    assert.ok(orcaUsageRoots.some((r) => r.baseDir === path.resolve(orcaSessionHome)));
    assert.equal(
      orcaUsageRoots.some((r) => r.baseDir.startsWith(path.resolve(orcaSessionHome) + path.sep)),
      false,
      "discoverAntigravityUsageRoots must not append antigravity-acp under Orca <32-hex> GEMINI_HOME",
    );

    const orcaChatDirs = resolveCliAndAcpSurfaceDirsFast({
      userHomeDir: tmpRoot,
      env: { GEMINI_HOME: orcaChatHome },
    });
    assert.ok(orcaChatDirs.includes(path.resolve(orcaChatHome)));
    assert.ok(orcaChatDirs.includes(path.resolve(path.join(orcaChatHome, "antigravity-acp"))));
    assert.equal(
      orcaChatDirs.some((d) => d.toLowerCase().includes(`antigravity-acp${path.sep}antigravity-acp`)),
      false,
    );

    const orcaChatUsageRoots = discoverAntigravityUsageRoots({
      userHomeDir: tmpRoot,
      env: { GEMINI_HOME: orcaChatHome },
    });
    assert.ok(orcaChatUsageRoots.some((r) => r.baseDir === path.resolve(orcaChatHome)));
    assert.ok(
      orcaChatUsageRoots.some((r) => r.baseDir === path.resolve(path.join(orcaChatHome, "antigravity-acp"))),
    );
    assert.equal(
      orcaChatUsageRoots.some((r) => r.baseDir === path.resolve(path.join(orcaChatHome, "antigravity"))),
      false,
    );

    // Micro-touch (a): verifyStandaloneSessionStillMatches rejects env_headless when alive Desktop hub_*.json appears mid-refresh
    const homeDir = path.join(tmpRoot, "env-headless-home");
    const pluginDataDir = path.join(tmpRoot, "env-headless-state");
    fs.mkdirSync(homeDir, { recursive: true });
    fs.mkdirSync(pluginDataDir, { recursive: true });

    let statusCallCount = 0;
    const deskDaemonDir = path.join(homeDir, ".gemini", "antigravity", "daemon");
    lsSrv = createMockLsServer({
      csrfToken: "env-csrf",
      email: "env.family@example.test",
      remainingFraction: 0.9,
      onGetUserStatus: () => {
        statusCallCount += 1;
        // After initial resolve + identity check, plant an alive Desktop hub_*.json mid-refresh!
        if (statusCallCount === 2) {
          fs.mkdirSync(deskDaemonDir, { recursive: true });
          fs.writeFileSync(
            path.join(deskDaemonDir, `hub_${process.pid}.json`),
            JSON.stringify({ pid: process.pid, httpPort: 59999, csrfToken: "desk-csrf" }),
            "utf8",
          );
        }
      },
    });
    const lsPort = await lsSrv.listen();

    const derived = await deriveFamilyKeys(FAMILY_PASSKEY, FAMILY_ID);
    const kp = await generateDeviceEd25519KeyPair();
    const vault = new InMemoryVaultProvider();
    vault.saveFamilyVault(FAMILY_ID, {
      kMasterRaw: derived.kMasterRaw,
      ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
      createdAtMs: Date.now() - 60_000,
    });
    derived.zeroizeMasterKey();
    kp.zeroizePrivateKey();

    let pulseCalls = 0;
    const hubFetch: typeof globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(`http://127.0.0.1:${lsPort}`)) {
        return globalThis.fetch(input, init);
      }
      if (url.includes("/api/v1/agent/identity-probe")) {
        return new Response(
          JSON.stringify({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            realtimeAvailable: false,
            serverTimeMs: Date.now(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/agent/sync-pulse")) {
        pulseCalls += 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    runtime = new FamilyControlRuntime({
      pluginDataDir,
      userHomeDir: homeDir,
      env: {
        HOME: homeDir,
        USERPROFILE: homeDir,
        DISPLAY: ":0",
        ANTIGRAVITY_CLI: "1",
        ANTIGRAVITY_LS_ADDRESS: `http://127.0.0.1:${lsPort}`,
        ANTIGRAVITY_CSRF_TOKEN: "env-csrf",
      },
      vaultProvider: vault,
      fetchImpl: hubFetch,
      enableRealtimeWs: false,
    });
    fs.writeFileSync(
      path.join(pluginDataDir, "config.json"),
      JSON.stringify(
        LocalConfigSchema.parse({
          schemaVersion: 2,
          deviceId: DEVICE_ID,
          familyId: FAMILY_ID,
          hubApiBaseUrl: "https://agy-api.example.com",
        }),
        null,
        2,
      ),
      "utf8",
    );

    const snap = await runtime.refreshNow();
    assert.ok(statusCallCount >= 2, `Expected initial + identity GetUserStatus calls before mid-refresh hub check, got ${statusCallCount}`);
    assert.equal(snap.pendingSwitch, true, "env_headless mid-refresh must invalidate when alive Desktop hub appears");
    assert.equal(pulseCalls, 0, "Must abort before uploading sync-pulse when Desktop hub takes precedence mid-refresh");
  });
});
