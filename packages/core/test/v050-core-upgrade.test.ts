import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import {
  AgentRosterResponseSchema,
  AgentViolationReportRequestSchema,
  assertZeroForbiddenOutboundData,
  checkWindowsAccountSwitchSafety,
  clearIntegrityCache,
  ClientIntegrityPayloadSchema,
  computeAccountBlindId,
  computeStateSealMac,
  CORE_CLIENT_VERSION,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  deriveLocalSealKey,
  discoverLocalLanguageServer,
  encodeGenMetadataBlob,
  encryptE2eeBlob,
  extractConfigSecurityFields,
  extractQuotaStateSecurityFields,
  FamilyControlRuntime,
  FamilyHibernatingWsClient,
  generateDeviceEd25519KeyPair,
  InMemoryVaultProvider,
  inspectActiveConversationsAndSwarmTree,
  IntegrityStatusSchema,
  LocalStateDatabase,
  maskEmailPrefix3,
  MemberProfileV2Schema,
  MemberServicePermissionsSchema,
  parseMemberProfileCompat,
  PluginInstallLiveStatusSchema,
  PolicyViolationAlertSchema,
  PrivacyPolicyViolationError,
  ReconciliationBucketStatusSchema,
  scanTranscriptIncremental,
  SWITCH_COOLDOWN_MS,
  SyncPulseMatchedResponseSchema,
  SyncPulseRequestSchema,
  UnmonitoredUsageAnalysisSchema,
  verifyPluginIntegrity,
  verifyStateSealMac,
  verifyTier3ColdSwapEligibility,
} from "../src/index.ts";

const FAMILY_ID = "11111111-2222-4333-8444-555555555555";
const DEVICE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("v0.5.0 Core Upgrade — Deliverable 1: Zero False Locks & Real LS Reachability", () => {
  it("ignores 0-byte presence/*.lock files (no 24h mtime fallback), never blocks mid-conversation switching, and detects live LS even when ListConversations returns 404", async () => {
    const tmpDir = makeTempDir("agy-fc-v050-ls-");
    const homeDir = path.join(tmpDir, "home");
    const presenceDir = path.join(homeDir, ".gemini", "antigravity", "presence");
    const daemonDir = path.join(homeDir, ".gemini", "antigravity", "daemon");
    fs.mkdirSync(presenceDir, { recursive: true });
    fs.mkdirSync(daemonDir, { recursive: true });

    // Create 15 fresh 0-byte `<uuid>.lock` leftovers (real Antigravity Windows behavior!)
    for (let i = 0; i < 15; i++) {
      fs.writeFileSync(
        path.join(presenceDir, `11111111-2222-4333-8444-${String(i).padStart(12, "0")}.lock`),
        "",
        "utf8",
      );
    }

    // Mock LS v2.39+ where `/healthz` and `GetUserStatus` return 200 OK,
    // but `ConversationService/ListConversations` returns 404!
    const lsServer = http.createServer((req, res) => {
      if (req.url === "/healthz") {
        res.writeHead(200);
        res.end("ok");
        return;
      }
      if (req.url?.includes("GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: { email: "dev@example.com" },
          }),
        );
        return;
      }
      if (req.url?.includes("ListConversations")) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((r) => lsServer.listen(0, "127.0.0.1", r));
    const lsPort = (lsServer.address() as AddressInfo).port;
    fs.writeFileSync(
      path.join(daemonDir, `hub_${process.pid}.json`),
      JSON.stringify({
        pid: process.pid,
        httpPort: lsPort,
        lsVersion: "2.39.0",
        csrfToken: "csrf-v050",
      }),
      "utf8",
    );

    try {
      const conn = await discoverLocalLanguageServer({ userHomeDir: homeDir, env: {} });
      assert.ok(conn, "Must discover live LS from daemon/hub_<pid>.json");

      const topo = await inspectActiveConversationsAndSwarmTree({
        conn,
        lsOptions: { userHomeDir: homeDir, env: {} },
      });
      assert.equal(
        topo.lsReachable,
        true,
        "lsReachable MUST stay true when live LS responds to /healthz or GetUserStatus despite ListConversations 404!",
      );
      assert.equal(
        topo.activePresenceLockFiles.length,
        0,
        "0-byte presence/*.lock files MUST NOT be reported as active locks!",
      );

      // Even if a running top-level conversation IS returned, switching MUST NOT be blocked!
      const busyServer = http.createServer((req, res) => {
        if (req.url === "/healthz") {
          res.writeHead(200);
          res.end("ok");
          return;
        }
        if (req.url?.includes("ListConversations")) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              conversations: [
                {
                  conversationId: "conv-active-1",
                  state: { runState: "RUN_STATE_RUNNING" },
                },
              ],
            }),
          );
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("{}");
      });
      await new Promise<void>((r) => busyServer.listen(0, "127.0.0.1", r));
      const busyPort = (busyServer.address() as AddressInfo).port;
      try {
        const res = await checkWindowsAccountSwitchSafety({
          targetMode: "personal",
          lsOptions: {
            userHomeDir: homeDir,
            env: {
              ANTIGRAVITY_LS_ADDRESS: `http://127.0.0.1:${busyPort}`,
              ANTIGRAVITY_CSRF_TOKEN: "tok",
            },
          },
        });
        assert.equal(res.lsReachable, true);
        assert.equal(res.activeLocalConversations, 1);
        assert.equal(res.activePresenceLocks, 0);
        assert.equal(res.status, "safe", "Active local conversations must NEVER block switching in v0.5.0!");
        assert.equal(res.safeToSwitch, true);
        assert.equal(res.blockers.length, 0);
      } finally {
        busyServer.close();
      }

      // 120s cooldown block removed!
      assert.equal(SWITCH_COOLDOWN_MS, 0);
      const noCooldown = verifyTier3ColdSwapEligibility({
        experimentalLocalColdVaultSwap: true,
        lastSwitchAtMs: Date.now() - 1_000,
        tasklistCsvOverride: '"explorer.exe","1200","Console","1","80,000 K"',
      });
      assert.equal(noCooldown.drained, true, "120s cooldown must no longer block switching");
    } finally {
      lsServer.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("v0.5.0 Core Upgrade — Deliverable 3: maskEmailPrefix3, Profile v2, Schemas, Roster & Violation Client", () => {
  it("masks emails with exact prefix-3 rule (len>=4 -> 3, len===3 -> 2, len<=2 -> 1) and parses MemberProfile v2 + legacy v1", () => {
    assert.equal(maskEmailPrefix3("alice.chen@example.com"), "ali***@example.com");
    assert.equal(maskEmailPrefix3("alex@example.org"), "ale***@example.org");
    assert.equal(maskEmailPrefix3("bob@example.com"), "bo***@example.com");
    assert.equal(maskEmailPrefix3("li@example.com"), "l***@example.com");
    assert.equal(maskEmailPrefix3("a@example.com"), "a***@example.com");
    assert.equal(maskEmailPrefix3("  UPPER.USER@Example.COM "), "upp***@example.com");

    const perms = MemberServicePermissionsSchema.parse({
      antigravity: true,
      googleOne: true,
      youtubePremium: true,
      geminiPro: false,
      playFamily: true,
    });
    const v2 = MemberProfileV2Schema.parse({
      v: 2,
      nickname: "Lin Chen",
      emailMasked: "lin***@example.com",
      permissions: perms,
      tags: ["Dev", "2TB Cloud"],
    });
    assert.equal(v2.v, 2);
    assert.equal(v2.tags.length, 2);

    // Backward-compatible v1 fallback
    const fromV1 = parseMemberProfileCompat({ nickname: "Legacy Member" }, "Fallback", "restricted");
    assert.equal(fromV1.v, 2);
    assert.equal(fromV1.nickname, "Legacy Member");
    assert.equal(fromV1.permissions.antigravity, false);
    assert.deepEqual(fromV1.tags, []);
  });

  it("validates all new v0.5.0 strict schemas and preserves zero-exfiltration guardrails", () => {
    assert.equal(IntegrityStatusSchema.parse("state_tampered"), "state_tampered");
    assert.equal(PluginInstallLiveStatusSchema.parse("not_installed"), "not_installed");

    const ci = ClientIntegrityPayloadSchema.parse({
      clientVersion: "0.5.0",
      manifestHash: "a".repeat(64),
      hooksConfigHash: "b".repeat(64),
      hookSeq: 12,
      hookLastAtMs: 1_765_272_000_000,
      stateTamperCount: 0,
      attestReplyNonce: "nonce-123",
    });
    assert.doesNotThrow(() => assertZeroForbiddenOutboundData(ci, "$.clientIntegrity"));

    const violationReq = AgentViolationReportRequestSchema.parse({
      familyId: FAMILY_ID,
      accountBlindId: "c".repeat(64),
      violationKind: "restricted_usage_attempt",
      bucketId: "3p-5h",
      detailCode: "pre_invocation_restricted_block",
    });
    assert.doesNotThrow(() => assertZeroForbiddenOutboundData(violationReq, "$.violation"));

    // Plaintext masked email MUST still be blocked from outbound wire payloads!
    assert.throws(
      () => assertZeroForbiddenOutboundData({ emailMasked: "ali***@example.com" }),
      PrivacyPolicyViolationError,
    );

    const rec = ReconciliationBucketStatusSchema.parse({
      bucketId: "3p-5h",
      officialUsedPct: 45,
      reportedTotalUsedPct: 10,
      unattributedGapPct: 35,
      ghostDropPct: 0,
      status: "alert_unattributed",
      suspectCount: 1,
      authorizedNotInstalledBlindIds: ["d".repeat(64)],
      authorizedOfflineOrSuspectBlindIds: [],
      restrictedViolationBlindIds: [],
      analysisSeverity: "critical_unattributed",
    });
    assert.equal(rec.analysisSeverity, "critical_unattributed");

    const analysis = UnmonitoredUsageAnalysisSchema.parse({
      analysisSeverity: "warn_unattributed",
      authorizedNotInstalledBlindIds: ["d".repeat(64)],
      authorizedOfflineOrSuspectBlindIds: [],
      restrictedViolationBlindIds: [],
      worstBucketId: "3p-5h",
      officialUsedPct: 30,
      reportedTotalUsedPct: 12,
      unattributedGapPct: 18,
      ghostDropPct: 0,
    });
    const alert = PolicyViolationAlertSchema.parse({
      alertId: "alert-001",
      accountBlindId: "e".repeat(64),
      actorRole: "admin",
      violationKind: "restricted_usage_attempt",
      bucketId: "3p-5h",
      detailCode: "pre_invocation_restricted_block",
      occurredAtMs: 1_765_272_000_000,
    });

    const pulseReq = SyncPulseRequestSchema.parse({
      schemaVersion: 2,
      familyId: FAMILY_ID,
      activeAccountBlindId: "a".repeat(64),
      knownPolicyRevision: 3,
      quotaSample: null,
      leaseAction: { op: "none" },
      eventsBatch: [],
      clientIntegrity: ci,
    });
    assert.equal(pulseReq.clientIntegrity?.hookSeq, 12);

    const pulseRes = SyncPulseMatchedResponseSchema.parse({
      serverTimeMs: 1_765_272_000_000,
      accountMatched: true,
      accessPolicy: "authorized",
      policyRevision: 4,
      ack: { inserted: 0, updated: 0, unchanged: 0 },
      myBucketBudgets: [],
      peerActiveLeases: [],
      nextAttestNonce: "next-nonce-456",
      rosterRevision: 9,
      unmonitoredAnalysis: analysis,
      recentViolations: [alert],
    });
    assert.equal(pulseRes.nextAttestNonce, "next-nonce-456");
    assert.equal(pulseRes.rosterRevision, 9);

    const rosterRes = AgentRosterResponseSchema.parse({
      serverTimeMs: 1_765_272_000_000,
      familyId: FAMILY_ID,
      policyRevision: 4,
      members: [
        {
          accountBlindId: "a".repeat(64),
          role: "admin",
          accessPolicy: "restricted",
          status: "active",
          e2eeProfileBlob: null,
          pluginInstalled: false,
          activeStatus: "not_installed",
          lastSeenMs: null,
          integrityStatus: "unknown",
          clientVersion: null,
          todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 },
          liveWindowUsedPct: null,
        },
      ],
      reconciliation: [rec],
      unmonitoredAnalysis: analysis,
      recentViolations: [alert],
    });
    assert.equal(rosterRes.members[0]?.role, "admin");
    assert.equal(rosterRes.members[0]?.accessPolicy, "restricted");
  });
});

describe("v0.5.0 Core Upgrade — Deliverables 2 & 4: Real-Time Watcher, Compaction Isolation, Roster Precedence & Anti-Tamper", () => {
  it("drops compaction tokens when active account switched to local_bypass (no spill onto prior family account)", async () => {
    const tmpDir = makeTempDir("agy-fc-v050-compact-");
    const dbPath = path.join(tmpDir, "state.sqlite");
    const sessionId = "88888888-1111-4222-8333-444444444444";
    const convDbPath = path.join(tmpDir, `${sessionId}.db`);
    const transcriptPath = path.join(tmpDir, "transcript.jsonl");

    const stateDb = new LocalStateDatabase(dbPath);
    const derived = await deriveFamilyKeys("compact-passkey-v050", FAMILY_ID);
    const devKey = await deriveDevicePseudonymKey(derived.kSess, DEVICE_ID);
    const familyBlindId = "f".repeat(64);
    const t0 = 1_765_272_000_000;

    // Create conversation SQLite DB with gen_metadata + step_type=23 (compaction)
    const convDb = new DatabaseSync(convDbPath);
    try {
      convDb.exec(`
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER);
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);
      `);
      const step1Blob = encodeGenMetadataBlob({
        inputTokens: 10_000,
        outputTokens: 1_000,
        baseModel: "claude-opus-5-5",
      });
      convDb.prepare("INSERT INTO gen_metadata VALUES (1, ?, ?)").run(step1Blob, step1Blob.byteLength);
      convDb.prepare("INSERT INTO steps VALUES (1, 1, NULL)").run();
    } finally {
      convDb.close();
    }

    try {
      stateDb.recordAccountTimelineTransition(familyBlindId, t0 - 10_000);
      fs.writeFileSync(
        transcriptPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "claude-opus-5-5",
          created_at: new Date(t0).toISOString(),
          input_tokens: 10_000,
          output_tokens: 1_000,
        })}\n`,
        "utf8",
      );

      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        sessionId,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: familyBlindId,
        familyId: FAMILY_ID,
        devicePseudonymKey: devKey,
        kE2ee: derived.kE2ee,
        nowMs: t0 + 1_000,
      });

      // User switches to personal account (`local_bypass`) at t0 + 5_000!
      stateDb.recordAccountTimelineTransition("local_bypass", t0 + 5_000);

      // Compaction occurs while logged into personal account!
      const convDb2 = new DatabaseSync(convDbPath);
      try {
        const compBlob = encodeGenMetadataBlob({
          inputTokens: 42_000,
          outputTokens: 3_000,
          baseModel: "claude-opus-5-5",
        });
        convDb2.prepare("INSERT INTO gen_metadata VALUES (2, ?, ?)").run(compBlob, compBlob.byteLength);
        convDb2.prepare("INSERT INTO steps VALUES (2, 23, NULL)").run();
      } finally {
        convDb2.close();
      }

      // Append a personal step so mtime/size advances
      fs.appendFileSync(
        transcriptPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 2,
          model: "claude-opus-5-5",
          created_at: new Date(t0 + 6_000).toISOString(),
          input_tokens: 8_000,
          output_tokens: 500,
        })}\n`,
        "utf8",
      );

      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        sessionId,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: "local_bypass",
        familyId: FAMILY_ID,
        devicePseudonymKey: devKey,
        kE2ee: derived.kE2ee,
        nowMs: t0 + 7_000,
      });

      const famRollup = stateDb.db
        .prepare(
          "SELECT SUM(compaction_tokens) AS comp, SUM(steps_count) AS steps FROM local_hourly_rollups WHERE account_blind_id = ?",
        )
        .get(familyBlindId) as { comp: number | null; steps: number | null };
      assert.equal(famRollup.steps, 1, "Personal step must NOT be credited to family");
      assert.equal(
        famRollup.comp ?? 0,
        0,
        "Compaction occurring under local_bypass MUST NOT spill onto prior family account!",
      );

      // Switching back to family later MUST NOT retroactively attribute the dropped personal compaction!
      stateDb.recordAccountTimelineTransition(familyBlindId, t0 + 10_000);
      fs.appendFileSync(
        transcriptPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 3,
          model: "claude-opus-5-5",
          created_at: new Date(t0 + 11_000).toISOString(),
          input_tokens: 2_000,
          output_tokens: 200,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        sessionId,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: familyBlindId,
        familyId: FAMILY_ID,
        devicePseudonymKey: devKey,
        kE2ee: derived.kE2ee,
        nowMs: t0 + 12_000,
      });
      const famRollupAfter = stateDb.db
        .prepare(
          "SELECT SUM(compaction_tokens) AS comp, SUM(steps_count) AS steps FROM local_hourly_rollups WHERE account_blind_id = ?",
        )
        .get(familyBlindId) as { comp: number | null; steps: number | null };
      assert.equal(famRollupAfter.steps, 2);
      assert.equal(
        famRollupAfter.comp ?? 0,
        0,
        "Previously dropped personal compaction MUST NOT retroactively leak when returning to family account!",
      );
    } finally {
      derived.zeroizeMasterKey();
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("verifies integrity-manifest generation, tamper detection, DPAPI-HMAC state sealing, roster sync, L3 precedence, violation report & real-time identity watcher", async () => {
    clearIntegrityCache();
    const tmpDir = makeTempDir("agy-fc-v050-full-");
    const pluginRootDir = path.join(tmpDir, "plugin-root");
    const pluginDataDir = path.join(tmpDir, "plugin-data");
    const homeDir = path.join(tmpDir, "home");
    const appDataDir = path.join(tmpDir, "appdata");
    const localAppDataDir = path.join(tmpDir, "localappdata");
    const agyAppDir = path.join(appDataDir, "Antigravity");

    fs.mkdirSync(path.join(pluginRootDir, "dist", "hooks"), { recursive: true });
    fs.mkdirSync(path.join(pluginRootDir, "dist", "mcp-app"), { recursive: true });
    fs.mkdirSync(path.join(pluginRootDir, "dist", "cli"), { recursive: true });
    fs.mkdirSync(path.join(pluginRootDir, "sidecars", "monitor"), { recursive: true });
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.mkdirSync(homeDir, { recursive: true });
    fs.mkdirSync(agyAppDir, { recursive: true });
    fs.mkdirSync(localAppDataDir, { recursive: true });

    for (const file of ["composer-hud-bridge.mjs", "composer-hud-client.js", "win32-toast.mjs", "win32-vote-popup.mjs", "sidecar.json"]) {
      fs.writeFileSync(path.join(pluginRootDir, "sidecars", "monitor", file), "{}", "utf8");
    }
    // Create the tracked plugin entry points
    fs.writeFileSync(path.join(pluginRootDir, "plugin.json"), JSON.stringify({ name: "agy-family-control", version: "0.5.1" }), "utf8");
    fs.writeFileSync(path.join(pluginRootDir, "hooks.json"), JSON.stringify({ "agy-family-control": {} }), "utf8");
    fs.writeFileSync(path.join(pluginRootDir, "mcp_config.json"), JSON.stringify({ mcpServers: {} }), "utf8");
    fs.writeFileSync(path.join(pluginRootDir, "dist", "hooks", "hook-runner.mjs"), "// runner v0.5.0\n", "utf8");
    fs.writeFileSync(path.join(pluginRootDir, "dist", "hooks", "sync-detached.mjs"), "// detached v0.5.0\n", "utf8");
    fs.writeFileSync(path.join(pluginRootDir, "dist", "mcp-app", "server.mjs"), "// mcp server\n", "utf8");
    fs.writeFileSync(path.join(pluginRootDir, "dist", "mcp-app", "app.html"), "<html></html>\n", "utf8");
    fs.writeFileSync(path.join(pluginRootDir, "dist", "cli", "agy-family-control.mjs"), "// bundled cli\n", "utf8");
    fs.writeFileSync(path.join(pluginRootDir, "sidecars", "monitor", "main.mjs"), "// sidecar\n", "utf8");

    // 1. Run scripts/generate-integrity-manifest.mjs programmatically and verify clean -> tampered
    const genScriptUrl = pathToFileURL(
      path.resolve(process.cwd(), "..", "..", "scripts", "generate-integrity-manifest.mjs"),
    ).href;
    const genMod = (await import(genScriptUrl)) as {
      generateIntegrityManifest: (opts: { rootDir: string }) => {
        manifest: { version: string; clientBuildHash: string; files: Record<string, string> };
      };
    };
    const generated = genMod.generateIntegrityManifest({ rootDir: pluginRootDir });
    assert.equal(generated.manifest.version, "0.5.1");
    assert.equal(Object.keys(generated.manifest.files).length, 14);

    const cleanCheck = await verifyPluginIntegrity(pluginRootDir);
    assert.equal(cleanCheck.status, "verified");
    assert.equal(cleanCheck.localMatchesManifest, true);
    assert.equal(cleanCheck.manifestHash, generated.manifest.clientBuildHash);
    assert.deepEqual(cleanCheck.modifiedFiles, []);
    assert.ok(cleanCheck.hooksConfigHash);

    // Tamper 1 byte in dist/hooks/hook-runner.mjs!
    const runnerPath = path.join(pluginRootDir, "dist", "hooks", "hook-runner.mjs");
    fs.writeFileSync(runnerPath, "// runner v0.5.0 TAMPERED!\n", "utf8");
    const tamperedCheck = await verifyPluginIntegrity(pluginRootDir);
    assert.equal(tamperedCheck.status, "mismatch");
    assert.equal(tamperedCheck.localMatchesManifest, false);
    assert.deepEqual(tamperedCheck.modifiedFiles, ["dist/hooks/hook-runner.mjs"]);
    assert.notEqual(tamperedCheck.manifestHash, generated.manifest.clientBuildHash);

    // Restore clean runner
    fs.writeFileSync(runnerPath, "// runner v0.5.0\n", "utf8");

    // 2. Test synchronous DPAPI-HMAC seal primitives (<0.3ms!)
    const seed = new Uint8Array(32).fill(7);
    const sealKey = deriveLocalSealKey(seed, DEVICE_ID);
    assert.equal(sealKey.byteLength, 32);
    const secFields = extractConfigSecurityFields({
      deviceId: DEVICE_ID,
      familyId: FAMILY_ID,
      hubApiBaseUrl: "https://agy-api.example.com",
      knownFamilyAccountBlindIds: ["a".repeat(64)],
      personalAccountBlindIds: [],
      zeroCreditBurnEnabled: true,
      reportingPaused: false,
    });
    const tStart = performance.now();
    const mac = computeStateSealMac(sealKey, "config", secFields);
    assert.equal(verifyStateSealMac(sealKey, "config", secFields, mac), true);
    const elapsedMs = performance.now() - tStart;
    assert.ok(elapsedMs < 20, `Seal compute+verify should be sub-millisecond, got ${elapsedMs}ms`);
    assert.equal(
      verifyStateSealMac(sealKey, "config", { ...secFields, reportingPaused: true }, mac),
      false,
    );

    // 3. End-to-end FamilyControlRuntime: Roster decryption + L3 precedence + reportingPaused disabled +
    //    real-time identity watcher + violation report + clientIntegrity in pulse!
    const derived = await deriveFamilyKeys("v050-runtime-passkey", FAMILY_ID);
    const familyEmail = "alice.family@example.com";
    const personalEmail = "alice.personal@example.org";
    const familyBlindId = await computeAccountBlindId(derived.kBlind, familyEmail);
    const adminRestrictedEmail = "owner.admin@example.com";
    const adminRestrictedBlindId = await computeAccountBlindId(derived.kBlind, adminRestrictedEmail);
    const memberV2Blob = await encryptE2eeBlob(
      derived.kE2ee,
      {
        v: 2,
        nickname: "Alice",
        emailMasked: maskEmailPrefix3(familyEmail),
        permissions: {
          antigravity: true,
          googleOne: true,
          youtubePremium: true,
          geminiPro: true,
          playFamily: false,
        },
        tags: ["Core Dev", "2TB"],
      },
      { familyId: FAMILY_ID, recordType: "member_profile", accountBlindId: familyBlindId },
    );
    const adminV1Blob = await encryptE2eeBlob(
      derived.kE2ee,
      { nickname: "Owner Admin" },
      { familyId: FAMILY_ID, recordType: "member_profile", accountBlindId: adminRestrictedBlindId },
    );
    derived.zeroizeMasterKey();

    let activeEmail = familyEmail;
    fs.writeFileSync(
      path.join(agyAppDir, "app_storage.json"),
      JSON.stringify({ "agy.onboarding.lastLoginUsername": familyEmail }),
      "utf8",
    );

    const lsServer = http.createServer((req, res) => {
      if (req.url === "/healthz") {
        res.writeHead(200);
        res.end("ok");
        return;
      }
      if (req.url?.includes("GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: { email: activeEmail, userTier: { id: "pro", name: "Pro" } },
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
                  groupName: "3P",
                  buckets: [
                    {
                      bucketId: "3p-5h",
                      remainingFraction: 0.75,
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

    let lastClientIntegrity: Record<string, unknown> | undefined;
    let lastViolationBody: Record<string, unknown> | undefined;
    let hubPulseCountForPersonal = 0;

    const hubServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        const url = req.url ?? "";

        if (url === "/api/v1/agent/enroll") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        if (url === "/api/v1/agent/identity-probe") {
          const matched =
            body.accountBlindId === familyBlindId ||
            body.accountBlindId === adminRestrictedBlindId;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              accountMatched: matched,
              accessPolicy:
                body.accountBlindId === adminRestrictedBlindId
                  ? "restricted"
                  : matched
                    ? "authorized"
                    : null,
              serverTimeMs: Date.now(),
            }),
          );
          return;
        }
        if (url === "/api/v1/sync/pulse") {
          if (body.activeAccountBlindId !== familyBlindId && body.activeAccountBlindId !== adminRestrictedBlindId) {
            hubPulseCountForPersonal += 1;
          }
          lastClientIntegrity = body.clientIntegrity as Record<string, unknown> | undefined;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              serverTimeMs: Date.now(),
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 2,
              ack: { inserted: 0, updated: 0, unchanged: 0 },
              myBucketBudgets: [],
              peerActiveLeases: [],
              nextAttestNonce: "attest-nonce-v050",
              rosterRevision: 5,
            }),
          );
          return;
        }
        if (url === `/api/v1/agent/roster?accountBlindId=${familyBlindId}&windows=1`) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              serverTimeMs: Date.now(),
              familyId: FAMILY_ID,
              policyRevision: 2,
              members: [
                {
                  accountBlindId: familyBlindId,
                  role: "member",
                  accessPolicy: "authorized",
                  status: "active",
                  e2eeProfileBlob: memberV2Blob,
                  pluginInstalled: true,
                  activeStatus: "installed_online",
                  lastSeenMs: Date.now(),
                  integrityStatus: "verified",
                  clientVersion: "0.5.0",
                  todayUsage: { stepsCount: 4, totalTokens: 12_000, costMicroUsd: 50_000 },
                  liveWindowUsedPct: 12.5,
                },
                {
                  accountBlindId: adminRestrictedBlindId,
                  role: "admin",
                  accessPolicy: "restricted",
                  status: "active",
                  e2eeProfileBlob: adminV1Blob,
                  pluginInstalled: false,
                  activeStatus: "not_installed",
                  lastSeenMs: null,
                  integrityStatus: "unknown",
                  clientVersion: null,
                  todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 },
                  liveWindowUsedPct: null,
                },
              ],
              reconciliation: [],
              unmonitoredAnalysis: {
                analysisSeverity: "ok",
                authorizedNotInstalledBlindIds: [],
                authorizedOfflineOrSuspectBlindIds: [],
                restrictedViolationBlindIds: [],
                worstBucketId: null,
                officialUsedPct: 12.5,
                reportedTotalUsedPct: 12.5,
                unattributedGapPct: 0,
                ghostDropPct: 0,
              },
              recentViolations: [],
            }),
          );
          return;
        }
        if (url === "/api/v1/agent/violation") {
          lastViolationBody = body;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              alertId: "alert-v050-01",
              actorRole: "admin",
              serverTimeMs: Date.now(),
            }),
          );
          return;
        }
        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((r) => lsServer.listen(0, "127.0.0.1", r));
    await new Promise<void>((r) => hubServer.listen(0, "127.0.0.1", r));
    const lsPort = (lsServer.address() as AddressInfo).port;
    const hubPort = (hubServer.address() as AddressInfo).port;

    const rt = new FamilyControlRuntime({
      pluginDataDir,
      pluginRootDir,
      localAppDataDir,
      userHomeDir: homeDir,
      appDataDir,
      env: {
        ...process.env,
        ANTIGRAVITY_LS_ADDRESS: `http://127.0.0.1:${lsPort}`,
        ANTIGRAVITY_CSRF_TOKEN: "csrf-rt",
      },
      vaultProvider: new InMemoryVaultProvider(),
      allowLocalhostHttp: true,
    });

    try {
      await rt.enrollFamilyHub({
        endpointUrl: `http://127.0.0.1:${hubPort}`,
        familyId: FAMILY_ID,
        familyPasskey: "v050-runtime-passkey",
        enrollmentCode: "ENROLL-V050-TEST",
      });

      // Verify pulse sent `clientIntegrity` with verified build hash!
      assert.equal(lastClientIntegrity?.clientVersion, CORE_CLIENT_VERSION);
      assert.equal(lastClientIntegrity?.manifestHash, generated.manifest.clientBuildHash);

      // Next refresh replies to `nextAttestNonce`!
      await rt.refreshNow();
      assert.equal(lastClientIntegrity?.attestReplyNonce, "attest-nonce-v050");

      // Fetch family roster -> decrypts v2 + v1 profiles & populates knownFamilyAccountBlindIds!
      const roster = await rt.getFamilyRoster();
      assert.ok(roster);
      assert.equal(roster.members.length, 2);
      const alice = roster.members.find((m) => m.accountBlindId === familyBlindId);
      assert.equal(alice?.nickname, "Alice");
      assert.equal(alice?.emailMasked, "ali***@example.com");
      assert.equal(alice?.permissions.googleOne, true);
      assert.deepEqual(alice?.tags, ["Core Dev", "2TB"]);
      const owner = roster.members.find((m) => m.accountBlindId === adminRestrictedBlindId);
      assert.equal(owner?.nickname, "Owner Admin");
      assert.equal(owner?.permissions.antigravity, false);

      // L3 anti-bypass 1: Attempting to put family blindId into `personalAccountBlindIds` MUST fail!
      await rt.updateLocalPolicy({ personalAccountBlindIds: [familyBlindId] });
      assert.equal(
        rt.loadOrCreateConfig().personalAccountBlindIds.includes(familyBlindId),
        false,
        "knownFamilyAccountBlindIds MUST take strict precedence over personalAccountBlindIds!",
      );

      // L3 anti-bypass 2: Member-side `reportingPaused = true` MUST be forced false when enrolled!
      const pausedAttempt = await rt.setReportingPaused(true);
      assert.equal(pausedAttempt.reportingPaused, false);
      assert.equal(rt.loadOrCreateConfig().reportingPaused, false);

      // Report policy violation (restricted admin)
      const vRes = await rt.reportPolicyViolation({
        violationKind: "restricted_usage_attempt",
        accountBlindId: adminRestrictedBlindId,
        bucketId: "3p-5h",
        detailCode: "pre_invocation_restricted_block",
      });
      assert.equal(vRes?.ok, true);
      assert.equal(vRes?.actorRole, "admin");
      assert.equal(lastViolationBody?.violationKind, "restricted_usage_attempt");

      // Real-time identity watcher: switch to personal account -> immediate pessimistic local_bypass + active-identity.json!
      const observedChanges: Array<{ mode: string }> = [];
      rt.startIdentityWatcher({
        activePollMs: 500,
        idlePollMs: 1_000,
        debounceMs: 30,
        onIdentityChanged: (next) => observedChanges.push({ mode: next.mode }),
      });

      activeEmail = personalEmail;
      fs.writeFileSync(
        path.join(agyAppDir, "app_storage.json"),
        JSON.stringify({ "agy.onboarding.lastLoginUsername": personalEmail }),
        "utf8",
      );
      const probed = await rt.probeIdentityChangeNow("test_switch");
      assert.equal(probed.mode, "personal_bypass");
      assert.equal(hubPulseCountForPersonal, 0, "Zero sync pulses allowed after switching to personal account!");
      const diskId = rt.readActiveIdentitySnapshot();
      assert.equal(diskId?.mode, "personal_bypass");
      assert.ok(diskId?.sealMac, "active-identity.json MUST be HMAC-sealed!");
      rt.stopIdentityWatcher();

      // Verify WS client dispatches ROSTER_UPDATED and VIOLATION_ALERT frames!
      const OriginalWebSocket = globalThis.WebSocket;
      const listeners = new Map<string, Array<(ev: unknown) => void>>();
      class MockWs {
        public static readonly OPEN = 1;
        public readyState = 1;
        addEventListener(type: string, fn: (ev: unknown) => void) {
          const arr = listeners.get(type) ?? [];
          arr.push(fn);
          listeners.set(type, arr);
        }
        send() {}
        close() {
          this.readyState = 3;
        }
      }
      (globalThis as { WebSocket: unknown }).WebSocket = MockWs;
      try {
        const kp = await generateDeviceEd25519KeyPair();
        const ws = new FamilyHibernatingWsClient();
        let rosterNotified = false;
        let receivedAlertId: string | null = null;
        const connP = ws.connect(
          {
            hubApiBaseUrl: "https://agy-api.example.com",
            familyId: FAMILY_ID,
            deviceId: DEVICE_ID,
            ed25519PrivateKey: kp.privateKey,
            auditFilePath: path.join(tmpDir, "ws-v050.jsonl"),
          },
          familyBlindId,
          {
            onRosterUpdated: () => {
              rosterNotified = true;
            },
            onViolationAlert: (alert) => {
              receivedAlertId = alert.alertId;
            },
          },
          { autoReconnect: false },
        );
        await new Promise((r) => setTimeout(r, 25));
        for (const fn of listeners.get("open") ?? []) fn({});
        await connP;
        for (const fn of listeners.get("message") ?? []) {
          fn({ data: JSON.stringify({ type: "ROSTER_UPDATED", policyRevision: 6, reason: "member_updated" }) });
          fn({
            data: JSON.stringify({
              type: "VIOLATION_ALERT",
              alert: {
                alertId: "ws-alert-1",
                accountBlindId: adminRestrictedBlindId,
                actorRole: "admin",
                violationKind: "restricted_usage_attempt",
                bucketId: "3p-5h",
                detailCode: "pre_invocation_restricted_block",
                occurredAtMs: Date.now(),
              },
            }),
          });
        }
        assert.equal(rosterNotified, true);
        assert.equal(receivedAlertId, "ws-alert-1");
        ws.disconnect();
        kp.zeroizePrivateKey();
      } finally {
        (globalThis as { WebSocket: unknown }).WebSocket = OriginalWebSocket;
      }
    } finally {
      rt.close();
      lsServer.close();
      hubServer.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
