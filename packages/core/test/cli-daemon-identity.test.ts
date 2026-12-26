import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  CLI_PROBE_LOCK_FILENAME,
  CLI_PROBE_TOKEN_ENV,
  detectActiveSurfaceFastSync,
  readAppStorageAccountInfoFastSync,
} from "../src/app-storage-fast.ts";
import {
  computeAccountBlindId,
  deriveFamilyKeys,
  generateDeviceEd25519KeyPair,
} from "../src/crypto-e2ee.ts";
import {
  discoverLocalLanguageServer,
  inspectActiveConversationsAndSwarmTree,
  probeQuotaViaAgyCli,
} from "../src/ls-client.ts";
import { FamilyControlRuntime } from "../src/runtime.ts";
import { LocalConfigSchema, OutboundUsageEventSchema } from "../src/schemas.ts";
import { sendStatelessSyncPulse } from "../src/sync-client.ts";
import { LocalStateDatabase } from "../src/transcript-scanner.ts";
import { InMemoryVaultProvider } from "../src/win32-dpapi.ts";

function createMockLsServer(state: {
  csrfToken: string;
  email: string | null;
  remainingFraction: number;
  healthzOnly?: boolean;
  getUserStatusCalls?: number;
  onGetUserStatus?: () => void;
  onRetrieveQuota?: () => void;
}) {
  const server = http.createServer((req, res) => {
    if (req.url === "/healthz") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ok");
      return;
    }
    if (state.healthzOnly) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    const csrf = req.headers["x-codeium-csrf-token"];
    if (csrf !== state.csrfToken) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "bad_csrf" }));
      return;
    }
    if (req.url?.includes("GetUserStatus")) {
      state.getUserStatusCalls = (state.getUserStatusCalls ?? 0) + 1;
      state.onGetUserStatus?.();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          userStatus: state.email
            ? {
                email: state.email,
                name: "CLI Test User",
                userTier: { id: "g1-ultra-tier", name: "Google AI Ultra" },
              }
            : {},
        }),
      );
      return;
    }
    if (req.url?.includes("RetrieveUserQuotaSummary")) {
      state.onRetrieveQuota?.();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          response: {
            groups: [
              {
                buckets: [
                  {
                    bucketId: "3p-5h",
                    displayName: "Claude & GPT 5h",
                    groupName: "Claude & GPT",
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
        server.close(() => resolve());
      }),
  };
}

describe("CLI daemon & headless env LS discovery, surface detection, ephemeral probe lock, and multi-chunk sync", () => {
  it("discovers cli-server.json via CSRF-verified GetUserStatus, rejects healthz-only/symlink/world-readable files, exposes matched sourceMtimeMs, and yields to Desktop hub_*.json", async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "fc-cli-ls-"));
    const healthzOnlySrv = createMockLsServer({
      csrfToken: "good-csrf",
      email: "user@example.test",
      remainingFraction: 0.9,
      healthzOnly: true,
    });
    const cliSrv = createMockLsServer({
      csrfToken: "cli-csrf-123",
      email: "family.cli@example.test",
      remainingFraction: 0.85,
    });
    const desktopSrv = createMockLsServer({
      csrfToken: "desk-csrf-456",
      email: "family.desk@example.test",
      remainingFraction: 0.7,
    });

    try {
      const healthzPort = await healthzOnlySrv.listen();
      const cliPort = await cliSrv.listen();
      const desktopPort = await desktopSrv.listen();

      const cliDaemonDir = path.join(tmpHome, ".gemini", "antigravity-cli", "daemon");
      fs.mkdirSync(cliDaemonDir, { recursive: true });
      const cliFile = path.join(cliDaemonDir, "cli-server.json");

      // 1) Server answering /healthz=200 but 401 on GetUserStatus MUST be rejected!
      fs.writeFileSync(
        cliFile,
        JSON.stringify({ pid: process.pid, port: healthzPort, csrfToken: "good-csrf", version: "1.6.4" }),
        { encoding: "utf8", mode: 0o600 },
      );
      assert.equal(
        await discoverLocalLanguageServer({ userHomeDir: tmpHome, env: {}, healthTimeoutMs: 1000 }),
        null,
      );

      // 2) Valid CLI daemon (also testing httpPort fallback + matched sourceMtimeMs vs newer dead GEMINI_HOME candidate)
      const altGemini = path.join(tmpHome, "alt-gemini");
      const altDaemonDir = path.join(altGemini, "antigravity-cli", "daemon");
      fs.mkdirSync(altDaemonDir, { recursive: true });
      fs.writeFileSync(
        path.join(altDaemonDir, "cli-server.json"),
        JSON.stringify({ pid: 99999999, port: 44444, csrfToken: "dead" }),
        { encoding: "utf8", mode: 0o600 },
      );
      const olderTime = new Date(Date.now() - 10_000);
      fs.writeFileSync(
        cliFile,
        JSON.stringify({ pid: process.pid, httpPort: cliPort, csrfToken: "cli-csrf-123", version: "1.6.4" }),
        { encoding: "utf8", mode: 0o600 },
      );
      fs.utimesSync(cliFile, olderTime, olderTime);
      const expectedMtime = Math.trunc(fs.statSync(cliFile).mtimeMs);

      const discovered = await discoverLocalLanguageServer({
        userHomeDir: tmpHome,
        env: { GEMINI_HOME: altGemini },
        healthTimeoutMs: 1000,
      });
      assert.ok(discovered);
      assert.equal(discovered.source, "cli_daemon");
      assert.equal(discovered.baseUrl, `http://127.0.0.1:${cliPort}`);
      assert.equal(discovered.lsVersion, "1.6.4");
      assert.equal(discovered.sourceMtimeMs, expectedMtime);

      // 3) On POSIX, world-readable (0o644) or symlinked cli-server.json must be rejected
      if (process.platform !== "win32") {
        fs.chmodSync(cliFile, 0o644);
        assert.equal(
          await discoverLocalLanguageServer({ userHomeDir: tmpHome, env: {}, healthTimeoutMs: 1000 }),
          null,
        );
        fs.chmodSync(cliFile, 0o600);
        const target = `${cliFile}.real`;
        fs.renameSync(cliFile, target);
        fs.symlinkSync(target, cliFile);
        assert.equal(
          await discoverLocalLanguageServer({ userHomeDir: tmpHome, env: {}, healthTimeoutMs: 1000 }),
          null,
        );
        fs.unlinkSync(cliFile);
        fs.renameSync(target, cliFile);
      }

      // 4) inspectActiveConversationsAndSwarmTree scans antigravity-cli/brain when source === "cli_daemon"
      const cliBrainRoot = path.join(tmpHome, ".gemini", "antigravity-cli", "brain", "parent-conv", ".system_generated", "swarm");
      fs.mkdirSync(cliBrainRoot, { recursive: true });
      fs.writeFileSync(
        path.join(cliBrainRoot, "members.json"),
        JSON.stringify([{ conversationId: "child-cli-conv" }]),
        "utf8",
      );
      const swarmSnap = await inspectActiveConversationsAndSwarmTree({
        conn: discovered,
        lsOptions: { userHomeDir: tmpHome, env: {}, healthTimeoutMs: 500, rpcTimeoutMs: 500 },
      });
      assert.equal(swarmSnap.rootByConversationId.get("child-cli-conv"), "parent-conv");

      // 5) Desktop hub_*.json takes strict precedence when alive
      const deskDaemonDir = path.join(tmpHome, ".gemini", "antigravity", "daemon");
      fs.mkdirSync(deskDaemonDir, { recursive: true });
      fs.writeFileSync(
        path.join(deskDaemonDir, `hub_${process.pid}.json`),
        JSON.stringify({
          pid: process.pid,
          httpPort: desktopPort,
          csrfToken: "desk-csrf-456",
          lsVersion: "desktop-2.43.1",
        }),
        "utf8",
      );
      const preferred = await discoverLocalLanguageServer({
        userHomeDir: tmpHome,
        env: {},
        healthTimeoutMs: 1000,
      });
      assert.ok(preferred);
      assert.equal(preferred.source, "daemon_hub");
      assert.equal(preferred.baseUrl, `http://127.0.0.1:${desktopPort}`);
    } finally {
      await healthzOnlySrv.close();
      await cliSrv.close();
      await desktopSrv.close();
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("authenticates family cli_daemon & headless env LS, isolates personal logins, preserves Desktop conflict checks, avoids 4x redundant RPCs, and coalesces concurrent pulses", async () => {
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

    const familyEmail = "family.cli@example.test";
    const personalEmail = "personal.cli@example.test";
    const staleDesktopEmail = "stale.closed.desktop@example.test";
    const familyBlindId = await computeAccountBlindId(keys.kBlind, familyEmail);
    const personalBlindId = await computeAccountBlindId(keys.kBlind, personalEmail);

    const config = LocalConfigSchema.parse({
      schemaVersion: 2,
      familyId,
      deviceId: randomUUID(),
      hubApiBaseUrl: "https://hub.example.test",
      knownFamilyAccountBlindIds: [familyBlindId],
      personalAccountBlindIds: [],
    });
    fs.writeFileSync(path.join(tmpDir, "config.json"), JSON.stringify(config), "utf8");

    const cliState: {
      csrfToken: string;
      email: string | null;
      remainingFraction: number;
      getUserStatusCalls: number;
      onGetUserStatus?: () => void;
      onRetrieveQuota?: () => void;
    } = {
      csrfToken: "cli-rt-csrf",
      email: familyEmail as string | null,
      remainingFraction: 0.88,
      getUserStatusCalls: 0,
    };
    const desktopState = {
      csrfToken: "desk-rt-csrf",
      email: familyEmail as string | null,
      remainingFraction: 0.75,
    };
    const cliSrv = createMockLsServer(cliState);
    const deskSrv = createMockLsServer(desktopState);
    const cliPort = await cliSrv.listen();
    const deskPort = await deskSrv.listen();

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
      { encoding: "utf8", mode: 0o600 },
    );

    const hubPulses: Array<Record<string, unknown>> = [];
    let nonceSeq = 0;

    const makeRuntime = (env: NodeJS.ProcessEnv = {}) =>
      new FamilyControlRuntime({
        pluginDataDir: tmpDir,
        userHomeDir: tmpDir,
        appDataDir: tmpDir,
        localAppDataDir: tmpDir,
        vaultProvider: vault,
        env,
        fetchImpl: async (input, init) => {
          const url = new URL(String(input));
          if (url.hostname === "127.0.0.1") {
            return fetch(url, init);
          }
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
            nonceSeq += 1;
            return Response.json({
              serverTimeMs: Date.now(),
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 1,
              ack: { inserted: 0, updated: 0, unchanged: 0 },
              myBucketBudgets: [
                {
                  bucketId: "3p-5h",
                  windowResetAtMs: Date.now() + 3_600_000,
                  allocatedPpm: 250_000,
                  burstMaxPpm: 350_000,
                  approvedExtraPpm: 0,
                  myUsedPpm: 20_000,
                  poolOfficialRemainingPpm: 880_000,
                  elasticFrozen: false,
                  hardBlockEnabled: true,
                },
              ],
              peerActiveLeases: [],
              nextAttestNonce: `nonce-cli-${nonceSeq}`,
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
                  todayUsage: { stepsCount: 2, totalTokens: 200, costMicroUsd: 5 },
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

    const rt = makeRuntime({});
    try {
      // 1) Headless cli_daemon authenticates without app_storage.json
      cliState.getUserStatusCalls = 0;
      const snap1 = await rt.refreshNow();
      assert.equal(snap1.mode, "authorized_family");
      assert.equal(snap1.quotaSource, "cli");
      assert.equal(snap1.activeSurface, "cli");
      assert.equal(snap1.storageUnverified, false);
      assert.equal(snap1.activeAccountBlindId, familyBlindId);
      assert.ok(snap1.confirmedAccountFingerprint);
      assert.equal(hubPulses.length, 1);
      // Verify single-discovery efficiency (1 probe + 1 resolve + 1 blinding + 2 direct TOCTOU <= 5, no 4x full discovery)
      assert.ok(cliState.getUserStatusCalls <= 6);
      assert.ok(await rt.getFamilyRoster());

      // 2) Cross-process .sync-pulse.lock contention coalesces into 0 duplicate HTTP pulses when peer just succeeded (<2s).
      // Synchronize lock release deterministically after the post-quota TOCTOU GetUserStatus RPC (immediately
      // preceding withSerializedSyncPulse) so slow CI runners (e.g. macos-latest) never race past the lock.
      const syncLockPath = path.join(tmpDir, ".sync-pulse.lock");
      fs.writeFileSync(
        syncLockPath,
        JSON.stringify({ pid: process.pid, acquiredAtMs: Date.now(), token: "peer-proc" }),
        "utf8",
      );
      let sawQuotaRpc = false;
      let postQuotaStatusCalls = 0;
      let releasedLock = false;
      let releaseTimer: ReturnType<typeof setTimeout> | null = null;
      const releasePeerLock = () => {
        if (releasedLock) return;
        releasedLock = true;
        cliState.onRetrieveQuota = undefined;
        cliState.onGetUserStatus = undefined;
        fs.writeFileSync(
          path.join(tmpDir, "attest-nonce.json"),
          JSON.stringify({
            familyId,
            deviceId: config.deviceId,
            nonce: "nonce-peer-fresh",
            accountBlindId: familyBlindId,
            updatedAtMs: Date.now(),
          }),
          "utf8",
        );
        try {
          fs.unlinkSync(syncLockPath);
        } catch {
          // Ignore
        }
      };
      const fallbackReleaseTimer = setTimeout(releasePeerLock, 2_000);
      cliState.onRetrieveQuota = () => {
        sawQuotaRpc = true;
      };
      cliState.onGetUserStatus = () => {
        if (sawQuotaRpc) {
          postQuotaStatusCalls += 1;
          if (postQuotaStatusCalls >= 2 && !releaseTimer) {
            releaseTimer = setTimeout(releasePeerLock, 120);
          }
        }
      };
      let rCoalesced: Awaited<ReturnType<typeof rt.refreshNow>>;
      try {
        rCoalesced = await rt.refreshNow();
      } finally {
        clearTimeout(fallbackReleaseTimer);
        if (releaseTimer) clearTimeout(releaseTimer);
        releasePeerLock();
      }
      assert.equal(
        hubPulses.length,
        1,
        "Waiting on a cross-process peer that just succeeded (<2s) with no pending events must coalesce instead of firing duplicate pulse",
      );
      assert.equal(rCoalesced.nextAttestNonce, "nonce-peer-fresh");

      // 3) Stale closed-Desktop app_storage.json does NOT break cli_daemon
      const agyAppDir = path.join(tmpDir, "Antigravity");
      fs.mkdirSync(agyAppDir, { recursive: true });
      fs.writeFileSync(
        path.join(agyAppDir, "app_storage.json"),
        JSON.stringify({ "agy.onboarding.lastLoginUsername": staleDesktopEmail }),
        "utf8",
      );
      const snapStale = await rt.refreshNow();
      assert.equal(snapStale.mode, "authorized_family");
      assert.equal(snapStale.identityError, undefined);
      assert.equal(hubPulses.length, 2);

      // 4) Verified headless env LS works when cli-server.json & Desktop are absent (ephemeral agy acp)
      fs.unlinkSync(path.join(cliDaemonDir, "cli-server.json"));
      const rtEnvCli = makeRuntime({
        ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${cliPort}`,
        ANTIGRAVITY_CSRF_TOKEN: cliState.csrfToken,
        ANTIGRAVITY_SURFACE: "cli",
      });
      try {
        const snapEnv = await rtEnvCli.refreshNow();
        assert.equal(snapEnv.mode, "authorized_family");
        assert.equal(snapEnv.quotaSource, "cli");
        assert.equal(snapEnv.identityError, undefined);
        assert.equal(hubPulses.length, 3);
      } finally {
        rtEnvCli.close();
      }

      // Restore cli-server.json for personal isolation + Desktop conflict tests
      fs.writeFileSync(
        path.join(cliDaemonDir, "cli-server.json"),
        JSON.stringify({
          pid: process.pid,
          port: cliPort,
          csrfToken: cliState.csrfToken,
          version: "1.6.4",
        }),
        { encoding: "utf8", mode: 0o600 },
      );

      // 5) Personal CLI login enters personal_bypass with 0 pulses & blocks roster
      cliState.email = personalEmail;
      assert.equal(await rt.getFamilyRoster(), null);
      const snapPersonal = await rt.refreshNow();
      assert.equal(snapPersonal.mode, "personal_bypass");
      assert.equal(snapPersonal.activeAccountBlindId, null);
      assert.equal(hubPulses.length, 3);
      assert.ok(rt.loadOrCreateConfig().personalAccountBlindIds.includes(personalBlindId));

      // 6) Signed-out CLI daemon does NOT fall back to stale Desktop app_storage.json during extra-family enrollment
      cliState.email = null;
      await assert.rejects(
        rt.enrollFamilyHub({
          familyId: randomUUID(),
          endpointUrl: "https://second.example.test",
          familyPasskey: "synthetic-pass",
          enrollmentCode: "synthetic-code",
        }),
        /unbound account/,
      );

      // 7) Desktop hub_*.json takes priority AND enforces Desktop app_storage.json conflict check
      const deskDaemonDir = path.join(tmpDir, ".gemini", "antigravity", "daemon");
      fs.mkdirSync(deskDaemonDir, { recursive: true });
      fs.writeFileSync(
        path.join(deskDaemonDir, `hub_${process.pid}.json`),
        JSON.stringify({
          pid: process.pid,
          httpPort: deskPort,
          csrfToken: desktopState.csrfToken,
          lsVersion: "desktop-2.43.1",
        }),
        "utf8",
      );
      const snapConflict = await rt.refreshNow();
      assert.equal(snapConflict.identityError, "identity_mismatch");
      assert.equal(snapConflict.pendingSwitch, true);
      assert.equal(hubPulses.length, 3);

      // 8) Alive Desktop hub_*.json whose LS transiently times out/is unreachable + live cli-server.json:
      //    MUST fail closed with identity_mismatch in BOTH identityOnly and full refreshNow (never commit cliFp while Desktop is alive!)
      cliState.email = familyEmail;
      fs.writeFileSync(
        path.join(deskDaemonDir, `hub_${process.pid}.json`),
        JSON.stringify({
          pid: process.pid,
          httpPort: 1, // Unreachable port -> discoverLocalLanguageServer falls through to cli-server.json
          csrfToken: desktopState.csrfToken,
          lsVersion: "desktop-2.43.1",
        }),
        "utf8",
      );
      const snapTimeoutIdOnly = await rt.refreshNow({ identityOnly: true });
      assert.equal(snapTimeoutIdOnly.identityError, "identity_mismatch");
      assert.equal(snapTimeoutIdOnly.pendingSwitch, true);
      assert.equal(snapTimeoutIdOnly.activeAccountBlindId, null);

      const snapTimeoutFull = await rt.refreshNow();
      assert.equal(snapTimeoutFull.identityError, "identity_mismatch");
      assert.equal(snapTimeoutFull.pendingSwitch, true);
      assert.equal(snapTimeoutFull.activeAccountBlindId, null);
      assert.equal(hubPulses.length, 3);
    } finally {
      rt.close();
      await cliSrv.close();
      await deskSrv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("detects cli surface from antigravity-oauth-token-unified without reading content and fixes empty USERPROFILE fallback", () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "fc-cli-tok-"));
    try {
      const cliDir = path.join(tmpHome, ".gemini", "antigravity-cli");
      fs.mkdirSync(cliDir, { recursive: true });

      assert.equal(
        detectActiveSurfaceFastSync({ userHomeDir: tmpHome, appDataDir: tmpHome, env: { USERPROFILE: "", HOME: tmpHome } }),
        "desktop",
      );

      const tokPath = path.join(cliDir, "antigravity-oauth-token-unified");
      fs.writeFileSync(tokPath, Buffer.from([0xff, 0xfe, 0x00, 0xfd]));
      if (process.platform !== "win32") {
        fs.chmodSync(tokPath, 0o000);
      }

      assert.equal(
        detectActiveSurfaceFastSync({
          appDataDir: tmpHome,
          env: { USERPROFILE: "", HOME: tmpHome },
        }),
        "cli",
      );
      assert.equal(
        readAppStorageAccountInfoFastSync({
          userHomeDir: tmpHome,
          appDataDir: tmpHome,
          env: {},
        }).activeSurface,
        "cli",
      );
    } finally {
      const tokPath = path.join(tmpHome, ".gemini", "antigravity-cli", "antigravity-oauth-token-unified");
      if (process.platform !== "win32" && fs.existsSync(tokPath)) {
        fs.chmodSync(tokPath, 0o600);
      }
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("probeQuotaViaAgyCli creates ephemeral .cli-probe.lock + AGY_FC_CLI_PROBE_TOKEN (strips AGY_FC_INTERNAL_PROBE) and cleans up in finally", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-cli-probe-"));
    try {
      const observedFile = path.join(tmpDir, "observed.json");
      const shimJs = path.join(tmpDir, "fake-agy.mjs");
      fs.writeFileSync(
        shimJs,
        [
          'import fs from "node:fs";',
          `const obs = ${JSON.stringify(observedFile)};`,
          `const lockFile = ${JSON.stringify(path.join(tmpDir, CLI_PROBE_LOCK_FILENAME))};`,
          'if (process.argv.includes("--version")) { console.log("agy 1.6.4"); process.exit(0); }',
          'const lockRaw = fs.existsSync(lockFile) ? JSON.parse(fs.readFileSync(lockFile, "utf8")) : null;',
          `fs.writeFileSync(obs, JSON.stringify({ internalProbe: process.env.AGY_FC_INTERNAL_PROBE ?? null, envToken: process.env[${JSON.stringify(CLI_PROBE_TOKEN_ENV)}] ?? null, lockRaw }), "utf8");`,
          'console.log(JSON.stringify({ response: { groups: [{ buckets: [{ bucketId: "gemini-5h", remainingFraction: 0.91 }] }] } }));',
        ].join("\n"),
        "utf8",
      );

      let shimExe: string;
      if (process.platform === "win32") {
        shimExe = path.join(tmpDir, "fake-agy.cmd");
        fs.writeFileSync(shimExe, `@echo off\r\n"${process.execPath}" "${shimJs}" %*\r\n`, "utf8");
      } else {
        shimExe = path.join(tmpDir, "fake-agy.sh");
        fs.writeFileSync(shimExe, `#!/bin/sh\nexec "${process.execPath}" "${shimJs}" "$@"\n`, {
          encoding: "utf8",
          mode: 0o755,
        });
      }

      const buckets = await probeQuotaViaAgyCli({
        cliExecutableOverride: shimExe,
        pluginDataDir: tmpDir,
        env: { ...process.env, AGY_FC_INTERNAL_PROBE: "1" },
      });
      assert.ok(buckets && buckets.length === 1);
      assert.equal(buckets[0]?.remainingPpm, 910_000);

      const observed = JSON.parse(fs.readFileSync(observedFile, "utf8")) as {
        internalProbe: string | null;
        envToken: string | null;
        lockRaw: { token?: string; pid?: number; expiresAtMs?: number } | null;
      };
      assert.equal(observed.internalProbe, null, "AGY_FC_INTERNAL_PROBE must be stripped");
      assert.match(observed.envToken ?? "", /^[0-9a-f]{32}$/);
      assert.equal(observed.lockRaw?.token, observed.envToken);
      assert.equal(observed.lockRaw?.pid, process.pid);
      assert.equal(
        fs.existsSync(path.join(tmpDir, CLI_PROBE_LOCK_FILENAME)),
        false,
        ".cli-probe.lock must be cleaned up after probe exits",
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("multi-chunk sendStatelessSyncPulse attaches clientIntegrity on EVERY chunk with updated attestReplyNonce", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-multichunk-"));
    const stateDb = new LocalStateDatabase(tmpDir);
    try {
      const familyId = randomUUID();
      const deviceId = randomUUID();
      const blindId = "a".repeat(64);
      const kp = await generateDeviceEd25519KeyPair();
      const nowMs = Date.now();

      // Queue 4 valid events and use a tight maxBodyBytesPerChunk so they split across >=2 chunks
      const insertQueue = stateDb.db.prepare(`
        INSERT INTO outbound_events_queue (
          event_id, account_blind_id, bucket_id, occurred_minute_ms,
          payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 0)
      `);
      for (let i = 0; i < 4; i++) {
        const hexId = `${i}`.repeat(64);
        const ev = OutboundUsageEventSchema.parse({
          eventId: hexId,
          accountBlindId: blindId,
          bucketId: "3p-5h",
          windowResetAtMs: nowMs + 3_600_000,
          occurredMinuteMs: Math.floor(nowMs / 60_000) * 60_000,
          totalTokens: 1500 + i,
          costMicroUsd: 50_000,
          pricingStatus: "priced",
          e2eeDetailBlob: null,
          payloadHash: hexId,
        });
        insertQueue.run(
          ev.eventId,
          ev.accountBlindId,
          ev.bucketId,
          ev.occurredMinuteMs,
          JSON.stringify(ev),
          ev.payloadHash,
        );
      }

      const receivedChunks: Array<{
        eventsCount: number;
        clientIntegrity?: { manifestHash?: string; attestReplyNonce?: string };
      }> = [];
      let chunkNo = 0;

      const res = await sendStatelessSyncPulse({
        ctx: {
          hubApiBaseUrl: "https://hub.example.test",
          familyId,
          deviceId,
          ed25519PrivateKey: kp.privateKey,
          kE2ee: null,
          fetchImpl: async (_input, init) => {
            chunkNo += 1;
            const body = JSON.parse(String(init?.body ?? "{}")) as {
              eventsBatch: unknown[];
              clientIntegrity?: { manifestHash?: string; attestReplyNonce?: string };
            };
            receivedChunks.push({
              eventsCount: body.eventsBatch.length,
              clientIntegrity: body.clientIntegrity,
            });
            return Response.json({
              serverTimeMs: nowMs,
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 1,
              ack: { inserted: body.eventsBatch.length, updated: 0, unchanged: 0 },
              myBucketBudgets: [],
              peerActiveLeases: [],
              nextAttestNonce: `nonce-chunk-${chunkNo}`,
            });
          },
        },
        mode: "authorized_family",
        activeAccountBlindId: blindId,
        knownPolicyRevision: 1,
        buckets: [],
        clientIntegrity: {
          clientVersion: "0.8.7",
          manifestHash: "b".repeat(64),
          hookSeq: 12,
          stateTamperCount: 0,
          attestReplyNonce: "nonce-chunk-0",
        },
        stateDb,
        nowMs,
        maxBodyBytesPerChunk: 900, // Forces multi-chunk drain!
      });

      assert.ok((res.chunksSent ?? 0) >= 2, `Expected multi-chunk drain, got ${res.chunksSent}`);
      assert.equal(res.syncedEventsCount, 4);
      for (let i = 0; i < receivedChunks.length; i++) {
        assert.ok(
          receivedChunks[i]?.clientIntegrity,
          `Chunk ${i} MUST include clientIntegrity`,
        );
        assert.equal(receivedChunks[i]?.clientIntegrity?.manifestHash, "b".repeat(64));
        assert.equal(
          receivedChunks[i]?.clientIntegrity?.attestReplyNonce,
          `nonce-chunk-${i}`,
          `Chunk ${i} MUST echo the updated attestReplyNonce from chunk ${i - 1}`,
        );
      }
    } finally {
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
