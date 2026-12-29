import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  assertZeroForbiddenOutboundData,
  calibrateSessionFromSqlite,
  computeAccountBlindId,
  DEFAULT_PRICE_CATALOG,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  encodeGenMetadataBlob,
  encodeStepDirectUsageMetadataBlob,
  encodeStepGenIndexMetadataBlob,
  FamilyControlRuntime,
  generateDeviceEd25519KeyPair,
  generateFamilyPasskey,
  inspectActiveConversationsAndSwarmTree,
  LocalConfigSchema,
  LocalStateDatabase,
  OutboundUsageEventSchema,
  PrivacyPolicyViolationError,
  resolvePriceCatalogEntry,
  safeRemoveRecursiveSync,
  scanBrainDirectoryIncremental,
  scanConversationDbIncremental,
  scanTranscriptIncremental,
  sendStatelessSyncPulse,
  SyncHttpError,
  type FamilyVaultSecrets,
  type OutboundUsageEvent,
  type PriceCatalogEntry,
  type SyncTransportContext,
  type VaultProvider,
} from "../src/index.ts";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeMockVault(familyId: string, secrets: FamilyVaultSecrets): VaultProvider {
  return {
    protectBytes: (p) => new Uint8Array(p),
    unprotectBytes: (c) => new Uint8Array(c),
    saveFamilyVault: () => {},
    loadFamilyVault: (fid) =>
      fid === familyId
        ? {
            kMasterRaw: new Uint8Array(secrets.kMasterRaw),
            ed25519PrivateKeyPkcs8: new Uint8Array(secrets.ed25519PrivateKeyPkcs8),
            createdAtMs: secrets.createdAtMs,
          }
        : null,
    deleteFamilyVault: () => true,
  };
}

describe("core-db-acct targeted regression suite (all 9 fixes)", () => {
  it("1. local-state.db enables INCREMENTAL auto_vacuum, adds index/meta, throttles sample pruning, gates 24h maintenance, and prunes multi-table rows", (t) => {
    const dir = makeTempDir("agy-core-fix1-");
    t.after(() => safeRemoveRecursiveSync(dir));

    const db = new LocalStateDatabase(dir);
    try {
      const avRow = db.db.prepare("PRAGMA auto_vacuum").get() as { auto_vacuum: number };
      assert.equal(avRow.auto_vacuum, 2, "fresh local-state.db must use INCREMENTAL auto_vacuum (2)");

      const idxRow = db.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_local_quota_samples_time'",
        )
        .get() as { name?: string } | undefined;
      assert.equal(idxRow?.name, "idx_local_quota_samples_time");

      const metaTable = db.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'local_maintenance_meta'",
        )
        .get() as { name?: string } | undefined;
      assert.equal(metaTable?.name, "local_maintenance_meta");

      const t0 = 1_790_000_000_000;
      // Insert stale sample older than 48h
      db.db
        .prepare(
          "INSERT INTO local_quota_samples (bucket_id, sampled_at_ms, remaining_ppm, reset_at_ms) VALUES (?, ?, ?, ?)",
        )
        .run("b1", t0 - 50 * 3_600_000, 900_000, t0 + 3_600_000);

      // First call prunes immediately because last_quota_samples_prune_ms === 0
      db.recordQuotaSamplePoint({
        bucketId: "b1",
        sampledAtMs: t0,
        remainingPpm: 800_000,
        resetAtMs: t0 + 3_600_000,
      });
      const afterFirst = db.db
        .prepare("SELECT COUNT(*) AS cnt FROM local_quota_samples")
        .get() as { cnt: number };
      assert.equal(afterFirst.cnt, 1, "first sample write should prune >48h stale rows");

      // Insert another old row and write again within 30m -> pruning MUST be throttled!
      db.db
        .prepare(
          "INSERT INTO local_quota_samples (bucket_id, sampled_at_ms, remaining_ppm, reset_at_ms) VALUES (?, ?, ?, ?)",
        )
        .run("b1", t0 - 50 * 3_600_000, 700_000, t0 + 3_600_000);

      // Even across a brand-new LocalStateDatabase instance (simulating sync-detached spawn)
      const db2 = new LocalStateDatabase(dir);
      try {
        db2.recordQuotaSamplePoint({
          bucketId: "b1",
          sampledAtMs: t0 + 5 * 60_000,
          remainingPpm: 790_000,
          resetAtMs: t0 + 3_600_000,
        });
        const throttledCount = db2.db
          .prepare("SELECT COUNT(*) AS cnt FROM local_quota_samples")
          .get() as { cnt: number };
        assert.equal(throttledCount.cnt, 3, "sample pruning must be throttled across processes within 30m");

        // After >= 30m, pruning executes again
        db2.recordQuotaSamplePoint({
          bucketId: "b1",
          sampledAtMs: t0 + 31 * 60_000,
          remainingPpm: 780_000,
          resetAtMs: t0 + 3_600_000,
        });
        const afterThrottle = db2.db
          .prepare("SELECT COUNT(*) AS cnt FROM local_quota_samples")
          .get() as { cnt: number };
        assert.equal(afterThrottle.cnt, 3, "sample pruning must resume once 30m has elapsed");

        // Seed multi-table retention rows for runDailyMaintenance
        const dayMs = 86_400_000;
        const existingTranscript = path.join(dir, "keep.jsonl");
        fs.writeFileSync(existingTranscript, "{}\n", "utf8");
        const missingTranscript = path.join(dir, "gone.jsonl");

        db2.db
          .prepare(
            `INSERT INTO step_fingerprint_owners (fingerprint, owner_path_hash, owner_session_id, owner_step_index, owner_surface, fingerprint_kind, account_blind_id, created_at_ms)
             VALUES (?, 'h1', 's1', 1, 'desktop', 'blob', 'a', ?), (?, 'h2', 's2', 1, 'desktop', 'blob', 'a', ?)`,
          )
          .run("fp-old", t0 - 91 * dayMs, "fp-new", t0 - 10 * dayMs);

        db2.db
          .prepare(
            `INSERT INTO local_quota_checkpoints (bucket_id, remaining_ppm, reset_at_ms, sampled_at_ms, cumulative_steps, cumulative_cost_micro_usd)
             VALUES ('old-b', 100, NULL, ?, 0, 0), ('new-b', 200, NULL, ?, 0, 0)`,
          )
          .run(t0 - 15 * dayMs, t0 - 2 * dayMs);

        db2.db
          .prepare(
            `INSERT INTO outbound_events_queue (event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms, dead_letter, dead_letter_reason)
             VALUES
               ('synced-old', 'a', 'gemini-5h', ?, '{}', 'h1', 'h1', 0, 0, 0, NULL),
               ('synced-new', 'a', 'gemini-5h', ?, '{}', 'h2', 'h2', 0, 0, 0, NULL),
               ('dl-old',     'a', 'gemini-5h', ?, '{}', 'h3', NULL, 5, 0, 1, 'bad'),
               ('dl-new',     'a', 'gemini-5h', ?, '{}', 'h4', NULL, 5, 0, 1, 'bad'),
               ('unsync-old', 'a', 'gemini-5h', ?, '{}', 'h5', NULL, 1, 0, 0, NULL),
               ('unsync-new', 'a', 'gemini-5h', ?, '{}', 'h6', NULL, 1, 0, 0, NULL)`,
          )
          .run(
            t0 - 8 * dayMs,
            t0 - 3 * dayMs,
            t0 - 31 * dayMs,
            t0 - 10 * dayMs,
            t0 - 31 * dayMs,
            t0 - 10 * dayMs,
          );

        db2.db
          .prepare(
            `INSERT INTO scanner_checkpoints (path_hash, transcript_path, session_id, file_len, mtime_ms, head_sha256, safe_newline_offset, current_inherited_model, step_digests_json)
             VALUES
               ('cp-missing-old', ?, 's1', 1, ?, '', 1, 'unknown', '{}'),
               ('cp-exists-old',  ?, 's2', 1, ?, '', 1, 'unknown', '{}'),
               ('cp-missing-new', ?, 's3', 1, ?, '', 1, 'unknown', '{}')`,
          )
          .run(
            missingTranscript,
            t0 - 91 * dayMs,
            existingTranscript,
            t0 - 91 * dayMs,
            missingTranscript,
            t0 - 5 * dayMs,
          );

        const maint1 = db2.runDailyMaintenance(t0);
        assert.equal(maint1.ran, true);
        assert.equal(maint1.incrementalVacuumed, true);

        const owners = (
          db2.db.prepare("SELECT fingerprint FROM step_fingerprint_owners").all() as Array<{
            fingerprint: string;
          }>
        ).map((r) => r.fingerprint);
        assert.deepEqual(owners, ["fp-new"]);

        const qCps = (
          db2.db.prepare("SELECT bucket_id FROM local_quota_checkpoints").all() as Array<{
            bucket_id: string;
          }>
        ).map((r) => r.bucket_id);
        assert.deepEqual(qCps, ["new-b"]);

        const queueIds = (
          db2.db
            .prepare("SELECT event_id FROM outbound_events_queue ORDER BY event_id ASC")
            .all() as Array<{ event_id: string }>
        ).map((r) => r.event_id);
        assert.deepEqual(queueIds, ["dl-new", "synced-new", "unsync-new"]);

        const cpHashes = (
          db2.db
            .prepare("SELECT path_hash FROM scanner_checkpoints ORDER BY path_hash ASC")
            .all() as Array<{ path_hash: string }>
        ).map((r) => r.path_hash);
        assert.deepEqual(cpHashes, ["cp-exists-old", "cp-missing-new"]);

        // Re-running within 24h from a fresh instance MUST be gated by local_maintenance_meta
        const db3 = new LocalStateDatabase(dir);
        try {
          const maint2 = db3.runDailyMaintenance(t0 + 60_000);
          assert.equal(maint2.ran, false);
        } finally {
          db3.close();
        }
      } finally {
        db2.close();
      }
    } finally {
      db.close();
    }
  });

  it("2. scanner applies clockOffsetMs before resolveStepWindowResetAtMs for both JSONL and SQLite paths", async (t) => {
    const dir = makeTempDir("agy-core-fix2-");
    t.after(() => safeRemoveRecursiveSync(dir));

    const familyId = randomUUID();
    const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 10_000);
    const devicePseudonymKey = await deriveDevicePseudonymKey(keys.kSess, randomUUID());
    const account = "b".repeat(64);
    const windowMs = 5 * 3_600_000;
    const serverResetMs = Math.floor(Date.now() / windowMs) * windowMs + windowMs;
    // Local clock is +120s ahead of server clock, so a step recorded locally at serverResetMs + 60s
    // actually occurred at serverResetMs - 60s (inside the current window, NOT the next +5h window!).
    const stepLocalMs = serverResetMs + 60_000;
    const clockOffsetMs = -120_000;

    const db = new LocalStateDatabase(dir);
    try {
      db.recordAccountTimelineTransition(account, serverResetMs - 3_600_000);
      const transcriptPath = path.join(dir, "s-clock.jsonl");
      fs.writeFileSync(
        transcriptPath,
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "gemini-3-pro",
          created_at: new Date(stepLocalMs).toISOString(),
          input_tokens: 1000,
          output_tokens: 200,
        }) + "\n",
      );

      await scanTranscriptIncremental({
        stateDb: db,
        transcriptPath,
        sessionId: "s-clock",
        fallbackAccountOrBypass: account,
        familyId,
        devicePseudonymKey,
        kE2ee: keys.kE2ee,
        windowResetByBucketId: new Map([["gemini-5h", serverResetMs]]),
        nowMs: stepLocalMs + 1000,
        clockOffsetMs,
      });

      const jsonlEvents = db.dequeuePendingOutboundEvents({
        limit: 10,
        nowMs: stepLocalMs + 2000,
      });
      assert.equal(jsonlEvents.length, 1);
      assert.equal(jsonlEvents[0]!.event.windowResetAtMs, serverResetMs);

      // SQLite-only path with same clockOffsetMs
      const sessionDbPath = path.join(dir, "s-clock-db.db");
      const convDb = new DatabaseSync(sessionDbPath);
      convDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, created_at_ms INTEGER, metadata BLOB);
      `);
      convDb
        .prepare("INSERT INTO steps VALUES (1, 15, 3, ?, ?)")
        .run(
          stepLocalMs,
          encodeStepDirectUsageMetadataBlob({
            modelEnum: 1016,
            inputTokens: 1200,
            outputTokens: 300,
            cacheReadTokens: 0,
            timestampMs: stepLocalMs,
          }),
        );
      convDb.close();

      await scanConversationDbIncremental({
        stateDb: db,
        sessionDbPath,
        sessionId: "s-clock-db",
        fallbackAccountOrBypass: account,
        familyId,
        devicePseudonymKey,
        kE2ee: keys.kE2ee,
        windowResetByBucketId: new Map([["gemini-5h", serverResetMs]]),
        nowMs: stepLocalMs + 1000,
        clockOffsetMs,
      });

      const allEvents = db.dequeuePendingOutboundEvents({
        limit: 10,
        nowMs: stepLocalMs + 2000,
      });
      assert.equal(allEvents.length, 2);
      for (const ev of allEvents) {
        assert.equal(ev.event.windowResetAtMs, serverResetMs);
      }
    } finally {
      db.close();
    }
  });

  it("3. promptCreditsUnexpectedDrop latches across polls until credits increase, zeroCreditBurn disabled, account switches, or acknowledgePromptCreditsDrop()", async (t) => {
    const sandbox = makeTempDir("agy-core-fix3-");
    const homeDir = path.join(sandbox, "home");
    const dataDir = path.join(sandbox, "data");
    const appDataDir = path.join(sandbox, "appdata");
    const antigravityDir = path.join(homeDir, ".gemini", "antigravity");
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(appDataDir, { recursive: true });
    fs.mkdirSync(antigravityDir, { recursive: true });

    const familyId = randomUUID();
    const deviceId = randomUUID();
    const passkey = generateFamilyPasskey();
    const derived = await deriveFamilyKeys(passkey, familyId, 10_000);
    const edKp = await generateDeviceEd25519KeyPair();
    let currentEmail = "member@example.test";
    let currentCredits = 1000;
    const accountBlindId = await computeAccountBlindId(derived.kBlind, currentEmail);

    const secrets: FamilyVaultSecrets = {
      kMasterRaw: new Uint8Array(derived.kMasterRaw),
      ed25519PrivateKeyPkcs8: new Uint8Array(edKp.privateKeyPkcs8Bytes),
      createdAtMs: Date.now(),
    };

    const csrfToken = "csrf-fix3-token";
    const mockLs = http.createServer((req, res) => {
      if (req.url === "/healthz") {
        res.writeHead(200);
        res.end("ok");
        return;
      }
      const nowIso = new Date(Date.now() + 3_600_000).toISOString();
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              email: currentEmail,
              userTier: { id: "pro", name: "Pro" },
              planStatus: { availablePromptCredits: currentCredits },
            },
          }),
        );
        return;
      }
      if (req.url?.endsWith("/RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  groupName: "Gemini",
                  buckets: [
                    {
                      bucketId: "gemini-5h",
                      displayName: "Gemini 5h",
                      window: "5h",
                      remainingFraction: 0.8,
                      resetTime: nowIso,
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
    const mockHub = http.createServer((req, res) => {
      if (req.url === "/api/v1/agent/identity-probe") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            serverTimeMs: Date.now(),
          }),
        );
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          serverTimeMs: Date.now(),
          accountMatched: true,
          accessPolicy: "authorized",
          policyRevision: 1,
          ack: { inserted: 0, updated: 0, unchanged: 0 },
          myBucketBudgets: [],
          peerActiveLeases: [],
        }),
      );
    });
    await new Promise<void>((r) => mockLs.listen(0, "127.0.0.1", () => r()));
    await new Promise<void>((r) => mockHub.listen(0, "127.0.0.1", () => r()));
    const lsPort = (mockLs.address() as AddressInfo).port;
    const hubPort = (mockHub.address() as AddressInfo).port;

    const appStoragePath = path.join(appDataDir, "Antigravity", "app_storage.json");
    const linuxStoragePath = path.join(homeDir, ".config", "Antigravity", "app_storage.json");
    fs.mkdirSync(path.dirname(appStoragePath), { recursive: true });
    fs.mkdirSync(path.dirname(linuxStoragePath), { recursive: true });
    const writeStorage = (emailVal: string) => {
      const payload = JSON.stringify({ "agy.onboarding.lastLoginUsername": emailVal });
      fs.writeFileSync(appStoragePath, payload, "utf8");
      fs.writeFileSync(linuxStoragePath, payload, "utf8");
    };
    writeStorage(currentEmail);

    fs.writeFileSync(
      path.join(dataDir, "config.json"),
      JSON.stringify(
        LocalConfigSchema.parse({
          schemaVersion: 2,
          deviceId,
          familyId,
          hubApiBaseUrl: `http://127.0.0.1:${hubPort}`,
          dashboardBaseUrl: `http://127.0.0.1:${hubPort}/`,
          knownFamilyAccountBlindIds: [accountBlindId],
          zeroCreditBurnEnabled: true,
        }),
        null,
        2,
      ),
    );

    const runtime = new FamilyControlRuntime({
      pluginDataDir: dataDir,
      userHomeDir: homeDir,
      appDataDir,
      localAppDataDir: appDataDir,
      env: {
        HOME: homeDir,
        USERPROFILE: homeDir,
        APPDATA: appDataDir,
        LOCALAPPDATA: appDataDir,
        ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${lsPort}`,
        ANTIGRAVITY_CSRF_TOKEN: csrfToken,
      },
      vaultProvider: makeMockVault(familyId, secrets),
      allowLocalhostHttp: true,
      enableRealtimeWs: false,
    });

    t.after(async () => {
      runtime.close();
      mockLs.closeAllConnections?.();
      mockHub.closeAllConnections?.();
      await Promise.all([
        new Promise<void>((r) => mockLs.close(() => r())),
        new Promise<void>((r) => mockHub.close(() => r())),
      ]);
      derived.zeroizeMasterKey();
      edKp.zeroizePrivateKey();
      safeRemoveRecursiveSync(sandbox);
    });

    // Poll 1: baseline 1000
    const s1 = await runtime.refreshNow();
    assert.equal(s1.promptCreditsUnexpectedDrop, false);
    assert.equal(s1.previousAvailablePromptCredits, 1000);

    // Poll 2: drop 1000 -> 950 triggers latch + lock
    currentCredits = 950;
    const s2 = await runtime.refreshNow();
    assert.equal(s2.promptCreditsUnexpectedDrop, true);
    assert.equal(s2.zeroCreditBurnLocked, true);

    // Poll 3: flat 950 -> 950 MUST stay latched true (fixes 30-60s self-clearing bug!)
    const s3 = await runtime.refreshNow();
    assert.equal(s3.promptCreditsUnexpectedDrop, true);
    assert.equal(s3.zeroCreditBurnLocked, true);

    // Explicit acknowledge clears latch & lock when buckets are healthy
    const acked = await runtime.acknowledgePromptCreditsDrop();
    assert.equal(acked.promptCreditsUnexpectedDrop, false);
    assert.equal(acked.zeroCreditBurnLocked, false);

    // Poll 4: stays cleared on flat 950 after ack
    const s4 = await runtime.refreshNow();
    assert.equal(s4.promptCreditsUnexpectedDrop, false);

    // Re-trigger drop 950 -> 900, then verify top-up 900 -> 1200 clears latch
    currentCredits = 900;
    assert.equal((await runtime.refreshNow()).promptCreditsUnexpectedDrop, true);
    currentCredits = 1200;
    const toppedUp = await runtime.refreshNow();
    assert.equal(toppedUp.promptCreditsUnexpectedDrop, false);
    assert.equal(toppedUp.zeroCreditBurnLocked, false);

    // Re-trigger drop 1200 -> 1100, then verify disabling zeroCreditBurnEnabled clears latch
    currentCredits = 1100;
    assert.equal((await runtime.refreshNow()).promptCreditsUnexpectedDrop, true);
    await runtime.updateLocalPolicy({ zeroCreditBurnEnabled: false });
    const disabled = await runtime.refreshNow();
    assert.equal(disabled.promptCreditsUnexpectedDrop, false);
    assert.equal(disabled.zeroCreditBurnLocked, false);

    // Re-enable zeroCreditBurnEnabled, re-trigger drop, then switch to personal account
    await runtime.updateLocalPolicy({ zeroCreditBurnEnabled: true });
    currentCredits = 1000;
    assert.equal((await runtime.refreshNow()).promptCreditsUnexpectedDrop, true);
    currentEmail = "personal@example.test";
    writeStorage(currentEmail);
    const switched = await runtime.refreshNow();
    assert.equal(switched.promptCreditsUnexpectedDrop, false);
  });

  it("4. resolvePriceCatalogEntry matches hyphenToDotted and prefers manual_override > hub_catalog > official_table over effectiveFromMs", () => {
    const dottedCatalog: PriceCatalogEntry[] = [
      {
        modelPattern: "claude-sonnet-4.6",
        effectiveFromMs: 1_700_000_000_000,
        bucketGroup: "3p",
        isFlagshipFallback: false,
        inMicroPer1M: 3_000_000,
        outMicroPer1M: 15_000_000,
        cacheReadMicroPer1M: 300_000,
        cacheWriteMicroPer1M: 3_750_000,
        pricingSource: "hub_catalog",
      },
    ];
    const resolvedClaude = resolvePriceCatalogEntry(
      "claude-sonnet-4-6",
      1_750_000_000_000,
      dottedCatalog,
    );
    assert.equal(resolvedClaude.entry.modelPattern, "claude-sonnet-4.6");
    assert.equal(resolvedClaude.pricingSource, "hub_catalog");

    // Simulate post-2027-01-01 where built-in `gemini-3.8-flash` scheduled `official_table` entry is active
    const after2027Ms = 1_800_000_000_000;
    const hubOverride: PriceCatalogEntry = {
      modelPattern: "gemini-3.8-flash",
      effectiveFromMs: 1_790_000_000_000, // older effectiveFromMs than 2027-01-01 official_table!
      bucketGroup: "gemini",
      isFlagshipFallback: false,
      inMicroPer1M: 900_000,
      outMicroPer1M: 4_500_000,
      cacheReadMicroPer1M: 90_000,
      cacheWriteMicroPer1M: 900_000,
      pricingSource: "hub_catalog",
    };
    const manualOverride = {
      modelPattern: "gemini-3.8-flash",
      effectiveFromMs: 1_780_000_000_000,
      bucketGroup: "gemini" as const,
      isFlagshipFallback: false,
      inMicroPer1M: 1_111_000,
      outMicroPer1M: 5_555_000,
      cacheReadMicroPer1M: 111_000,
      cacheWriteMicroPer1M: 1_111_000,
      pricingSource: "manual_override" as unknown as PriceCatalogEntry["pricingSource"],
    };

    const withHub = resolvePriceCatalogEntry("gemini-3.8-flash", after2027Ms, [
      ...DEFAULT_PRICE_CATALOG,
      hubOverride,
    ]);
    assert.equal(withHub.entry.inMicroPer1M, 900_000, "hub_catalog must beat newer official_table");

    const withManual = resolvePriceCatalogEntry("gemini-3.8-flash", after2027Ms, [
      ...DEFAULT_PRICE_CATALOG,
      hubOverride,
      manualOverride,
    ]);
    assert.equal(withManual.entry.inMicroPer1M, 1_111_000, "manual_override must beat hub_catalog & official_table");
  });

  it("5. SQLite-only scanner allocates #rN slots on rewind/cancel replacement and calibrator avoids unsafe genByIdx fallback", async (t) => {
    const dir = makeTempDir("agy-core-fix5-");
    t.after(() => safeRemoveRecursiveSync(dir));

    const familyId = randomUUID();
    const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 10_000);
    const devicePseudonymKey = await deriveDevicePseudonymKey(keys.kSess, randomUUID());
    const account = "c".repeat(64);
    const nowMs = Date.now();
    const stateDb = new LocalStateDatabase(dir);
    try {
      stateDb.recordAccountTimelineTransition(account, nowMs - 600_000);
      const dbPath = path.join(dir, "rewind.db");
      const convDb = new DatabaseSync(dbPath);
      convDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, created_at_ms INTEGER, metadata BLOB);
      `);
      convDb
        .prepare("INSERT INTO steps VALUES (1, 15, 3, ?, ?)")
        .run(
          nowMs - 60_000,
          encodeStepDirectUsageMetadataBlob({
            modelEnum: 1016,
            inputTokens: 2000,
            outputTokens: 800,
            cacheReadTokens: 0,
            timestampMs: nowMs - 60_000,
          }),
        );
      convDb.close();

      await scanConversationDbIncremental({
        stateDb,
        sessionDbPath: dbPath,
        sessionId: "rewind",
        fallbackAccountOrBypass: account,
        familyId,
        devicePseudonymKey,
        kE2ee: keys.kE2ee,
        nowMs,
      });

      // Rewind/replace step 1 with smaller token count and different blob digest
      const convDb2 = new DatabaseSync(dbPath);
      convDb2
        .prepare("UPDATE steps SET created_at_ms = ?, metadata = ? WHERE idx = 1")
        .run(
          nowMs - 55_000,
          encodeStepDirectUsageMetadataBlob({
            modelEnum: 1016,
            inputTokens: 500,
            outputTokens: 120,
            cacheReadTokens: 0,
            timestampMs: nowMs - 55_000,
          }),
        );
      convDb2.close();

      await scanConversationDbIncremental({
        stateDb,
        sessionDbPath: dbPath,
        sessionId: "rewind",
        fallbackAccountOrBypass: account,
        familyId,
        devicePseudonymKey,
        kE2ee: keys.kE2ee,
        nowMs: nowMs + 5_000,
      });

      const cpRow = stateDb.db
        .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
        .get() as { step_digests_json: string };
      const digests = JSON.parse(cpRow.step_digests_json) as Record<
        string,
        { eventId: string; outTokens: number }
      >;
      assert.ok(digests["1"], "original slot '1' must be preserved");
      assert.ok(digests["1#r1"], "rewound replacement must allocate '1#r1'");
      assert.notEqual(digests["1"]!.eventId, digests["1#r1"]!.eventId);
      assert.equal(digests["1"]!.outTokens, 800);
      assert.equal(digests["1#r1"]!.outTokens, 120);

      // Calibrator test: when ANY step carries tag 20 -> tag 3 linkage, unlinked steps must NOT fall back to genByIdx.get(stepIdx),
      // and orphan gen_metadata entries must NOT be synthesized when stepRows.length > 0.
      const calDbPath = path.join(dir, "cal-link.db");
      const calDb = new DatabaseSync(calDbPath);
      calDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      calDb
        .prepare("INSERT INTO gen_metadata VALUES (0, ?), (2, ?), (9, ?)")
        .run(
          encodeGenMetadataBlob({
            baseModel: "gemini-3-pro",
            inputTokens: 100,
            outputTokens: 100,
            thinkingTokens: 40,
            responseTokens: 60,
          }),
          encodeGenMetadataBlob({
            baseModel: "claude-opus-4-6",
            inputTokens: 100,
            outputTokens: 100,
            thinkingTokens: 77,
            responseTokens: 23,
          }),
          encodeGenMetadataBlob({
            baseModel: "gemini-2.5-flash",
            inputTokens: 50,
            outputTokens: 50,
            thinkingTokens: 99,
            responseTokens: 0,
          }),
        );
      // Step 1 explicitly links to gen 0; step 2 has NO tag 20 link and must NOT steal gen 2!
      calDb
        .prepare("INSERT INTO steps VALUES (1, 15, 3, ?), (2, 15, 3, ?)")
        .run(encodeStepGenIndexMetadataBlob(0), Buffer.alloc(0));
      calDb.close();

      const cal = calibrateSessionFromSqlite(calDbPath);
      assert.equal(cal.calibrated, true);
      assert.equal(cal.stepThinkingTokens.get(1), 40);
      assert.equal(cal.stepThinkingTokens.has(2), false, "unlinked step 2 must not fall back to genByIdx.get(2)");
      assert.equal(cal.stepThinkingTokens.has(9), false, "orphan gen 9 must not be emitted when stepRows.length > 0");
    } finally {
      stateDb.close();
    }
  });

  it("6. sendStatelessSyncPulse dead-letters a single poisoned HTTP 400 event after bisect while preserving retryable 400 error codes", async (t) => {
    const dir = makeTempDir("agy-core-fix6-");
    t.after(() => safeRemoveRecursiveSync(dir));

    const familyId = randomUUID();
    const deviceId = randomUUID();
    const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 10_000);
    const edKp = await generateDeviceEd25519KeyPair();
    const account = "d".repeat(64);
    const nowMs = Date.now();
    const stateDb = new LocalStateDatabase(dir);

    const makeEvent = (n: number): OutboundUsageEvent =>
      OutboundUsageEventSchema.parse({
        eventId: String(n).padStart(64, "a"),
        accountBlindId: account,
        bucketId: "gemini-5h",
        occurredMinuteMs: Math.floor(nowMs / 60_000) * 60_000 - n * 60_000,
        windowResetAtMs: nowMs + 3_600_000,
        totalTokens: 100,
        costMicroUsd: 10,
        pricingStatus: "priced",
        payloadHash: String(n).padStart(64, "0"),
        e2eeDetailBlob: null,
      });

    try {
      const insertStmt = stateDb.db.prepare(
        `INSERT INTO outbound_events_queue (event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 0)`,
      );
      for (const n of [1, 2, 3]) {
        const ev = makeEvent(n);
        insertStmt.run(ev.eventId, ev.accountBlindId, ev.bucketId, ev.occurredMinuteMs, JSON.stringify(ev), ev.payloadHash);
      }

      const poisonId = makeEvent(2).eventId;
      const ctx: SyncTransportContext = {
        hubApiBaseUrl: "https://hub.example.test",
        familyId,
        deviceId,
        ed25519PrivateKey: edKp.privateKey,
        fetchImpl: async (_url, init) => {
          const body = JSON.parse(String(init?.body ?? "{}")) as {
            eventsBatch?: Array<{ eventId: string }>;
          };
          const batch = body.eventsBatch ?? [];
          if (batch.some((e) => e.eventId === poisonId)) {
            return new Response(JSON.stringify({ error: "invalid_event_payload" }), {
              status: 400,
              headers: { "content-type": "application/json" },
            });
          }
          return new Response(
            JSON.stringify({
              serverTimeMs: nowMs,
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 1,
              ack: { inserted: batch.length, updated: 0, unchanged: 0 },
              myBucketBudgets: [],
              peerActiveLeases: [],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        },
      };

      const res = await sendStatelessSyncPulse({
        ctx,
        stateDb,
        mode: "authorized_family",
        knownPolicyRevision: 0,
        buckets: [],
        activeAccountBlindId: account,
        nowMs,
      });
      assert.equal(res.deadLetteredCount, 1);
      assert.equal(res.syncedEventsCount, 2);

      const dlRows = stateDb.db
        .prepare("SELECT event_id, dead_letter, dead_letter_reason FROM outbound_events_queue WHERE dead_letter = 1")
        .all() as Array<{ event_id: string; dead_letter: number; dead_letter_reason: string }>;
      assert.equal(dlRows.length, 1);
      assert.equal(dlRows[0]!.event_id, poisonId);
      assert.equal(dlRows[0]!.dead_letter_reason, "invalid_event_payload");

      // Retryable 400 code (`invalid_timestamp`) MUST NOT be dead-lettered!
      const retryEv = makeEvent(9);
      insertStmt.run(
        retryEv.eventId,
        retryEv.accountBlindId,
        retryEv.bucketId,
        retryEv.occurredMinuteMs,
        JSON.stringify(retryEv),
        retryEv.payloadHash,
      );
      const retryCtx: SyncTransportContext = {
        ...ctx,
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: "invalid_timestamp" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          }),
      };
      await assert.rejects(
        () =>
          sendStatelessSyncPulse({
            ctx: retryCtx,
            stateDb,
            mode: "authorized_family",
            knownPolicyRevision: 0,
            buckets: [],
            activeAccountBlindId: account,
            nowMs,
          }),
        (err: unknown) => err instanceof SyncHttpError && err.errorCode === "invalid_timestamp",
      );
      const retryRow = stateDb.db
        .prepare("SELECT dead_letter, retry_count FROM outbound_events_queue WHERE event_id = ?")
        .get(retryEv.eventId) as { dead_letter: number; retry_count: number };
      assert.equal(retryRow.dead_letter, 0);
      assert.equal(retryRow.retry_count, 1);
    } finally {
      stateDb.close();
      keys.zeroizeMasterKey();
      edKp.zeroizePrivateKey();
    }
  });

  it("7. inspectActiveConversationsAndSwarmTree resolves parent graph from antigravity-ide without leaking its idle/lock state into Desktop", async (t) => {
    const home = makeTempDir("agy-core-fix7-");
    t.after(() => safeRemoveRecursiveSync(home));

    const desktopRoot = path.join(home, ".gemini", "antigravity");
    const ideRoot = path.join(home, ".gemini", "antigravity-ide");
    fs.mkdirSync(path.join(desktopRoot, "presence"), { recursive: true });
    fs.mkdirSync(path.join(ideRoot, "presence"), { recursive: true });
    fs.mkdirSync(
      path.join(ideRoot, "brain", "ide-parent-2", ".system_generated", "swarm"),
      { recursive: true },
    );

    const ideSummaries = new DatabaseSync(path.join(ideRoot, "conversation_summaries.db"));
    ideSummaries.exec(`
      CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY, parent_conversation_id TEXT, not_fully_idle INTEGER);
    `);
    ideSummaries
      .prepare("INSERT INTO conversation_summaries VALUES ('ide-child-1', 'ide-parent-1', 1)")
      .run();
    ideSummaries.close();

    fs.writeFileSync(
      path.join(ideRoot, "brain", "ide-parent-2", ".system_generated", "swarm", "members.json"),
      JSON.stringify({ members: [{ conversationId: "ide-swarm-child-2" }] }),
      "utf8",
    );
    // Alive PID presence lock in antigravity-ide must NOT leak into Desktop activePresenceLockFiles!
    fs.writeFileSync(
      path.join(ideRoot, "presence", "ide-live.lock"),
      JSON.stringify({ pid: process.pid }),
      "utf8",
    );

    const snap = await inspectActiveConversationsAndSwarmTree({
      conn: null,
      lsOptions: {
        userHomeDir: home,
        env: { HOME: home, USERPROFILE: home },
      },
    });

    assert.equal(snap.rootByConversationId.get("ide-child-1"), "ide-parent-1");
    assert.equal(snap.rootByConversationId.get("ide-swarm-child-2"), "ide-parent-2");
    assert.deepEqual(snap.activeTopConversationIds, []);
    assert.deepEqual(snap.activeChildConversationIds, []);
    assert.deepEqual(snap.activePresenceLockFiles, []);
  });

  it("8. sqlite-calibrator surfaces budgetExceeded on RangeError and scanBrainDirectoryIncremental sorts dirty DBs smallest-first", async (t) => {
    const dir = makeTempDir("agy-core-fix8-");
    t.after(() => safeRemoveRecursiveSync(dir));

    const familyId = randomUUID();
    const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 10_000);
    const devicePseudonymKey = await deriveDevicePseudonymKey(keys.kSess, randomUUID());
    const account = "e".repeat(64);
    const nowMs = Date.now();

    const makeHotDb = (convDir: string, id: string, padBytes: number) => {
      const dbPath = path.join(convDir, `${id}.db`);
      const db = new DatabaseSync(dbPath);
      db.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, created_at_ms INTEGER, metadata BLOB);
        CREATE TABLE pad (id INTEGER PRIMARY KEY, blob BLOB);
      `);
      db.prepare("INSERT INTO steps VALUES (1, 15, 3, ?, ?)").run(
        nowMs - 10_000,
        encodeStepDirectUsageMetadataBlob({
          modelEnum: 1016,
          inputTokens: 1000,
          outputTokens: 200,
          cacheReadTokens: 0,
          timestampMs: nowMs - 10_000,
        }),
      );
      if (padBytes > 0) {
        db.prepare("INSERT INTO pad VALUES (1, ?)").run(Buffer.alloc(padBytes, 1));
      }
      // Keep non-empty WAL so openReadOnlyDatabase takes snapshot copy path
      return db;
    };

    const convDir = path.join(dir, "conversations");
    const brainDir = path.join(dir, "brain");
    fs.mkdirSync(convDir, { recursive: true });
    fs.mkdirSync(brainDir, { recursive: true });

    const bigDb = makeHotDb(convDir, "a-big", 200_000);
    const smallDb = makeHotDb(convDir, "z-small", 0);
    const stateDb = new LocalStateDatabase(dir);
    let bigDbClosed = false;
    try {
      // Direct calibrateSessionFromSqlite budget cap check
      const calRes = calibrateSessionFromSqlite(path.join(convDir, "a-big.db"), {
        bytesCopiedSoFar: 0,
        maxSingleDbBytes: 1024,
      });
      assert.equal(calRes.calibrated, false);
      assert.equal(calRes.budgetExceeded, true);

      // Close bigDb before creating the synthetic 65 MiB sparse `-wal` file so Windows NTFS
      // never hits an open SQLite handle lock on ftruncateSync.
      bigDb.close();
      bigDbClosed = true;
      const bigWalPath = path.join(convDir, "a-big.db-wal");
      const fd = fs.openSync(bigWalPath, "w");
      fs.ftruncateSync(fd, 65 * 1024 * 1024);
      fs.closeSync(fd);

      stateDb.recordAccountTimelineTransition(account, nowMs - 60_000);
      const scanRes = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: [brainDir],
        conversationsDbDir: convDir,
        fallbackAccountOrBypass: account,
        familyId,
        devicePseudonymKey,
        kE2ee: keys.kE2ee,
        nowMs,
      });

      assert.equal(scanRes.budgetExceeded, true);
      assert.equal(scanRes.scanCompleted, false);
      // Small DB (`z-small.db`) MUST still have been scanned cleanly despite `a-big` exceeding cap!
      assert.equal(scanRes.newScannedStepsCount, 1);
    } finally {
      if (!bigDbClosed) bigDb.close();
      smallDb.close();
      stateDb.close();
    }
  });

  it("9. assertZeroForbiddenOutboundData rejects /root/ paths and internal agy-* opaque session tokens", () => {
    assert.throws(
      () => assertZeroForbiddenOutboundData({ note: "/root/secret-config/id_ed25519" }),
      (err: unknown) =>
        err instanceof PrivacyPolicyViolationError && err.category === "04_WORKSPACE_FILE_PATH",
    );
    assert.throws(
      () => assertZeroForbiddenOutboundData({ note: "/ROOT/project/file.ts" }),
      (err: unknown) =>
        err instanceof PrivacyPolicyViolationError && err.category === "04_WORKSPACE_FILE_PATH",
    );

    for (const token of [
      "agy-fam-v1-AbCdEf123456",
      "agy-own-s1-XyZ987654321",
      "agy-msess-v2-12345678abcd",
      "agy-handoff-v1-tokenValue_99",
    ]) {
      assert.throws(
        () => assertZeroForbiddenOutboundData({ msg: `leaked ${token}` }),
        (err: unknown) =>
          err instanceof PrivacyPolicyViolationError && err.category === "07_OAUTH_OR_SECRET_TOKEN",
      );
    }
  });
});
