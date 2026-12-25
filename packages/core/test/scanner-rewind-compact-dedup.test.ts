import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  calibrateSessionFromSqlite,
  computeAccountBlindId,
  computeIdempotentEventId,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  encodeGenMetadataBlob,
  encodeStepGenIndexMetadataBlob,
  generateFamilyPasskey,
  LocalStateDatabase,
  safeRemoveRecursiveSync,
  scanBrainDirectoryIncremental,
  scanTranscriptIncremental,
  type StepDigestSnapshot,
} from "../src/index.ts";

function writeConversationDbWithGen(
  dbPath: string,
  entries: ReadonlyArray<{
    stepIdx: number;
    genIdx: number;
    createdAtMs: number;
    genBlob: Uint8Array;
  }>,
): void {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath, { open: true });
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS steps (
        idx INTEGER PRIMARY KEY,
        step_type INTEGER NOT NULL,
        status INTEGER,
        created_at_ms INTEGER,
        metadata BLOB
      );
      CREATE TABLE IF NOT EXISTS gen_metadata (
        idx INTEGER PRIMARY KEY,
        data BLOB
      );
    `);
    const stepStmt = db.prepare(
      "INSERT OR REPLACE INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (?, 15, 3, ?, ?)",
    );
    const genStmt = db.prepare(
      "INSERT OR REPLACE INTO gen_metadata (idx, data) VALUES (?, ?)",
    );
    for (const e of entries) {
      genStmt.run(e.genIdx, e.genBlob);
      stepStmt.run(e.stepIdx, e.createdAtMs, encodeStepGenIndexMetadataBlob(e.genIdx));
    }
  } finally {
    db.close();
  }
}

async function createCryptoFixture() {
  const familyId = "00000000-0000-4000-8000-000000000901";
  const deviceId = "11111111-2222-4333-8444-555555550901";
  const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 5_000);
  const memberBlindId = await computeAccountBlindId(
    keys.kBlind,
    "rewind.member@example.com",
  );
  const devKey = await deriveDevicePseudonymKey(keys.kSess, deviceId);
  return {
    familyId,
    deviceId,
    memberBlindId,
    devKey,
    kE2ee: keys.kE2ee,
    zeroize: () => keys.zeroizeMasterKey(),
  };
}

describe("Scanner Rewind / Retry / /compact step_index Reuse Preservation", () => {
  it("1. preserves pre-compact & post-compact steps across /compact CHECKPOINT + multi-rewind (#r1, #r2) with 100% cold-vs-incremental parity", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-rewind-"));
    const sessionId = "44444444-5555-4666-8777-888888888888";
    const transcriptPath = path.join(
      tmpDir,
      "brain",
      sessionId,
      ".system_generated",
      "logs",
      "transcript.jsonl",
    );
    fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });

    const incDb = new LocalStateDatabase(path.join(tmpDir, "inc-data"));
    const coldDb = new LocalStateDatabase(path.join(tmpDir, "cold-data"));
    try {
      const timelineStart = Date.parse("2026-12-20T00:00:00Z");
      incDb.recordAccountTimelineTransition(ctx.memberBlindId, timelineStart);
      coldDb.recordAccountTimelineTransition(ctx.memberBlindId, timelineStart);

      const preCompactRows = [
        {
          type: "USER_INPUT",
          step_index: 263,
          created_at: "2026-12-20T10:00:00Z",
          content: "Model Selection changed to claude-opus-4-6",
        },
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 264,
          created_at: "2026-12-20T10:01:00Z",
          request_id: "req-pre-264",
          input_tokens: 12_000,
          output_tokens: 1_500,
          cache_read_tokens: 180_000,
          cache_write_tokens: 8_000,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 265,
          created_at: "2026-12-20T10:03:00Z",
          request_id: "req-pre-265",
          input_tokens: 4_000,
          output_tokens: 2_000,
          cache_read_tokens: 192_000,
          cache_write_tokens: 2_000,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 269,
          created_at: "2026-12-20T10:08:00Z",
          request_id: "req-pre-269",
          input_tokens: 6_000,
          output_tokens: 2_500,
          cache_read_tokens: 200_000,
          cache_write_tokens: 1_000,
        },
      ];
      fs.writeFileSync(
        transcriptPath,
        `${preCompactRows.map((r) => JSON.stringify(r)).join("\n")}\n`,
        "utf8",
      );

      await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        emitWeeklyBucket: true,
        nowMs: Date.parse("2026-12-20T10:08:30Z"),
      });

      const preQueue = incDb.dequeuePendingOutboundEvents({
        accountBlindId: ctx.memberBlindId,
        nowMs: Date.parse("2026-12-20T10:09:00Z"),
      });
      assert.equal(preQueue.length, 6);
      const preByEventId = new Map(preQueue.map((q) => [q.eventId, q.event]));
      incDb.markBatchSynced(preQueue);

      const preSessionWatermark = incDb.queryAccountSessionTokenTotals(
        ctx.memberBlindId,
      );
      const expectedPreTokens =
        (12_000 + 1_500 + 180_000 + 8_000) +
        (4_000 + 2_000 + 192_000 + 2_000) +
        (6_000 + 2_500 + 200_000 + 1_000);
      assert.equal(preSessionWatermark[0]?.totalTokens, expectedPreTokens);

      const postCompactBatchA = [
        {
          type: "CHECKPOINT",
          step_index: 263,
          created_at: "2026-12-20T10:12:00Z",
          summary: "Compacted conversation context",
        },
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 264,
          created_at: "2026-12-20T10:12:15Z",
          request_id: "req-post-264-r1",
          input_tokens: 3_000,
          output_tokens: 400,
          cache_read_tokens: 15_000,
          cache_write_tokens: 500,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 265,
          created_at: "2026-12-20T10:13:00Z",
          request_id: "req-post-265-r1",
          input_tokens: 1_500,
          output_tokens: 300,
          cache_read_tokens: 18_000,
          cache_write_tokens: 0,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 267,
          created_at: "2026-12-20T10:14:00Z",
          request_id: "req-post-267",
          input_tokens: 2_000,
          output_tokens: 600,
          cache_read_tokens: 20_000,
          cache_write_tokens: 0,
        },
      ];
      fs.appendFileSync(
        transcriptPath,
        `${postCompactBatchA.map((r) => JSON.stringify(r)).join("\n")}\n`,
        "utf8",
      );

      await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        emitWeeklyBucket: true,
        nowMs: Date.parse("2026-12-20T10:14:15Z"),
      });

      const postCompactBatchB = [
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 265,
          created_at: "2026-12-20T10:13:00Z",
          request_id: "req-post-265-r1",
          input_tokens: 1_500,
          output_tokens: 750,
          cache_read_tokens: 18_000,
          cache_write_tokens: 0,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 264,
          created_at: "2026-12-20T10:16:00Z",
          request_id: "req-post-264-r2",
          input_tokens: 2_200,
          output_tokens: 500,
          cache_read_tokens: 14_000,
          cache_write_tokens: 300,
        },
      ];
      fs.appendFileSync(
        transcriptPath,
        `${postCompactBatchB.map((r) => JSON.stringify(r)).join("\n")}\n`,
        "utf8",
      );

      await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        emitWeeklyBucket: true,
        nowMs: Date.parse("2026-12-20T10:16:30Z"),
      });

      const postPending = incDb.dequeuePendingOutboundEvents({
        accountBlindId: ctx.memberBlindId,
        nowMs: Date.parse("2026-12-20T10:17:00Z"),
      });
      for (const q of postPending) {
        assert.equal(preByEventId.has(q.eventId), false);
      }
      assert.equal(postPending.length, 8);

      const expected264BaseId = await computeIdempotentEventId(ctx.devKey, sessionId, 264);
      const expected264R1Id = await computeIdempotentEventId(ctx.devKey, `${sessionId}#r1`, 264);
      const expected264R1WeeklyId = await computeIdempotentEventId(
        ctx.devKey,
        `${sessionId}#r1#bucket:3p-weekly`,
        264,
      );
      const expected264R2Id = await computeIdempotentEventId(ctx.devKey, `${sessionId}#r2`, 264);
      const expected265R1Id = await computeIdempotentEventId(ctx.devKey, `${sessionId}#r1`, 265);
      assert.ok(preByEventId.has(expected264BaseId));
      const pendingById = new Map(postPending.map((q) => [q.eventId, q.event]));
      assert.equal(pendingById.get(expected264R1Id)?.totalTokens, 18_900);
      assert.equal(pendingById.get(expected264R1WeeklyId)?.totalTokens, 18_900);
      assert.equal(pendingById.get(expected264R2Id)?.totalTokens, 17_000);
      assert.equal(pendingById.get(expected265R1Id)?.totalTokens, 1_500 + 750 + 18_000);

      const postSessionWatermark = incDb.queryAccountSessionTokenTotals(ctx.memberBlindId);
      const expectedTotalTokens = expectedPreTokens + 18_900 + 20_250 + 22_600 + 17_000;
      assert.equal(postSessionWatermark[0]?.totalTokens, expectedTotalTokens);

      await scanTranscriptIncremental({
        stateDb: coldDb,
        transcriptPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        emitWeeklyBucket: true,
        nowMs: Date.parse("2026-12-20T10:16:30Z"),
      });

      assert.deepEqual(
        incDb.queryLocalTotalSummary(ctx.memberBlindId),
        coldDb.queryLocalTotalSummary(ctx.memberBlindId),
      );
      assert.equal(incDb.queryLocalTotalSummary(ctx.memberBlindId).stepsCount, 7);

      const incCp = incDb.db
        .prepare("SELECT step_digests_json, step_repeat_counts_json, rewind_barrier_epoch, last_step_index FROM scanner_checkpoints")
        .get() as Record<string, unknown>;
      const coldCp = coldDb.db
        .prepare("SELECT step_digests_json, step_repeat_counts_json, rewind_barrier_epoch, last_step_index FROM scanner_checkpoints")
        .get() as Record<string, unknown>;
      assert.deepEqual(JSON.parse(String(incCp.step_digests_json)), JSON.parse(String(coldCp.step_digests_json)));
      assert.deepEqual(JSON.parse(String(incCp.step_repeat_counts_json)), JSON.parse(String(coldCp.step_repeat_counts_json)));
      assert.equal(incCp.rewind_barrier_epoch, coldCp.rewind_barrier_epoch);
      assert.equal(incCp.last_step_index, coldCp.last_step_index);
      assert.deepEqual(incDb.queryStepFingerprintOwners(), coldDb.queryStepFingerprintOwners());
    } finally {
      incDb.close();
      coldDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("2. Fix A-1 & A-2: handles legacy v0.8.7 upgrade (same-hour rewind & cross-hour amendment), advancing/missing timestamps, and Tier-B sqliteCal dropout without double-billing", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-a1-a2-"));
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "state"));
    const coldNoTsDb = new LocalStateDatabase(path.join(tmpDir, "cold-nots"));
    const incNoTsDb = new LocalStateDatabase(path.join(tmpDir, "inc-nots"));
    try {
      const timelineStart = Date.parse("2026-12-20T00:00:00Z");
      stateDb.recordAccountTimelineTransition(ctx.memberBlindId, timelineStart);
      coldNoTsDb.recordAccountTimelineTransition(ctx.memberBlindId, timelineStart);
      incNoTsDb.recordAccountTimelineTransition(ctx.memberBlindId, timelineStart);

      // (a) Legacy v0.8.7 checkpoint upgrade: cross-hour streaming amendment (10:59:58 -> 11:00:02)
      //     AND same-hour rewind (10:02 -> 10:35 with LARGER tokens!)
      const legacyPath = path.join(tmpDir, "brain", "55555555-6666-4777-8888-999999999999", "transcript.jsonl");
      fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
      fs.writeFileSync(
        legacyPath,
        [
          {
            type: "PLANNER_RESPONSE",
            status: "DONE",
            step_index: 4,
            model: "claude-sonnet-4-6",
            created_at: "2026-12-20T10:02:00Z",
            input_tokens: 5_000,
            output_tokens: 200,
            cache_read_tokens: 1_000,
            cache_write_tokens: 0,
          },
          {
            type: "PLANNER_RESPONSE",
            status: "DONE",
            step_index: 5,
            model: "claude-sonnet-4-6",
            created_at: "2026-12-20T10:59:58Z",
            input_tokens: 10_000,
            output_tokens: 200,
            cache_read_tokens: 5_000,
            cache_write_tokens: 0,
          },
        ]
          .map((r) => JSON.stringify(r))
          .join("\n") + "\n",
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath: legacyPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      // Strip v0.8.8 fields to simulate a real v0.8.7 checkpoint before upgrade
      const cpRow = stateDb.db
        .prepare("SELECT path_hash, step_digests_json FROM scanner_checkpoints")
        .get() as { path_hash: string; step_digests_json: string };
      const legacyDigests = JSON.parse(cpRow.step_digests_json) as Record<
        string,
        Record<string, unknown>
      >;
      for (const d of Object.values(legacyDigests)) {
        delete d.createdAtMs;
        delete d.hasExplicitTimestamp;
        delete d.requestId;
        delete d.checkpointEpoch;
      }
      const origStep5EventId = String(legacyDigests["5"]!.eventId);
      const origStep4EventId = String(legacyDigests["4"]!.eventId);
      stateDb.db
        .prepare(
          "UPDATE scanner_checkpoints SET step_digests_json = ?, last_step_index = NULL, rewind_barrier_epoch = 0 WHERE path_hash = ?",
        )
        .run(JSON.stringify(legacyDigests), cpRow.path_hash);

      // Cross-hour streaming amendment on tip step 5 (10:59:58 -> 11:00:02) -> MUST amend "5" in place (NO double-bill)!
      fs.appendFileSync(
        legacyPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 5,
          model: "claude-sonnet-4-6",
          created_at: "2026-12-20T11:00:02Z",
          input_tokens: 10_000,
          output_tokens: 500,
          cache_read_tokens: 5_000,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath: legacyPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      let legacyAfter = JSON.parse(
        (
          stateDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints WHERE path_hash = ?")
            .get(cpRow.path_hash) as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.equal(Object.keys(legacyAfter).length, 2, "Cross-hour tip amendment on legacy checkpoint must NOT fork #r1");
      assert.equal(legacyAfter["5"]?.eventId, origStep5EventId);
      assert.equal(legacyAfter["5"]?.outTokens, 500);

      // Post-upgrade advancing timestamp (+2s) on tip step 5 -> STILL amends "5" in place!
      fs.appendFileSync(
        legacyPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 5,
          model: "claude-sonnet-4-6",
          created_at: "2026-12-20T11:00:04Z",
          input_tokens: 10_000,
          output_tokens: 700,
          cache_read_tokens: 5_000,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath: legacyPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      legacyAfter = JSON.parse(
        (
          stateDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints WHERE path_hash = ?")
            .get(cpRow.path_hash) as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.equal(Object.keys(legacyAfter).length, 2, "+2s tip streaming amendment must NOT fork #r1");
      assert.equal(legacyAfter["5"]?.outTokens, 700);

      // Same-hour rewind on legacy step 4 (10:02 -> 10:35, with LARGER tokens!) -> MUST allocate "4#r1" (NO under-bill)!
      fs.appendFileSync(
        legacyPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 4,
          model: "claude-sonnet-4-6",
          created_at: "2026-12-20T10:35:00Z",
          input_tokens: 8_000,
          output_tokens: 600,
          cache_read_tokens: 2_000,
          cache_write_tokens: 100,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath: legacyPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      legacyAfter = JSON.parse(
        (
          stateDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints WHERE path_hash = ?")
            .get(cpRow.path_hash) as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.equal(legacyAfter["4"]?.eventId, origStep4EventId);
      assert.equal(legacyAfter["4"]?.outTokens, 200, "Pre-rewind step 4 must stay untouched");
      assert.ok(legacyAfter["4#r1"], "Same-hour legacy rewind must allocate 4#r1 instead of swallowing");
      assert.equal(legacyAfter["4#r1"]?.outTokens, 600);

      // (b) Missing `created_at` (`mtimeMs` fallback): incremental vs cold 100% parity
      const noTsPath = path.join(tmpDir, "brain", "77777777-8888-4999-8aaa-bbbbbbbbbbbb", "transcript.jsonl");
      fs.mkdirSync(path.dirname(noTsPath), { recursive: true });
      const t1 = Date.parse("2026-12-20T12:00:00Z");
      const t2 = Date.parse("2026-12-20T12:00:05Z");
      const t3 = Date.parse("2026-12-20T12:01:00Z");
      fs.writeFileSync(
        noTsPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "claude-sonnet-4-6",
          input_tokens: 4_000,
          output_tokens: 150,
          cache_read_tokens: 0,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      fs.utimesSync(noTsPath, new Date(t1), new Date(t1));
      await scanTranscriptIncremental({
        stateDb: incNoTsDb,
        transcriptPath: noTsPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t1,
      });

      // Tip streaming amendment without `created_at` at a newer mtime -> MUST merge into "1", NOT fork "1#r1"!
      fs.appendFileSync(
        noTsPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "claude-sonnet-4-6",
          input_tokens: 4_000,
          output_tokens: 450,
          cache_read_tokens: 0,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      fs.utimesSync(noTsPath, new Date(t2), new Date(t2));
      await scanTranscriptIncremental({
        stateDb: incNoTsDb,
        transcriptPath: noTsPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t2,
      });

      // Intervening step 2 then rewind back to step 1 without `created_at` -> MUST allocate "1#r1"!
      fs.appendFileSync(
        noTsPath,
        [
          {
            type: "PLANNER_RESPONSE",
            status: "DONE",
            step_index: 2,
            model: "claude-sonnet-4-6",
            input_tokens: 5_000,
            output_tokens: 300,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
          },
          {
            type: "PLANNER_RESPONSE",
            status: "DONE",
            step_index: 1,
            model: "claude-sonnet-4-6",
            input_tokens: 4_200,
            output_tokens: 500,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
          },
        ]
          .map((r) => JSON.stringify(r))
          .join("\n") + "\n",
        "utf8",
      );
      fs.utimesSync(noTsPath, new Date(t3), new Date(t3));
      await scanTranscriptIncremental({
        stateDb: incNoTsDb,
        transcriptPath: noTsPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t3,
      });

      await scanTranscriptIncremental({
        stateDb: coldNoTsDb,
        transcriptPath: noTsPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t3,
      });

      const incNoTsTotals = incNoTsDb.queryLocalTotalSummary(ctx.memberBlindId);
      const coldNoTsTotals = coldNoTsDb.queryLocalTotalSummary(ctx.memberBlindId);
      assert.deepEqual(incNoTsTotals, coldNoTsTotals);
      assert.equal(incNoTsTotals.stepsCount, 3, "Expected slots 1, 2, and 1#r1 (no double-bill on streaming amendment)");
      assert.equal(incNoTsTotals.outputTokens, 450 + 300 + 500);

      // (c) Tier-B sqliteCal dropout during streaming amendment must NOT cause false #r1 fork!
      const dropSessionId = "88888888-9999-4aaa-8bbb-cccccccccccc";
      const dropTranscript = path.join(tmpDir, "brain", dropSessionId, "transcript.jsonl");
      const dropConvDb = path.join(tmpDir, "conversations", `${dropSessionId}.db`);
      fs.mkdirSync(path.dirname(dropTranscript), { recursive: true });
      const tDrop = Date.parse("2026-12-20T13:00:00Z");
      const genThink = encodeGenMetadataBlob({
        baseModel: "claude-opus-4-6",
        tieredModel: "claude-opus-4-6-thinking",
        inputTokens: 10_000,
        outputTokens: 500,
        thinkingTokens: 400,
      });
      writeConversationDbWithGen(dropConvDb, [
        { stepIdx: 10, genIdx: 1, createdAtMs: tDrop, genBlob: genThink },
      ]);
      fs.writeFileSync(
        dropTranscript,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 10,
          model: "claude-opus-4-6",
          created_at: new Date(tDrop).toISOString(),
          input_tokens: 10_000,
          output_tokens: 500,
          cache_read_tokens: 0,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath: dropTranscript,
        sessionSqliteDbPath: dropConvDb,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      // Batch 2: streaming amendment (out 500 -> 700, total JSONL 10_700 < prior total 10_900 with thinking!)
      // while sqliteCal is unavailable (`sessionSqliteDbPath: null`) -> MUST still amend slot "10" in place!
      fs.appendFileSync(
        dropTranscript,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 10,
          model: "claude-opus-4-6",
          created_at: new Date(tDrop).toISOString(),
          input_tokens: 10_000,
          output_tokens: 700,
          cache_read_tokens: 0,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath: dropTranscript,
        sessionSqliteDbPath: null,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      const dropCp = stateDb.db
        .prepare("SELECT step_digests_json FROM scanner_checkpoints WHERE session_id = ?")
        .get(dropSessionId) as { step_digests_json: string };
      const dropDigs = JSON.parse(dropCp.step_digests_json) as Record<string, StepDigestSnapshot>;
      assert.deepEqual(Object.keys(dropDigs), ["10"], "Tier-B sqliteCal dropout must NEVER spuriously fork 10#r1");
      assert.equal(dropDigs["10"]?.outTokens, 700);
    } finally {
      stateDb.close();
      coldNoTsDb.close();
      incNoTsDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("3. Fix A-3 & A-4: prevents duplicate-blob ordinal collision on earlier-step amendment, rejects stale .db even when rev 0 was strong, and preserves superseded thinking on fullRescan", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-sqlite-rewind-"));
    const sessionId = "66666666-7777-4888-8999-aaaaaaaaaaaa";
    const transcriptPath = path.join(tmpDir, "brain", sessionId, "transcript.jsonl");
    const convDbPath = path.join(tmpDir, "conversations", `${sessionId}.db`);
    fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });

    const incDb = new LocalStateDatabase(path.join(tmpDir, "inc"));
    const coldDb = new LocalStateDatabase(path.join(tmpDir, "cold"));
    const staleBlobDb = new LocalStateDatabase(path.join(tmpDir, "stale-blob"));
    const staleStrongDb = new LocalStateDatabase(path.join(tmpDir, "stale-strong"));
    const dupBlobDb = new LocalStateDatabase(path.join(tmpDir, "dup-blob"));
    try {
      const t0 = Date.parse("2026-12-20T12:00:00Z");
      for (const db of [incDb, coldDb, staleBlobDb, staleStrongDb, dupBlobDb]) {
        db.recordAccountTimelineTransition(ctx.memberBlindId, t0 - 60_000);
      }

      const genPre = encodeGenMetadataBlob({
        baseModel: "claude-opus-4-6",
        tieredModel: "claude-opus-4-6-thinking",
        inputTokens: 20_000,
        outputTokens: 1_000,
        thinkingTokens: 400,
      });
      const genPost = encodeGenMetadataBlob({
        baseModel: "claude-sonnet-4-6",
        tieredModel: "claude-sonnet-4-6-thinking",
        inputTokens: 5_000,
        outputTokens: 600,
        thinkingTokens: 250,
      });

      const linePre = JSON.stringify({
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 10,
        model: "claude-opus-4-6",
        created_at: new Date(t0 + 1_000).toISOString(),
        request_id: "jsonl-pre-10",
        input_tokens: 20_000,
        output_tokens: 1_000,
        cache_read_tokens: 0,
        cache_write_tokens: 0,
      });
      const linePost = JSON.stringify({
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 10,
        model: "claude-sonnet-4-6",
        created_at: new Date(t0 + 30_000).toISOString(),
        request_id: "jsonl-post-10",
        input_tokens: 5_000,
        output_tokens: 600,
        cache_read_tokens: 0,
        cache_write_tokens: 0,
      });

      // (a) Stale `.db` guard when rev 0 was calibrated (`"blob"`)
      fs.writeFileSync(transcriptPath, `${linePre}\n`, "utf8");
      writeConversationDbWithGen(convDbPath, [
        { stepIdx: 10, genIdx: 1, createdAtMs: t0 + 1_000, genBlob: genPre },
      ]);
      await scanTranscriptIncremental({
        stateDb: staleBlobDb,
        transcriptPath,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      fs.appendFileSync(transcriptPath, `${linePost}\n`, "utf8");
      await scanTranscriptIncremental({
        stateDb: staleBlobDb,
        transcriptPath,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      const staleBlobDigests = JSON.parse(
        (staleBlobDb.db.prepare("SELECT step_digests_json FROM scanner_checkpoints").get() as { step_digests_json: string }).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.notEqual(staleBlobDigests["10"]?.stepFingerprintStorageKey, staleBlobDigests["10#r1"]?.stepFingerprintStorageKey);
      assert.equal(staleBlobDigests["10"]?.thinkingTokens, 400);
      assert.equal(staleBlobDigests["10#r1"]?.thinkingTokens, 0);
      assert.equal(staleBlobDb.countStepFingerprintOwners(), 2);

      // Trigger fullRescan (rewrite with extra USER_INPUT at head) after `.db` switches to `genPost`
      // -> superseded rev 0 slot "10" MUST preserve its already-captured `thinkingTokens: 400`!
      const activeDbPath = path.join(tmpDir, "conversations", `${sessionId}-active.db`);
      writeConversationDbWithGen(activeDbPath, [
        { stepIdx: 10, genIdx: 2, createdAtMs: t0 + 30_000, genBlob: genPost },
      ]);
      fs.writeFileSync(
        transcriptPath,
        `${JSON.stringify({ type: "USER_INPUT", step_index: 0, created_at: new Date(t0).toISOString(), content: "hi" })}\n${linePre}\n${linePost}\n`,
        "utf8",
      );
      const rescanSummary = await scanTranscriptIncremental({
        stateDb: staleBlobDb,
        transcriptPath,
        sessionSqliteDbPath: activeDbPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(rescanSummary.fullRescanned, true);
      const afterFullRescan = JSON.parse(
        (staleBlobDb.db.prepare("SELECT step_digests_json FROM scanner_checkpoints").get() as { step_digests_json: string }).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.equal(afterFullRescan["10"]?.thinkingTokens, 400, "fullRescan must preserve superseded rev 0 thinkingTokens");
      assert.equal(afterFullRescan["10#r1"]?.thinkingTokens, 250);

      // (b) Fix A-4: Stale `.db` guard EVEN WHEN rev 0 was `"strong"` (Batch 1 had no `.db`, Batch 2 sees stale `genPre`!)
      fs.writeFileSync(transcriptPath, `${linePre}\n`, "utf8");
      await scanTranscriptIncremental({
        stateDb: staleStrongDb,
        transcriptPath,
        sessionSqliteDbPath: null,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      fs.appendFileSync(transcriptPath, `${linePost}\n`, "utf8");
      await scanTranscriptIncremental({
        stateDb: staleStrongDb,
        transcriptPath,
        sessionSqliteDbPath: convDbPath, // STILL holds stale `genPre` (input=20_000, ts=t0+1_000)!
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      const staleStrongDigests = JSON.parse(
        (staleStrongDb.db.prepare("SELECT step_digests_json FROM scanner_checkpoints").get() as { step_digests_json: string }).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.equal(staleStrongDigests["10"]?.stepFingerprintKind, "strong");
      assert.equal(staleStrongDigests["10#r1"]?.stepFingerprintKind, "strong", "Stale genPre must be rejected on 10#r1 even when rev 0 was strong");
      assert.equal(staleStrongDigests["10#r1"]?.thinkingTokens, 0);

      // (c) Active-branch `.db` (`genPost`): cold vs incremental parity
      const expectedPostCal = calibrateSessionFromSqlite(activeDbPath);
      fs.writeFileSync(transcriptPath, `${linePre}\n`, "utf8");
      await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      fs.appendFileSync(transcriptPath, `${linePost}\n`, "utf8");
      await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath,
        sessionSqliteDbPath: activeDbPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      await scanTranscriptIncremental({
        stateDb: coldDb,
        transcriptPath,
        sessionSqliteDbPath: activeDbPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      const incDigests = JSON.parse(
        (incDb.db.prepare("SELECT step_digests_json FROM scanner_checkpoints").get() as { step_digests_json: string }).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      const coldDigests = JSON.parse(
        (coldDb.db.prepare("SELECT step_digests_json FROM scanner_checkpoints").get() as { step_digests_json: string }).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.deepEqual(incDigests, coldDigests);
      assert.equal(coldDigests["10#r1"]?.stepBlobDigest, expectedPostCal.stepBlobDigests?.get(10));
      assert.deepEqual(incDb.queryStepFingerprintOwners(), coldDb.queryStepFingerprintOwners());

      // (d) Fix A-3: Two steps (10 and 11) share an identical SQLite blob digest (`D:0` and `D:1`);
      //     amending ONLY step 10 must keep `10 -> D:0` and `11 -> D:1` with ZERO owner collision!
      const dupSid = "99999999-aaaa-4bbb-8ccc-dddddddddddd";
      const dupTranscript = path.join(tmpDir, "brain", dupSid, ".system_generated", "logs", "transcript.jsonl");
      const dupConvPath = path.join(tmpDir, "conversations", `${dupSid}.db`);
      fs.mkdirSync(path.dirname(dupTranscript), { recursive: true });
      const sharedGenBlob = encodeGenMetadataBlob({
        baseModel: "claude-sonnet-4-6",
        tieredModel: "claude-sonnet-4-6",
        inputTokens: 4_000,
        outputTokens: 300,
        thinkingTokens: 0,
      });
      // Both step 10 and step 11 point to the exact same genIdx=1 blob -> identical blob digest `D` (`D:0` & `D:1`)!
      writeConversationDbWithGen(dupConvPath, [
        { stepIdx: 10, genIdx: 1, createdAtMs: t0 + 1_000, genBlob: sharedGenBlob },
        { stepIdx: 11, genIdx: 1, createdAtMs: t0 + 2_000, genBlob: sharedGenBlob },
      ]);
      fs.writeFileSync(
        dupTranscript,
        [
          {
            type: "PLANNER_RESPONSE",
            status: "DONE",
            step_index: 10,
            model: "claude-sonnet-4-6",
            created_at: new Date(t0 + 1_000).toISOString(),
            request_id: "dup-10",
            input_tokens: 4_000,
            output_tokens: 200,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
          },
          {
            type: "PLANNER_RESPONSE",
            status: "DONE",
            step_index: 11,
            model: "claude-sonnet-4-6",
            created_at: new Date(t0 + 2_000).toISOString(),
            request_id: "dup-11",
            input_tokens: 4_000,
            output_tokens: 300,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
          },
        ]
          .map((r) => JSON.stringify(r))
          .join("\n") + "\n",
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb: dupBlobDb,
        transcriptPath: dupTranscript,
        sessionSqliteDbPath: dupConvPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      const beforeDup = JSON.parse(
        (dupBlobDb.db.prepare("SELECT step_digests_json FROM scanner_checkpoints").get() as { step_digests_json: string }).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.ok(beforeDup["10"]?.stepFingerprint?.endsWith(":0"));
      assert.ok(beforeDup["11"]?.stepFingerprint?.endsWith(":1"));
      assert.equal(beforeDup["10"]?.stepBlobDigest, beforeDup["11"]?.stepBlobDigest);

      // Amend ONLY step 10 (out 200 -> 300, same request_id + created_at)
      fs.appendFileSync(
        dupTranscript,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 10,
          model: "claude-sonnet-4-6",
          created_at: new Date(t0 + 1_000).toISOString(),
          request_id: "dup-10",
          input_tokens: 4_000,
          output_tokens: 300,
          cache_read_tokens: 0,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb: dupBlobDb,
        transcriptPath: dupTranscript,
        sessionSqliteDbPath: dupConvPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      const afterDup = JSON.parse(
        (dupBlobDb.db.prepare("SELECT step_digests_json FROM scanner_checkpoints").get() as { step_digests_json: string }).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.equal(afterDup["10"]?.stepFingerprint, beforeDup["10"]?.stepFingerprint, "Amending step 10 must keep :0 ordinal");
      assert.equal(afterDup["11"]?.stepFingerprint, beforeDup["11"]?.stepFingerprint, "Step 11 must keep :1 ordinal");
      assert.equal(dupBlobDb.countStepFingerprintOwners(), 2, "Both D:0 and D:1 owners must remain intact");

      // Phase 2 directory scan alignment check (multiple dirty sessions with rewinds)
      const dirSummary = await scanBrainDirectoryIncremental({
        stateDb: dupBlobDb,
        brainRootDirs: [path.join(tmpDir, "brain")],
        conversationsDbDir: path.join(tmpDir, "conversations"),
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(dirSummary.scanCompleted, true);
    } finally {
      incDb.close();
      coldDb.close();
      staleBlobDb.close();
      staleStrongDb.close();
      dupBlobDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });
});
