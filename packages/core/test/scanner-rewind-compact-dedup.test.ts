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
  it("preserves pre-compact & post-compact steps across /compact CHECKPOINT + multi-rewind (#r1, #r2) with 100% cold-vs-incremental parity", async () => {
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

      // Phase 1: Pre-compact heavy turns (264, 265, 269)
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
      // 3 steps * 2 buckets (5h + weekly) = 6 outbound events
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

      // Phase 2: Antigravity runs `/compact` (`CHECKPOINT`) and appends smaller turns reusing 264 -> 265 -> 267,
      // plus an in-place streaming amendment on `265` (#r1) (`output_tokens`: 300 -> 750),
      // followed by a second user rewind on `264` (#r2)!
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

      // Phase 3: Streaming amendment on `265#r1` (same `created_at`, growing `output_tokens: 300 -> 750`)
      // + second rewind on `264` (`264#r2`)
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

      // 1) Verify NONE of the already-synced pre-compact eventIds were re-queued or shrunk!
      const postPending = incDb.dequeuePendingOutboundEvents({
        accountBlindId: ctx.memberBlindId,
        nowMs: Date.parse("2026-12-20T10:17:00Z"),
      });
      for (const q of postPending) {
        assert.equal(
          preByEventId.has(q.eventId),
          false,
          `Pre-compact eventId ${q.eventId} must NEVER be mutated downward after /compact`,
        );
      }
      // 4 new slots (`264#r1`, `265#r1`, `267`, `264#r2`) * 2 buckets = 8 pending events
      assert.equal(postPending.length, 8);

      // 2) Verify exact deterministic `#r1` and `#r2` eventId & weeklyEventId derivation
      const expected264BaseId = await computeIdempotentEventId(
        ctx.devKey,
        sessionId,
        264,
      );
      const expected264R1Id = await computeIdempotentEventId(
        ctx.devKey,
        `${sessionId}#r1`,
        264,
      );
      const expected264R1WeeklyId = await computeIdempotentEventId(
        ctx.devKey,
        `${sessionId}#r1#bucket:3p-weekly`,
        264,
      );
      const expected264R2Id = await computeIdempotentEventId(
        ctx.devKey,
        `${sessionId}#r2`,
        264,
      );
      const expected265R1Id = await computeIdempotentEventId(
        ctx.devKey,
        `${sessionId}#r1`,
        265,
      );
      assert.ok(preByEventId.has(expected264BaseId));
      const pendingById = new Map(postPending.map((q) => [q.eventId, q.event]));
      assert.equal(pendingById.get(expected264R1Id)?.totalTokens, 18_900);
      assert.equal(pendingById.get(expected264R1WeeklyId)?.totalTokens, 18_900);
      assert.equal(pendingById.get(expected264R2Id)?.totalTokens, 17_000);
      assert.equal(
        pendingById.get(expected265R1Id)?.totalTokens,
        1_500 + 750 + 18_000,
        "Streaming amendment on 265#r1 must update 265#r1 in place to output=750",
      );

      // 3) Session watermark total tokens must grow monotonically (zero false `session.wipe`)
      const postSessionWatermark = incDb.queryAccountSessionTokenTotals(
        ctx.memberBlindId,
      );
      const expectedTotalTokens =
        expectedPreTokens + 18_900 + 20_250 + 22_600 + 17_000;
      assert.equal(postSessionWatermark[0]?.totalTokens, expectedTotalTokens);
      assert.ok(postSessionWatermark[0]!.totalTokens > expectedPreTokens);

      // 4) Cold full scan from byte 0 on the final multi-rewind transcript MUST match 100%!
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

      const incTotals = incDb.queryLocalTotalSummary(ctx.memberBlindId);
      const coldTotals = coldDb.queryLocalTotalSummary(ctx.memberBlindId);
      assert.deepEqual(incTotals, coldTotals);
      assert.equal(incTotals.stepsCount, 7);
      assert.equal(incTotals.totalTokens, expectedTotalTokens);

      const incCp = incDb.db
        .prepare(
          "SELECT step_digests_json, step_repeat_counts_json FROM scanner_checkpoints",
        )
        .get() as { step_digests_json: string; step_repeat_counts_json: string };
      const coldCp = coldDb.db
        .prepare(
          "SELECT step_digests_json, step_repeat_counts_json FROM scanner_checkpoints",
        )
        .get() as { step_digests_json: string; step_repeat_counts_json: string };
      assert.deepEqual(
        JSON.parse(incCp.step_digests_json),
        JSON.parse(coldCp.step_digests_json),
      );
      assert.deepEqual(
        JSON.parse(incCp.step_repeat_counts_json),
        JSON.parse(coldCp.step_repeat_counts_json),
      );
      assert.deepEqual(
        incDb.queryStepFingerprintOwners(),
        coldDb.queryStepFingerprintOwners(),
      );

      const allIncEvents = new Map<string, { totalTokens: number; costMicroUsd: number }>();
      for (const [id, ev] of preByEventId.entries()) {
        allIncEvents.set(id, { totalTokens: ev.totalTokens, costMicroUsd: ev.costMicroUsd });
      }
      for (const [id, ev] of pendingById.entries()) {
        allIncEvents.set(id, { totalTokens: ev.totalTokens, costMicroUsd: ev.costMicroUsd });
      }
      const allColdQueue = coldDb.dequeuePendingOutboundEvents({
        accountBlindId: ctx.memberBlindId,
        nowMs: Date.parse("2026-12-20T10:17:00Z"),
      });
      assert.equal(allColdQueue.length, 14);
      const allColdEvents = new Map(
        allColdQueue.map((q) => [
          q.eventId,
          { totalTokens: q.event.totalTokens, costMicroUsd: q.event.costMicroUsd },
        ]),
      );
      assert.deepEqual(allIncEvents, allColdEvents);
    } finally {
      incDb.close();
      coldDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("handles legacy checkpoints without createdAtMs and allocates #r1 on same-timestamp non-monotonic retries", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-legacy-dig-"));
    const sessionId = "55555555-6666-4777-8888-999999999999";
    const transcriptPath = path.join(tmpDir, "brain", sessionId, "transcript.jsonl");
    fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "state"));
    try {
      stateDb.recordAccountTimelineTransition(
        ctx.memberBlindId,
        Date.parse("2026-12-20T00:00:00Z"),
      );

      fs.writeFileSync(
        transcriptPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 5,
          model: "claude-sonnet-4-6",
          created_at: "2026-12-20T11:05:00Z",
          input_tokens: 10_000,
          output_tokens: 200,
          cache_read_tokens: 5_000,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      // Simulate a pre-upgrade checkpoint by stripping `createdAtMs` from `step_digests_json`
      const cpRow = stateDb.db
        .prepare("SELECT path_hash, step_digests_json FROM scanner_checkpoints")
        .get() as { path_hash: string; step_digests_json: string };
      const legacyDigests = JSON.parse(cpRow.step_digests_json) as Record<
        string,
        Record<string, unknown>
      >;
      delete legacyDigests["5"]!.createdAtMs;
      const originalEventId = String(legacyDigests["5"]!.eventId);
      stateDb.db
        .prepare("UPDATE scanner_checkpoints SET step_digests_json = ? WHERE path_hash = ?")
        .run(JSON.stringify(legacyDigests), cpRow.path_hash);

      // 1) Monotonic growth within same hour on legacy checkpoint -> amends slot "5" in place!
      fs.appendFileSync(
        transcriptPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 5,
          model: "claude-sonnet-4-6",
          created_at: "2026-12-20T11:05:02Z",
          input_tokens: 10_000,
          output_tokens: 500,
          cache_read_tokens: 5_000,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      let summary = stateDb.queryLocalTotalSummary(ctx.memberBlindId);
      assert.equal(summary.stepsCount, 1);
      assert.equal(summary.outputTokens, 500);

      // 2) Same-millisecond retry where `output_tokens` shrank (500 -> 300) even though `input_tokens` grew -> MUST allocate "5#r1"!
      fs.appendFileSync(
        transcriptPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 5,
          model: "claude-sonnet-4-6",
          created_at: "2026-12-20T11:05:02Z",
          input_tokens: 11_000,
          output_tokens: 300,
          cache_read_tokens: 5_000,
          cache_write_tokens: 0,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      summary = stateDb.queryLocalTotalSummary(ctx.memberBlindId);
      assert.equal(summary.stepsCount, 2);
      assert.equal(summary.outputTokens, 800);
      const afterCp = JSON.parse(
        (
          stateDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints")
            .get() as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.equal(afterCp["5"]?.eventId, originalEventId);
      assert.ok(afterCp["5#r1"]?.eventId && afterCp["5#r1"].eventId !== originalEventId);
    } finally {
      stateDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("prevents Tier-B sqliteCal blob fingerprint collisions across pre-rewind and active #r1 slots (including stale .db)", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-sqlite-rewind-"));
    const sessionId = "66666666-7777-4888-8999-aaaaaaaaaaaa";
    const transcriptPath = path.join(tmpDir, "brain", sessionId, "transcript.jsonl");
    const convDbPath = path.join(tmpDir, "conversations", `${sessionId}.db`);
    fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });

    const incDb = new LocalStateDatabase(path.join(tmpDir, "inc"));
    const coldDb = new LocalStateDatabase(path.join(tmpDir, "cold"));
    const staleDb = new LocalStateDatabase(path.join(tmpDir, "stale"));
    try {
      const t0 = Date.parse("2026-12-20T12:00:00Z");
      incDb.recordAccountTimelineTransition(ctx.memberBlindId, t0 - 60_000);
      coldDb.recordAccountTimelineTransition(ctx.memberBlindId, t0 - 60_000);
      staleDb.recordAccountTimelineTransition(ctx.memberBlindId, t0 - 60_000);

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

      // 1) Stale `.db` guard: Batch 1 scans `linePre` with `genPre` in `.db`; Batch 2 appends `linePost` BEFORE `.db` updates!
      fs.writeFileSync(transcriptPath, `${linePre}\n`, "utf8");
      writeConversationDbWithGen(convDbPath, [
        { stepIdx: 10, genIdx: 1, createdAtMs: t0 + 1_000, genBlob: genPre },
      ]);
      await scanTranscriptIncremental({
        stateDb: staleDb,
        transcriptPath,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      fs.appendFileSync(transcriptPath, `${linePost}\n`, "utf8");
      await scanTranscriptIncremental({
        stateDb: staleDb,
        transcriptPath,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      const staleDigests = JSON.parse(
        (
          staleDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints")
            .get() as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.notEqual(
        staleDigests["10"]?.stepFingerprintStorageKey,
        staleDigests["10#r1"]?.stepFingerprintStorageKey,
        "Rewound #r1 slot must never collide on stale pre-rewind SQLite blob fingerprint",
      );
      assert.equal(staleDigests["10"]?.thinkingTokens, 400);
      assert.equal(staleDigests["10#r1"]?.thinkingTokens, 0);
      assert.equal(staleDb.countStepFingerprintOwners(), 2);

      // 2) Active-branch `.db` (`genPost` at idx=10): cold full scan attaches `genPost` ONLY to active `10#r1`,
      //    keeping superseded `10` on its JSONL fingerprint with zero collision and matching incremental scan!
      const activeDbPath = path.join(tmpDir, "conversations", `${sessionId}-active.db`);
      writeConversationDbWithGen(activeDbPath, [
        { stepIdx: 10, genIdx: 2, createdAtMs: t0 + 30_000, genBlob: genPost },
      ]);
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
        (
          incDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints")
            .get() as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      const coldDigests = JSON.parse(
        (
          coldDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints")
            .get() as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;

      assert.deepEqual(incDigests, coldDigests);
      assert.equal(coldDigests["10"]?.stepFingerprintKind, "strong");
      assert.equal(coldDigests["10"]?.thinkingTokens, 0);
      assert.equal(coldDigests["10#r1"]?.stepFingerprintKind, "blob");
      assert.equal(
        coldDigests["10#r1"]?.stepBlobDigest,
        expectedPostCal.stepBlobDigests?.get(10),
      );
      assert.equal(coldDigests["10#r1"]?.thinkingTokens, 250);
      assert.equal(coldDb.countStepFingerprintOwners(), 2);
      assert.deepEqual(
        incDb.queryStepFingerprintOwners(),
        coldDb.queryStepFingerprintOwners(),
      );
    } finally {
      incDb.close();
      coldDb.close();
      staleDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });
});
