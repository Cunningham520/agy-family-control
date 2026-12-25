import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  computeAccountBlindId,
  deriveFamilyKeys,
  detectActiveSurfaceFastSync,
  discoverLocalLanguageServer,
  FamilyControlRuntime,
  generateDeviceEd25519KeyPair,
  getUserStatusAndBlindIdentity,
  InMemoryVaultProvider,
  LocalConfigSchema,
  probeQuotaViaAgyCli,
  readAppStorageAccountInfoFastSync,
  retrieveUserQuotaSummary,
} from "../src/index.ts";

function createMockCliLsServer(state: {
  csrfToken: string;
  email: string | null;
  remainingFraction: number;
}) {
  const server = http.createServer((req, res) => {
    const token = req.headers["x-codeium-csrf-token"];
    if (req.url === "/exa.language_server_pb.LanguageServerService/GetUserStatus") {
      if (token !== state.csrfToken) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "invalid_csrf" }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          userStatus: state.email
            ? {
                email: state.email,
                name: "CLI Member",
                userTier: { id: "g1-ultra-tier", name: "Google AI Ultra" },
              }
            : {},
        }),
      );
      return;
    }
    if (req.url === "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary") {
      if (token !== state.csrfToken) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "invalid_csrf" }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          response: {
            groups: [
              {
                buckets: [
                  {
                    bucketId: "gemini-5h",
                    displayName: "Gemini 5h",
                    window: "5h",
                    remainingFraction: state.remainingFraction,
                    resetTime: new Date(Date.now() + 3_600_000).toISOString(),
                  },
                ],
              },
            ],
          },
        }),
      );
      return;
    }
    res.writeHead(404).end();
  });

  return {
    async listen(): Promise<number> {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      return (server.address() as AddressInfo).port;
    },
    async close(): Promise<void> {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

describe("agy 1.6.x CLI daemon discovery, unified token surface & headless/closed-Desktop runtime identity", () => {
  it("discovers antigravity-cli/daemon/cli-server.json when Desktop hub_*.json is absent and yields to Desktop hub_*.json when alive", async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "fc-cli-ls-"));
    const cliDaemonState = {
      csrfToken: "cli-daemon-csrf-token",
      email: "cli.member@example.com",
      remainingFraction: 0.78,
    };
    const desktopState = {
      csrfToken: "desktop-hub-csrf-token",
      email: "desktop.member@example.com",
      remainingFraction: 0.64,
    };
    const cliServer = createMockCliLsServer(cliDaemonState);
    const desktopServer = createMockCliLsServer(desktopState);
    const cliPort = await cliServer.listen();
    const desktopPort = await desktopServer.listen();

    try {
      const cliDaemonDir = path.join(tmpHome, ".gemini", "antigravity-cli", "daemon");
      fs.mkdirSync(cliDaemonDir, { recursive: true });
      const cliJsonPath = path.join(cliDaemonDir, "cli-server.json");

      // Dead PID in cli-server.json must be rejected
      fs.writeFileSync(
        cliJsonPath,
        JSON.stringify({
          schemaVersion: 1,
          protocolVersion: 1,
          pid: 999_999_991,
          port: cliPort,
          csrfToken: cliDaemonState.csrfToken,
          version: "1.6.4",
          mode: "shared",
        }),
        "utf8",
      );
      assert.equal(
        await discoverLocalLanguageServer({
          userHomeDir: tmpHome,
          env: {},
          healthTimeoutMs: 1000,
        }),
        null,
      );

      // Live PID + valid port + valid CSRF -> discovered with source="cli_daemon" & lsVersion="1.6.4"
      fs.writeFileSync(
        cliJsonPath,
        JSON.stringify({
          schemaVersion: 1,
          protocolVersion: 1,
          pid: process.pid,
          port: cliPort,
          csrfToken: cliDaemonState.csrfToken,
          version: "1.6.4",
          mode: "shared",
        }),
        "utf8",
      );
      const cliConn = await discoverLocalLanguageServer({
        userHomeDir: tmpHome,
        env: {},
        healthTimeoutMs: 1000,
      });
      assert.ok(cliConn);
      assert.equal(cliConn.source, "cli_daemon");
      assert.equal(cliConn.baseUrl, `http://127.0.0.1:${cliPort}`);
      assert.equal(cliConn.csrfToken, cliDaemonState.csrfToken);
      assert.equal(cliConn.lsVersion, "1.6.4");
      assert.equal(cliConn.pid, process.pid);

      const status = await getUserStatusAndBlindIdentity(cliConn, {
        lsOptions: { userHomeDir: tmpHome, env: {}, rpcTimeoutMs: 1500 },
      });
      assert.equal(status.signedIn, true);
      assert.equal(status.activeSurface, "cli");
      assert.ok(status.localIdentityFingerprint);

      const quotas = await retrieveUserQuotaSummary(cliConn, {
        userHomeDir: tmpHome,
        env: {},
        rpcTimeoutMs: 1500,
      });
      assert.equal(quotas.length, 1);
      assert.equal(quotas[0]?.bucketId, "gemini-5h");
      assert.equal(quotas[0]?.remainingPpm, 780_000);

      // Configured GEMINI_HOME sibling antigravity-cli/daemon/cli-server.json is also discovered
      const customGeminiHome = path.join(tmpHome, "custom-gemini-home");
      const customCliDir = path.join(customGeminiHome, "antigravity-cli", "daemon");
      fs.mkdirSync(customCliDir, { recursive: true });
      fs.rmSync(cliJsonPath, { force: true });
      fs.writeFileSync(
        path.join(customCliDir, "cli-server.json"),
        JSON.stringify({
          pid: process.pid,
          port: cliPort,
          csrfToken: cliDaemonState.csrfToken,
          lsVersion: "cli-ls-1.6.4",
        }),
        "utf8",
      );
      const customConn = await discoverLocalLanguageServer({
        userHomeDir: tmpHome,
        env: { GEMINI_HOME: customGeminiHome },
        healthTimeoutMs: 1000,
      });
      assert.ok(customConn);
      assert.equal(customConn.source, "cli_daemon");
      assert.equal(customConn.lsVersion, "cli-ls-1.6.4");

      // Restore default cli-server.json and write a live Desktop hub_*.json -> Desktop MUST win precedence!
      fs.writeFileSync(
        cliJsonPath,
        JSON.stringify({
          pid: process.pid,
          port: cliPort,
          csrfToken: cliDaemonState.csrfToken,
          version: "1.6.4",
        }),
        "utf8",
      );
      const desktopDaemonDir = path.join(tmpHome, ".gemini", "antigravity", "daemon");
      fs.mkdirSync(desktopDaemonDir, { recursive: true });
      fs.writeFileSync(
        path.join(desktopDaemonDir, `hub_${process.pid}.json`),
        JSON.stringify({
          pid: process.pid,
          httpPort: desktopPort,
          csrfToken: desktopState.csrfToken,
          lsVersion: "desktop-2.42.0",
        }),
        "utf8",
      );
      const preferredConn = await discoverLocalLanguageServer({
        userHomeDir: tmpHome,
        env: {},
        healthTimeoutMs: 1000,
      });
      assert.ok(preferredConn);
      assert.equal(preferredConn.source, "daemon_hub");
      assert.equal(preferredConn.baseUrl, `http://127.0.0.1:${desktopPort}`);
      assert.equal(preferredConn.lsVersion, "desktop-2.42.0");
    } finally {
      await cliServer.close();
      await desktopServer.close();
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("authenticates family CLI daemon without app_storage.json (or with stale closed-Desktop storage), isolates personal CLI logins, and keeps Desktop conflict checks intact", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-cli-rt-"));
    const familyId = randomUUID();
    const keys = await deriveFamilyKeys("synthetic-cli-daemon-passkey", familyId);
    const vault = new InMemoryVaultProvider();
    const kp = await generateDeviceEd25519KeyPair();
    vault.saveFamilyVault(familyId, {
      kMasterRaw: keys.kMasterRaw,
      ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
      createdAtMs: Date.now(),
    });

    const familyEmail = "family.cli@example.com";
    const personalEmail = "personal.cli@example.com";
    const staleDesktopEmail = "stale.closed.desktop@example.com";
    const familyBlindId = await computeAccountBlindId(keys.kBlind, familyEmail);
    const personalBlindId = await computeAccountBlindId(keys.kBlind, personalEmail);

    const config = LocalConfigSchema.parse({
      schemaVersion: 2,
      familyId,
      deviceId: randomUUID(),
      hubApiBaseUrl: "https://hub.example.com",
      knownFamilyAccountBlindIds: [familyBlindId],
      personalAccountBlindIds: [],
    });
    fs.writeFileSync(path.join(tmpDir, "config.json"), JSON.stringify(config), "utf8");

    const cliState = {
      csrfToken: "cli-rt-csrf",
      email: familyEmail as string | null,
      remainingFraction: 0.88,
    };
    const desktopState = {
      csrfToken: "desktop-rt-csrf",
      email: familyEmail as string | null,
      remainingFraction: 0.75,
    };
    const cliServer = createMockCliLsServer(cliState);
    const desktopServer = createMockCliLsServer(desktopState);
    const cliPort = await cliServer.listen();
    const desktopPort = await desktopServer.listen();

    const cliDaemonDir = path.join(tmpDir, ".gemini", "antigravity-cli", "daemon");
    fs.mkdirSync(cliDaemonDir, { recursive: true });
    fs.writeFileSync(
      path.join(cliDaemonDir, "cli-server.json"),
      JSON.stringify({
        pid: process.pid,
        port: cliPort,
        csrfToken: cliState.csrfToken,
        version: "1.6.4",
      }),
      "utf8",
    );

    const hubCalls: string[] = [];
    const hubPulses: Array<Record<string, unknown>> = [];

    const rt = new FamilyControlRuntime({
      pluginDataDir: tmpDir,
      userHomeDir: tmpDir,
      appDataDir: tmpDir,
      localAppDataDir: tmpDir,
      vaultProvider: vault,
      env: {},
      fetchImpl: async (input, init) => {
        const url = new URL(String(input));
        if (url.hostname === "127.0.0.1") {
          // Route loopback RPC to the real mock HTTP server
          return fetch(url, init);
        }
        hubCalls.push(url.pathname);
        if (url.pathname.endsWith("/identity-probe")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { accountBlindId?: string };
          const matched = body.accountBlindId === familyBlindId;
          return Response.json({
            ok: true,
            accountMatched: matched,
            ...(matched ? { accessPolicy: "authorized" } : {}),
            serverTimeMs: Date.now(),
          });
        }
        if (url.pathname.endsWith("/pulse")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          hubPulses.push(body);
          return Response.json({
            serverTimeMs: Date.now(),
            accountMatched: true,
            accessPolicy: "authorized",
            policyRevision: 1,
            ack: { inserted: 0, updated: 0, unchanged: 0 },
            myBucketBudgets: [],
            peerActiveLeases: [],
            nextAttestNonce: "nonce-cli-1",
          });
        }
        if (url.pathname.endsWith("/roster")) {
          return Response.json({
            familyId,
            serverTimeMs: Date.now(),
            policyRevision: 1,
            members: [
              {
                accountBlindId: familyBlindId,
                role: "member",
                accessPolicy: "authorized",
                status: "active",
                e2eeProfileBlob: null,
                pluginInstalled: true,
                activeStatus: "installed_online",
                lastSeenMs: Date.now(),
                integrityStatus: "verified",
                clientVersion: "0.8.7",
                todayUsage: { stepsCount: 3, totalTokens: 300, costMicroUsd: 5 },
                liveWindowUsedPct: 12,
              },
            ],
            reconciliation: [],
            unmonitoredAnalysis: null,
            recentViolations: [],
          });
        }
        return Response.json({ error: "not_found" }, { status: 404 });
      },
    });

    try {
      // 1) Headless / no app_storage.json: authenticates family account via cli_daemon & uploads pulse
      const snap1 = await rt.refreshNow();
      assert.equal(snap1.mode, "authorized_family");
      assert.equal(snap1.pendingSwitch, false);
      assert.equal(snap1.identityError, undefined);
      assert.equal(snap1.activeAccountBlindId, familyBlindId);
      assert.equal(snap1.quotaSource, "cli");
      assert.equal(snap1.activeSurface, "cli");
      assert.equal(snap1.storageUnverified, false);
      assert.equal(snap1.buckets[0]?.remainingPpm, 880_000);
      assert.equal(hubPulses.length, 1);
      const roster = await rt.getFamilyRoster();
      assert.ok(roster);
      assert.equal(roster.members[0]?.accountBlindId, familyBlindId);

      // 2) Closed Desktop leaves a stale different account in app_storage.json while Desktop LS is NOT running:
      //    cli_daemon remains authoritative and must NOT fail with identity_mismatch!
      const agyAppDir = path.join(tmpDir, "Antigravity");
      fs.mkdirSync(agyAppDir, { recursive: true });
      fs.writeFileSync(
        path.join(agyAppDir, "app_storage.json"),
        JSON.stringify({ "agy.onboarding.lastLoginUsername": staleDesktopEmail }),
        "utf8",
      );
      const snapStaleDesktop = await rt.refreshNow();
      assert.equal(snapStaleDesktop.mode, "authorized_family");
      assert.equal(snapStaleDesktop.pendingSwitch, false);
      assert.equal(snapStaleDesktop.identityError, undefined);
      assert.equal(snapStaleDesktop.activeAccountBlindId, familyBlindId);
      assert.equal(hubPulses.length, 2);

      // 3) CLI switches to a personal (non-family) account -> enters personal_bypass with ZERO pulse uploads & blocks roster
      cliState.email = personalEmail;
      assert.equal(await rt.getFamilyRoster(), null);
      const snapPersonal = await rt.refreshNow();
      assert.equal(snapPersonal.mode, "personal_bypass");
      assert.equal(snapPersonal.pendingSwitch, false);
      assert.equal(snapPersonal.activeAccountBlindId, null);
      assert.equal(hubPulses.length, 2, "Personal CLI session must never upload a sync pulse");
      assert.ok(rt.loadOrCreateConfig().personalAccountBlindIds.includes(personalBlindId));
      assert.equal(await rt.getFamilyRoster(), null);

      // 4) Desktop hub_*.json starts running while app_storage.json holds staleDesktopEmail != desktopState.email:
      //    Desktop LS takes priority over cli-server.json AND enforces Desktop app_storage.json conflict check!
      const desktopDaemonDir = path.join(tmpDir, ".gemini", "antigravity", "daemon");
      fs.mkdirSync(desktopDaemonDir, { recursive: true });
      fs.writeFileSync(
        path.join(desktopDaemonDir, `hub_${process.pid}.json`),
        JSON.stringify({
          pid: process.pid,
          httpPort: desktopPort,
          csrfToken: desktopState.csrfToken,
          lsVersion: "desktop-2.42.0",
        }),
        "utf8",
      );
      const snapConflict = await rt.refreshNow();
      assert.equal(snapConflict.identityError, "identity_mismatch");
      assert.equal(snapConflict.pendingSwitch, true);
      assert.equal(hubPulses.length, 2);
    } finally {
      rt.close();
      await cliServer.close();
      await desktopServer.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("detects cli surface from antigravity-oauth-token-unified via stat/mtime without reading token contents", () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "fc-cli-tok-"));
    try {
      const cliDir = path.join(tmpHome, ".gemini", "antigravity-cli");
      fs.mkdirSync(cliDir, { recursive: true });

      // Empty home -> defaults to desktop
      assert.equal(
        detectActiveSurfaceFastSync({ userHomeDir: tmpHome, appDataDir: tmpHome, env: {} }),
        "desktop",
      );

      // Create agy 1.6.x unified token file with non-UTF8 / unreadable permissions (0o000 on POSIX)
      const unifiedTokPath = path.join(cliDir, "antigravity-oauth-token-unified");
      fs.writeFileSync(unifiedTokPath, Buffer.from([0xff, 0xfe, 0x00, 0xfd]));
      if (process.platform !== "win32") {
        fs.chmodSync(unifiedTokPath, 0o000);
      }

      assert.equal(
        detectActiveSurfaceFastSync({ userHomeDir: tmpHome, appDataDir: tmpHome, env: {} }),
        "cli",
      );
      assert.equal(
        readAppStorageAccountInfoFastSync({ userHomeDir: tmpHome, appDataDir: tmpHome, env: {} })
          .activeSurface,
        "cli",
      );

      // Legacy antigravity-oauth-token continues to be recognized as well
      if (process.platform !== "win32") {
        fs.chmodSync(unifiedTokPath, 0o600);
      }
      fs.unlinkSync(unifiedTokPath);
      const legacyTokPath = path.join(cliDir, "antigravity-oauth-token");
      fs.writeFileSync(legacyTokPath, "opaque");
      assert.equal(
        detectActiveSurfaceFastSync({ userHomeDir: tmpHome, appDataDir: tmpHome, env: {} }),
        "cli",
      );
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("injects AGY_FC_INTERNAL_PROBE=1 into agy subprocess calls in probeQuotaViaAgyCli", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-cli-probe-"));
    try {
      const envLogPath = path.join(tmpDir, "captured-env.jsonl");
      const helperJsPath = path.join(tmpDir, "fake-agy.mjs");
      fs.writeFileSync(
        helperJsPath,
        [
          'import fs from "node:fs";',
          `const logPath = ${JSON.stringify(envLogPath)};`,
          "const args = process.argv.slice(2);",
          "fs.appendFileSync(logPath, JSON.stringify({",
          "  args,",
          "  internalProbe: process.env.AGY_FC_INTERNAL_PROBE ?? null,",
          "  geminiKey: process.env.GEMINI_API_KEY ?? null,",
          "  geminiBaseUrl: process.env.GOOGLE_GEMINI_BASE_URL ?? null,",
          '}) + "\\n", "utf8");',
          'if (args[0] === "--version") {',
          '  process.stdout.write("agy 1.6.4\\n");',
          "  process.exit(0);",
          "}",
          'if (args[0] === "usage" && args[1] === "--json") {',
          "  process.stdout.write(JSON.stringify({",
          "    command: { data: { groups: [{ buckets: [",
          '      { id: "gemini-5h", name: "Gemini 5h", remaining_fraction: 0.71, reset_time: "2030-01-01T00:00:00Z" }',
          "    ] }] } }",
          "  }));",
          "  process.exit(0);",
          "}",
          "process.exit(1);",
        ].join("\n"),
        "utf8",
      );

      let wrapperPath: string;
      if (process.platform === "win32") {
        wrapperPath = path.join(tmpDir, "fake-agy.cmd");
        fs.writeFileSync(
          wrapperPath,
          `@echo off\r\n"${process.execPath}" "${helperJsPath}" %*\r\n`,
          "utf8",
        );
      } else {
        wrapperPath = path.join(tmpDir, "fake-agy");
        fs.writeFileSync(
          wrapperPath,
          `#!/bin/sh\nexec "${process.execPath}" "${helperJsPath}" "$@"\n`,
          { encoding: "utf8", mode: 0o755 },
        );
      }

      const buckets = await probeQuotaViaAgyCli({
        cliExecutableOverride: wrapperPath,
        env: {
          ...process.env,
          GEMINI_API_KEY: "should-be-stripped",
          GOOGLE_GEMINI_BASE_URL: "https://example.com/should-be-stripped",
        },
        timeoutMs: 8000,
      });

      assert.ok(buckets);
      assert.equal(buckets.length, 1);
      assert.equal(buckets[0]?.bucketId, "gemini-5h");
      assert.equal(buckets[0]?.remainingPpm, 710_000);

      const invocations = fs
        .readFileSync(envLogPath, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as {
          args: string[];
          internalProbe: string | null;
          geminiKey: string | null;
          geminiBaseUrl: string | null;
        });
      assert.equal(invocations.length, 2);
      assert.deepEqual(invocations[0]?.args, ["--version"]);
      assert.equal(invocations[0]?.internalProbe, "1");
      assert.equal(invocations[0]?.geminiKey, null);
      assert.equal(invocations[0]?.geminiBaseUrl, null);
      assert.deepEqual(invocations[1]?.args, ["usage", "--json"]);
      assert.equal(invocations[1]?.internalProbe, "1");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
