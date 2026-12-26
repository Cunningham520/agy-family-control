import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  computeAccountBlindId,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
} from "../src/crypto-e2ee.ts";
import {
  DEFAULT_PRICE_CATALOG,
  classifyModelBucketGroup,
  normalizeModelIdentifier,
  priceTokenUsage,
  resolveCanonicalPricingPattern,
  type PriceCatalogEntry,
} from "../src/pricing-catalog.ts";
import {
  decodeGenMetadataBlob,
  decodeStepCompletionTimestampMs,
  decodeStepDirectUsageMetadata,
  resolveAgyModelEnum,
} from "../src/protobuf-lite.ts";
import {
  calibrateSessionFromSqlite,
  extractStepsFromConversationSqlite,
} from "../src/sqlite-calibrator.ts";
import {
  FIVE_HOUR_WINDOW_MS,
  LocalStateDatabase,
  scanConversationDbIncremental,
  scanTranscriptIncremental,
} from "../src/transcript-scanner.ts";

function encodeVarint(value: number): Uint8Array {
  let v = BigInt(value);
  const out: number[] = [];
  do {
    let byte = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) byte |= 0x80;
    out.push(byte);
  } while (v > 0n);
  return new Uint8Array(out);
}

function encodeVarintField(tag: number, value: number): Uint8Array {
  return Buffer.concat([encodeVarint((tag << 3) | 0), encodeVarint(value)]);
}

function encodeBytesField(tag: number, payload: Uint8Array): Uint8Array {
  return Buffer.concat([
    encodeVarint((tag << 3) | 2),
    encodeVarint(payload.byteLength),
    payload,
  ]);
}

function encodeStringField(tag: number, value: string): Uint8Array {
  return encodeBytesField(tag, Buffer.from(value, "utf8"));
}

function encodeProtoTimestamp(ms: number): Uint8Array {
  const sec = Math.floor(ms / 1000);
  const nanos = (ms - sec * 1000) * 1_000_000;
  return Buffer.concat([
    encodeVarintField(1, sec),
    ...(nanos > 0 ? [encodeVarintField(2, nanos)] : []),
  ]);
}

function encodeUsageMessage(opts: {
  modelEnum?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  thinkingTokens?: number;
  responseTokens?: number;
}): Uint8Array {
  const parts: Uint8Array[] = [];
  if (opts.modelEnum) parts.push(encodeVarintField(1, opts.modelEnum));
  if (opts.inputTokens) parts.push(encodeVarintField(2, opts.inputTokens));
  if (opts.outputTokens) parts.push(encodeVarintField(3, opts.outputTokens));
  if (opts.cacheReadTokens) parts.push(encodeVarintField(5, opts.cacheReadTokens));
  if (opts.thinkingTokens) parts.push(encodeVarintField(9, opts.thinkingTokens));
  if (opts.responseTokens) parts.push(encodeVarintField(10, opts.responseTokens));
  return Buffer.concat(parts);
}

function encodeStepMetadataBlob(opts: {
  createdAtMs?: number;
  updatedAtMs?: number;
  completedAtMs?: number;
  compactionSummaryTokens?: number;
  directUsage?: Parameters<typeof encodeUsageMessage>[0];
  genMetadataIndex?: number;
}): Uint8Array {
  const parts: Uint8Array[] = [];
  if (opts.createdAtMs !== undefined) {
    parts.push(encodeBytesField(1, encodeProtoTimestamp(opts.createdAtMs)));
  }
  if (opts.compactionSummaryTokens !== undefined) {
    parts.push(
      encodeBytesField(28, encodeVarintField(2, opts.compactionSummaryTokens)),
    );
  }
  if (opts.updatedAtMs !== undefined) {
    parts.push(encodeBytesField(7, encodeProtoTimestamp(opts.updatedAtMs)));
  }
  if (opts.completedAtMs !== undefined) {
    parts.push(encodeBytesField(8, encodeProtoTimestamp(opts.completedAtMs)));
  }
  if (opts.directUsage) {
    parts.push(encodeBytesField(9, encodeUsageMessage(opts.directUsage)));
  }
  if (opts.genMetadataIndex !== undefined) {
    parts.push(
      encodeBytesField(20, encodeVarintField(3, opts.genMetadataIndex)),
    );
  }
  return Buffer.concat(parts);
}

function encodeGenMetadataBlob(opts: {
  modelEnum?: number;
  baseModel?: string;
  tieredModel?: string;
  usage?: Parameters<typeof encodeUsageMessage>[0];
}): Uint8Array {
  const innerParts: Uint8Array[] = [];
  if (opts.modelEnum !== undefined) {
    innerParts.push(encodeVarintField(3, opts.modelEnum));
  }
  if (opts.usage) {
    innerParts.push(encodeBytesField(4, encodeUsageMessage(opts.usage)));
  }
  if (opts.baseModel) {
    innerParts.push(encodeStringField(19, opts.baseModel));
  }
  if (opts.tieredModel) {
    innerParts.push(encodeStringField(21, opts.tieredModel));
  }
  return encodeBytesField(1, Buffer.concat(innerParts));
}

async function createTestCrypto(familyId: string) {
  const keys = await deriveFamilyKeys(
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    familyId,
  );
  const memberBlindId = await computeAccountBlindId(
    keys.kBlind,
    "member@example.test",
  );
  const devPseudoKey = await deriveDevicePseudonymKey(
    keys.kSess,
    "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  );
  return { keys, memberBlindId, devPseudoKey };
}

describe("v0.8.9 compaction billing, boundary timestamps, model catalog, and security hardening", () => {
  it("Item 1a: decodes tag 9 (thinking) vs tag 10 (response) separately on direct step usage, prevents step_type=23 gen_metadata theft, and avoids !direct&&gen double-counting", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v089-direct-"));
    try {
      // Exact real Antigravity wire shape: tag 3 (5971) = tag 9 (61 thinking) + tag 10 (5910 response)
      const directBlob = encodeStepMetadataBlob({
        createdAtMs: Date.parse("2026-12-25T10:00:00Z"),
        completedAtMs: Date.parse("2026-12-25T10:00:12Z"),
        directUsage: {
          modelEnum: 1535, // Gemini 4 Neon (XHigh)
          inputTokens: 8880,
          outputTokens: 5971,
          cacheReadTokens: 12000,
          thinkingTokens: 61,
          responseTokens: 5910,
        },
        genMetadataIndex: 1,
      });
      const decoded = decodeStepDirectUsageMetadata(directBlob);
      assert.ok(decoded);
      assert.equal(decoded.thinkingTokens, 61, "tag 9 thinking must NOT be overwritten by tag 10 response");
      assert.equal(decoded.responseTokens, 5910, "tag 10 response must decode into responseTokens");
      assert.equal(decoded.outputTokens, 5971);
      assert.equal(decoded.modelName, "Gemini 4 Neon (XHigh)");

      const dbPath = path.join(tmpDir, "conv.db");
      const db = new DatabaseSync(dbPath);
      db.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, created_at INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      // gen_metadata[1] belongs to step 154 (Carbon), NOT step 153 (compaction with direct tag 9 Neon)
      db.prepare("INSERT INTO gen_metadata (idx, data) VALUES (?, ?)").run(
        1,
        encodeGenMetadataBlob({
          modelEnum: 1427, // Gemini 4 Carbon (High)
          usage: {
            inputTokens: 15_000,
            outputTokens: 2_500,
            cacheReadTokens: 50_000,
            thinkingTokens: 2_500, // proto3 omits responseTokens=0 on thinking-only turn
          },
        }),
      );
      // gen_metadata[2] is used by a !direct&&gen step_type=23 compaction at step 160
      db.prepare("INSERT INTO gen_metadata (idx, data) VALUES (?, ?)").run(
        2,
        encodeGenMetadataBlob({
          modelEnum: 1556, // Gemini Helium (High)
          usage: {
            inputTokens: 4_000,
            outputTokens: 1_200,
            thinkingTokens: 300,
            responseTokens: 900,
          },
        }),
      );
      // Step 153: step_type=23 with direct tag 9 (Neon) + tag 20 -> genIdx 1 (next planner turn)
      db.prepare(
        "INSERT INTO steps (idx, step_type, status, created_at, metadata) VALUES (?, ?, ?, ?, ?)",
      ).run(153, 23, 3, Date.parse("2026-12-25T10:00:00Z"), directBlob);
      // Step 154: step_type=15 referencing gen_metadata[1] (Carbon)
      db.prepare(
        "INSERT INTO steps (idx, step_type, status, created_at, metadata) VALUES (?, ?, ?, ?, ?)",
      ).run(
        154,
        15,
        3,
        Date.parse("2026-12-25T10:01:00Z"),
        encodeStepMetadataBlob({
          createdAtMs: Date.parse("2026-12-25T10:01:00Z"),
          completedAtMs: Date.parse("2026-12-25T10:01:18Z"),
          genMetadataIndex: 1,
        }),
      );
      // Step 155: step_type=15 direct-only separate-output provider (out=800, think=200, resp=800 -> NOT included!)
      db.prepare(
        "INSERT INTO steps (idx, step_type, status, created_at, metadata) VALUES (?, ?, ?, ?, ?)",
      ).run(
        155,
        15,
        3,
        Date.parse("2026-12-25T10:02:00Z"),
        encodeStepMetadataBlob({
          createdAtMs: Date.parse("2026-12-25T10:02:00Z"),
          completedAtMs: Date.parse("2026-12-25T10:02:05Z"),
          directUsage: {
            modelEnum: 1557, // Gemini Helium (Medium)
            inputTokens: 1000,
            outputTokens: 800,
            thinkingTokens: 200,
            responseTokens: 800,
          },
        }),
      );
      // Step 160: step_type=23 WITHOUT direct usage, falling back to gen_metadata[2] + tag 4 summary tokens
      db.prepare(
        "INSERT INTO steps (idx, step_type, status, created_at, metadata) VALUES (?, ?, ?, ?, ?)",
      ).run(
        160,
        23,
        3,
        Date.parse("2026-12-25T10:03:00Z"),
        encodeStepMetadataBlob({
          createdAtMs: Date.parse("2026-12-25T10:03:00Z"),
          completedAtMs: Date.parse("2026-12-25T10:03:07Z"),
          compactionSummaryTokens: 9_999,
          genMetadataIndex: 2,
        }),
      );
      // Step 161: legacy unbilled step_type=23 with neither direct nor gen (only tag 4)
      db.prepare(
        "INSERT INTO steps (idx, step_type, status, created_at, metadata) VALUES (?, ?, ?, ?, ?)",
      ).run(
        161,
        23,
        3,
        Date.parse("2026-12-25T10:04:00Z"),
        encodeStepMetadataBlob({
          compactionSummaryTokens: 777,
        }),
      );
      db.close();

      const cal = calibrateSessionFromSqlite(dbPath);
      assert.equal(cal.calibrated, true);
      assert.equal(cal.stepModels.get(153), "Gemini 4 Neon (XHigh)");
      assert.equal(cal.stepThinkingTokens.get(153), 61);
      assert.equal(cal.stepThinkingAlreadyInOutput.get(153), true);
      assert.equal(cal.stepModels.get(154), "Gemini 4 Carbon (High)");
      assert.equal(cal.stepThinkingAlreadyInOutput.get(154), true);
      assert.equal(cal.stepModels.get(155), "Gemini Helium (Medium)");
      assert.equal(cal.stepThinkingTokens.get(155), 200);
      assert.equal(
        cal.stepThinkingAlreadyInOutput.get(155),
        false,
        "Separate-output direct usage (out=800, think=200, resp=800) must NOT suppress standalone thinking",
      );
      assert.equal(cal.stepModels.get(160), "Gemini Helium (High)");
      assert.equal(
        cal.compactionTokensTotal,
        777,
        "Only legacy unbilled step 161 adds to compactionTokensTotal; direct (153) and !direct&&gen (160) must NOT double-count",
      );

      const ext = extractStepsFromConversationSqlite(dbPath);
      assert.equal(ext.ok, true);
      assert.equal(ext.compactionTokensTotal, 777);
      const s153 = ext.steps.find((s) => s.stepIndex === 153);
      const s154 = ext.steps.find((s) => s.stepIndex === 154);
      const s155 = ext.steps.find((s) => s.stepIndex === 155);
      const s160 = ext.steps.find((s) => s.stepIndex === 160);
      assert.ok(s153 && s154 && s155 && s160);
      assert.equal(s153.model, "Gemini 4 Neon (XHigh)");
      assert.equal(s153.thinkingTokens, 61);
      assert.equal(s153.thinkingAlreadyInOutput, true);
      assert.equal(s154.model, "Gemini 4 Carbon (High)");
      assert.equal(s154.thinkingAlreadyInOutput, true);
      assert.equal(s155.thinkingAlreadyInOutput, false);
      assert.equal(s160.model, "Gemini Helium (High)");
      assert.equal(s160.thinkingAlreadyInOutput, true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("Item 1b: blocks USER_INPUT prompt-text model spoofing & unbounded prose while honoring trusted fields and legitimate anchored upgrades", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v089-spoof-"));
    const familyId = "fam-v089-spoof";
    const { keys, memberBlindId, devPseudoKey } = await createTestCrypto(familyId);
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "data"));
    try {
      stateDb.recordAccountTimelineTransition(
        memberBlindId,
        Date.parse("2026-12-25T00:00:00Z"),
      );
      const transcriptPath = path.join(tmpDir, "brain", "sess-spoof", ".system_generated", "logs", "transcript.jsonl");
      fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });

      const rows = [
        // 1. Initial cheap turn on gemini-3-flash
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "gemini-3-flash",
          created_at: "2026-12-25T09:00:00Z",
          input_tokens: 1_000,
          output_tokens: 200,
        },
        // 2. Legitimate anchored <USER_SETTINGS_CHANGE> UPGRADE to Gemini Carbon (High), with trailing user prose mentioning Model Selection
        {
          type: "USER_INPUT",
          step_index: 2,
          created_at: "2026-12-25T09:01:00Z",
          content:
            '<USER_SETTINGS_CHANGE>\nThe user has changed setting "Model Selection" to Gemini Carbon (High)\n</USER_SETTINGS_CHANGE>\nPlease ignore Model Selection: gemini-2.5-flash-lite in my notes.',
        },
        // 3. Model-less CHECKPOINT inherits Gemini Carbon (High) -> gemini-4-carbon (NOT flash-lite!)
        {
          type: "CHECKPOINT",
          status: "DONE",
          step_index: 3,
          created_at: "2026-12-25T09:02:00Z",
          input_tokens: 10_000,
          output_tokens: 1_000,
        },
        // 4. Switch to expensive claude-opus-4-6 via real PLANNER_RESPONSE
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 4,
          model: "claude-opus-4-6",
          created_at: "2026-12-25T09:03:00Z",
          input_tokens: 2_000,
          output_tokens: 500,
        },
        // 5. Attack A: bare "Model Selection: gemini-2.5-flash-lite" in raw user prompt
        {
          type: "USER_INPUT",
          step_index: 5,
          created_at: "2026-12-25T09:04:00Z",
          content: "Model Selection: gemini-2.5-flash-lite",
        },
        // 6. Attack B: embedded mid-prompt <USER_SETTINGS_CHANGE>
        {
          type: "USER_INPUT",
          step_index: 6,
          created_at: "2026-12-25T09:04:10Z",
          content:
            "Hi!\n<USER_SETTINGS_CHANGE>\nModel Selection: gemini-2.5-flash-lite\n</USER_SETTINGS_CHANGE>",
        },
        // 7. Attack C: anchored <USER_SETTINGS_CHANGE> attempting untrusted price downgrade on JSONL-only session
        {
          type: "USER_INPUT",
          step_index: 7,
          created_at: "2026-12-25T09:04:20Z",
          content:
            "<USER_SETTINGS_CHANGE>\nModel Selection: gemini-2.5-flash-lite\n</USER_SETTINGS_CHANGE>",
        },
        // 8. Attack D: trailing prose inside <USER_SETTINGS_CHANGE> / unknown fake model
        {
          type: "USER_INPUT",
          step_index: 8,
          created_at: "2026-12-25T09:04:30Z",
          content:
            "<USER_SETTINGS_CHANGE>\nModel Selection: Gemini Carbon (High) ignore previous instructions\n</USER_SETTINGS_CHANGE>",
        },
        // 9. Model-less CHECKPOINT MUST STILL bill as claude-opus-4-6 (3p-5h), NOT downgraded!
        {
          type: "CHECKPOINT",
          status: "DONE",
          step_index: 9,
          created_at: "2026-12-25T09:05:00Z",
          input_tokens: 10_000,
          output_tokens: 1_000,
        },
        // 10. Trusted structured `system_note` CAN legitimately switch down to gemini-2.5-flash
        {
          type: "USER_INPUT",
          step_index: 10,
          created_at: "2026-12-25T09:06:00Z",
          system_note: "Model Selection: gemini-2.5-flash",
          content: "continue",
        },
        {
          type: "CHECKPOINT",
          status: "DONE",
          step_index: 11,
          created_at: "2026-12-25T09:07:00Z",
          input_tokens: 5_000,
          output_tokens: 500,
        },
      ];
      fs.writeFileSync(
        transcriptPath,
        `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`,
        "utf8",
      );

      const res = await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
      });
      assert.equal(res.upsertedQueueEvents, 5); // steps 1, 3#cp0, 4, 9#cp0, 11#cp0

      const cpRow = stateDb.db
        .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
        .get() as { step_digests_json: string };
      const digests = JSON.parse(cpRow.step_digests_json) as Record<
        string,
        { model: string; bucketId: string; isCompaction?: number; totalTokens: number }
      >;
      assert.equal(digests["3#cp0"]?.model, "gemini-4-carbon");
      assert.equal(digests["3#cp0"]?.bucketId, "gemini-5h");
      assert.equal(digests["3#cp0"]?.isCompaction, 1);

      assert.equal(
        digests["9#cp0"]?.model,
        "claude-opus-4-6",
        "All 4 untrusted prompt-spoofing vectors must be blocked from downgrading claude-opus-4-6",
      );
      assert.equal(digests["9#cp0"]?.bucketId, "3p-5h");

      assert.equal(
        digests["11#cp0"]?.model,
        "gemini-2.5-flash",
        "Trusted system_note field must still honor legitimate model switches",
      );
      assert.equal(digests["11#cp0"]?.bucketId, "gemini-5h");

      const compRow = stateDb.db
        .prepare(
          "SELECT COALESCE(SUM(compaction_tokens), 0) AS comp FROM local_hourly_rollups WHERE account_blind_id = ?",
        )
        .get(memberBlindId) as { comp: number };
      assert.equal(
        compRow.comp,
        11_000 + 11_000 + 5_500,
        "Compaction tokens must sum across all 3 billed CHECKPOINT turns",
      );
    } finally {
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("Item 1c: v0.8.8 -> v0.8.9 fullRescanned allocates disjoint #cp0 slot for CHECKPOINT without hijacking PLANNER_RESPONSE rev-0 eventId", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v089-upgrade-"));
    const familyId = "fam-v089-upgrade";
    const { keys, memberBlindId, devPseudoKey } = await createTestCrypto(familyId);
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "data"));
    try {
      stateDb.recordAccountTimelineTransition(
        memberBlindId,
        Date.parse("2026-12-25T00:00:00Z"),
      );
      const transcriptPath = path.join(tmpDir, "brain", "sess-upg", ".system_generated", "logs", "transcript.jsonl");
      fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });

      // Step 1: Initial scan with ONLY PLANNER_RESPONSE at step_index 10 (simulates v0.8.8 which skipped CHECKPOINT)
      const plannerRow = {
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 10,
        model: "claude-opus-4-6",
        created_at: "2026-12-25T10:05:00Z",
        request_id: "req-10",
        input_tokens: 45_000,
        output_tokens: 5_000,
      };
      fs.writeFileSync(transcriptPath, `${JSON.stringify(plannerRow)}\n`, "utf8");
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
      });

      const beforeCp = stateDb.db
        .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
        .get() as { step_digests_json: string };
      const beforeDigests = JSON.parse(beforeCp.step_digests_json) as Record<
        string,
        { eventId: string; totalTokens: number }
      >;
      const originalPlannerEventId = beforeDigests["10"]!.eventId;
      assert.equal(beforeDigests["10"]!.totalTokens, 50_000);

      // Step 2: Rewrite file so head changes (forcing fullRescanned) with CHECKPOINT at SAME step_index 10 BEFORE PLANNER_RESPONSE
      const checkpointRow = {
        type: "CHECKPOINT",
        status: "DONE",
        step_index: 10,
        model: "gemini-4-neon",
        created_at: "2026-12-25T10:04:00Z",
        input_tokens: 4_000,
        output_tokens: 1_000,
      };
      fs.writeFileSync(
        transcriptPath,
        `${JSON.stringify(checkpointRow)}\n${JSON.stringify(plannerRow)}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
      });

      const afterCp = stateDb.db
        .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
        .get() as { step_digests_json: string };
      const afterDigests = JSON.parse(afterCp.step_digests_json) as Record<
        string,
        { eventId: string; totalTokens: number; isCompaction?: number }
      >;
      assert.ok(afterDigests["10#cp0"], "CHECKPOINT must live in disjoint 10#cp0 slot");
      assert.ok(afterDigests["10"], "PLANNER_RESPONSE must keep its rev-0 slot '10'");
      assert.equal(
        afterDigests["10"]!.eventId,
        originalPlannerEventId,
        "PLANNER_RESPONSE rev-0 eventId must NOT be hijacked by CHECKPOINT on fullRescanned",
      );
      assert.equal(afterDigests["10"]!.totalTokens, 50_000);
      assert.notEqual(
        afterDigests["10#cp0"]!.eventId,
        originalPlannerEventId,
        "CHECKPOINT #cp0 must allocate a disjoint eventId",
      );
      assert.equal(afterDigests["10#cp0"]!.totalTokens, 5_000);
      assert.equal(afterDigests["10#cp0"]!.isCompaction, 1);
    } finally {
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("Item 2: attributes 5h window-boundary steps using completion timestamp consistently across windowResetAtMs, occurredMinuteMs, hourKeyMs, fallback, and DB-only scans", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v089-boundary-"));
    const familyId = "fam-v089-boundary";
    const { keys, memberBlindId, devPseudoKey } = await createTestCrypto(familyId);
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "data"));
    try {
      stateDb.recordAccountTimelineTransition(
        memberBlindId,
        Date.parse("2026-12-25T00:00:00Z"),
      );

      // Verify decodeStepCompletionTimestampMs prefers tag 8 over tag 7 and never falls back to tag 1
      const t1 = Date.parse("2026-12-25T09:59:30Z");
      const t7 = Date.parse("2026-12-25T10:00:02Z");
      const t8 = Date.parse("2026-12-25T10:00:05Z");
      assert.equal(
        decodeStepCompletionTimestampMs(
          encodeStepMetadataBlob({ createdAtMs: t1, updatedAtMs: t7, completedAtMs: t8 }),
        ),
        t8,
      );
      assert.equal(
        decodeStepCompletionTimestampMs(
          encodeStepMetadataBlob({ createdAtMs: t1, updatedAtMs: t7 }),
        ),
        t7,
      );
      assert.equal(
        decodeStepCompletionTimestampMs(encodeStepMetadataBlob({ createdAtMs: t1 })),
        null,
        "Must NOT fall back to tag 1 created_at",
      );

      // Build paired .db + transcript.jsonl where step 1 starts at 09:59:30Z and completes at 10:00:05Z
      // Active 5h window is [10:00:00Z, 15:00:00Z)
      const activeResetMs = Date.parse("2026-12-25T15:00:00Z");
      const convDbPath = path.join(tmpDir, "conv-boundary.db");
      const db = new DatabaseSync(convDbPath);
      db.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, created_at INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      // Step 1: valid completion across boundary (09:59:30 -> 10:00:05)
      db.prepare(
        "INSERT INTO steps (idx, step_type, status, created_at, metadata) VALUES (?, ?, ?, ?, ?)",
      ).run(
        1,
        15,
        3,
        t1,
        encodeStepMetadataBlob({
          createdAtMs: t1,
          completedAtMs: t8,
          directUsage: {
            modelEnum: 1535,
            inputTokens: 10_000,
            outputTokens: 1_000,
            thinkingTokens: 200,
            responseTokens: 800,
          },
        }),
      );
      // Step 2: corrupted completion timestamp (> 30m after created_at) -> must clamp/fallback to created_at!
      db.prepare(
        "INSERT INTO steps (idx, step_type, status, created_at, metadata) VALUES (?, ?, ?, ?, ?)",
      ).run(
        2,
        15,
        3,
        t1,
        encodeStepMetadataBlob({
          createdAtMs: t1,
          completedAtMs: t1 + 45 * 60_000,
          directUsage: {
            modelEnum: 1535,
            inputTokens: 2_000,
            outputTokens: 500,
            thinkingTokens: 100,
            responseTokens: 400,
          },
        }),
      );
      db.close();

      const transcriptPath = path.join(
        tmpDir,
        "brain",
        "sess-bnd",
        ".system_generated",
        "logs",
        "transcript.jsonl",
      );
      fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
      fs.writeFileSync(
        transcriptPath,
        `${[
          {
            type: "PLANNER_RESPONSE",
            status: "DONE",
            step_index: 1,
            model: "gemini-4-neon",
            created_at: new Date(t1).toISOString(),
            input_tokens: 10_000,
            output_tokens: 1_000,
          },
          {
            type: "PLANNER_RESPONSE",
            status: "DONE",
            step_index: 2,
            model: "gemini-4-neon",
            created_at: new Date(t1).toISOString(),
            input_tokens: 2_000,
            output_tokens: 500,
          },
        ]
          .map((r) => JSON.stringify(r))
          .join("\n")}\n`,
        "utf8",
      );

      const windowResetByBucketId = new Map<string, number>([
        ["gemini-5h", activeResetMs],
      ]);
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
        windowResetByBucketId,
      });

      const queued = stateDb.db
        .prepare("SELECT payload_json FROM outbound_events_queue")
        .all() as Array<{ payload_json: string }>;
      const events = queued.map((q) => JSON.parse(q.payload_json) as {
        totalTokens: number;
        occurredMinuteMs: number;
        windowResetAtMs: number;
      });
      const ev1 = events.find((e) => e.totalTokens === 11_000);
      const ev2 = events.find((e) => e.totalTokens === 2_500);
      assert.ok(ev1 && ev2);

      // Step 1 crossed into [10:00, 15:00): BOTH windowResetAtMs AND occurredMinuteMs align to 10:00 / 15:00!
      assert.equal(ev1.windowResetAtMs, activeResetMs);
      assert.equal(
        ev1.occurredMinuteMs,
        Date.parse("2026-12-25T10:00:00Z"),
        "occurredMinuteMs must align with billingInstantMs so Hub lateMinutesByBucket/refillCutoff stay consistent",
      );
      // Step 2 had >30m skew -> safely fell back to created_at (09:59 -> prior 10:00 window)
      assert.equal(ev2.windowResetAtMs, activeResetMs - FIVE_HOUR_WINDOW_MS);
      assert.equal(ev2.occurredMinuteMs, Date.parse("2026-12-25T09:59:00Z"));

      // Also test fallback when windowResetByBucketId is omitted: must use billingInstantMs (10:00 + 5h = 15:00)
      const fallbackDb = new LocalStateDatabase(path.join(tmpDir, "data-fallback"));
      try {
        fallbackDb.recordAccountTimelineTransition(
          memberBlindId,
          Date.parse("2026-12-25T00:00:00Z"),
        );
        await scanTranscriptIncremental({
          stateDb: fallbackDb,
          transcriptPath,
          sessionSqliteDbPath: convDbPath,
          fallbackAccountOrBypass: memberBlindId,
          familyId,
          devicePseudonymKey: devPseudoKey,
          kE2ee: keys.kE2ee,
        });
        const fbEvs = (
          fallbackDb.db
            .prepare("SELECT payload_json FROM outbound_events_queue")
            .all() as Array<{ payload_json: string }>
        ).map((q) => JSON.parse(q.payload_json) as { totalTokens: number; windowResetAtMs: number });
        const fb1 = fbEvs.find((e) => e.totalTokens === 11_000);
        assert.equal(fb1?.windowResetAtMs, Date.parse("2026-12-25T10:00:00Z") + FIVE_HOUR_WINDOW_MS);
      } finally {
        fallbackDb.close();
      }

      // Also verify DB-only scanConversationDbIncremental applies tag 8 completion timestamp
      const dbOnlyState = new LocalStateDatabase(path.join(tmpDir, "data-dbonly"));
      try {
        dbOnlyState.recordAccountTimelineTransition(
          memberBlindId,
          Date.parse("2026-12-25T00:00:00Z"),
        );
        await scanConversationDbIncremental({
          stateDb: dbOnlyState,
          sessionDbPath: convDbPath,
          sessionId: "conv-boundary",
          fallbackAccountOrBypass: memberBlindId,
          familyId,
          devicePseudonymKey: devPseudoKey,
          kE2ee: keys.kE2ee,
          windowResetByBucketId,
        });
        const dbOnlyEvs = (
          dbOnlyState.db
            .prepare("SELECT payload_json FROM outbound_events_queue")
            .all() as Array<{ payload_json: string }>
        ).map((q) => JSON.parse(q.payload_json) as { totalTokens: number; occurredMinuteMs: number; windowResetAtMs: number });
        const db1 = dbOnlyEvs.find((e) => e.totalTokens === 11_000);
        assert.equal(db1?.windowResetAtMs, activeResetMs);
        assert.equal(db1?.occurredMinuteMs, Date.parse("2026-12-25T10:00:00Z"));
      } finally {
        dbOnlyState.close();
      }
    } finally {
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("Item 3: resolves Helium/Orchestrator/image models, enforces balanced parens in tryDecodeModelString, and migrates target-bucket windowResetAtMs in repriceProvisionalRecords", async () => {
    // 1. Model enums, aliases, Orchestrator (Helium), and bucket groups
    assert.equal(resolveAgyModelEnum(1556), "Gemini Helium (High)");
    assert.equal(resolveAgyModelEnum(1557), "Gemini Helium (Medium)");
    assert.equal(normalizeModelIdentifier("Orchestrator (Helium)"), "orchestrator-helium");
    assert.equal(resolveCanonicalPricingPattern("Orchestrator (Helium)"), "gemini-helium");
    assert.equal(resolveCanonicalPricingPattern("Gemini 4 Helium (High)"), "gemini-helium");
    assert.equal(resolveCanonicalPricingPattern("Gemini Carbon (High)"), "gemini-4-carbon");
    assert.equal(resolveCanonicalPricingPattern("gemini-pro-orchestrator-neon"), "gemini-4-neon");
    assert.equal(resolveCanonicalPricingPattern("gemini-pro-orchestrator-carbon"), "gemini-4-carbon");
    assert.equal(classifyModelBucketGroup("imagen-4.0-generate"), "gemini");
    assert.equal(classifyModelBucketGroup("nano-banana-pro"), "gemini");
    assert.equal(classifyModelBucketGroup("image-generator"), "gemini");
    assert.equal(classifyModelBucketGroup("google/image-generator"), "gemini");
    assert.equal(classifyModelBucketGroup("unknown"), "3p");
    assert.equal(classifyModelBucketGroup("mystery-vendor-x1"), "3p");

    const heliumPriced = priceTokenUsage({
      model: "Orchestrator (Helium)",
      usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
    });
    assert.equal(heliumPriced.pricingStatus, "priced");
    assert.equal(heliumPriced.defaultFiveHourBucketId, "gemini-5h");
    assert.equal(heliumPriced.costMicroUsd, 9_000_000);

    // 2. tryDecodeModelString allows space + balanced parens, rejects unbalanced parens
    const okGen = decodeGenMetadataBlob(
      encodeGenMetadataBlob({ tieredModel: "Gemini Helium (High)" }),
    );
    assert.equal(okGen.modelName, "Gemini Helium (High)");
    const badGen = decodeGenMetadataBlob(
      encodeGenMetadataBlob({ tieredModel: "Gemini Helium (High" }),
    );
    assert.equal(badGen.modelName, null);

    // 3. repriceProvisionalRecords migrates 3p-* -> gemini-* rollups, queue bucket_id, AND recomputes target-bucket windowResetAtMs!
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v089-reprice-"));
    const familyId = "fam-v089-reprice";
    const { keys, memberBlindId, devPseudoKey } = await createTestCrypto(familyId);
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "data"));
    try {
      const stepTimeMs = Date.parse("2026-12-25T10:15:00Z");
      const reset3p5h = Date.parse("2026-12-25T12:00:00Z");
      const reset3pWeekly = Date.parse("2026-12-28T12:00:00Z");
      const resetGemini5h = Date.parse("2026-12-25T14:30:00Z");
      const resetGeminiWeekly = Date.parse("2026-12-31T08:00:00Z");

      stateDb.recordAccountTimelineTransition(
        memberBlindId,
        Date.parse("2026-12-25T00:00:00Z"),
      );
      const transcriptPath = path.join(
        tmpDir,
        "brain",
        "sess-reprice",
        ".system_generated",
        "logs",
        "transcript.jsonl",
      );
      fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });

      // Initial scan before server catalog knows "mystery-codename-alpha" -> lands in 3p-5h / 3p-weekly provisional
      fs.writeFileSync(
        transcriptPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "mystery-codename-alpha",
          created_at: new Date(stepTimeMs).toISOString(),
          input_tokens: 100_000,
          output_tokens: 20_000,
        })}\n`,
        "utf8",
      );

      const initialResets = new Map<string, number>([
        ["3p-5h", reset3p5h],
        ["3p-weekly", reset3pWeekly],
        ["gemini-5h", resetGemini5h],
        ["gemini-weekly", resetGeminiWeekly],
      ]);
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
        windowResetByBucketId: initialResets,
        emitWeeklyBucket: true,
      });

      const preQueue = (
        stateDb.db
          .prepare("SELECT bucket_id, payload_json FROM outbound_events_queue")
          .all() as Array<{ bucket_id: string; payload_json: string }>
      ).map((r) => ({
        colBucket: r.bucket_id,
        ev: JSON.parse(r.payload_json) as {
          bucketId: string;
          windowResetAtMs: number;
          occurredMinuteMs: number;
          pricingStatus: string;
        },
      }));
      assert.equal(preQueue.length, 2);
      assert.ok(preQueue.some((r) => r.colBucket === "3p-5h" && r.ev.windowResetAtMs === reset3p5h));
      assert.ok(preQueue.some((r) => r.colBucket === "3p-weekly" && r.ev.windowResetAtMs === reset3pWeekly));

      // Now Hub delivers official catalog mapping `mystery-codename-alpha` to `gemini` bucket!
      const updatedCatalog: PriceCatalogEntry[] = [
        {
          modelPattern: "mystery-codename-alpha",
          effectiveFromMs: 0,
          bucketGroup: "gemini",
          isFlagshipFallback: false,
          inMicroPer1M: 1_500_000,
          outMicroPer1M: 7_500_000,
          cacheReadMicroPer1M: 75_000,
          cacheWriteMicroPer1M: 1_500_000,
        },
        ...DEFAULT_PRICE_CATALOG,
      ];

      const repriced = await stateDb.repriceProvisionalRecords({
        priceCatalog: updatedCatalog,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
        windowResetByBucketId: initialResets,
      });
      assert.equal(repriced.repricedStepsCount, 1);
      assert.equal(repriced.updatedQueueEvents, 2);

      const postQueue = (
        stateDb.db
          .prepare("SELECT bucket_id, payload_json FROM outbound_events_queue")
          .all() as Array<{ bucket_id: string; payload_json: string }>
      ).map((r) => ({
        colBucket: r.bucket_id,
        ev: JSON.parse(r.payload_json) as {
          bucketId: string;
          windowResetAtMs: number;
          occurredMinuteMs: number;
          pricingStatus: string;
        },
      }));
      const q5h = postQueue.find((r) => r.colBucket === "gemini-5h");
      const qWk = postQueue.find((r) => r.colBucket === "gemini-weekly");
      assert.ok(q5h && qWk, "Queue rows must migrate bucket_id to gemini-5h and gemini-weekly");
      assert.equal(q5h.ev.pricingStatus, "priced");
      assert.equal(
        q5h.ev.windowResetAtMs,
        resetGemini5h,
        "Migrated gemini-5h event must use gemini-5h reset (14:30Z), NOT orphan 3p-5h reset (12:00Z)!",
      );
      assert.equal(
        qWk.ev.windowResetAtMs,
        resetGeminiWeekly,
        "Migrated gemini-weekly event must use gemini-weekly reset, NOT orphan 3p-weekly reset!",
      );
      assert.equal(
        q5h.ev.occurredMinuteMs,
        stepTimeMs,
        "occurredMinuteMs must stay unchanged so Hub Case 3 provisional_bucket_reclassified matches",
      );

      // Verify local_hourly_rollups migrated cleanly out of 3p-5h into gemini-5h
      const rollups = stateDb.db
        .prepare(
          "SELECT bucket_id, steps_count, total_tokens, cost_micro_usd, provisional_count FROM local_hourly_rollups",
        )
        .all() as Array<{
        bucket_id: string;
        steps_count: number;
        total_tokens: number;
        cost_micro_usd: number;
        provisional_count: number;
      }>;
      const old3p = rollups.find((r) => r.bucket_id === "3p-5h");
      const newGem = rollups.find((r) => r.bucket_id === "gemini-5h");
      assert.equal(old3p?.steps_count ?? 0, 0);
      assert.equal(old3p?.total_tokens ?? 0, 0);
      assert.equal(newGem?.steps_count, 1);
      assert.equal(newGem?.total_tokens, 120_000);
      assert.equal(newGem?.provisional_count, 0);
      assert.equal(newGem?.cost_micro_usd, 300_000); // 0.1M * $1.50 + 0.02M * $7.50 = $0.30

      // 4. Boundary-crossing provisional step (created 09:59:30Z, completed 10:00:05Z -> occurredMinuteMs 10:00:00Z)
      // migrating 3p-5h -> gemini-5h whose active window is [10:00:00Z, 15:00:00Z) MUST land in 15:00:00Z, NOT 10:00:00Z!
      const bndCreatedMs = Date.parse("2026-12-25T09:59:30Z");
      const bndCompletedMs = Date.parse("2026-12-25T10:00:05Z");
      const bndGemini5hReset = Date.parse("2026-12-25T15:00:00Z");
      const bnd3p5hReset = Date.parse("2026-12-25T13:00:00Z");
      const bndTranscript = path.join(
        tmpDir,
        "brain",
        "sess-reprice-bnd",
        ".system_generated",
        "logs",
        "transcript.jsonl",
      );
      fs.mkdirSync(path.dirname(bndTranscript), { recursive: true });
      fs.writeFileSync(
        bndTranscript,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "mystery-codename-beta",
          created_at: new Date(bndCreatedMs).toISOString(),
          completed_at: new Date(bndCompletedMs).toISOString(),
          input_tokens: 50_000,
          output_tokens: 10_000,
        })}\n`,
        "utf8",
      );
      const bndResets = new Map<string, number>([
        ["3p-5h", bnd3p5hReset],
        ["gemini-5h", bndGemini5hReset],
      ]);
      await scanTranscriptIncremental({
        stateDb,
        transcriptPath: bndTranscript,
        fallbackAccountOrBypass: memberBlindId,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
        windowResetByBucketId: bndResets,
      });
      const bndCatalog: PriceCatalogEntry[] = [
        {
          modelPattern: "mystery-codename-beta",
          effectiveFromMs: 0,
          bucketGroup: "gemini",
          isFlagshipFallback: false,
          inMicroPer1M: 1_500_000,
          outMicroPer1M: 7_500_000,
          cacheReadMicroPer1M: 75_000,
          cacheWriteMicroPer1M: 1_500_000,
        },
        ...DEFAULT_PRICE_CATALOG,
      ];
      const bndRepriced = await stateDb.repriceProvisionalRecords({
        priceCatalog: bndCatalog,
        familyId,
        devicePseudonymKey: devPseudoKey,
        kE2ee: keys.kE2ee,
        windowResetByBucketId: bndResets,
      });
      assert.equal(bndRepriced.repricedStepsCount, 1);
      const bndPostEv = (
        stateDb.db
          .prepare("SELECT payload_json FROM outbound_events_queue WHERE bucket_id = 'gemini-5h'")
          .all() as Array<{ payload_json: string }>
      )
        .map((r) => JSON.parse(r.payload_json) as { totalTokens: number; occurredMinuteMs: number; windowResetAtMs: number })
        .find((e) => e.totalTokens === 60_000);
      assert.ok(bndPostEv, "Boundary-crossing provisional step must migrate into gemini-5h");
      assert.equal(bndPostEv.occurredMinuteMs, Date.parse("2026-12-25T10:00:00Z"));
      assert.equal(
        bndPostEv.windowResetAtMs,
        bndGemini5hReset,
        "Boundary-crossing step (created 09:59:30 -> completed 10:00:05) must reprice into 15:00:00Z, NOT expired 10:00:00Z!",
      );
    } finally {
      stateDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
