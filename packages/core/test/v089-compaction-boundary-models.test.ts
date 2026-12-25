import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  calibrateSessionFromSqlite,
  classifyModelBucketGroup,
  computeAccountBlindId,
  decodeGenMetadataBlob,
  decodeStepCompletionTimestampMs,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  encodeGenMetadataBlob,
  encodeStepDirectUsageMetadataBlob,
  encodeStepGenIndexMetadataBlob,
  extractStepsFromConversationSqlite,
  generateFamilyPasskey,
  LocalStateDatabase,
  resolveAgyModelEnum,
  resolveCanonicalPricingPattern,
  resolvePriceCatalogEntry,
  resolveStepWindowResetAtMs,
  safeRemoveRecursiveSync,
  scanTranscriptIncremental,
  type StepDigestSnapshot,
} from "../src/index.ts";

function encodeVarint(value: number | bigint): number[] {
  let v = typeof value === "bigint" ? value : BigInt(value);
  const out: number[] = [];
  while (v >= 0x80n) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
  return out;
}

function encodeLenField(tag: number, bytes: Uint8Array): Uint8Array {
  const header = encodeVarint((tag << 3) | 2);
  const len = encodeVarint(bytes.byteLength);
  const out = new Uint8Array(header.length + len.length + bytes.byteLength);
  out.set(header, 0);
  out.set(len, header.length);
  out.set(bytes, header.length + len.length);
  return out;
}

function encodeProtoTimestamp(ms: number): Uint8Array {
  const sec = Math.floor(ms / 1000);
  const nanos = (ms - sec * 1000) * 1_000_000;
  const parts = [
    ...encodeVarint((1 << 3) | 0),
    ...encodeVarint(sec),
    ...encodeVarint((2 << 3) | 0),
    ...encodeVarint(nanos),
  ];
  return new Uint8Array(parts);
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.byteLength, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

async function createCryptoFixture() {
  const familyId = "00000000-0000-4000-8000-000000000909";
  const deviceId = "11111111-2222-4333-8444-555555550909";
  const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 5_000);
  const memberBlindId = await computeAccountBlindId(
    keys.kBlind,
    "compaction.member@example.com",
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

describe("Compaction CHECKPOINT billing, 5h completion window alignment & Helium/model-switch guards", () => {
  it("1. bills JSONL CHECKPOINT (/compact) across model switch, isolates same-index PLANNER_RESPONSE + CHECKPOINT, and keeps SQLite step_type=23 direct usage from stealing next turn gen_metadata", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-compact-"));
    const sessionId = "66666666-7777-4888-8999-000000000001";
    const transcriptPath = path.join(
      tmpDir,
      "brain",
      sessionId,
      ".system_generated",
      "logs",
      "transcript.jsonl",
    );
    const dbPath = path.join(tmpDir, "conversations", `${sessionId}.db`);
    fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    const stateDb = new LocalStateDatabase(path.join(tmpDir, "state"));
    try {
      const t0 = Date.parse("2026-12-25T19:30:00Z");
      stateDb.recordAccountTimelineTransition(ctx.memberBlindId, t0 - 60_000);

      // Build paired SQLite DB where step 153 (step_type=23, Neon XHigh enum 1535) embeds
      // direct usage in tag 9 AND carries tag 20->3 = 30 pointing to step 155's Carbon gen_metadata!
      const step153Direct = encodeStepDirectUsageMetadataBlob({
        modelEnum: 1535, // Gemini 4 Neon (XHigh)
        inputTokens: 457_404,
        outputTokens: 5_798,
        cacheReadTokens: 0,
        thinkingTokens: 127,
        timestampMs: t0 + 20_000,
      });
      const step153Meta = concatBytes(
        step153Direct,
        encodeStepGenIndexMetadataBlob(30),
      );
      const step155Gen = encodeGenMetadataBlob({
        baseModel: "gemini-4-carbon-high",
        inputTokens: 8_523,
        outputTokens: 1_686,
        cacheReadTokens: 24_168,
        thinkingTokens: 500,
        responseTokens: 1_186,
      });
      const step155Meta = encodeStepGenIndexMetadataBlob(30);

      const convDb = new DatabaseSync(dbPath, { open: true });
      convDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER NOT NULL, status INTEGER, created_at_ms INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      convDb.prepare("INSERT INTO gen_metadata (idx, data) VALUES (?, ?)").run(30, step155Gen);
      convDb
        .prepare("INSERT INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (?, ?, ?, ?, ?)")
        .run(153, 23, 3, t0 + 20_000, step153Meta);
      convDb
        .prepare("INSERT INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (?, ?, ?, ?, ?)")
        .run(155, 15, 3, t0 + 40_000, step155Meta);
      convDb.close();

      // Verify SQLite extractor & calibrator DO NOT let step_type=23 steal gen_metadata[30]!
      const cal = calibrateSessionFromSqlite(dbPath);
      assert.equal(cal.stepModels.get(153), "Gemini 4 Neon (XHigh)");
      assert.equal(cal.stepModels.get(155), "gemini-4-carbon-high");
      assert.equal(cal.stepModels.get(30), undefined, "Consumed gen_metadata[30] must not leak onto unrelated stepIdx=30");

      const ext = extractStepsFromConversationSqlite(dbPath);
      assert.equal(ext.ok, true);
      assert.equal(ext.steps.length, 2);
      const ext153 = ext.steps.find((s) => s.stepIndex === 153)!;
      const ext155 = ext.steps.find((s) => s.stepIndex === 155)!;
      assert.equal(ext153.model, "Gemini 4 Neon (XHigh)");
      assert.equal(ext153.inputTokens, 457_404);
      assert.equal(ext153.outputTokens, 5_798);
      assert.equal(ext153.thinkingAlreadyInOutput, true, "direct tag 9 thinking must not double-bill when output >= thinking");
      assert.equal(ext155.model, "gemini-4-carbon-high");
      assert.equal(ext155.inputTokens, 8_523);

      // JSONL transcript with:
      // - step 151: PLANNER_RESPONSE (gemini-4-neon-xhigh)
      // - step 153: PLANNER_RESPONSE (same step_index as following CHECKPOINT to test slot separation!)
      // - step 153: CHECKPOINT (no model field, 457,404 in + 5,798 out)
      // - step 154: USER_INPUT with <USER_SETTINGS_CHANGE> to Gemini Carbon (High) + prose mentioning Model Selection
      // - step 155: PLANNER_RESPONSE (gemini-4-carbon-high)
      const rows = [
        {
          step_index: 151,
          type: "PLANNER_RESPONSE",
          status: "DONE",
          model: "gemini-4-neon-xhigh",
          created_at: new Date(t0).toISOString(),
          input_tokens: 2_000,
          output_tokens: 500,
          cache_read_tokens: 10_000,
        },
        {
          step_index: 153,
          type: "PLANNER_RESPONSE",
          status: "DONE",
          model: "gemini-4-neon-xhigh",
          created_at: new Date(t0 + 10_000).toISOString(),
          input_tokens: 1_000,
          output_tokens: 200,
          cache_read_tokens: 5_000,
        },
        {
          step_index: 153,
          type: "CHECKPOINT",
          source: "SYSTEM",
          status: "DONE",
          created_at: new Date(t0 + 20_000).toISOString(),
          input_tokens: 457_404,
          cache_read_tokens: 0,
          output_tokens: 5_798,
        },
        {
          step_index: 154,
          type: "USER_INPUT",
          source: "USER_EXPLICIT",
          created_at: new Date(t0 + 30_000).toISOString(),
          content:
            "<USER_REQUEST>Question about Model Selection to FakeModel in prose</USER_REQUEST>\n" +
            "<USER_SETTINGS_CHANGE>\nThe user changed setting `Model Selection` from Gemini Neon (XHigh) to Gemini Carbon (High). No need to comment.\n</USER_SETTINGS_CHANGE>",
        },
        {
          step_index: 155,
          type: "PLANNER_RESPONSE",
          status: "DONE",
          model: "gemini-4-carbon-high",
          created_at: new Date(t0 + 40_000).toISOString(),
          input_tokens: 8_523,
          cache_read_tokens: 24_168,
          output_tokens: 1_686,
        },
      ];
      fs.writeFileSync(
        transcriptPath,
        `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`,
        "utf8",
      );

      const scan = await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        sessionSqliteDbPath: dbPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        emitWeeklyBucket: true,
        nowMs: t0 + 60_000,
      });

      assert.equal(scan.newScannedStepsCount, 4, "All 3 PLANNER_RESPONSE + 1 CHECKPOINT billed");
      assert.equal(scan.upsertedQueueEvents, 8, "4 steps x (5h + weekly)");
      assert.equal(scan.inheritedModel, "gemini-4-carbon-high");

      const cpRow = stateDb.db
        .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
        .get() as { step_digests_json: string };
      const digests = JSON.parse(cpRow.step_digests_json) as Record<string, StepDigestSnapshot>;
      assert.equal(Object.keys(digests).length, 4);
      assert.equal(digests["153"]?.model, "gemini-4-neon");
      assert.equal(digests["153"]?.isCompaction, undefined);
      assert.equal(digests["153#r1"]?.model, "gemini-4-neon");
      assert.equal(digests["153#r1"]?.isCompaction, 1);
      assert.equal(digests["153#r1"]?.inTokens, 457_404);
      assert.equal(digests["153#r1"]?.outTokens, 5_798);
      assert.equal(digests["153#r1"]?.costMicroUsd, 1_459_182);
      assert.equal(digests["155"]?.model, "gemini-4-carbon");

      const rollups = stateDb.db
        .prepare("SELECT SUM(compaction_tokens) AS comp, SUM(total_tokens) AS tot FROM local_hourly_rollups")
        .get() as { comp: number; tot: number };
      assert.equal(rollups.comp, 457_404 + 5_798);
      assert.ok(rollups.tot >= rollups.comp);
    } finally {
      ctx.zeroize();
      stateDb.close();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("2. attributes 5h window-boundary first turn via steps.metadata tag 8 completion timestamp without weakening pure resolveStepWindowResetAtMs", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-boundary-"));
    const sessionId = "66666666-7777-4888-8999-000000000002";
    const transcriptPath = path.join(
      tmpDir,
      "brain",
      sessionId,
      ".system_generated",
      "logs",
      "transcript.jsonl",
    );
    const dbPath = path.join(tmpDir, "conversations", `${sessionId}.db`);
    fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    const stateDb = new LocalStateDatabase(path.join(tmpDir, "state"));
    try {
      const fiveHours = 5 * 3_600_000;
      const windowStart = Date.parse("2026-12-25T18:14:55Z");
      const activeReset = windowStart + fiveHours;
      const turnCreatedAt = windowStart - 2_000; // -2s before window start (turn start)
      const turnCompletedAt = windowStart + 927; // +927ms after window start (turn completion)

      // Pure resolveStepWindowResetAtMs stays strictly half-open:
      assert.equal(
        resolveStepWindowResetAtMs(
          Math.floor(turnCreatedAt / 60_000) * 60_000,
          turnCreatedAt,
          activeReset,
          fiveHours,
        ),
        windowStart,
      );
      assert.equal(
        resolveStepWindowResetAtMs(
          Math.floor(turnCreatedAt / 60_000) * 60_000,
          turnCompletedAt,
          activeReset,
          fiveHours,
        ),
        activeReset,
      );

      // Encode steps.metadata with tag 1 (created_at) and tag 8 (completed_at) + tag 20->3 gen_metadata index
      const metaBlob = concatBytes(
        encodeLenField(1, encodeProtoTimestamp(turnCreatedAt)),
        encodeLenField(8, encodeProtoTimestamp(turnCompletedAt)),
        encodeStepGenIndexMetadataBlob(0),
      );
      assert.equal(decodeStepCompletionTimestampMs(metaBlob), turnCompletedAt);

      const convDb = new DatabaseSync(dbPath, { open: true });
      convDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER NOT NULL, status INTEGER, created_at_ms INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      convDb
        .prepare("INSERT INTO gen_metadata (idx, data) VALUES (0, ?)")
        .run(
          encodeGenMetadataBlob({
            baseModel: "claude-sonnet-5-5",
            inputTokens: 10_000,
            outputTokens: 1_000,
          }),
        );
      convDb
        .prepare("INSERT INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (105, 15, 3, ?, ?)")
        .run(turnCreatedAt, metaBlob);
      convDb.close();

      stateDb.recordAccountTimelineTransition(ctx.memberBlindId, windowStart - 60_000);
      fs.writeFileSync(
        transcriptPath,
        `${JSON.stringify({
          step_index: 105,
          type: "PLANNER_RESPONSE",
          status: "DONE",
          model: "claude-sonnet-5-5-high",
          created_at: new Date(turnCreatedAt).toISOString(),
          input_tokens: 10_000,
          output_tokens: 1_000,
          cache_read_tokens: 0,
        })}\n`,
        "utf8",
      );

      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        sessionSqliteDbPath: dbPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        windowResetByBucketId: new Map([["3p-5h", activeReset]]),
        nowMs: windowStart + 5_000,
      });

      const cpRow = stateDb.db
        .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
        .get() as { step_digests_json: string };
      const digests = JSON.parse(cpRow.step_digests_json) as Record<string, StepDigestSnapshot>;
      assert.equal(
        digests["105"]?.windowResetAtMs,
        activeReset,
        "First step of a new 5h window whose turn finished after windowStart must land in activeReset",
      );
    } finally {
      ctx.zeroize();
      stateDb.close();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("3. parses spaced/parenthesized Model Selection, forks #r1 on cross-model same-step rewind, avoids 2x thinking when respTok=0 & out===think, and maps Helium/image models", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-models-"));
    const sessionId = "66666666-7777-4888-8999-000000000003";
    const transcriptPath = path.join(
      tmpDir,
      "brain",
      sessionId,
      ".system_generated",
      "logs",
      "transcript.jsonl",
    );
    const dbPath = path.join(tmpDir, "conversations", `${sessionId}.db`);
    fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    const stateDb = new LocalStateDatabase(path.join(tmpDir, "state"));
    try {
      // Enum & display-name decoding for Gemini Helium (1556 / 1557) + catalog parity
      assert.equal(resolveAgyModelEnum(1556), "Gemini Helium (High)");
      assert.equal(resolveAgyModelEnum(1557), "Gemini Helium (Medium)");
      assert.equal(resolveCanonicalPricingPattern("gemini-4-helium"), "gemini-helium");
      assert.equal(classifyModelBucketGroup("helium"), "gemini");
      assert.equal(classifyModelBucketGroup("image-generator"), "gemini");
      assert.equal(classifyModelBucketGroup("nano-banana-pro"), "gemini");
      assert.equal(classifyModelBucketGroup("imagen-4"), "gemini");
      assert.equal(classifyModelBucketGroup("unknown"), "3p");

      const heliumEntry = resolvePriceCatalogEntry("gemini-4-helium", Date.now());
      assert.equal(heliumEntry.pricingStatus, "priced");
      assert.equal(heliumEntry.entry.bucketGroup, "gemini");
      assert.equal(heliumEntry.entry.inMicroPer1M, 1_500_000);
      assert.equal(heliumEntry.entry.outMicroPer1M, 7_500_000);
      assert.equal(heliumEntry.entry.cacheReadMicroPer1M, 75_000);

      // Spaced/parenthesized tieredModel in protobuf tag 21 decodes cleanly
      const genHelium = encodeGenMetadataBlob({
        tieredModel: "Gemini Helium (High)",
        inputTokens: 5_000,
        outputTokens: 1_920,
        thinkingTokens: 1_920, // proto3 omits responseTokens=0 on thinking-only turn
      });
      const decodedHelium = decodeGenMetadataBlob(genHelium);
      assert.equal(decodedHelium.modelName, "Gemini Helium (High)");

      const convDb = new DatabaseSync(dbPath, { open: true });
      convDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER NOT NULL, status INTEGER, created_at_ms INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      convDb.prepare("INSERT INTO gen_metadata (idx, data) VALUES (0, ?)").run(genHelium);
      convDb
        .prepare("INSERT INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (1, 15, 3, ?, ?)")
        .run(Date.parse("2026-12-25T10:00:00Z"), encodeStepGenIndexMetadataBlob(0));
      convDb.close();

      const cal = calibrateSessionFromSqlite(dbPath);
      assert.equal(cal.stepModels.get(1), "Gemini Helium (High)");
      assert.equal(
        cal.stepThinkingAlreadyInOutput.get(1),
        true,
        "outTok === think with omitted respTok=0 must not 2x double-bill thinking",
      );

      // Test Orchestrator (Argon) USER_SETTINGS_CHANGE + cross-model same-step rewind -> #r1
      const t0 = Date.parse("2026-12-25T11:00:00Z");
      stateDb.recordAccountTimelineTransition(ctx.memberBlindId, t0 - 60_000);
      const rows = [
        {
          step_index: 1,
          type: "USER_INPUT",
          created_at: new Date(t0).toISOString(),
          content:
            "<USER_SETTINGS_CHANGE>\nThe user changed setting `Model Selection` from Gemini Neon (High) to Orchestrator (Argon).\n</USER_SETTINGS_CHANGE>",
        },
        {
          step_index: 2,
          type: "PLANNER_RESPONSE",
          status: "DONE",
          created_at: new Date(t0 + 1_000).toISOString(),
          input_tokens: 4_000,
          output_tokens: 500,
        },
        // Cross-model rewind at step_index=2 within same minute with larger tokens -> must fork 2#r1!
        {
          step_index: 2,
          type: "PLANNER_RESPONSE",
          status: "DONE",
          model: "claude-sonnet-5-5-high",
          created_at: new Date(t0 + 2_000).toISOString(),
          input_tokens: 5_000,
          output_tokens: 600,
        },
      ];
      fs.writeFileSync(
        transcriptPath,
        `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`,
        "utf8",
      );

      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: ctx.memberBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        emitWeeklyBucket: true,
        nowMs: t0 + 10_000,
      });

      const cpRow = stateDb.db
        .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
        .get() as { step_digests_json: string };
      const digests = JSON.parse(cpRow.step_digests_json) as Record<string, StepDigestSnapshot>;
      assert.equal(digests["2"]?.model, "orchestrator-argon");
      assert.equal(resolveCanonicalPricingPattern(digests["2"]?.model), "gemini-4-argon");
      assert.equal(digests["2"]?.bucketId, "argon-5h");
      assert.equal(digests["2#r1"]?.model, "claude-sonnet-5-5");
      assert.equal(digests["2#r1"]?.bucketId, "3p-5h");
      assert.notEqual(digests["2"]?.eventId, digests["2#r1"]?.eventId);
    } finally {
      ctx.zeroize();
      stateDb.close();
      safeRemoveRecursiveSync(tmpDir);
    }
  });
});
