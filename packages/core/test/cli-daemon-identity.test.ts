import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  CLI_PROBE_LOCK_FILENAME,
  CLI_PROBE_TOKEN_ENV,
  detectActiveSurfaceFastSync,
  hasCliOauthTokenMarkerSync,
  hasExplicitCliOrAcpEnvHints,
  isRealSshConnectionValue,
  readAppStorageAccountInfoFastSync,
  readCliDaemonMtimeFastSync,
  resolveT3CodeHomeFast,
} from "../src/app-storage-fast.ts";
import {
  computeAccountBlindId,
  deriveFamilyKeys,
  generateDeviceEd25519KeyPair,
} from "../src/crypto-e2ee.ts";
import { collectLocalSessionTelemetry } from "../src/local-session-telemetry.ts";
import {
  discoverLocalLanguageServer,
  inspectActiveConversationsAndSwarmTree,
  isRemoteHost,
  probeQuotaViaAgyCli,
  resolveAntigravityCliRootDirs,
  resolveLocalCliDaemonCandidatesSync,
} from "../src/ls-client.ts";
import {
  FamilyControlRuntime,
  resolveRuntimeDirectories,
} from "../src/runtime.ts";
import { parseSafetyClassifierLogs } from "../src/safety-logs.ts";
import { LocalConfigSchema, OutboundUsageEventSchema } from "../src/schemas.ts";
import { sendStatelessSyncPulse } from "../src/sync-client.ts";
import {
  discoverAntigravityUsageRoots,
  LocalStateDatabase,
} from "../src/transcript-scanner.ts";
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

  it("supports hosted antigravity-acp oauth markers, daemon mtime/discovery, T3 Code/Orca telemetry roots, and env_headless auth without weakening alive Desktop conflict checks", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-acp-parity-"));
    const familyId = randomUUID();
    const keys = await deriveFamilyKeys("synthetic-acp-passkey", familyId);
    const vault = new InMemoryVaultProvider();
    const kp = await generateDeviceEd25519KeyPair();
    vault.saveFamilyVault(familyId, {
      kMasterRaw: keys.kMasterRaw,
      ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
      createdAtMs: Date.now(),
    });

    const familyEmail = "family.acp@example.test";
    const personalEmail = "personal.acp@example.test";
    const staleDesktopEmail = "stale.closed.desktop@example.test";
    const familyBlindId = await computeAccountBlindId(keys.kBlind, familyEmail);

    const t3Slot = "0123456789abcdef".repeat(4);
    const t3GeminiHome = path.join(tmpDir, ".t3", "userdata", "providers", "antigravity", t3Slot);
    const t3AcpDir = path.join(t3GeminiHome, "antigravity-acp");
    const t3PluginData = path.join(t3AcpDir, "plugin_data", "agy-family-control");
    fs.mkdirSync(path.join(t3AcpDir, "conversations"), { recursive: true });

    // 1) hasCliOauthTokenMarkerSync detects antigravity-acp token under T3 Code root (with and without GEMINI_HOME)
    assert.equal(
      hasCliOauthTokenMarkerSync({ userHomeDir: tmpDir, appDataDir: tmpDir, env: {} }),
      false,
    );
    const t3TokenPath = path.join(t3AcpDir, "antigravity-oauth-token-unified");
    fs.writeFileSync(t3TokenPath, Buffer.from([0x01, 0x02]));
    assert.equal(
      hasCliOauthTokenMarkerSync({ userHomeDir: tmpDir, appDataDir: tmpDir, env: {} }),
      true,
    );
    assert.equal(
      hasCliOauthTokenMarkerSync({
        userHomeDir: tmpDir,
        appDataDir: tmpDir,
        env: { GEMINI_HOME: t3GeminiHome },
      }),
      true,
    );
    assert.equal(
      detectActiveSurfaceFastSync({ userHomeDir: tmpDir, appDataDir: tmpDir, env: {} }),
      "cli",
    );
    assert.equal(
      detectActiveSurfaceFastSync({
        userHomeDir: tmpDir,
        appDataDir: tmpDir,
        env: { ANTIGRAVITY_SURFACE: "acp" },
      }),
      "cli",
    );

    // 2) resolveAntigravityCliRootDirs & readCliDaemonMtimeFastSync include antigravity-acp under GEMINI_HOME and ~/.gemini
    const cliRoots = resolveAntigravityCliRootDirs({
      userHomeDir: tmpDir,
      env: { GEMINI_HOME: t3GeminiHome },
    });
    assert.ok(cliRoots.includes(path.join(t3GeminiHome, "antigravity-cli")));
    assert.ok(cliRoots.includes(t3AcpDir));
    assert.ok(cliRoots.includes(path.join(tmpDir, ".gemini", "antigravity-cli")));
    assert.ok(cliRoots.includes(path.join(tmpDir, ".gemini", "antigravity-acp")));

    const acpDaemonDir = path.join(t3AcpDir, "daemon");
    fs.mkdirSync(acpDaemonDir, { recursive: true });
    const acpDaemonFile = path.join(acpDaemonDir, "cli-server.json");
    const acpState = {
      csrfToken: "acp-rt-csrf",
      email: familyEmail as string | null,
      remainingFraction: 0.82,
    };
    const deskState = {
      csrfToken: "desk-acp-csrf",
      email: familyEmail as string | null,
      remainingFraction: 0.74,
    };
    const acpSrv = createMockLsServer(acpState);
    const deskSrv = createMockLsServer(deskState);
    const acpPort = await acpSrv.listen();
    const deskPort = await deskSrv.listen();

    try {
      fs.writeFileSync(
        acpDaemonFile,
        JSON.stringify({ pid: process.pid, port: acpPort, csrfToken: acpState.csrfToken, version: "1.6.9" }),
        { encoding: "utf8", mode: 0o600 },
      );
      assert.ok(
        readCliDaemonMtimeFastSync({
          userHomeDir: tmpDir,
          env: { GEMINI_HOME: t3GeminiHome },
        }) !== null,
      );
      const discoveredAcp = await discoverLocalLanguageServer({
        userHomeDir: tmpDir,
        env: { GEMINI_HOME: t3GeminiHome },
        healthTimeoutMs: 1000,
      });
      assert.ok(discoveredAcp);
      assert.equal(discoveredAcp.source, "cli_daemon");
      assert.equal(discoveredAcp.baseUrl, `http://127.0.0.1:${acpPort}`);
      fs.unlinkSync(acpDaemonFile);

      // 3) collectLocalSessionTelemetry covers T3 Code antigravity-acp & Orca agy-sessions DBs
      const t3ConvDbPath = path.join(t3AcpDir, "conversations", "t3-acp-session-1.db");
      const t3Db = new DatabaseSync(t3ConvDbPath);
      t3Db.exec("CREATE TABLE steps(step_type INTEGER); INSERT INTO steps VALUES(1),(2),(3)");
      t3Db.close();
      const orcaDir = path.join(tmpDir, "orca-data");
      const orcaConvDir = path.join(orcaDir, "agy-sessions", "abcdef0123456789".repeat(2), "conversations");
      fs.mkdirSync(orcaConvDir, { recursive: true });
      const orcaConvDbPath = path.join(orcaConvDir, "orca-acp-session-1.db");
      const orcaDb = new DatabaseSync(orcaConvDbPath);
      orcaDb.exec("CREATE TABLE steps(step_type INTEGER); INSERT INTO steps VALUES(1),(2)");
      orcaDb.close();

      const telemetry = collectLocalSessionTelemetry({
        userHomeDir: tmpDir,
        env: { ORCA_USER_DATA_PATH: orcaDir },
      });
      assert.ok(telemetry?.byConversation?.["t3-acp-session-1"]);
      assert.equal(telemetry.byConversation["t3-acp-session-1"]?.stepsCount, 3);
      assert.ok(telemetry?.byConversation?.["orca-acp-session-1"]);
      assert.equal(telemetry.byConversation["orca-acp-session-1"]?.stepsCount, 2);

      // 4) FamilyControlRuntime env_headless under T3 Code GEMINI_HOME + stale closed Desktop app_storage.json
      const pluginDataDir = path.join(tmpDir, "canonical-state");
      fs.mkdirSync(pluginDataDir, { recursive: true });
      const config = LocalConfigSchema.parse({
        schemaVersion: 2,
        familyId,
        deviceId: randomUUID(),
        hubApiBaseUrl: "https://hub.example.test",
        knownFamilyAccountBlindIds: [familyBlindId],
        personalAccountBlindIds: [],
      });
      fs.writeFileSync(path.join(pluginDataDir, "config.json"), JSON.stringify(config), "utf8");

      const agyAppDir = path.join(tmpDir, "Antigravity");
      fs.mkdirSync(agyAppDir, { recursive: true });
      fs.writeFileSync(
        path.join(agyAppDir, "app_storage.json"),
        JSON.stringify({ "agy.onboarding.lastLoginUsername": staleDesktopEmail }),
        "utf8",
      );

      let pulseCount = 0;
      const makeRuntime = (env: NodeJS.ProcessEnv) =>
        new FamilyControlRuntime({
          pluginDataDir,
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
              pulseCount += 1;
              return Response.json({
                serverTimeMs: Date.now(),
                accountMatched: true,
                accessPolicy: "authorized",
                policyRevision: 1,
                ack: { inserted: 0, updated: 0, unchanged: 0 },
                myBucketBudgets: [],
                peerActiveLeases: [],
                nextAttestNonce: `nonce-acp-${pulseCount}`,
              });
            }
            return Response.json({ error: "not_found" }, { status: 404 });
          },
        });

      // 4a) T3 Code GEMINI_HOME (even without ANTIGRAVITY_SURFACE=cli) resolves env_headless when Desktop is closed
      const rtT3 = makeRuntime({
        ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${acpPort}`,
        ANTIGRAVITY_CSRF_TOKEN: acpState.csrfToken,
        GEMINI_HOME: t3GeminiHome,
        PLUGIN_DATA: t3PluginData,
      });
      try {
        const snapT3 = await rtT3.refreshNow();
        assert.equal(snapT3.mode, "authorized_family");
        assert.equal(snapT3.quotaSource, "cli");
        assert.equal(snapT3.activeSurface, "cli");
        assert.equal(snapT3.identityError, undefined);
        assert.equal(snapT3.activeAccountBlindId, familyBlindId);
        assert.equal(pulseCount, 1);

        // 4b) Personal ACP login enters personal_bypass with 0 hub pulses
        acpState.email = personalEmail;
        const snapPersonal = await rtT3.refreshNow();
        assert.equal(snapPersonal.mode, "personal_bypass");
        assert.equal(snapPersonal.activeAccountBlindId, null);
        assert.equal(pulseCount, 1);

        // 4c) Alive Desktop hub_*.json MUST still take precedence and trigger identity_mismatch conflict check!
        acpState.email = familyEmail;
        const deskDaemonDir = path.join(tmpDir, ".gemini", "antigravity", "daemon");
        fs.mkdirSync(deskDaemonDir, { recursive: true });
        fs.writeFileSync(
          path.join(deskDaemonDir, `hub_${process.pid}.json`),
          JSON.stringify({
            pid: process.pid,
            httpPort: deskPort,
            csrfToken: deskState.csrfToken,
            lsVersion: "desktop-2.43.1",
          }),
          "utf8",
        );
        const snapDesktopConflict = await rtT3.refreshNow();
        assert.equal(snapDesktopConflict.identityError, "identity_mismatch");
        assert.equal(snapDesktopConflict.pendingSwitch, true);
        assert.equal(snapDesktopConflict.activeAccountBlindId, null);
        assert.equal(pulseCount, 1);
      } finally {
        rtT3.close();
      }
    } finally {
      await acpSrv.close();
      await deskSrv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it("v0.9.0 hardening: synthetic loopback SSH_CONNECTION, T3CODE_HOME ~ & relative rejection, symlink/junction defense, GEMINI_HOME anti-doubling, safeToSwitch env scoping, legacy migration, and telemetry/safety-log parity", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v090-hardening-"));
    const familyId = randomUUID();
    const keys = await deriveFamilyKeys("synthetic-v090-passkey", familyId);
    const vault = new InMemoryVaultProvider();
    const kp = await generateDeviceEd25519KeyPair();
    vault.saveFamilyVault(familyId, {
      kMasterRaw: keys.kMasterRaw,
      ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
      createdAtMs: Date.now(),
    });

    const familyEmail = "family.v090@example.test";
    const staleDesktopEmail = "stale.desktop.v090@example.test";
    const ideEmail = "ide.v090@example.test";
    const familyBlindId = await computeAccountBlindId(keys.kBlind, familyEmail);

    const acpState = {
      csrfToken: "v090-acp-csrf",
      email: familyEmail as string | null,
      remainingFraction: 0.77,
    };
    const acpSrv = createMockLsServer(acpState);
    const acpPort = await acpSrv.listen();

    try {
      // 1) Synthetic loopback port-0 SSH_CONNECTION (T3 Code oauth-personal) must NEVER trigger remote host!
      assert.equal(isRealSshConnectionValue("127.0.0.1 0 127.0.0.1 0"), false);
      assert.equal(isRealSshConnectionValue("  ::1 0 ::1 0  "), false);
      assert.equal(isRealSshConnectionValue("10.0.0.1 55555 10.0.0.2 22"), true);
      assert.equal(isRealSshConnectionValue("127.0.0.1 54321 127.0.0.1 22"), true);
      for (const plat of ["win32", "darwin", "linux"] as const) {
        assert.equal(
          isRemoteHost({ userHomeDir: tmpDir, env: { SSH_CONNECTION: "127.0.0.1 0 127.0.0.1 0" } }, plat),
          false,
        );
        assert.equal(
          isRemoteHost({ userHomeDir: tmpDir, env: { SSH_CONNECTION: "::1 0 ::1 0" } }, plat),
          false,
        );
        assert.equal(
          isRemoteHost({ userHomeDir: tmpDir, env: { SSH_CONNECTION: "10.0.0.1 55555 10.0.0.2 22" } }, plat),
          true,
        );
        assert.equal(
          isRemoteHost({ userHomeDir: tmpDir, env: { SSH_CLIENT: "10.0.0.1 55555 22" } }, plat),
          true,
        );
        assert.equal(
          isRemoteHost({ userHomeDir: tmpDir, env: { SSH_TTY: "/dev/pts/1" } }, plat),
          true,
        );
      }

      // 2) hasExplicitCliOrAcpEnvHints: AGY_FC_ORIGINAL_PLUGIN_DATA, Orca Windows .gemini\sessions\<32-HEX>,
      //    uppercase hex, trailing backslashes, ANTIGRAVITY_ACP=1, AGY_ACP=1, GEMINI_HOME ending in antigravity-acp,
      //    and explicit ANTIGRAVITY_SURFACE=desktop override.
      const canonicalPlaceholder = path.join(tmpDir, "canonical-state");
      assert.equal(
        hasExplicitCliOrAcpEnvHints({
          PLUGIN_DATA: canonicalPlaceholder,
          AGY_FC_ORIGINAL_PLUGIN_DATA:
            "C:\\TestHome\\.gemini\\sessions\\ABCDEF0123456789ABCDEF0123456789\\plugin_data\\agy-family-control\\",
        }),
        true,
      );
      assert.equal(
        hasExplicitCliOrAcpEnvHints({
          PLUGIN_DATA: canonicalPlaceholder,
          AGY_FC_ORIGINAL_PLUGIN_DATA:
            "/home/alice/.config/orca/agy-sessions/abcdef0123456789abcdef0123456789/plugin_data/agy-family-control/",
        }),
        true,
      );
      assert.equal(
        hasExplicitCliOrAcpEnvHints({ GEMINI_HOME: path.join(tmpDir, "custom", "antigravity-acp") }),
        true,
      );
      assert.equal(
        hasExplicitCliOrAcpEnvHints({ GEMINI_HOME: path.join(tmpDir, "custom", "antigravity-cli") }),
        true,
      );
      assert.equal(hasExplicitCliOrAcpEnvHints({ ANTIGRAVITY_ACP: "1" }), true);
      assert.equal(hasExplicitCliOrAcpEnvHints({ AGY_ACP: "1" }), true);
      assert.equal(hasExplicitCliOrAcpEnvHints({ ANTIGRAVITY_SURFACE: "acp" }), true);
      assert.equal(
        hasExplicitCliOrAcpEnvHints({
          ANTIGRAVITY_SURFACE: "desktop",
          GEMINI_HOME: path.join(tmpDir, "custom", "antigravity-acp"),
        }),
        false,
      );
      assert.equal(
        hasExplicitCliOrAcpEnvHints({
          PLUGIN_DATA: "C:\\TestHome\\.gemini\\sessions\\not-a-32-hex\\plugin_data\\agy-family-control",
        }),
        false,
      );
      assert.equal(
        hasExplicitCliOrAcpEnvHints({
          PLUGIN_DATA: "C:\\TestHome\\other\\sessions\\abcdef0123456789abcdef0123456789\\plugin_data\\agy-family-control",
        }),
        false,
      );

      // 3) GEMINI_HOME ending in antigravity-acp / antigravity-cli MUST NOT double-append antigravity-acp/antigravity-acp
      const directAcpHome = path.join(tmpDir, "hosted-direct", "antigravity-acp");
      const directCliHome = path.join(tmpDir, "hosted-direct", "antigravity-cli");
      const acpCliRoots = resolveAntigravityCliRootDirs({
        userHomeDir: tmpDir,
        env: { GEMINI_HOME: directAcpHome },
      });
      assert.ok(acpCliRoots.includes(path.resolve(directAcpHome)));
      assert.equal(
        acpCliRoots.some((r) => r.toLowerCase().includes(`antigravity-acp${path.sep}antigravity-acp`)),
        false,
      );
      const acpUsageRoots = discoverAntigravityUsageRoots({
        userHomeDir: tmpDir,
        env: { GEMINI_HOME: directAcpHome },
      });
      assert.ok(acpUsageRoots.some((r) => r.baseDir === path.resolve(directAcpHome) && r.source === "acp"));
      assert.equal(
        acpUsageRoots.some((r) => r.baseDir.toLowerCase().includes(`antigravity-acp${path.sep}antigravity-acp`)),
        false,
      );
      const cliUsageRoots = discoverAntigravityUsageRoots({
        userHomeDir: tmpDir,
        env: { GEMINI_HOME: directCliHome },
      });
      assert.ok(cliUsageRoots.some((r) => r.baseDir === path.resolve(directCliHome) && r.source === "cli"));
      assert.equal(
        cliUsageRoots.some((r) => r.baseDir.toLowerCase().includes(`antigravity-cli${path.sep}antigravity-cli`)),
        false,
      );

      // 4) T3CODE_HOME ~ expansion, userdata-only skipping dev, default ~/.t3/dev, relative T3CODE_HOME rejection,
      //    and GEMINI_HOME-set bypass vs default GEMINI_HOME=~/.gemini
      assert.equal(resolveT3CodeHomeFast({ T3CODE_HOME: "./relative-t3" }, tmpDir), null);
      const tildeT3 = resolveT3CodeHomeFast({ T3CODE_HOME: "~/my-t3" }, tmpDir);
      assert.ok(tildeT3);
      assert.equal(tildeT3.t3Home, path.resolve(path.join(tmpDir, "my-t3")));
      assert.deepEqual(tildeT3.states, ["userdata"]);

      const slotA = "a".repeat(64);
      const slotB = "b".repeat(64);
      const customT3UserAcp = path.join(tmpDir, "my-t3", "userdata", "providers", "antigravity", slotA, "antigravity-acp");
      const customT3DevAcp = path.join(tmpDir, "my-t3", "dev", "providers", "antigravity", slotB, "antigravity-acp");
      fs.mkdirSync(customT3UserAcp, { recursive: true });
      fs.mkdirSync(customT3DevAcp, { recursive: true });
      // Token ONLY in dev -> custom T3CODE_HOME must skip dev!
      fs.writeFileSync(path.join(customT3DevAcp, "antigravity-oauth-token-unified"), Buffer.from([1]));
      assert.equal(
        hasCliOauthTokenMarkerSync({ userHomeDir: tmpDir, appDataDir: tmpDir, env: { T3CODE_HOME: "~/my-t3" } }),
        false,
      );
      // Relative T3CODE_HOME must be ignored cleanly
      assert.equal(
        hasCliOauthTokenMarkerSync({ userHomeDir: tmpDir, appDataDir: tmpDir, env: { T3CODE_HOME: "./my-t3" } }),
        false,
      );
      // Token in userdata -> ~/my-t3 finds it in BOTH hasCliOauthTokenMarkerSync and discoverAntigravityUsageRoots
      fs.writeFileSync(path.join(customT3UserAcp, "antigravity-oauth-token-unified"), Buffer.from([1]));
      assert.equal(
        hasCliOauthTokenMarkerSync({ userHomeDir: tmpDir, appDataDir: tmpDir, env: { T3CODE_HOME: "~/my-t3" } }),
        true,
      );
      const t3Usage = discoverAntigravityUsageRoots({ userHomeDir: tmpDir, env: { T3CODE_HOME: "~/my-t3" } });
      assert.ok(t3Usage.some((r) => r.baseDir === path.resolve(customT3UserAcp)));
      assert.equal(t3Usage.some((r) => r.baseDir === path.resolve(customT3DevAcp)), false);

      // Default ~/.t3/dev slot detected when T3CODE_HOME unset, bypassed when custom GEMINI_HOME is set, included when GEMINI_HOME=~/.gemini
      const defaultT3DevAcp = path.join(tmpDir, ".t3", "dev", "providers", "antigravity", slotB, "antigravity-acp");
      fs.mkdirSync(path.join(defaultT3DevAcp, "daemon"), { recursive: true });
      fs.writeFileSync(path.join(defaultT3DevAcp, "antigravity-oauth-token"), Buffer.from([2]));
      const devDaemonPath = path.join(defaultT3DevAcp, "daemon", "cli-server.json");
      fs.writeFileSync(
        devDaemonPath,
        JSON.stringify({ pid: process.pid, port: acpPort, csrfToken: acpState.csrfToken }),
        { encoding: "utf8", mode: 0o600 },
      );
      assert.equal(
        hasCliOauthTokenMarkerSync({ userHomeDir: tmpDir, appDataDir: tmpDir, env: {} }),
        true,
      );
      assert.equal(
        hasCliOauthTokenMarkerSync({
          userHomeDir: tmpDir,
          appDataDir: tmpDir,
          env: { GEMINI_HOME: path.join(tmpDir, "isolated-empty-gemini") },
        }),
        false,
      );
      assert.equal(
        hasCliOauthTokenMarkerSync({
          userHomeDir: tmpDir,
          appDataDir: tmpDir,
          env: { GEMINI_HOME: path.join(tmpDir, ".gemini") },
        }),
        true,
      );
      // readCliDaemonMtimeFastSync & resolveLocalCliDaemonCandidatesSync align with T3 Code slots even without GEMINI_HOME!
      assert.ok(readCliDaemonMtimeFastSync({ userHomeDir: tmpDir, env: {} }) !== null);
      assert.ok(
        resolveLocalCliDaemonCandidatesSync({ userHomeDir: tmpDir, env: {} }).some(
          (c) => path.resolve(c.fullPath) === path.resolve(devDaemonPath),
        ),
      );
      fs.unlinkSync(devDaemonPath);

      // 5) Symlink / junction & malformed slot defense (slot dir, antigravity-acp subdir, daemon subdir, and POSIX world-readable file)
      const secHome = path.join(tmpDir, "sec-home");
      const outsideTarget = path.join(tmpDir, "outside-secret-target");
      fs.mkdirSync(path.join(outsideTarget, "antigravity-acp", "daemon"), { recursive: true });
      fs.writeFileSync(path.join(outsideTarget, "antigravity-acp", "antigravity-oauth-token-unified"), Buffer.from([9]));
      fs.writeFileSync(
        path.join(outsideTarget, "antigravity-acp", "daemon", "cli-server.json"),
        JSON.stringify({ pid: process.pid, port: acpPort, csrfToken: acpState.csrfToken }),
        { encoding: "utf8", mode: 0o600 },
      );
      const secProvidersDir = path.join(secHome, ".t3", "userdata", "providers", "antigravity");
      fs.mkdirSync(secProvidersDir, { recursive: true });
      const linkType = process.platform === "win32" ? "junction" : "dir";
      // (a) Symlink/junction at <64-hex> slot
      fs.symlinkSync(outsideTarget, path.join(secProvidersDir, "c".repeat(64)), linkType);
      // (b) Real <64-hex> slot with symlink/junction at antigravity-acp subdir
      const realSlotLinkAcp = path.join(secProvidersDir, "d".repeat(64));
      fs.mkdirSync(realSlotLinkAcp, { recursive: true });
      fs.symlinkSync(path.join(outsideTarget, "antigravity-acp"), path.join(realSlotLinkAcp, "antigravity-acp"), linkType);
      // (c) Real <64-hex>/antigravity-acp with symlink/junction at daemon subdir
      const realSlotLinkDaemon = path.join(secProvidersDir, "e".repeat(64), "antigravity-acp");
      fs.mkdirSync(realSlotLinkDaemon, { recursive: true });
      fs.symlinkSync(path.join(outsideTarget, "antigravity-acp", "daemon"), path.join(realSlotLinkDaemon, "daemon"), linkType);
      // (d) Malformed non-64-hex slot name
      const badSlot = path.join(secProvidersDir, "not-a-64-hex-slot", "antigravity-acp");
      fs.mkdirSync(badSlot, { recursive: true });
      fs.writeFileSync(path.join(badSlot, "antigravity-oauth-token-unified"), Buffer.from([9]));

      assert.equal(
        hasCliOauthTokenMarkerSync({ userHomeDir: secHome, appDataDir: secHome, env: {} }),
        false,
        "Symlink/junction slots, antigravity-acp subdirs, and malformed slot names must all be rejected",
      );
      assert.equal(
        readCliDaemonMtimeFastSync({ userHomeDir: secHome, env: {} }),
        null,
        "Symlink/junction daemon subdirs must be rejected",
      );
      assert.equal(
        resolveLocalCliDaemonCandidatesSync({ userHomeDir: secHome, env: {} }).length,
        0,
      );
      const secUsageRoots = discoverAntigravityUsageRoots({ userHomeDir: secHome, env: {} });
      assert.equal(
        secUsageRoots.some((r) => r.baseDir.includes("c".repeat(64))),
        false,
        "discoverAntigravityUsageRoots must reject symlink/junction T3 <64-hex> slot",
      );
      assert.equal(
        secUsageRoots.some((r) => r.baseDir.includes("d".repeat(64))),
        false,
        "discoverAntigravityUsageRoots must reject symlink/junction antigravity-acp subdir",
      );
      assert.equal(
        secUsageRoots.some((r) => r.baseDir.includes("not-a-64-hex-slot")),
        false,
        "discoverAntigravityUsageRoots must reject malformed non-64-hex T3 slot",
      );

      // POSIX-only: world-readable (0o644) cli-server.json and symlinked token file must be rejected
      if (process.platform !== "win32") {
        const realAcpDaemon = path.join(secHome, ".gemini", "antigravity-acp", "daemon");
        fs.mkdirSync(realAcpDaemon, { recursive: true });
        const worldReadable = path.join(realAcpDaemon, "cli-server.json");
        fs.writeFileSync(worldReadable, JSON.stringify({ pid: process.pid, port: acpPort, csrfToken: "x" }), { mode: 0o644 });
        fs.chmodSync(worldReadable, 0o644);
        assert.equal(readCliDaemonMtimeFastSync({ userHomeDir: secHome, env: {} }), null);
        assert.equal(resolveLocalCliDaemonCandidatesSync({ userHomeDir: secHome, env: {} }).length, 0);
        fs.unlinkSync(worldReadable);

        const tokLink = path.join(secHome, ".gemini", "antigravity-acp", "antigravity-oauth-token-unified");
        fs.symlinkSync(path.join(outsideTarget, "antigravity-acp", "antigravity-oauth-token-unified"), tokLink);
        assert.equal(hasCliOauthTokenMarkerSync({ userHomeDir: secHome, appDataDir: secHome, env: {} }), false);
        fs.unlinkSync(tokLink);
      }

      // 6) Surface parity in detectActiveSurfaceFastSync & readAppStorageAccountInfoFastSync (IDE state + Desktop storage + T3/ACP env)
      const surfHome = path.join(tmpDir, "surface-home");
      const surfAppData = path.join(surfHome, "AppData");
      fs.mkdirSync(path.join(surfAppData, "Antigravity"), { recursive: true });
      fs.writeFileSync(
        path.join(surfAppData, "Antigravity", "app_storage.json"),
        JSON.stringify({ "agy.onboarding.lastLoginUsername": staleDesktopEmail }),
        "utf8",
      );
      const ideDbPath = path.join(surfAppData, "Antigravity IDE", "User", "globalStorage", "state.vscdb");
      fs.mkdirSync(path.dirname(ideDbPath), { recursive: true });
      fs.writeFileSync(ideDbPath, "placeholder", "utf8");
      const futureMtime = new Date(Date.now() + 5_000);
      fs.utimesSync(ideDbPath, futureMtime, futureMtime);
      const fakeIdeReader = () => [
        { key: "antigravityAuthStatus", value: JSON.stringify({ email: ideEmail }) },
      ];

      for (const cliEnv of [
        { ANTIGRAVITY_SURFACE: "cli" },
        { ANTIGRAVITY_SURFACE: "acp" },
        { ANTIGRAVITY_ACP: "1" },
        { AGY_ACP: "1" },
        { GEMINI_HOME: path.join(surfHome, ".t3", "userdata", "providers", "antigravity", slotA) },
        { PLUGIN_DATA: path.join(surfHome, ".config", "orca", "agy-sessions", "abcdef0123456789".repeat(2), "plugin_data", "agy-family-control") },
        { AGY_FC_ORIGINAL_PLUGIN_DATA: "C:\\TestHome\\.gemini\\sessions\\abcdef0123456789abcdef0123456789\\plugin_data\\agy-family-control" },
      ]) {
        assert.equal(
          detectActiveSurfaceFastSync({ userHomeDir: surfHome, appDataDir: surfAppData, env: cliEnv }),
          "cli",
        );
        const info = readAppStorageAccountInfoFastSync({
          userHomeDir: surfHome,
          appDataDir: surfAppData,
          env: cliEnv,
          ideStateReader: fakeIdeReader,
        });
        assert.equal(info.activeSurface, "cli");
        assert.ok(info.localIdentityFingerprint, "Must still surface on-disk fingerprint for alive-Desktop conflict checks");
      }

      // Real T3 Code env with NO oauth token and NO app_storage.json still reports activeSurface="cli" (not "desktop")
      const emptyT3Home = path.join(tmpDir, "empty-t3-home");
      const t3EnvNoToken = {
        GEMINI_HOME: path.join(emptyT3Home, ".t3", "userdata", "providers", "antigravity", slotA),
        SSH_CONNECTION: "127.0.0.1 0 127.0.0.1 0",
      };
      assert.equal(
        detectActiveSurfaceFastSync({ userHomeDir: emptyT3Home, appDataDir: emptyT3Home, env: t3EnvNoToken }),
        "cli",
      );
      assert.equal(
        readAppStorageAccountInfoFastSync({ userHomeDir: emptyT3Home, appDataDir: emptyT3Home, env: t3EnvNoToken }).activeSurface,
        "cli",
      );

      // 7) Live FamilyControlRuntime under T3 Code's oauth-personal SSH_CONNECTION="127.0.0.1 0 127.0.0.1 0"
      //    succeeds as authorized_family/env_headless with NO false remote_ls_auth_missing!
      const rtDataDir = path.join(tmpDir, "rt-t3-ssh-state");
      fs.mkdirSync(rtDataDir, { recursive: true });
      fs.writeFileSync(
        path.join(rtDataDir, "config.json"),
        JSON.stringify(
          LocalConfigSchema.parse({
            schemaVersion: 2,
            familyId,
            deviceId: randomUUID(),
            hubApiBaseUrl: "https://hub.example.test",
            knownFamilyAccountBlindIds: [familyBlindId],
            personalAccountBlindIds: [],
          }),
        ),
        "utf8",
      );
      const rtT3 = new FamilyControlRuntime({
        pluginDataDir: rtDataDir,
        userHomeDir: surfHome,
        appDataDir: surfAppData,
        localAppDataDir: tmpDir,
        vaultProvider: vault,
        env: {
          ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${acpPort}`,
          ANTIGRAVITY_CSRF_TOKEN: acpState.csrfToken,
          GEMINI_HOME: path.join(surfHome, ".t3", "userdata", "providers", "antigravity", slotA),
          PLUGIN_DATA: path.join(
            surfHome,
            ".t3",
            "userdata",
            "providers",
            "antigravity",
            slotA,
            "antigravity-acp",
            "plugin_data",
            "agy-family-control",
          ),
          SSH_CONNECTION: "127.0.0.1 0 127.0.0.1 0",
          AGY_ACP_FORCE_FILE_STORAGE: "1",
        },
        fetchImpl: async (input, init) => {
          const url = new URL(String(input));
          if (url.hostname === "127.0.0.1") return fetch(url, init);
          if (url.pathname.endsWith("/identity-probe")) {
            return Response.json({ ok: true, accountMatched: true, accessPolicy: "authorized", serverTimeMs: Date.now() });
          }
          if (url.pathname.endsWith("/pulse")) {
            return Response.json({
              serverTimeMs: Date.now(),
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 1,
              ack: { inserted: 0, updated: 0, unchanged: 0 },
              myBucketBudgets: [],
              peerActiveLeases: [],
              nextAttestNonce: "nonce-t3-ssh-1",
            });
          }
          return Response.json({ error: "not_found" }, { status: 404 });
        },
      });
      try {
        const snap = await rtT3.refreshNow();
        assert.equal(snap.mode, "authorized_family");
        assert.equal(snap.activeSurface, "cli");
        assert.equal(snap.quotaSource, "cli");
        assert.equal(snap.identityError, undefined);
        assert.equal(snap.pendingSwitch, false);
        assert.equal(snap.activeAccountBlindId, familyBlindId);
      } finally {
        rtT3.close();
      }

      // 8) inspectActiveConversationsAndSwarmTree on source="env":
      //    - Desktop env (no CLI/ACP hints) MUST NOT read stale CLI/ACP conversation_summaries.db
      //    - Explicit CLI/ACP env with closed Desktop DOES inspect CLI/ACP & Orca session conversation_summaries.db
      //    - Alive Desktop hub_*.json suppresses CLI/ACP scan even when CLI/ACP env hints exist
      const convHome = path.join(tmpDir, "conv-home");
      const acpSummariesDir = path.join(convHome, ".gemini", "antigravity-acp");
      fs.mkdirSync(acpSummariesDir, { recursive: true });
      const acpSumDb = new DatabaseSync(path.join(acpSummariesDir, "conversation_summaries.db"));
      acpSumDb.exec(
        "CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY, not_fully_idle INTEGER); INSERT INTO conversation_summaries VALUES('11111111-2222-4333-8444-555555555501', 1);",
      );
      acpSumDb.close();

      const orcaSessRoot = path.join(convHome, ".config", "orca", "agy-sessions", "abcdef0123456789".repeat(2));
      fs.mkdirSync(orcaSessRoot, { recursive: true });
      const orcaSumDb = new DatabaseSync(path.join(orcaSessRoot, "conversation_summaries.db"));
      orcaSumDb.exec(
        "CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY, not_fully_idle INTEGER); INSERT INTO conversation_summaries VALUES('11111111-2222-4333-8444-555555555502', 1);",
      );
      orcaSumDb.close();

      const envConn = {
        baseUrl: `http://127.0.0.1:${acpPort}`,
        csrfToken: acpState.csrfToken,
        lsVersion: "1.6.9",
        pid: null,
        source: "env" as const,
      };
      // (a) Desktop env connection -> MUST NOT pick up stale ACP/Orca not_fully_idle rows!
      const desktopEnvTopo = await inspectActiveConversationsAndSwarmTree({
        conn: envConn,
        lsOptions: { userHomeDir: convHome, env: {} },
      });
      assert.equal(desktopEnvTopo.activeTopConversationIds.includes("11111111-2222-4333-8444-555555555501"), false);
      assert.equal(desktopEnvTopo.activeTopConversationIds.includes("11111111-2222-4333-8444-555555555502"), false);

      // (b) Explicit Orca ACP env (via AGY_FC_ORIGINAL_PLUGIN_DATA) with Desktop closed -> DOES inspect ACP + Orca session!
      const orcaEnvTopo = await inspectActiveConversationsAndSwarmTree({
        conn: envConn,
        lsOptions: {
          userHomeDir: convHome,
          env: {
            PLUGIN_DATA: path.join(tmpDir, "canonical"),
            AGY_FC_ORIGINAL_PLUGIN_DATA: path.join(orcaSessRoot, "plugin_data", "agy-family-control"),
          },
        },
      });
      assert.equal(orcaEnvTopo.activeTopConversationIds.includes("11111111-2222-4333-8444-555555555501"), true);
      assert.equal(orcaEnvTopo.activeTopConversationIds.includes("11111111-2222-4333-8444-555555555502"), true);

      // (c) Alive Desktop hub_*.json suppresses CLI/ACP scan on env connection!
      const liveHubDir = path.join(convHome, ".gemini", "antigravity", "daemon");
      fs.mkdirSync(liveHubDir, { recursive: true });
      fs.writeFileSync(
        path.join(liveHubDir, `hub_${process.pid}.json`),
        JSON.stringify({ pid: process.pid, httpPort: acpPort, csrfToken: acpState.csrfToken }),
        "utf8",
      );
      const desktopAliveTopo = await inspectActiveConversationsAndSwarmTree({
        conn: envConn,
        lsOptions: {
          userHomeDir: convHome,
          env: {
            AGY_FC_ORIGINAL_PLUGIN_DATA: path.join(orcaSessRoot, "plugin_data", "agy-family-control"),
          },
        },
      });
      assert.equal(desktopAliveTopo.activeTopConversationIds.includes("11111111-2222-4333-8444-555555555501"), false);
      assert.equal(desktopAliveTopo.activeTopConversationIds.includes("11111111-2222-4333-8444-555555555502"), false);

      // 9) collectLocalSessionTelemetry respects env.HOME / env.USERPROFILE without userHomeDir & handles visibleOnly:true
      const telHome = path.join(tmpDir, "tel-home");
      const telAcpConvDir = path.join(telHome, ".t3", "userdata", "providers", "antigravity", slotA, "antigravity-acp", "conversations");
      fs.mkdirSync(telAcpConvDir, { recursive: true });
      const visId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1";
      const hiddenId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee2";
      for (const [id, nSteps] of [[visId, 4], [hiddenId, 2]] as const) {
        const db = new DatabaseSync(path.join(telAcpConvDir, `${id}.db`));
        db.exec(`CREATE TABLE steps(step_type INTEGER); ${Array.from({ length: nSteps }, () => "INSERT INTO steps VALUES(1);").join("")}`);
        db.close();
      }
      const visTel = collectLocalSessionTelemetry({
        env: { USERPROFILE: telHome, HOME: telHome },
        conversationId: visId,
        visibleConversationIds: [visId],
        visibleOnly: true,
      });
      assert.ok(visTel?.byConversation?.[visId]);
      assert.equal(visTel.byConversation[visId]?.stepsCount, 4);
      assert.equal(visTel.byConversation[hiddenId], undefined, "visibleOnly must not scan non-visible DBs");

      // 10) resolveRuntimeDirectories migrates pre-v0.9.0 Remote-SSH / T3 / Orca enrollments (symlink-safe)
      const migHome = path.join(tmpDir, "mig-home");
      const migLocalAppData = path.join(migHome, "AppData", "Local");
      const remoteLegacyDir = path.join(migHome, ".gemini", "antigravity-remote", "plugin_data", "agy-family-control");
      fs.mkdirSync(remoteLegacyDir, { recursive: true });
      fs.writeFileSync(path.join(remoteLegacyDir, "config.json"), JSON.stringify({ deviceId: "pre-v090-remote" }), "utf8");
      const migRes = resolveRuntimeDirectories({
        platform: "win32",
        userHomeDir: migHome,
        localAppDataDir: migLocalAppData,
        env: {
          USERPROFILE: migHome,
          HOME: migHome,
          LOCALAPPDATA: migLocalAppData,
          PLUGIN_DATA: remoteLegacyDir,
        },
      });
      assert.ok(migRes.migratedFiles.includes("config.json"));
      const migratedCfg = JSON.parse(fs.readFileSync(path.join(migRes.pluginDataDir, "config.json"), "utf8")) as { deviceId: string };
      assert.equal(migratedCfg.deviceId, "pre-v090-remote");

      // Symlinked redirected source dir MUST NOT be migrated!
      const migSymlinkHome = path.join(tmpDir, "mig-symlink-home");
      const migSymlinkLocal = path.join(migSymlinkHome, "AppData", "Local");
      const fakeRemoteParent = path.join(migSymlinkHome, ".gemini", "antigravity-remote", "plugin_data");
      fs.mkdirSync(fakeRemoteParent, { recursive: true });
      const symlinkRemoteDir = path.join(fakeRemoteParent, "agy-family-control");
      fs.symlinkSync(remoteLegacyDir, symlinkRemoteDir, linkType);
      const migSymRes = resolveRuntimeDirectories({
        platform: "win32",
        userHomeDir: migSymlinkHome,
        localAppDataDir: migSymlinkLocal,
        env: {
          USERPROFILE: migSymlinkHome,
          HOME: migSymlinkHome,
          LOCALAPPDATA: migSymlinkLocal,
          PLUGIN_DATA: symlinkRemoteDir,
        },
      });
      assert.deepEqual(migSymRes.migratedFiles, []);
      assert.equal(fs.existsSync(path.join(migSymRes.pluginDataDir, "config.json")), false);

      // 11) safety-logs.ts discovers antigravity-acp logs under configured GEMINI_HOME
      const logGemini = path.join(tmpDir, "safety-gemini");
      const acpLogDir = path.join(logGemini, "antigravity-acp", "logs");
      fs.mkdirSync(acpLogDir, { recursive: true });
      fs.writeFileSync(
        path.join(acpLogDir, "language_server_acp.log"),
        "2026-12-26T10:00:00Z ERROR HTTP 429 RESOURCE_EXHAUSTED\n",
        "utf8",
      );
      const safetyRes = parseSafetyClassifierLogs({
        userHomeDir: tmpDir,
        env: { GEMINI_HOME: logGemini },
      });
      assert.ok(safetyRes.scannedFilesCount >= 1);
      assert.equal(safetyRes.total429Count, 1);
    } finally {
      await acpSrv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});
