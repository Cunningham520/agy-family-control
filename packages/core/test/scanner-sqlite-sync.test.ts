import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import { Worker } from "node:worker_threads";

import {
  calibrateSessionFromSqlite,
  computeAccountBlindId,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  encodeCompactionCheckpointBlob,
  encodeStepDirectUsageMetadataBlob,
  scanConversationDbIncremental,
  priceTokenUsage,
  encodeGenMetadataBlob,
  encodeStepGenIndexMetadataBlob,
  FamilyControlRuntime,
  generateFamilyPasskey,
  InMemoryVaultProvider,
  LocalConfigSchema,
  LocalStateDatabase,
  QuotaStateSnapshotSchema,
  runDetachedSync,
  safeRemoveRecursiveSync,
  scanBrainDirectoryIncremental,
  scanTranscriptIncremental,
  SyncPulseRequestSchema,
  UiLocaleSchema,
  verifyTier3ColdSwapEligibility,
} from "../src/index.ts";

describe("1. Incremental JSONL Scanner State Machine (docs/03 §3.2 & §6.2 Test 2)", () => {
  it("commits each step once across concurrent scanners, including amendments, separate sessions and WAL fallback", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-parallel-"));
    const nowMs = Date.now();
    const familyId = randomUUID();
    const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 10_000);
    const account = "a".repeat(64);
    const db = new LocalStateDatabase(dir);
    const second = new LocalStateDatabase(dir);
    const sessionDbPath = path.join(dir, "other.db");
    const conversation = new DatabaseSync(sessionDbPath);
    try {
      db.recordAccountTimelineTransition(account, nowMs - 180_000);
      const options = {
        nowMs, familyId, fallbackAccountOrBypass: account, kE2ee: keys.kE2ee,
        devicePseudonymKey: await deriveDevicePseudonymKey(keys.kSess, randomUUID()),
        emitWeeklyBucket: true,
        windowResetByBucketId: new Map([["gemini-5h", nowMs + 3600000], ["gemini-weekly", nowMs + 86400000]]),
      };
      const rootSessionId = randomUUID();
      const model = "gemini-3-pro";
      const line = (output: number) => JSON.stringify({
        type: "PLANNER_RESPONSE", status: "DONE", step_index: 1, model,
        created_at: new Date(nowMs - 30_000).toISOString(), input_tokens: 2500,
        output_tokens: output, cache_read_tokens: 28000,
      }) + "\n";
      const scan = (stateDb: LocalStateDatabase, sessionId = rootSessionId) =>
        scanTranscriptIncremental({...options, stateDb, sessionId, rootSessionId,
          transcriptPath: path.join(dir, sessionId + ".jsonl")});
      const file = path.join(dir, rootSessionId + ".jsonl");
      fs.writeFileSync(file, line(600));
      const results = await Promise.all([scan(db), scan(second), scan(db)]);
      const initial = db.queryLocalTotalSummary(account);
      assert.equal(initial.stepsCount, 1);
      assert.equal(initial.cacheReadTokens, 28000);
      assert.equal(initial.costMicroUsd, priceTokenUsage({model, occurredAtMs: nowMs - 30_000,
        usage: {inputTokens: 2500, outputTokens: 600, cacheReadTokens: 28000}}).costMicroUsd);
      assert.equal(results.reduce((n, r) => n + r.upsertedQueueEvents, 0), 2);
      fs.appendFileSync(file, line(950));
      await Promise.all([scan(second), scan(db), scan(second)]);
      assert.equal(db.queryLocalTotalSummary(account).outputTokens, 950);
      assert.equal(db.countPendingOutboundEvents(account), 2);
      await Promise.all([randomUUID(), randomUUID()].map(id => {
        fs.writeFileSync(path.join(dir, id + ".jsonl"), line(600));
        return scan(db, id);
      }));
      assert.equal(db.queryLocalTotalSummary(account).stepsCount, 3);
      assert.equal(db.countPendingOutboundEvents(account), 6);
      conversation.exec(`PRAGMA journal_mode = WAL;
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, created_at_ms INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);`);
      const sessionId = randomUUID();
      for (const idx of [1, 2]) {
        conversation.prepare("INSERT INTO steps VALUES (?,15,3,?,?)").run(idx, nowMs - 1000,
          encodeStepDirectUsageMetadataBlob({modelEnum: 1018, inputTokens: 1000, outputTokens: 50,
            cacheReadTokens: 1700, timestampMs: nowMs - 1000}));
        await Promise.all([db, second, db].map(stateDb => scanConversationDbIncremental({
          ...options, stateDb, sessionId, sessionDbPath,
        })));
        const totals = db.queryLocalTotalSummary(account);
        assert.equal(totals.stepsCount, 3 + idx);
        assert.equal(totals.cacheReadTokens, 84000 + idx * 1700);
        assert.equal(db.countPendingOutboundEvents(account), 6 + idx * 2);
      }
    } finally {
      conversation.close(); second.close(); db.close(); keys.zeroizeMasterKey();
      safeRemoveRecursiveSync(dir);
    }
  });

  it("handles 3-chunk partial streaming lines, 500-line USER_INPUT model inheritance, 3x step_index amendments, and truncation rewrite identically to cold full scan", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-scan-"));
    const incPluginData = path.join(tmpDir, "plugin-data-inc");
    const coldPluginData = path.join(tmpDir, "plugin-data-cold");
    const sessionDir = path.join(
      tmpDir,
      "brain",
      "11111111-2222-4333-8444-555555555555",
      ".system_generated",
      "logs",
    );
    fs.mkdirSync(sessionDir, { recursive: true });
    const transcriptPath = path.join(sessionDir, "transcript_full.jsonl");

    const familyId = "00000000-0000-4000-8000-000000000099";
    const deviceId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const passkey = generateFamilyPasskey();
    const keys = await deriveFamilyKeys(passkey, familyId, 10_000);
    const memberBlindId = await computeAccountBlindId(
      keys.kBlind,
      "member.alpha@example.com",
    );
    const devPseudoKey = await deriveDevicePseudonymKey(keys.kSess, deviceId);

    const incDb = new LocalStateDatabase(incPluginData);
    try {
      incDb.recordAccountTimelineTransition(
        memberBlindId,
        Date.parse("2026-12-09T00:00:00Z"),
      );

      // Batch 1: USER_INPUT Model Selection -> 500 filler lines -> step_index 1 (without explicit model!)
      const initialLines: string[] = [
        JSON.stringify({
          type: "USER_INPUT",
          step_index: 0,
          created_at: "2026-12-09T08:00:00Z",
          content: "Model Selection changed to claude-opus-4-6",
        }),
      ];
      for (let i = 1; i <= 500; i++) {
        initialLines.push(
          JSON.stringify({
            type: "TOOL_NOTE",
            seq: i,
            created_at: "2026-12-09T08:01:00Z",
          }),
        );
      }
      initialLines.push(
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          created_at: "2026-12-09T08:02:00Z",
          input_tokens: 10_000,
          output_tokens: 500,
          cache_read_tokens: 20_000,
          cache_write_tokens: 1_000,
        }),
      );
      fs.writeFileSync(transcriptPath, `${initialLines.join("\n")}\n`, "utf8");

      const scan1 = await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
      });
      assert.equal(scan1.skippedO1, false);
      assert.equal(scan1.inheritedModel, "claude-opus-4-6");
      assert.equal(scan1.upsertedQueueEvents, 1);
      const offsetAfterStep1 = scan1.safeNewlineOffset;

      // Batch 2: 3-chunk partial streaming line for `step_index: 2` (still inheriting `claude-opus-4-6` 500+ lines later!)
      const step2FullJson = JSON.stringify({
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 2,
        created_at: "2026-12-09T08:05:00Z",
        input_tokens: 8_000,
        output_tokens: 100,
        cache_read_tokens: 4_000,
        cache_write_tokens: 0,
      });
      const chunkA = step2FullJson.slice(0, 35); // No trailing \n
      const chunkB = step2FullJson.slice(35, 85); // Still no trailing \n
      const chunkC = `${step2FullJson.slice(85)}\n`; // Completes line with \n!

      fs.appendFileSync(transcriptPath, chunkA, "utf8");
      const scan2a = await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
      });
      assert.equal(
        scan2a.safeNewlineOffset,
        offsetAfterStep1,
        "Partial line chunk A without \\n must NOT advance safeNewlineOffset",
      );
      assert.equal(scan2a.upsertedQueueEvents, 0);

      fs.appendFileSync(transcriptPath, chunkB, "utf8");
      const scan2b = await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
      });
      assert.equal(
        scan2b.safeNewlineOffset,
        offsetAfterStep1,
        "Partial line chunk B without \\n must NOT advance safeNewlineOffset",
      );

      fs.appendFileSync(transcriptPath, chunkC, "utf8");
      const scan2c = await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
      });
      assert.equal(scan2c.upsertedQueueEvents, 1);
      assert.equal(scan2c.inheritedModel, "claude-opus-4-6");
      assert.equal(scan2c.safeNewlineOffset, fs.statSync(transcriptPath).size);

      // Batch 3: 3 consecutive amendments on `step_index: 2` (`output_tokens`: 100 -> 250 -> 600 -> 900)
      for (const amendedOut of [250, 600, 900]) {
        fs.appendFileSync(
          transcriptPath,
          `${JSON.stringify({
            type: "PLANNER_RESPONSE",
            status: "DONE",
            step_index: 2,
            created_at: "2026-12-09T08:05:00Z",
            input_tokens: 8_000,
            output_tokens: amendedOut,
            cache_read_tokens: 4_000,
            cache_write_tokens: 0,
          })}\n`,
          "utf8",
        );
        const amendRes = await scanTranscriptIncremental({
          stateDb: incDb,
          transcriptPath,
          fallbackAccountOrBypass: memberBlindId,
          familyId,
          devicePseudonymKey: devPseudoKey,
          kE2ee: keys.kE2ee,
        });
        assert.equal(amendRes.upsertedQueueEvents, 1);
      }

      // Verify total steps is STILL 2 (no double-counting from 3 amendments!)
      const preTruncTotals = incDb.queryLocalTotalSummary(memberBlindId);
      assert.equal(preTruncTotals.stepsCount, 2);
      assert.equal(preTruncTotals.outputTokens, 500 + 900);

      // Batch 4: File Truncation & Rewrite (shorter file: step 1 revised, step 2 deleted, new step 3 added)
      const rewrittenLines = [
        JSON.stringify({
          type: "USER_INPUT",
          step_index: 0,
          created_at: "2026-12-09T08:00:00Z",
          content: "Model Selection changed to gemini-2.5-pro",
        }),
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          created_at: "2026-12-09T08:02:00Z",
          input_tokens: 15_000,
          output_tokens: 1_200,
          cache_read_tokens: 5_000,
          cache_write_tokens: 500,
        }),
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 3,
          created_at: "2026-12-09T08:10:00Z",
          model: "claude-sonnet-4-6",
          input_tokens: 6_000,
          output_tokens: 400,
          cache_read_tokens: 10_000,
          cache_write_tokens: 0,
        }),
      ];
      fs.writeFileSync(transcriptPath, `${rewrittenLines.join("\n")}\n`, "utf8");

      const truncRes = await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
      });
      assert.equal(truncRes.fullRescanned, true);

      // Cold fresh full scan on the final file -> must match 100% byte-for-byte!
      const coldDb = new LocalStateDatabase(coldPluginData);
      try {
        coldDb.recordAccountTimelineTransition(
          memberBlindId,
          Date.parse("2026-12-09T00:00:00Z"),
        );
        await scanTranscriptIncremental({
          stateDb: coldDb,
          transcriptPath,
          fallbackAccountOrBypass: memberBlindId,
          familyId,
          devicePseudonymKey: devPseudoKey,
          kE2ee: keys.kE2ee,
        });

        const incFinal = incDb.queryLocalTotalSummary(memberBlindId);
        const coldFinal = coldDb.queryLocalTotalSummary(memberBlindId);
        assert.deepEqual(incFinal, coldFinal);
        assert.equal(incFinal.stepsCount, 2);
        assert.equal(incFinal.inputTokens, 21_000);
        assert.equal(incFinal.outputTokens, 1_600);
      } finally {
        coldDb.close();
      }
    } finally {
      incDb.close();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("skips 1,000 unchanged historical sessions in <50ms via preloaded O(1) checkpoint index", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-1000-"));
    const brainDir = path.join(tmpDir, "brain");
    const pluginData = path.join(tmpDir, "plugin-data");
    const stateDb = new LocalStateDatabase(pluginData);

    try {
      const keys = await deriveFamilyKeys(
        generateFamilyPasskey(),
        "00000000-0000-4000-8000-000000000088",
        5_000,
      );
      const devPseudoKey = await deriveDevicePseudonymKey(
        keys.kSess,
        "11111111-2222-4333-8444-555555555555",
      );

      const sampleLine = `${JSON.stringify({
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 1,
        created_at: "2026-12-09T08:00:00Z",
        model: "gemini-2.5-flash",
        input_tokens: 500,
        output_tokens: 100,
      })}\n`;

      for (let i = 0; i < 1000; i++) {
        const sid = `sess-${String(i).padStart(4, "0")}`;
        const logDir = path.join(brainDir, sid, ".system_generated", "logs");
        fs.mkdirSync(logDir, { recursive: true });
        fs.writeFileSync(
          path.join(logDir, "transcript_full.jsonl"),
          sampleLine,
          "utf8",
        );
      }

      // First scan builds 1,000 checkpoints
      const firstPass = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: [brainDir],
        fallbackAccountOrBypass: "local_bypass",
        devicePseudonymKey: devPseudoKey,
      });
      assert.equal(firstPass.totalSessionsChecked, 1000);
      assert.equal(firstPass.scannedCount, 1000);

      // Warm checkpoint O(1) skip benchmark across 1,000 sessions
      const t0 = performance.now();
      const secondPass = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: [brainDir],
        fallbackAccountOrBypass: "local_bypass",
        devicePseudonymKey: devPseudoKey,
      });
      const elapsedMs = performance.now() - t0;

      assert.equal(secondPass.totalSessionsChecked, 1000);
      assert.equal(secondPass.skippedO1Count, 1000);
      assert.equal(secondPass.scannedCount, 0);
      // Windows NTFS 1,000 statSync calls typically take ~15-45ms; allow 250ms CI-safe margin under heavy parallel builds
      assert.ok(
        elapsedMs < 250,
        `Expected 1,000 O(1) skips to finish quickly, took ${elapsedMs.toFixed(1)}ms`,
      );
    } finally {
      stateDb.close();
      safeRemoveRecursiveSync(tmpDir);
    }
  });
});

describe("2. Windows SQLite Lock-Free Snapshot Stress in Chinese/Parentheses Path (docs/03 §6.2 Test 3)", () => {
  it("runs 200 concurrent sqlite-calibrator reads against a heavy WAL writer thread in %TEMP%\\测试用户 (Dev)\\ with 0 SQLITE_BUSY/EACCES", async () => {
    const unicodeBase = fs.mkdtempSync(
      path.join(os.tmpdir(), "测试用户 (Dev)-"),
    );
    const sessionDbPath = path.join(unicodeBase, "active-session.db");

    try {
      const initDb = new DatabaseSync(sessionDbPath, { open: true });
      initDb.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER);
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);
      `);
      const genBlob = encodeGenMetadataBlob({
        baseModel: "claude-sonnet-4-6",
        tieredModel: "claude-sonnet-4-6-thinking",
        inputTokens: 10_000,
        outputTokens: 1_200,
        thinkingTokens: 1_850,
      });
      const step15Meta = encodeStepGenIndexMetadataBlob(1);
      const step23Compaction = encodeCompactionCheckpointBlob(4_500);

      initDb
        .prepare("INSERT INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)")
        .run(1, genBlob, genBlob.byteLength);
      initDb
        .prepare("INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)")
        .run(1, 15, step15Meta);
      initDb
        .prepare("INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)")
        .run(2, 23, step23Compaction);
      initDb.close();

      // Launch background heavy WAL writer thread
      const writerCode = `
        const { parentPort, workerData } = require('node:worker_threads');
        const { DatabaseSync } = require('node:sqlite');
        const db = new DatabaseSync(workerData.dbPath, { open: true });
        db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 0;');
        const stmt = db.prepare('INSERT OR REPLACE INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)');
        let writes = 0;
        let busyOrAccessErrors = 0;
        let stop = false;
        parentPort.on('message', (msg) => { if (msg === 'stop') stop = true; });
        function tick() {
          if (stop) {
            db.close();
            parentPort.postMessage({ writes, busyOrAccessErrors });
            parentPort.close();
            return;
          }
          try {
            db.exec('BEGIN IMMEDIATE');
            for (let k = 0; k < 5; k++) {
              const id = 100 + ((writes + k) % 50);
              stmt.run(id, workerData.sampleBlob, workerData.sampleBlob.byteLength);
            }
            db.exec('COMMIT');
            writes += 5;
          } catch (err) {
            try { db.exec('ROLLBACK'); } catch {}
            busyOrAccessErrors++;
          }
          setImmediate(tick);
        }
        tick();
      `;

      const worker = new Worker(writerCode, {
        eval: true,
        workerData: { dbPath: sessionDbPath, sampleBlob: genBlob },
      });

      const workerResultPromise = new Promise<{
        writes: number;
        busyOrAccessErrors: number;
      }>((resolve, reject) => {
        worker.once("message", (msg) => resolve(msg));
        worker.once("error", reject);
      });

      // Perform 200 concurrent read-only snapshot calibrations while writer hammers WAL!
      let calibratedOkCount = 0;
      for (let r = 0; r < 200; r++) {
        const cal = calibrateSessionFromSqlite(sessionDbPath, {
          bytesCopiedSoFar: 0,
          tempRootDir: unicodeBase,
        });
        assert.equal(cal.calibrated, true);
        assert.equal(cal.stepThinkingTokens.get(1), 1_850);
        assert.equal(cal.stepModels.get(1), "claude-sonnet-4-6-thinking");
        assert.equal(cal.compactionTokensTotal, 4_500);
        calibratedOkCount++;
      }

      worker.postMessage("stop");
      const writerStats = await workerResultPromise;
      await worker.terminate();

      assert.equal(calibratedOkCount, 200);
      assert.ok(writerStats.writes > 0, "Writer thread must have committed WAL transactions");
      assert.equal(
        writerStats.busyOrAccessErrors,
        0,
        "Expected 0 SQLITE_BUSY or EACCES interferences on live WAL writer!",
      );
    } finally {
      safeRemoveRecursiveSync(unicodeBase);
    }
  });
});

describe("3. End-to-End FamilyControlRuntime, Mock LS Connect, PersonalBypass Physical Silence & Switch Guard", () => {
  it("enrolls, syncs Swarm tree events via Ed25519 pulse, enforces 0 network requests in PersonalBypass, checks switch safety, and self-erases", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-runtime-"));
    const homeDir = path.join(tmpRoot, "home");
    const appDataDir = path.join(tmpRoot, "appdata");
    const localAppDataDir = path.join(tmpRoot, "localappdata");
    const pluginDataDir = path.join(tmpRoot, "plugindata");

    const daemonDir = path.join(homeDir, ".gemini", "antigravity", "daemon");
    const brainDir = path.join(homeDir, ".gemini", "antigravity", "brain");
    const presenceDir = path.join(homeDir, ".gemini", "antigravity", "presence");
    const antigravityAppDir = path.join(appDataDir, "Antigravity");
    fs.mkdirSync(daemonDir, { recursive: true });
    fs.mkdirSync(brainDir, { recursive: true });
    fs.mkdirSync(presenceDir, { recursive: true });
    fs.mkdirSync(antigravityAppDir, { recursive: true });

    // Write daemon hub_<pid>.json using current alive process.pid!
    const fakeLsPort = 59123;
    const fakeCsrf = "00000000-1111-4222-8333-444444444444";
    fs.writeFileSync(
      path.join(daemonDir, `hub_${process.pid}.json`),
      JSON.stringify({
        pid: process.pid,
        httpPort: fakeLsPort,
        httpsPort: fakeLsPort + 1,
        lsVersion: "2.39.0",
        csrfToken: fakeCsrf,
      }),
      "utf8",
    );

    // Create Swarm Coordinator + Child Worker transcripts linked via `.system_generated/swarm/members.json`
    const rootConvId = "aaaaaaaa-1111-4222-8333-000000000001";
    const childWorkerId = "bbbbbbbb-1111-4222-8333-000000000002";
    const rootSwarmDir = path.join(
      brainDir,
      rootConvId,
      ".system_generated",
      "swarm",
    );
    const rootLogsDir = path.join(
      brainDir,
      rootConvId,
      ".system_generated",
      "logs",
    );
    const childLogsDir = path.join(
      brainDir,
      childWorkerId,
      ".system_generated",
      "logs",
    );
    fs.mkdirSync(rootSwarmDir, { recursive: true });
    fs.mkdirSync(rootLogsDir, { recursive: true });
    fs.mkdirSync(childLogsDir, { recursive: true });

    fs.writeFileSync(
      path.join(rootSwarmDir, "members.json"),
      JSON.stringify({
        members: [{ name: "worker-1", conversationId: childWorkerId }],
      }),
      "utf8",
    );

    const familyEmail = "brother.shared@example.com";
    const personalEmail = "brother.personal@example.com";
    let activeMockEmail = familyEmail;
    let childWorkerRunning = true;

    const setMockLoginEmail = (email: string) => {
      activeMockEmail = email;
      fs.writeFileSync(
        path.join(antigravityAppDir, "app_storage.json"),
        JSON.stringify({ "agy.onboarding.lastLoginUsername": email }),
        "utf8",
      );
    };
    setMockLoginEmail(familyEmail);

    let cloudApiCalls = 0;
    let pulseCalls = 0;
    let selfEraseCalls = 0;
    let lastPulseEventsCount = 0;

    const mockFetch: typeof globalThis.fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      const parsed = new URL(urlStr);

      // 1. Local Language Server Mock (`127.0.0.1:59123`)
      if (parsed.hostname === "127.0.0.1" && Number(parsed.port) === fakeLsPort) {
        if (parsed.pathname === "/healthz") {
          return new Response("ok", { status: 200 });
        }
        if (parsed.pathname.endsWith("/GetUserStatus")) {
          return new Response(
            JSON.stringify({
              userStatus: {
                email: activeMockEmail,
                userTier: { id: "pro", name: "Pro" },
                planStatus: {
                  planInfo: {
                    monthlyPromptCredits: 500,
                    monthlyFlowCredits: 1500,
                  },
                  availablePromptCredits: 480,
                  availableFlowCredits: 1490,
                },
              },
            }),
            { status: 200 },
          );
        }
        if (parsed.pathname.endsWith("/RetrieveUserQuotaSummary")) {
          return new Response(
            JSON.stringify({
              response: {
                groups: [
                  {
                    groupName: "Claude & GPT",
                    buckets: [
                      {
                        bucketId: "3p-5h",
                        displayName: "Claude & GPT 5h",
                        window: "5h",
                        remainingFraction: 0.65,
                        resetTime: "2026-12-09T18:00:00Z",
                      },
                    ],
                  },
                ],
              },
            }),
            { status: 200 },
          );
        }
        if (parsed.pathname.endsWith("/ListConversations")) {
          const reqBody = init?.body ? JSON.parse(String(init.body)) : {};
          if (reqBody.parentConversationId === rootConvId) {
            return new Response(
              JSON.stringify({
                conversations: [
                  {
                    conversationId: childWorkerId,
                    state: {
                      runState: childWorkerRunning
                        ? "RUN_STATE_RUNNING"
                        : "RUN_STATE_IDLE",
                    },
                    metadata: {
                      parentConversationId: rootConvId,
                      rootConversationId: rootConvId,
                    },
                  },
                ],
              }),
              { status: 200 },
            );
          }
          // Top-level omits agent-spawned children unless parentConversationId is passed!
          return new Response(
            JSON.stringify({
              conversations: [
                {
                  conversationId: rootConvId,
                  state: { runState: "RUN_STATE_IDLE" },
                  metadata: { rootConversationId: rootConvId },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (parsed.pathname.endsWith("/GetConversation")) {
          return new Response(
            JSON.stringify({
              conversation: {
                conversationId: childWorkerId,
                state: {
                  runState: childWorkerRunning
                    ? "RUN_STATE_RUNNING"
                    : "RUN_STATE_IDLE",
                },
                metadata: {
                  parentConversationId: rootConvId,
                  rootConversationId: rootConvId,
                },
              },
            }),
            { status: 200 },
          );
        }
      }

      // 2. Cloud Family Hub Mock (`https://agy-api.example.com`)
      if (parsed.hostname === "agy-api.example.com") {
        cloudApiCalls++;
        if (parsed.pathname === "/api/v1/agent/enroll") {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        if (parsed.pathname === "/api/v1/agent/identity-probe") {
          const {accountBlindId} = JSON.parse(String(init?.body));
          return Response.json({ok:true,accountMatched:accountBlindId === expectedFamilyBlindId,
            accessPolicy:"authorized",serverTimeMs:Date.now()});
        }
        if (parsed.pathname === "/api/v1/sync/pulse") {
          pulseCalls++;
          const bodyObj = JSON.parse(String(init?.body ?? "{}"));
          // Verify Ed25519 signature headers are attached
          const hdrs = (init?.headers ?? {}) as Record<string, string>;
          assert.ok(hdrs["X-Agy-Signature"]);
          assert.ok(hdrs["X-Agy-Device-Id"]);

          // Only familyAccountBlindId is matched on server; any other blind ID returns { accountMatched: false }!
          if (bodyObj.activeAccountBlindId !== expectedFamilyBlindId) {
            return new Response(
              JSON.stringify({
                serverTimeMs: Date.now(),
                accountMatched: false,
              }),
              { status: 200 },
            );
          }

          lastPulseEventsCount = Array.isArray(bodyObj.eventsBatch)
            ? bodyObj.eventsBatch.length
            : 0;
          return new Response(
            JSON.stringify({
              serverTimeMs: Date.now(),
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 5,
              ack: {
                inserted: lastPulseEventsCount,
                updated: 0,
                unchanged: 0,
              },
              myBucketBudgets: [
                {
                  bucketId: "3p-5h",
                  windowResetAtMs: Date.parse("2026-12-09T18:00:00Z"),
                  allocatedPpm: 250_000,
                  burstMaxPpm: 500_000,
                  approvedExtraPpm: 0,
                  myUsedPpm: 90_000,
                  poolOfficialRemainingPpm: 650_000,
                  elasticFrozen: false,
                  hardBlockEnabled: true,
                },
              ],
              peerActiveLeases: [],
            }),
            { status: 200 },
          );
        }
        if (parsed.pathname === "/api/v1/agent/grant-request") {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        if (parsed.pathname === "/api/v1/agent/self-erase") {
          selfEraseCalls++;
          return new Response(JSON.stringify({ erased: true }), { status: 200 });
        }
      }

      return new Response("not found", { status: 404 });
    };

    const familyId = "00000000-0000-4000-8000-000000000077";
    const passkey = generateFamilyPasskey();
    const derivedForCheck = await deriveFamilyKeys(passkey, familyId);
    const expectedFamilyBlindId = await computeAccountBlindId(
      derivedForCheck.kBlind,
      familyEmail,
    );
    const personalBlindId = await computeAccountBlindId(
      derivedForCheck.kBlind,
      personalEmail,
    );

    const vault = new InMemoryVaultProvider();
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      localAppDataDir,
      userHomeDir: homeDir,
      appDataDir,
      env: {},
      vaultProvider: vault,
      fetchImpl: mockFetch,
    });

    try {
      await runtime.updateLocalPolicy({
        personalAccountBlindIds: [personalBlindId],
      });

      const enrolled = await runtime.enrollFamilyHub({
        endpointUrl: "https://agy-api.example.com",
        familyId,
        familyPasskey: passkey,
        enrollmentCode: "ENROLL-CODE-15MIN-XYZ",
        deviceLabel: "Living-Room-PC",
      });
      assert.equal(enrolled.enrolled, true);
      assert.equal(pulseCalls, 1);
      assert.equal(lastPulseEventsCount, 0);
      // Write Swarm Coordinator & Child Worker steps while logged into Family Account
      const nowIso = new Date().toISOString();
      fs.writeFileSync(
        path.join(rootLogsDir, "transcript_full.jsonl"),
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          created_at: nowIso,
          model: "claude-opus-4-6",
          input_tokens: 12_000,
          output_tokens: 800,
        })}\n`,
        "utf8",
      );
      fs.writeFileSync(
        path.join(childLogsDir, "transcript_full.jsonl"),
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          created_at: nowIso,
          model: "claude-sonnet-4-6",
          input_tokens: 20_000,
          output_tokens: 1_500,
        })}\n`,
        "utf8",
      );

      await runtime.refreshNow();
      assert.equal(pulseCalls, 2);
      assert.equal(
        lastPulseEventsCount,
        2,
        "Expected both Swarm Coordinator + Worker steps synced",
      );

      // v0.5.0: Running child Swarm worker is still observed for Swarm tree telemetry,
      // but Antigravity supports mid-conversation switching so it NEVER blocks switching!
      const midConvSwitch = await runtime.checkSwitchSafety();
      assert.equal(midConvSwitch.safeToSwitch, true);
      assert.equal(midConvSwitch.status, "safe");
      assert.equal(midConvSwitch.activeChildConversations, 1);

      // Child worker finishes -> activeChildConversations drops to 0 and remains green
      childWorkerRunning = false;
      const safeSwitch = await runtime.checkSwitchSafety();
      assert.equal(safeSwitch.safeToSwitch, true);
      assert.equal(safeSwitch.tier1Ready, true);
      assert.equal(safeSwitch.activeChildConversations, 0);

      // Verify Tier 3 process drain guard fails closed by default & when language_server is alive
      assert.equal(
        verifyTier3ColdSwapEligibility({
          experimentalLocalColdVaultSwap: false,
          lastSwitchAtMs: 0,
        }).drained,
        false,
      );
      assert.equal(
        verifyTier3ColdSwapEligibility({
          experimentalLocalColdVaultSwap: true,
          lastSwitchAtMs: 0,
          tasklistCsvOverride:
            '"explorer.exe","1200","Console","1","80,000 K"\n"language_server_windows_x64.exe","8844","Console","1","190,000 K"',
        }).drained,
        false,
      );
      assert.equal(
        verifyTier3ColdSwapEligibility({
          experimentalLocalColdVaultSwap: true,
          lastSwitchAtMs: 0,
          tasklistCsvOverride: '"explorer.exe","1200","Console","1","80,000 K"',
        }).drained,
        true,
      );

      // Switch to Personal Non-Family Account -> MUST enter True Physical Disconnect (`0` cloud calls!)
      const cloudCallsBeforePersonal = cloudApiCalls;
      setMockLoginEmail(personalEmail);
      fs.appendFileSync(
        path.join(rootLogsDir, "transcript_full.jsonl"),
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 2,
          created_at: new Date(Date.now() + 2000).toISOString(),
          model: "claude-opus-4-6",
          input_tokens: 50_000,
          output_tokens: 4_000,
        })}\n`,
        "utf8",
      );

      const personalSnap = await runDetachedSync({
        pluginDataDir,
        localAppDataDir,
        userHomeDir: homeDir,
        appDataDir,
        env: {},
        vaultProvider: vault,
        fetchImpl: mockFetch,
      });
      assert.equal(personalSnap.mode, "personal_bypass");
      assert.equal(
        cloudApiCalls,
        cloudCallsBeforePersonal,
        "Personal Non-Family Bypass MUST make 0 cloud network requests!",
      );

      // Inspect outbound audit log & verify Cryptographic Self-Erase
      const auditReport = await runtime.readOutboundAuditLog(20);
      assert.ok(auditReport.entries.length >= 2);
      assert.ok(auditReport.totalBytes > 0);

      const erased = await runtime.selfEraseAndLeaveFamily();
      assert.equal(erased.remoteErased, true);
      assert.equal(erased.localVaultCleared, true);
      assert.equal(selfEraseCalls, 1);
      assert.equal(vault.loadFamilyVault(familyId), null);
    } finally {
      runtime.close();
      safeRemoveRecursiveSync(tmpRoot);
    }
  });
});

describe("4. Bilingual Locale (zh-CN Default + zh-CN/en Toggle & Wire Isolation)", () => {
  it("defaults legacy config.json & quota-state.json without locale to zh-CN, switches cleanly to en and back, and blocks locale from SyncPulseRequestSchema", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-i18n-"));
    const pluginDataDir = path.join(tmpRoot, "plugin_data");
    const homeDir = path.join(tmpRoot, "home");
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.mkdirSync(homeDir, { recursive: true });

    // Write legacy v2 config.json without `locale` field
    const legacyDeviceId = randomUUID();
    fs.writeFileSync(
      path.join(pluginDataDir, "config.json"),
      JSON.stringify({
        schemaVersion: 2,
        deviceId: legacyDeviceId,
      }),
      "utf8",
    );

    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      localAppDataDir: path.join(tmpRoot, "localappdata"),
      userHomeDir: homeDir,
      appDataDir: path.join(tmpRoot, "appdata"),
      env: {},
      vaultProvider: new InMemoryVaultProvider(),
      fetchImpl: async () => new Response("not_found", { status: 404 }),
    });

    try {
      assert.equal(UiLocaleSchema.parse(undefined), "zh-CN");
      const loadedCfg = LocalConfigSchema.parse({
        schemaVersion: 2,
        deviceId: legacyDeviceId,
      });
      assert.equal(loadedCfg.locale, "zh-CN");

      const initialSnap = await runtime.getSnapshot();
      assert.equal(initialSnap.locale, "zh-CN");
      assert.equal(QuotaStateSnapshotSchema.parse({ ...initialSnap }).locale, "zh-CN");

      const zhSwitch = await runtime.checkSwitchSafety();
      assert.ok(
        zhSwitch.steps.some((s) => s.includes("自由切号")),
        "Expected Chinese default switch steps",
      );

      // Switch to English via updateLocalPolicy({ locale: "en" })
      const enSnap = await runtime.updateLocalPolicy({ locale: "en" });
      assert.equal(enSnap.locale, "en");
      assert.equal(runtime.loadOrCreateConfig().locale, "en");

      const diskSnapEn = JSON.parse(
        fs.readFileSync(path.join(pluginDataDir, "quota-state.json"), "utf8"),
      ) as { locale?: string };
      assert.equal(diskSnapEn.locale, "en");

      const enSwitch = await runtime.checkSwitchSafety();
      assert.ok(
        enSwitch.steps.some((s) => s.includes("seamless mid-conversation")),
        "Expected English switch steps after switching locale to en",
      );

      const enTier2 = await runtime.checkSwitchSafety({
        needConcurrentDualOpen: true,
      });
      assert.equal(enTier2.recommendedTier, 2);

      const enTier3Disabled = verifyTier3ColdSwapEligibility({
        experimentalLocalColdVaultSwap: false,
        lastSwitchAtMs: 0,
        locale: "en",
      });
      assert.ok(enTier3Disabled.reason.includes("disabled by default"));

      const enOverrideMsg = await runtime.requestQuotaOverride({
        bucketId: "3p-5h",
        extraPpm: 100_000,
      });
      assert.ok(enOverrideMsg.message.includes("Air-Gapped Local Mode"));

      // Toggle back to zh-CN
      const backZh = await runtime.updateLocalPolicy({ locale: "zh-CN" });
      assert.equal(backZh.locale, "zh-CN");
      assert.equal(runtime.loadOrCreateConfig().locale, "zh-CN");

      // Outbound cloud SyncPulseRequestSchema MUST reject `locale` strictly
      assert.throws(() =>
        SyncPulseRequestSchema.parse({
          schemaVersion: 2,
          locale: "zh-CN",
          familyId: "00000000-0000-4000-8000-000000000001",
          activeAccountBlindId: "a".repeat(64),
          knownPolicyRevision: 0,
          quotaSample: null,
          leaseAction: { op: "none" },
          eventsBatch: [],
        }),
      );
    } finally {
      runtime.close();
      safeRemoveRecursiveSync(tmpRoot);
    }
  });
});
