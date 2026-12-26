import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  computeAccountBlindId,
  computeIdempotentEventId,
  computeStateSealMac,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  extractHookTriggerSecurityFields,
  FamilyControlRuntime,
  generateDeviceEd25519KeyPair,
  hashLocalIdentityFingerprintSync,
  InMemoryVaultProvider,
  LocalConfigSchema,
  LocalStateDatabase,
  PERSONAL_BYPASS_ACCOUNT,
  readLocalSealKeySync,
  SAME_SEAT_RESUME_RACE_GRACE_MS,
  safeRemoveRecursiveSync,
  scanBrainDirectoryIncremental,
  scanConversationDbIncremental,
  scanTranscriptIncremental,
  type PriceCatalogEntry,
  type StepDigestSnapshot,
} from "../src/index.ts";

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

function encodeStepMetaBlob(opts: {
  createdAtMs?: number;
  updatedAtMs?: number;
  completedAtMs?: number;
  directUsage?: Parameters<typeof encodeUsageMessage>[0];
  nonce?: string;
}): Uint8Array {
  const parts: Uint8Array[] = [];
  if (opts.createdAtMs !== undefined) {
    parts.push(encodeBytesField(1, encodeProtoTimestamp(opts.createdAtMs)));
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
  if (opts.nonce) {
    parts.push(encodeBytesField(99, Buffer.from(opts.nonce, "utf8")));
  }
  return Buffer.concat(parts);
}

async function createCryptoFixture() {
  const familyId = "00000000-0000-4000-8000-000000000911";
  const deviceId = "11111111-2222-4333-8444-555555550911";
  const keys = await deriveFamilyKeys("synthetic-issue11-passkey-only", familyId, 5_000);
  const familyA = await computeAccountBlindId(keys.kBlind, "seat.a@example.test");
  const familyB = await computeAccountBlindId(keys.kBlind, "seat.b@example.test");
  const devKey = await deriveDevicePseudonymKey(keys.kSess, deviceId);
  return {
    familyId,
    deviceId,
    familyA,
    familyB,
    devKey,
    kE2ee: keys.kE2ee,
    zeroize: () => keys.zeroizeMasterKey(),
  };
}

describe("Issue #11: >10m idle resume race, Q25/Q26 privacy isolation, and billed CANCELED steps", () => {
  it("1. rescues same-seat >10m idle resume boundary steps (Steps 67/84/126/133) via tag 1 ms precision, same-second JSONL overlap, and bounded tag 8 completion", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-issue11-resume-"));
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "data"));
    const dbOnlyState = new LocalStateDatabase(path.join(tmpDir, "data-dbonly"));
    try {
      // Simulate Issue #11 exact live timeline on Seat A:
      // 1) Initial confirmation at 20:40:00Z, storage_ms = 20:39:50Z
      const tInit = Date.parse("2026-12-26T20:40:00.000Z");
      stateDb.recordAccountTimelineTransition(ctx.familyA, tInit, tInit - 10_000);
      dbOnlyState.recordAccountTimelineTransition(ctx.familyA, tInit, tInit - 10_000);

      // 2) >10m idle pause; Desktop wrote UI state to app_storage.json during idle.
      //    Hook-triggered boundary closes gap at 20:58:36.850Z (JSONL step 67 is whole-second 20:58:36Z, no .db!)
      const gap1End = Date.parse("2026-12-26T20:58:36.850Z");
      stateDb.recordAccountTimelineTransition(
        ctx.familyA,
        gap1End,
        gap1End - 5_000,
        gap1End + 350,
      );

      // 3) Next >10m idle pause -> Step 126 without hook backdating: end_ms = 21:50:53.397Z
      //    Step 126: JSONL created_at = "2026-12-26T21:50:52Z", .db tag 1 = 21:50:52.998Z, .db tag 8 = 21:51:01.959Z
      //    Then Stop confirms seat A at 21:51:03.000Z after Step 126 finishes (before the next 58m idle!).
      const gap2End = Date.parse("2026-12-26T21:50:53.397Z");
      const postStep126Stop = Date.parse("2026-12-26T21:51:03.000Z");
      stateDb.recordAccountTimelineTransition(ctx.familyA, gap2End, gap2End - 3_000);
      stateDb.recordAccountTimelineTransition(ctx.familyA, postStep126Stop, gap2End - 3_000);
      dbOnlyState.recordAccountTimelineTransition(ctx.familyA, gap2End, gap2End - 3_000);
      dbOnlyState.recordAccountTimelineTransition(ctx.familyA, postStep126Stop, gap2End - 3_000);

      // 4) Next >10m idle pause -> Step 133 without hook backdating: end_ms = 22:48:56.489Z
      //    Step 133: JSONL created_at = "2026-12-26T22:48:56Z", .db tag 1 = 22:48:56.093Z, .db tag 8 = 22:49:31.496Z
      const gap3End = Date.parse("2026-12-26T22:48:56.489Z");
      stateDb.recordAccountTimelineTransition(ctx.familyA, gap3End, gap3End - 2_000);
      dbOnlyState.recordAccountTimelineTransition(ctx.familyA, gap3End, gap3End - 2_000);

      // Paired .db has Steps 126 & 133 (NOT Step 67, simulating JSONL-only/absent .db for Step 67!)
      const sessionId = "sess-issue11-live";
      const convDbPath = path.join(tmpDir, "conversations", `${sessionId}.db`);
      fs.mkdirSync(path.dirname(convDbPath), { recursive: true });
      const convDb = new DatabaseSync(convDbPath);
      convDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, created_at_ms INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      convDb
        .prepare("INSERT INTO steps VALUES (?, 15, 3, ?, ?)")
        .run(
          126,
          Date.parse("2026-12-26T21:50:52.998Z"),
          encodeStepMetaBlob({
            createdAtMs: Date.parse("2026-12-26T21:50:52.998Z"),
            completedAtMs: Date.parse("2026-12-26T21:51:01.959Z"),
            directUsage: {
              modelEnum: 1402,
              inputTokens: 229_094,
              outputTokens: 473,
            },
            nonce: "step-126",
          }),
        );
      convDb
        .prepare("INSERT INTO steps VALUES (?, 15, 3, ?, ?)")
        .run(
          133,
          Date.parse("2026-12-26T22:48:56.093Z"),
          encodeStepMetaBlob({
            createdAtMs: Date.parse("2026-12-26T22:48:56.093Z"),
            completedAtMs: Date.parse("2026-12-26T22:49:31.496Z"),
            directUsage: {
              modelEnum: 1402,
              inputTokens: 231_713,
              outputTokens: 3_729,
            },
            nonce: "step-133",
          }),
        );
      convDb.close();

      const transcriptPath = path.join(
        tmpDir,
        "brain",
        sessionId,
        ".system_generated",
        "logs",
        "transcript_full.jsonl",
      );
      fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
      const rows = [
        // Real unobserved gap step mid-idle (20:50:00Z, 8.6m before gap1End) -> MUST stay DROPPED!
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 60,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T20:50:00Z",
          request_id: "req_vrtx_gap_60",
          input_tokens: 150_000,
          output_tokens: 900,
        },
        // Step 67: JSONL-only whole-second 20:58:36Z overlapping gap1End (20:58:36.850Z) -> CAPTURED!
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 67,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T20:58:36Z",
          request_id: "req_vrtx_67",
          input_tokens: 173_028,
          output_tokens: 2_734,
        },
        // Step 126: created .998, gap2End +399ms later, completed +8.6s after -> CAPTURED!
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 126,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:50:52Z",
          request_id: "req_vrtx_126",
          input_tokens: 229_094,
          output_tokens: 473,
        },
        // Step 133: created .093, gap3End +396ms later, completed +35.0s after -> CAPTURED!
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 133,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T22:48:56Z",
          request_id: "req_vrtx_133",
          input_tokens: 231_713,
          output_tokens: 3_729,
        },
      ];
      fs.writeFileSync(
        transcriptPath,
        `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`,
        "utf8",
      );

      const scanRes = await scanTranscriptIncremental({
        stateDb,
        transcriptPath,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(scanRes.bypassDroppedSteps, 1, "Mid-gap step 60 MUST remain isolated");
      assert.equal(scanRes.newScannedStepsCount, 3, "Steps 67, 126, 133 MUST all be captured");
      const totals = stateDb.queryLocalTotalSummary(ctx.familyA);
      assert.equal(totals.stepsCount, 3);
      assert.equal(totals.inputTokens, 173_028 + 229_094 + 231_713);

      // DB-only scan also rescues Steps 126 and 133 via strict tag 8 completion!
      const dbOnlyRes = await scanConversationDbIncremental({
        stateDb: dbOnlyState,
        sessionDbPath: convDbPath,
        sessionId,
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(dbOnlyRes.newScannedStepsCount, 2);
      assert.equal(dbOnlyState.queryLocalTotalSummary(ctx.familyA).inputTokens, 229_094 + 231_713);
    } finally {
      stateDb.close();
      dbOnlyState.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("2. strictly enforces Q25/Q26/Q27 zero-leakage invariants across A->Personal->A, A->B, tag 7 updated_at, pre-enrollment, legacy NULL gaps, and overlapping switches", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-issue11-privacy-"));
    const db = new LocalStateDatabase(path.join(tmpDir, "data"));
    try {
      // (a) Q25 Pre-enrollment: 0ms grace even with secondPrecision + strictCompletedAtMs
      const tEnroll = 1_766_000_000_500;
      db.recordAccountTimelineTransition(ctx.familyA, tEnroll, tEnroll - 1_000);
      assert.equal(
        db.resolveAccountAtTimestamp(tEnroll - 500, ctx.familyA, {
          secondPrecisionTimestamp: true,
          strictCompletedAtMs: tEnroll + 10_000,
        }),
        PERSONAL_BYPASS_ACCOUNT,
        "Pre-enrollment steps must NEVER leak even with secondPrecision & completion after enrollment",
      );

      // (b) Q26 Same-seat >10m gap (A -> Personal -> A while plugin unobserved)
      const gap1End = tEnroll + 15 * 60_000;
      db.recordAccountTimelineTransition(ctx.familyA, gap1End, gap1End - 20_000);

      // Mid-gap Personal step -> DROPPED even with completion after gap!
      assert.equal(
        db.resolveAccountAtTimestamp(tEnroll + 5 * 60_000, ctx.familyA, {
          secondPrecisionTimestamp: true,
          strictCompletedAtMs: gap1End + 5_000,
        }),
        PERSONAL_BYPASS_ACCOUNT,
      );
      // Personal step just outside 3s grace (3_001ms before end_ms) -> DROPPED!
      assert.equal(
        db.resolveAccountAtTimestamp(gap1End - SAME_SEAT_RESUME_RACE_GRACE_MS - 1, ctx.familyA, {
          strictCompletedAtMs: gap1End + 5_000,
        }),
        PERSONAL_BYPASS_ACCOUNT,
      );
      // Personal step 1_500ms before end_ms whose completion was BEFORE end_ms -> DROPPED!
      assert.equal(
        db.resolveAccountAtTimestamp(gap1End - 1_500, ctx.familyA, {
          strictCompletedAtMs: gap1End - 100,
        }),
        PERSONAL_BYPASS_ACCOUNT,
      );
      // Explicit millisecond timestamp 500ms before end_ms WITHOUT strictCompletedAtMs -> DROPPED!
      assert.equal(
        db.resolveAccountAtTimestamp(gap1End - 500, ctx.familyA, {
          secondPrecisionTimestamp: false,
          strictCompletedAtMs: null,
        }),
        PERSONAL_BYPASS_ACCOUNT,
      );

      // (c) .db tag 7 (`updated_at`) touched AFTER gap MUST NEVER rescue a step created before end_ms!
      const sessionId = "sess-tag7-guard";
      const convDbPath = path.join(tmpDir, "conversations", `${sessionId}.db`);
      fs.mkdirSync(path.dirname(convDbPath), { recursive: true });
      const convDb = new DatabaseSync(convDbPath);
      convDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, created_at_ms INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      convDb
        .prepare("INSERT INTO steps VALUES (?, 15, 3, ?, ?)")
        .run(
          1,
          gap1End - 1_500,
          encodeStepMetaBlob({
            createdAtMs: gap1End - 1_500,
            updatedAtMs: gap1End + 15_000, // tag 7 ONLY (NO tag 8!)
            directUsage: { modelEnum: 1402, inputTokens: 80_000, outputTokens: 500 },
          }),
        );
      convDb.close();
      const tpTag7 = path.join(tmpDir, "brain", sessionId, "transcript_full.jsonl");
      fs.mkdirSync(path.dirname(tpTag7), { recursive: true });
      fs.writeFileSync(
        tpTag7,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 1,
          model: "claude-opus-5-5-high",
          created_at: new Date(gap1End - 1_500).toISOString(),
          input_tokens: 80_000,
          output_tokens: 500,
        })}\n`,
        "utf8",
      );
      const tag7Res = await scanTranscriptIncremental({
        stateDb: db,
        transcriptPath: tpTag7,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(tag7Res.bypassDroppedSteps, 1, "tag 7 updated_at MUST NEVER rescue a step across identity_gaps");
      assert.equal(tag7Res.newScannedStepsCount, 0);

      // (d) Q26 Cross-seat >10m gap (Family A -> Family B): same_seat_account is NULL -> 0ms grace!
      const gap2End = gap1End + 15 * 60_000;
      db.recordAccountTimelineTransition(ctx.familyB, gap2End, gap2End - 5_000);
      assert.equal(
        db.resolveAccountAtTimestamp(gap2End - 200, ctx.familyB, {
          secondPrecisionTimestamp: true,
          strictCompletedAtMs: gap2End + 10_000,
        }),
        PERSONAL_BYPASS_ACCOUNT,
        "Cross-seat A->B gap must NEVER rescue steps before end_ms",
      );

      // (e) Personal -> Family A switch (!same): 0ms grace!
      const tPersonal = gap2End + 60_000;
      const tBackToA = tPersonal + 60_000;
      db.recordAccountTimelineTransition(PERSONAL_BYPASS_ACCOUNT, tPersonal);
      db.recordAccountTimelineTransition(ctx.familyA, tBackToA, tBackToA - 1_000);
      assert.equal(
        db.resolveAccountAtTimestamp(tBackToA - 200, ctx.familyA, {
          secondPrecisionTimestamp: true,
          strictCompletedAtMs: tBackToA + 10_000,
        }),
        PERSONAL_BYPASS_ACCOUNT,
        "Personal -> Family switch must NEVER rescue steps before switch timestamp",
      );

      // (f) Backdating sinceMs to 9m59.5s while confirmedAtMs is 10m00.5s MUST STILL create identity_gaps!
      const tAlmost10m = tBackToA + 10 * 60_000 - 500;
      const tOver10m = tBackToA + 10 * 60_000 + 500;
      db.recordAccountTimelineTransition(ctx.familyA, tAlmost10m, tBackToA + 5 * 60_000, tOver10m);
      assert.equal(
        db.resolveAccountAtTimestamp(tBackToA + 5 * 60_000, ctx.familyA),
        PERSONAL_BYPASS_ACCOUNT,
        "confirmedAtMs > 10m must still enforce Q26 identity_gap even when sinceMs is slightly < 10m",
      );

      // (g) Step completing AFTER a subsequent switch to Personal must NOT be rescued!
      const tGapSwitchEnd = tOver10m + 15 * 60_000;
      db.recordAccountTimelineTransition(ctx.familyA, tGapSwitchEnd, tGapSwitchEnd - 2_000);
      db.recordAccountTimelineTransition(PERSONAL_BYPASS_ACCOUNT, tGapSwitchEnd + 5_000);
      assert.equal(
        db.resolveAccountAtTimestamp(tGapSwitchEnd - 400, ctx.familyA, {
          strictCompletedAtMs: tGapSwitchEnd + 10_000,
        }),
        PERSONAL_BYPASS_ACCOUNT,
        "Step completing after switching to personal_bypass must NEVER be attributed to Family A",
      );

      // (h) Legacy pre-upgrade identity_gaps row (same_seat_account = NULL) & overlapping gaps fail closed
      const legacyStart = tGapSwitchEnd + 100_000;
      const legacyEnd = legacyStart + 900_000;
      db.db
        .prepare("INSERT INTO identity_gaps(start_ms, end_ms, same_seat_account) VALUES (?, ?, NULL)")
        .run(legacyStart, legacyEnd);
      db.db
        .prepare("INSERT INTO account_timeline(account_blind_id, since_ms) VALUES (?, ?)")
        .run(ctx.familyA, legacyEnd);
      assert.equal(
        db.resolveAccountAtTimestamp(legacyEnd - 200, ctx.familyA, {
          secondPrecisionTimestamp: true,
          strictCompletedAtMs: legacyEnd + 5_000,
        }),
        PERSONAL_BYPASS_ACCOUNT,
        "Legacy NULL same_seat_account gaps must fail closed",
      );

      // (i) P2 same-second alignment guard: non-whole-second ts (ts % 1000 !== 0) MUST NOT cross a second boundary
      const secGapStart = legacyEnd + 100_000;
      const secGapEnd = Math.floor((secGapStart + 900_000) / 1_000) * 1_000 + 800; // :36.800
      db.db
        .prepare("INSERT INTO identity_gaps(start_ms, end_ms, same_seat_account) VALUES (?, ?, ?)")
        .run(secGapStart, secGapEnd, ctx.familyA);
      db.db
        .prepare("INSERT INTO account_timeline(account_blind_id, since_ms) VALUES (?, ?)")
        .run(ctx.familyA, secGapEnd);
      assert.equal(
        db.resolveAccountAtTimestamp(secGapEnd - 900, ctx.familyA, {
          secondPrecisionTimestamp: true, // :35.900 (NOT whole-second aligned!) vs :36.800
        }),
        PERSONAL_BYPASS_ACCOUNT,
        "Non-whole-second ts (% 1000 !== 0) must NEVER cross second boundary even with secondPrecisionTimestamp: true",
      );
      assert.equal(
        db.resolveAccountAtTimestamp(secGapEnd - 800, ctx.familyA, {
          secondPrecisionTimestamp: true, // :36.000 (whole-second aligned) vs :36.800
        }),
        ctx.familyA,
      );

      // (j) P1 DB-only schema-minimal `steps(idx, step_type, status, metadata)` (NO SQL created_at column!):
      //     Personal/mid-gap step with `tag 1 < gapEnd` and `tag 7 >= gapEnd` (or `tag 8 >= gapEnd` > 3s after tag 1)
      //     MUST use `tag 1` for attribution and remain isolated in PERSONAL_BYPASS_ACCOUNT!
      const minimalDbPath = path.join(tmpDir, "conversations", "sess-minimal-schema.db");
      const minDb = new DatabaseSync(minimalDbPath);
      minDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB);
      `);
      // Step 1: tag 1 = gap1End - 1_500ms, tag 7 (updated_at) = gap1End + 20_000ms (NO tag 8!) -> MUST STAY BYPASSED!
      minDb
        .prepare("INSERT INTO steps VALUES (?, 15, 3, ?)")
        .run(
          1,
          encodeStepMetaBlob({
            createdAtMs: gap1End - 1_500,
            updatedAtMs: gap1End + 20_000,
            directUsage: { modelEnum: 1402, inputTokens: 60_000, outputTokens: 400 },
            nonce: "min-step-1-tag7",
          }),
        );
      // Step 2: mid-gap (tag 1 = tEnroll + 5m), tag 8 (completed_at) = gap1End + 10_000ms -> MUST STAY BYPASSED (>3s)!
      minDb
        .prepare("INSERT INTO steps VALUES (?, 15, 3, ?)")
        .run(
          2,
          encodeStepMetaBlob({
            createdAtMs: tEnroll + 5 * 60_000,
            completedAtMs: gap1End + 10_000,
            directUsage: { modelEnum: 1402, inputTokens: 70_000, outputTokens: 500 },
            nonce: "min-step-2-midgap",
          }),
        );
      // Step 3: step_type=23 compaction with tag 1 = gap1End - 1_500ms, tag 7 = gap1End + 20_000ms -> MUST STAY BYPASSED!
      minDb
        .prepare("INSERT INTO steps VALUES (?, 23, 3, ?)")
        .run(
          3,
          encodeStepMetaBlob({
            createdAtMs: gap1End - 1_500,
            updatedAtMs: gap1End + 20_000,
            directUsage: { modelEnum: 1402, inputTokens: 20_000, outputTokens: 300 },
            nonce: "min-step-3-cp-tag7",
          }),
        );
      minDb.close();
      const minRes = await scanConversationDbIncremental({
        stateDb: db,
        sessionDbPath: minimalDbPath,
        sessionId: "sess-minimal-schema",
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(minRes.bypassDroppedSteps, 3, "All 3 schema-minimal DB-only gap steps must stay isolated");
      assert.equal(minRes.newScannedStepsCount, 0);
    } finally {
      db.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("3. bills verified CANCELED/CANCELLED steps in disjoint #cxN/#cpcxN slots, prevents false merge with DONE retries, preserves v0.9.0 fullRescanned upgrade safety, and matches cold vs incremental parity", async () => {
    const ctx = await createCryptoFixture();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-issue11-canceled-"));
    const incDb = new LocalStateDatabase(path.join(tmpDir, "inc"));
    const coldDb = new LocalStateDatabase(path.join(tmpDir, "cold"));
    const upgDb = new LocalStateDatabase(path.join(tmpDir, "upgrade"));
    try {
      const t0 = Date.parse("2026-12-26T21:00:00Z");
      for (const db of [incDb, coldDb, upgDb]) {
        db.recordAccountTimelineTransition(ctx.familyA, t0 - 60_000);
      }

      const sessionId = "sess-issue11-canceled";
      const tp = path.join(tmpDir, "brain", sessionId, ".system_generated", "logs", "transcript_full.jsonl");
      fs.mkdirSync(path.dirname(tp), { recursive: true });
      const convDbPath = path.join(tmpDir, "conversations", `${sessionId}.db`);
      fs.mkdirSync(path.dirname(convDbPath), { recursive: true });

      // Write stale .db row for step 110 matching the CANCELED attempt (status=5)
      const convDb = new DatabaseSync(convDbPath);
      convDb.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, created_at_ms INTEGER, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      convDb
        .prepare("INSERT INTO steps VALUES (?, 15, 5, ?, ?)")
        .run(
          110,
          Date.parse("2026-12-26T21:34:40Z"),
          encodeStepMetaBlob({
            createdAtMs: Date.parse("2026-12-26T21:34:40Z"),
            completedAtMs: Date.parse("2026-12-26T21:34:42Z"),
            directUsage: {
              modelEnum: 1402,
              inputTokens: 215_192,
              outputTokens: 5,
              thinkingTokens: 300,
              responseTokens: 5,
            },
            nonce: "canceled-110-blob",
          }),
        );
      convDb.close();

      // Batch 1:
      // - Step 108: aborted CANCELED with 0 tokens (even with request_id) -> SKIPPED
      // - Step 109: unverified pre-flight CANCELED (input>0, output=0, NO request_id) -> SKIPPED
      // - Step 109b: RUNNING with non-zero tokens + request_id -> SKIPPED
      // - Step 110: Issue #11 exact CANCELED with req_vrtx_* + 215,192 in + 5 out -> BILLED in 110#cx0!
      // - Step 111: CANCELED with nested usage.request_id + 90,000 in + 0 out (prefill cancel) -> BILLED in 111#cx0!
      // - Step 112: CANCELLED (British) compact JSONL without request_id (50,000 in + 12 out) -> BILLED in 112#cx0!
      // - Step 113: CANCELED with request_id "req_same_113" (later amended to DONE with same request_id) -> 113#cx0
      // - Step 114: CANCELED CHECKPOINT with request_id -> 114#cpcx0
      const batch1 = [
        {
          type: "PLANNER_RESPONSE",
          status: "CANCELED",
          step_index: 108,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:34:00Z",
          request_id: "req_zero_108",
          input_tokens: 0,
          output_tokens: 0,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "CANCELED",
          step_index: 109,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:34:10Z",
          input_tokens: 50_000,
          output_tokens: 0,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "RUNNING",
          step_index: 109,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:34:15Z",
          request_id: "req_running_109",
          input_tokens: 50_000,
          output_tokens: 10,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "CANCELED",
          step_index: 110,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:34:40Z",
          request_id: "req_vrtx_110_cancel",
          input_tokens: 215_192,
          output_tokens: 5,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "CANCELED",
          step_index: 111,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:35:00Z",
          usage: {
            request_id: "req_vrtx_111_nested",
            input_tokens: 90_000,
            output_tokens: 0,
          },
        },
        {
          type: "PLANNER_RESPONSE",
          status: "CANCELLED",
          step_index: 112,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:35:20Z",
          input_tokens: 50_000,
          output_tokens: 12,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "CANCELED",
          step_index: 113,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:35:40Z",
          request_id: "req_same_113",
          input_tokens: 40_000,
          output_tokens: 20,
        },
      ];
      fs.writeFileSync(tp, `${batch1.map((r) => JSON.stringify(r)).join("\n")}\n`, "utf8");

      const scan1 = await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath: tp,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(scan1.newScannedStepsCount, 4, "Expected steps 110#cx0, 111#cx0, 112#cx0, 113#cx0");

      // Batch 2:
      // - Step 110 retried DONE 4s later (within 10s!) with DIFFERENT request_id -> MUST allocate "110" (NOT merge!) and reject stale .db blob from 110#cx0!
      // - Step 112 retried DONE 4s later (within 10s!) with NO request_id -> MUST allocate "112" (NOT merge!)
      // - Step 112 second CANCELED 6s later (NO request_id) -> MUST allocate "112#cx1" (NOT merge into 112#cx0!)
      // - Step 113 amended to DONE with IDENTICAL request_id "req_same_113" (same checkpointEpoch) -> MUST amend "113#cx0" in place (NO double-bill!)
      // - Step 114 CANCELED CHECKPOINT then DONE CHECKPOINT -> disjoint "114#cpcx0" & "114#cp0"!
      const batch2 = [
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 110,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:34:44Z",
          request_id: "req_vrtx_110_retry_done",
          input_tokens: 18_000,
          output_tokens: 1_500,
          cache_read_tokens: 197_000,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 112,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:35:24Z",
          input_tokens: 50_000,
          output_tokens: 900,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "CANCELED",
          step_index: 112,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:35:26Z",
          input_tokens: 50_000,
          output_tokens: 25,
        },
        {
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: 113,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:35:41Z",
          request_id: "req_same_113",
          input_tokens: 40_000,
          output_tokens: 800,
        },
        {
          type: "CHECKPOINT",
          status: "CANCELED",
          step_index: 114,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:36:00Z",
          request_id: "req_cp_cancel_114",
          input_tokens: 10_000,
          output_tokens: 15,
        },
        {
          type: "CHECKPOINT",
          status: "DONE",
          step_index: 114,
          model: "claude-opus-5-5-high",
          created_at: "2026-12-26T21:36:10Z",
          request_id: "req_cp_done_114",
          input_tokens: 10_000,
          output_tokens: 400,
        },
      ];
      fs.appendFileSync(tp, `${batch2.map((r) => JSON.stringify(r)).join("\n")}\n`, "utf8");

      await scanTranscriptIncremental({
        stateDb: incDb,
        transcriptPath: tp,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });

      const incDigests = JSON.parse(
        (
          incDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
            .get() as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;

      assert.ok(incDigests["110#cx0"], "Canceled step 110 must live in 110#cx0");
      assert.ok(incDigests["110"], "Retried DONE step 110 must live in 110");
      assert.notEqual(incDigests["110#cx0"]!.eventId, incDigests["110"]!.eventId);
      assert.equal(
        incDigests["110"]!.thinkingTokens,
        0,
        "Stale .db blob from 110#cx0 (thinking=300) must NOT contaminate retried DONE slot 110",
      );
      assert.equal(incDigests["110"]!.stepFingerprintKind, "strong");

      assert.ok(incDigests["111#cx0"]);
      assert.equal(incDigests["111#cx0"]!.stepFingerprintKind, "strong", "Nested usage.request_id must yield strong fingerprint");

      assert.ok(incDigests["112#cx0"]);
      assert.ok(incDigests["112"]);
      assert.ok(incDigests["112#cx1"]);

      assert.ok(incDigests["113#cx0"]);
      assert.equal(incDigests["113"], undefined, "Identical request_id DONE must amend 113#cx0 in place");
      assert.equal(incDigests["113#cx0"]!.outTokens, 800);

      assert.ok(incDigests["114#cpcx0"]);
      assert.ok(incDigests["114#cp0"]);
      assert.equal(incDigests["114#cpcx0"]!.isCompaction, 1);
      assert.equal(incDigests["114#cp0"]!.isCompaction, 1);

      // Cold full scan parity (without stale .db for 110 so we compare clean JSONL-only state too)
      await scanTranscriptIncremental({
        stateDb: coldDb,
        transcriptPath: tp,
        sessionSqliteDbPath: convDbPath,
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      const coldDigests = JSON.parse(
        (
          coldDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
            .get() as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.deepEqual(Object.keys(incDigests).sort(), Object.keys(coldDigests).sort());
      assert.equal(
        incDigests["113#cx0"]!.eventId,
        coldDigests["113#cx0"]!.eventId,
        "Cold and incremental scans must assign identical eventId for amended 113#cx0",
      );
      assert.equal(
        incDigests["113#cx0"]!.outTokens,
        coldDigests["113#cx0"]!.outTokens,
      );
      assert.equal(
        incDb.queryLocalTotalSummary(ctx.familyA).stepsCount,
        coldDb.queryLocalTotalSummary(ctx.familyA).stepsCount,
      );

      // v0.9.0 -> hotfix fullRescanned upgrade safety:
      // Existing v0.9.0 checkpoint only had DONE step 110 in slot "110" (it skipped CANCELED).
      // On fullRescanned rewrite with CANCELED before DONE at step_index 110, DONE MUST KEEP its rev-0 eventId!
      const upgPath = path.join(tmpDir, "brain", "sess-upgrade-cx", "transcript_full.jsonl");
      fs.mkdirSync(path.dirname(upgPath), { recursive: true });
      const doneRow = {
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 110,
        model: "claude-opus-5-5-high",
        created_at: "2026-12-26T21:34:45Z",
        request_id: "req_done_upg_110",
        input_tokens: 18_000,
        output_tokens: 2_000,
      };
      fs.writeFileSync(upgPath, `${JSON.stringify(doneRow)}\n`, "utf8");
      await scanTranscriptIncremental({
        stateDb: upgDb,
        transcriptPath: upgPath,
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      const origEventId = await computeIdempotentEventId(ctx.devKey, "sess-upgrade-cx", 110);
      const canceledBeforeDone = {
        type: "PLANNER_RESPONSE",
        status: "CANCELED",
        step_index: 110,
        model: "claude-opus-5-5-high",
        created_at: "2026-12-26T21:34:40Z",
        request_id: "req_cancel_upg_110",
        input_tokens: 215_192,
        output_tokens: 5,
      };
      fs.writeFileSync(
        upgPath,
        `${JSON.stringify(canceledBeforeDone)}\n${JSON.stringify(doneRow)}\n`,
        "utf8",
      );
      const upgRes = await scanTranscriptIncremental({
        stateDb: upgDb,
        transcriptPath: upgPath,
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(upgRes.fullRescanned, true);
      const upgDigests = JSON.parse(
        (
          upgDb.db
            .prepare("SELECT step_digests_json FROM scanner_checkpoints LIMIT 1")
            .get() as { step_digests_json: string }
        ).step_digests_json,
      ) as Record<string, StepDigestSnapshot>;
      assert.equal(
        upgDigests["110"]!.eventId,
        origEventId,
        "DONE rev-0 eventId must NOT be hijacked by preceding CANCELED row on fullRescanned",
      );
      assert.ok(upgDigests["110#cx0"]);
      assert.notEqual(upgDigests["110#cx0"]!.eventId, origEventId);

      // Repricing provisional CANCELED step works cleanly without losing #cx0 slot
      const provPath = path.join(tmpDir, "brain", "sess-prov-cx", "transcript_full.jsonl");
      fs.mkdirSync(path.dirname(provPath), { recursive: true });
      fs.writeFileSync(
        provPath,
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "CANCELED",
          step_index: 1,
          model: "claude-future-mystery-9",
          created_at: "2026-12-26T21:40:00Z",
          request_id: "req_prov_cx_1",
          input_tokens: 100_000,
          output_tokens: 10,
        })}\n`,
        "utf8",
      );
      await scanTranscriptIncremental({
        stateDb: upgDb,
        transcriptPath: provPath,
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      const updatedCatalog: PriceCatalogEntry[] = [
        {
          modelPattern: "claude-future-mystery-9",
          bucketGroup: "3p",
          isFlagshipFallback: false,
          inMicroPer1M: 10_000_000,
          outMicroPer1M: 50_000_000,
          cacheReadMicroPer1M: 1_000_000,
          cacheWriteMicroPer1M: 12_500_000,
          effectiveFromMs: 0,
        },
      ];
      const repriced = await upgDb.repriceProvisionalRecords({
        priceCatalog: updatedCatalog,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(repriced.repricedStepsCount, 1);

      // P2: Cold-cache-write CANCELED without request_id (`input_tokens: 0, cache_write_tokens > 0, output_tokens > 0`)
      //     AND metadata.request_id fingerprint parity (strong fingerprint + cross-session fork dedup!)
      const p2DirA = path.join(tmpDir, "p2-a", "brain", "sess-p2-cx", ".system_generated", "logs");
      const p2DirB = path.join(tmpDir, "p2-b", "brain", "sess-p2-cx-fork", ".system_generated", "logs");
      fs.mkdirSync(p2DirA, { recursive: true });
      fs.mkdirSync(p2DirB, { recursive: true });
      const metaReqRow = {
        type: "PLANNER_RESPONSE",
        status: "CANCELED",
        step_index: 1,
        model: "claude-opus-5-5-high",
        created_at: "2026-12-26T21:46:00Z",
        metadata: { request_id: "req_meta_only_115" },
        input_tokens: 100_000,
        output_tokens: 0,
      };
      const coldCacheWriteCanceled = {
        type: "PLANNER_RESPONSE",
        status: "CANCELED",
        step_index: 2,
        model: "claude-opus-5-5-high",
        created_at: "2026-12-26T21:46:10Z",
        input_tokens: 0,
        cache_write_tokens: 215_000,
        output_tokens: 5,
      };
      const coldCacheWriteNoOutputNoReqId = {
        type: "PLANNER_RESPONSE",
        status: "CANCELED",
        step_index: 3,
        model: "claude-opus-5-5-high",
        created_at: "2026-12-26T21:46:20Z",
        input_tokens: 0,
        cache_write_tokens: 215_000,
        output_tokens: 0,
      };
      const forkExtraRow = {
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 4,
        model: "claude-opus-5-5-high",
        created_at: "2026-12-26T21:47:00Z",
        request_id: "req_fork_child_extra",
        input_tokens: 10_000,
        output_tokens: 200,
      };
      fs.writeFileSync(
        path.join(p2DirA, "transcript_full.jsonl"),
        `${[metaReqRow, coldCacheWriteCanceled, coldCacheWriteNoOutputNoReqId]
          .map((r) => JSON.stringify(r))
          .join("\n")}\n`,
        "utf8",
      );
      fs.writeFileSync(
        path.join(p2DirB, "transcript_full.jsonl"),
        `${[metaReqRow, coldCacheWriteCanceled, forkExtraRow]
          .map((r) => JSON.stringify(r))
          .join("\n")}\n`,
        "utf8",
      );
      const p2Res = await scanBrainDirectoryIncremental({
        stateDb: upgDb,
        brainRootDirs: [path.join(tmpDir, "p2-a", "brain"), path.join(tmpDir, "p2-b", "brain")],
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(p2Res.newScannedStepsCount, 4, "Parent: metaReqRow + coldCacheWriteCanceled; Fork: coarse step 2 (distinct session) + forkExtraRow (metaReqRow deduped!)");
      assert.equal(p2Res.deduplicatedStepsCount, 1, "metadata.request_id CANCELED must yield strong fingerprint and deduplicate across fork");
      const p2Cp = upgDb.db
        .prepare("SELECT step_digests_json FROM scanner_checkpoints WHERE session_id = ?")
        .get("sess-p2-cx") as { step_digests_json: string };
      const p2Digs = JSON.parse(p2Cp.step_digests_json) as Record<string, StepDigestSnapshot>;
      assert.equal(p2Digs["1#cx0"]?.stepFingerprintKind, "strong");
      assert.equal(p2Digs["2#cx0"]?.cwTokens, 215_000);
      assert.equal(p2Digs["3#cx0"], undefined);

      // Cross-surface fork dedup prevents double-counting a forked CANCELED step
      const forkDirA = path.join(tmpDir, "fork-a", "brain", "sess-fork-cx", ".system_generated", "logs");
      const forkDirB = path.join(tmpDir, "fork-b", "brain", "sess-fork-cx-copy", ".system_generated", "logs");
      fs.mkdirSync(forkDirA, { recursive: true });
      fs.mkdirSync(forkDirB, { recursive: true });
      const forkedLine = `${JSON.stringify({
        type: "PLANNER_RESPONSE",
        status: "CANCELED",
        step_index: 5,
        model: "claude-opus-5-5-high",
        created_at: "2026-12-26T21:45:00Z",
        request_id: "req_fork_cx_shared",
        input_tokens: 120_000,
        output_tokens: 8,
      })}\n`;
      fs.writeFileSync(path.join(forkDirA, "transcript_full.jsonl"), forkedLine, "utf8");
      fs.writeFileSync(path.join(forkDirB, "transcript_full.jsonl"), forkedLine, "utf8");
      const forkRes = await scanBrainDirectoryIncremental({
        stateDb: upgDb,
        brainRootDirs: [path.join(tmpDir, "fork-a", "brain"), path.join(tmpDir, "fork-b", "brain")],
        fallbackAccountOrBypass: ctx.familyA,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
      });
      assert.equal(forkRes.newScannedStepsCount, 1);
      assert.equal(forkRes.deduplicatedStepsCount, 1);
    } finally {
      incDb.close();
      coldDb.close();
      upgDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("4. runtime.refreshNow() honors HMAC-sealed hookTriggeredAtMs on same-seat >10m idle resume, rejects tampered/stale triggers, and isolates env_headless from unrelated Desktop storage mtime", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-issue11-rt-"));
    const familyId = randomUUID();
    const keys = await deriveFamilyKeys("synthetic-issue11-runtime-key", familyId, 5_000);
    const vault = new InMemoryVaultProvider();
    const kp = await generateDeviceEd25519KeyPair();
    vault.saveFamilyVault(familyId, {
      kMasterRaw: keys.kMasterRaw,
      ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
      createdAtMs: Date.now(),
    });
    const email = "family.resume@example.test";
    const familyBlindId = await computeAccountBlindId(keys.kBlind, email);
    const familyFp = hashLocalIdentityFingerprintSync(email)!;
    const config = LocalConfigSchema.parse({
      schemaVersion: 2,
      familyId,
      deviceId: randomUUID(),
      hubApiBaseUrl: "https://hub.example.test",
      knownFamilyAccountBlindIds: [familyBlindId],
      personalAccountBlindIds: [],
    });

    const pluginDataDir = path.join(tmpDir, "state");
    const appDataDir = path.join(tmpDir, "appdata");
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
    fs.writeFileSync(path.join(pluginDataDir, "config.json"), JSON.stringify(config), "utf8");
    const storageFile = path.join(appDataDir, "Antigravity", "app_storage.json");
    fs.writeFileSync(
      storageFile,
      JSON.stringify({ "agy.onboarding.lastLoginUsername": email }),
      "utf8",
    );

    const mockFetch: typeof globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      if (url.hostname === "127.0.0.1") {
        if (url.pathname.endsWith("/GetUserStatus")) {
          return Response.json({ userStatus: { email } });
        }
        if (url.pathname.endsWith("/RetrieveUserQuotaSummary")) {
          return Response.json({
            response: {
              groups: [{ buckets: [{ bucketId: "3p-5h", remainingFraction: 0.8 }] }],
            },
          });
        }
        return Response.json({});
      }
      if (url.pathname.endsWith("/identity-probe")) {
        return Response.json({
          ok: true,
          accountMatched: true,
          accessPolicy: "authorized",
          serverTimeMs: Date.now(),
        });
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
        });
      }
      return Response.json({ error: "not_found" }, { status: 404 });
    };

    const rt = new FamilyControlRuntime({
      pluginDataDir,
      userHomeDir: tmpDir,
      appDataDir,
      localAppDataDir: tmpDir,
      vaultProvider: vault,
      env: {
        ANTIGRAVITY_LS_ADDRESS: "127.0.0.1:49111",
        ANTIGRAVITY_CSRF_TOKEN: "fixture-csrf",
      },
      fetchImpl: mockFetch,
    });

    try {
      // 1) Initial refresh establishes family seat + local-seal.key
      const first = await rt.refreshNow({ identityOnly: true });
      assert.equal(first.mode, "authorized_family");
      const sealKey = readLocalSealKeySync(pluginDataDir);
      assert.ok(sealKey, "local-seal.key must exist after enrolled refresh");

      // Backdate prior confirmed observation by 15 minutes in local-state.db to simulate >10m idle
      const now0 = Date.now();
      const fifteenMinAgo = now0 - 15 * 60_000;
      const db = new LocalStateDatabase(pluginDataDir);
      try {
        db.db.prepare("UPDATE account_timeline SET since_ms = ? WHERE since_ms > 0").run(fifteenMinAgo);
        db.db
          .prepare("UPDATE identity_observations SET confirmed_ms = ?, storage_ms = ?")
          .run(fifteenMinAgo, fifteenMinAgo - 5_000);
      } finally {
        db.close();
      }

      // Touch app_storage.json (normal Desktop UI write during >10m idle, same email!)
      const uiWriteTime = new Date(now0 - 5_000);
      fs.utimesSync(storageFile, uiWriteTime, uiWriteTime);

      // (a) Forged MAC MUST BE REJECTED (end_ms stays >= probeStartedAtMs, NOT backdated to hookAt!)
      const forgedHookAt = Date.now() - 2_000;
      const beforeForged = Date.now();
      await rt.refreshNow({
        identityOnly: true,
        hookTriggeredAtMs: forgedHookAt,
        hookTriggeredAtMac: "0".repeat(64),
        hookDesktopFpVerified: true,
      });
      const dbCheck1 = new LocalStateDatabase(pluginDataDir);
      try {
        const gap1 = dbCheck1.db
          .prepare("SELECT start_ms, end_ms, same_seat_account FROM identity_gaps ORDER BY end_ms DESC LIMIT 1")
          .get() as { start_ms: number; end_ms: number; same_seat_account: string | null } | undefined;
        assert.ok(gap1, "Expected Q26 identity_gap after >10m idle with changed app_storage.json mtime");
        assert.equal(gap1.same_seat_account, familyBlindId);
        assert.ok(
          gap1.end_ms >= beforeForged,
          `Forged MAC must NOT backdate end_ms (${gap1.end_ms} < ${beforeForged})`,
        );

        // Reset timeline back 15m again to test valid signed hookTriggeredAtMs!
        dbCheck1.db.exec("DELETE FROM identity_gaps; DELETE FROM account_timeline WHERE since_ms > 0; DELETE FROM identity_observations;");
        dbCheck1.recordAccountTimelineTransition(familyBlindId, fifteenMinAgo, fifteenMinAgo - 5_000);
      } finally {
        dbCheck1.close();
      }

      // (b) Valid HMAC-sealed hookTriggeredAtMs (1.5s ago) -> sets end_ms = hookAt!
      const validHookAt = Date.now() - 1_500;
      const validMac = computeStateSealMac(
        sealKey,
        "hook-trigger",
        extractHookTriggerSecurityFields({
          triggeredAtMs: validHookAt,
          accountBlindId: familyBlindId,
          localFingerprint: familyFp,
          desktopFpVerified: true,
        }),
      );
      await rt.refreshNow({
        identityOnly: true,
        hookTriggeredAtMs: validHookAt,
        hookTriggeredAtMac: validMac,
        hookDesktopFpVerified: true,
      });
      const dbCheck2 = new LocalStateDatabase(pluginDataDir);
      try {
        const gap2 = dbCheck2.db
          .prepare("SELECT start_ms, end_ms, same_seat_account FROM identity_gaps ORDER BY end_ms DESC LIMIT 1")
          .get() as { start_ms: number; end_ms: number; same_seat_account: string | null } | undefined;
        assert.ok(gap2);
        assert.equal(gap2.end_ms, validHookAt, "Valid HMAC-sealed hookTriggeredAtMs must set gap end_ms to T_hook");
        assert.equal(gap2.same_seat_account, familyBlindId);
        // Step created 100ms AFTER T_hook is cleanly attributed to familyBlindId!
        assert.equal(dbCheck2.resolveAccountAtTimestamp(validHookAt + 100, familyBlindId), familyBlindId);
        // Step created 5m BEFORE T_hook (unobserved mid-gap) stays isolated!
        assert.equal(
          dbCheck2.resolveAccountAtTimestamp(validHookAt - 5 * 60_000, familyBlindId),
          PERSONAL_BYPASS_ACCOUNT,
        );

        // Reset timeline back 15m again to test stale (>5s) trigger with valid MAC!
        dbCheck2.db.exec("DELETE FROM identity_gaps; DELETE FROM account_timeline WHERE since_ms > 0; DELETE FROM identity_observations;");
        dbCheck2.recordAccountTimelineTransition(familyBlindId, fifteenMinAgo, fifteenMinAgo - 5_000);
      } finally {
        dbCheck2.close();
      }

      // (c) Stale (>5s) hookTriggeredAtMs MUST BE REJECTED even with a valid MAC!
      const staleHookAt = Date.now() - 8_000;
      const staleMac = computeStateSealMac(
        sealKey,
        "hook-trigger",
        extractHookTriggerSecurityFields({
          triggeredAtMs: staleHookAt,
          accountBlindId: familyBlindId,
          localFingerprint: familyFp,
          desktopFpVerified: true,
        }),
      );
      const beforeStale = Date.now();
      await rt.refreshNow({
        identityOnly: true,
        hookTriggeredAtMs: staleHookAt,
        hookTriggeredAtMac: staleMac,
        hookDesktopFpVerified: true,
      });
      const dbCheck3 = new LocalStateDatabase(pluginDataDir);
      try {
        const gap3 = dbCheck3.db
          .prepare("SELECT end_ms FROM identity_gaps ORDER BY end_ms DESC LIMIT 1")
          .get() as { end_ms: number } | undefined;
        assert.ok(gap3 && gap3.end_ms >= beforeStale, "Stale >5s trigger must be rejected even with valid MAC");

        // (d) P1 Fail-closed clamp: on non-Desktop (`hookDesktopFpVerified: false`), if `effectiveIdentityMtimeMs > probeStartedAtMs`
        //     (identity file mutated mid-probe or ahead-of-clock FS mtime), refuse ALL backdating below `nowMs`!
        dbCheck3.db.exec("DELETE FROM identity_gaps; DELETE FROM account_timeline WHERE since_ms > 0; DELETE FROM identity_observations;");
        dbCheck3.recordAccountTimelineTransition(familyBlindId, fifteenMinAgo, fifteenMinAgo - 5_000);
      } finally {
        dbCheck3.close();
      }

      const futureMtime = new Date(Date.now() + 20_000);
      fs.utimesSync(storageFile, futureMtime, futureMtime);
      const validNonDesktopHookAt = Date.now() - 1_500;
      const validNonDesktopMac = computeStateSealMac(
        sealKey,
        "hook-trigger",
        extractHookTriggerSecurityFields({
          triggeredAtMs: validNonDesktopHookAt,
          accountBlindId: familyBlindId,
          localFingerprint: familyFp,
          desktopFpVerified: false,
        }),
      );
      const beforeFutureMtimeCall = Date.now();
      await rt.refreshNow({
        identityOnly: true,
        hookTriggeredAtMs: validNonDesktopHookAt,
        hookTriggeredAtMac: validNonDesktopMac,
        hookDesktopFpVerified: false,
      });
      const dbCheck4 = new LocalStateDatabase(pluginDataDir);
      try {
        const gap4 = dbCheck4.db
          .prepare("SELECT end_ms FROM identity_gaps ORDER BY end_ms DESC LIMIT 1")
          .get() as { end_ms: number } | undefined;
        assert.ok(
          gap4 && gap4.end_ms >= beforeFutureMtimeCall,
          `Non-Desktop effectiveIdentityMtimeMs > probeStartedAtMs must refuse backdating (${gap4?.end_ms} < ${beforeFutureMtimeCall})`,
        );
      } finally {
        dbCheck4.close();
      }
    } finally {
      rt.close();
      keys.zeroizeMasterKey();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("5. env_headless ACP (Orca/T3 Code) with stale closed-Desktop app_storage.json records storage_ms=0 (fail-closed Q26 gap) and honors signed hookTriggeredAtMs on resume", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-issue11-acp-"));
    const familyId = randomUUID();
    const keys = await deriveFamilyKeys("synthetic-issue11-acp-key", familyId, 5_000);
    const vault = new InMemoryVaultProvider();
    const kp = await generateDeviceEd25519KeyPair();
    vault.saveFamilyVault(familyId, {
      kMasterRaw: keys.kMasterRaw,
      ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
      createdAtMs: Date.now(),
    });
    const acpEmail = "family.acp@example.test";
    const staleDesktopEmail = "closed.desktop@example.test";
    const familyBlindId = await computeAccountBlindId(keys.kBlind, acpEmail);
    const acpFp = hashLocalIdentityFingerprintSync(acpEmail)!;
    const pluginDataDir = path.join(tmpDir, "state");
    const appDataDir = path.join(tmpDir, "appdata");
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
    fs.writeFileSync(
      path.join(pluginDataDir, "config.json"),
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
    // Unchanged old Desktop app_storage.json (closed Desktop, no hub_*.json!)
    const desktopStorage = path.join(appDataDir, "Antigravity", "app_storage.json");
    fs.writeFileSync(
      desktopStorage,
      JSON.stringify({ "agy.onboarding.lastLoginUsername": staleDesktopEmail }),
      "utf8",
    );
    const oldDesktopTime = new Date(Date.now() - 60 * 60_000);
    fs.utimesSync(desktopStorage, oldDesktopTime, oldDesktopTime);

    const orcaOrigPluginData = path.join(
      tmpDir,
      ".config",
      "orca",
      "agy-sessions",
      "abcdef0123456789".repeat(2),
      "plugin_data",
      "agy-family-control",
    );
    const rt = new FamilyControlRuntime({
      pluginDataDir,
      userHomeDir: tmpDir,
      appDataDir,
      localAppDataDir: tmpDir,
      vaultProvider: vault,
      env: {
        ANTIGRAVITY_LS_ADDRESS: "127.0.0.1:49112",
        ANTIGRAVITY_CSRF_TOKEN: "acp-csrf",
        AGY_FC_ORIGINAL_PLUGIN_DATA: orcaOrigPluginData,
        SSH_CONNECTION: "127.0.0.1 0 127.0.0.1 0",
      },
      fetchImpl: async (input) => {
        const url = new URL(String(input));
        if (url.hostname === "127.0.0.1") {
          if (url.pathname.endsWith("/GetUserStatus")) {
            return Response.json({ userStatus: { email: acpEmail } });
          }
          return Response.json({});
        }
        if (url.pathname.endsWith("/identity-probe")) {
          return Response.json({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            serverTimeMs: Date.now(),
          });
        }
        return Response.json({ error: "not_found" }, { status: 404 });
      },
    });
    try {
      const first = await rt.refreshNow({ identityOnly: true });
      assert.equal(first.mode, "authorized_family");
      const sealKey = readLocalSealKeySync(pluginDataDir)!;

      // Backdate confirmed observation by 15m; Desktop app_storage.json mtime did NOT change!
      const fifteenMinAgo = Date.now() - 15 * 60_000;
      const db = new LocalStateDatabase(pluginDataDir);
      try {
        const obs = db.db
          .prepare("SELECT storage_ms FROM identity_observations ORDER BY transition_id DESC LIMIT 1")
          .get() as { storage_ms: number } | undefined;
        assert.equal(
          obs?.storage_ms,
          0,
          "env_headless ACP must record storage_ms=0 instead of borrowing unrelated Desktop app_storage.json mtime",
        );
        db.db.prepare("UPDATE account_timeline SET since_ms = ? WHERE since_ms > 0").run(fifteenMinAgo);
        db.db.prepare("UPDATE identity_observations SET confirmed_ms = ?").run(fifteenMinAgo);
      } finally {
        db.close();
      }

      const hookAt = Date.now() - 1_200;
      const hookMac = computeStateSealMac(
        sealKey,
        "hook-trigger",
        extractHookTriggerSecurityFields({
          triggeredAtMs: hookAt,
          accountBlindId: familyBlindId,
          localFingerprint: acpFp,
          desktopFpVerified: false,
        }),
      );
      await rt.refreshNow({
        identityOnly: true,
        hookTriggeredAtMs: hookAt,
        hookTriggeredAtMac: hookMac,
        hookDesktopFpVerified: false,
      });

      const dbAfter = new LocalStateDatabase(pluginDataDir);
      try {
        const gap = dbAfter.db
          .prepare("SELECT start_ms, end_ms, same_seat_account FROM identity_gaps ORDER BY end_ms DESC LIMIT 1")
          .get() as { start_ms: number; end_ms: number; same_seat_account: string | null } | undefined;
        assert.ok(gap, "Unobserved >10m env_headless ACP idle must still create fail-closed Q26 gap");
        assert.equal(gap.same_seat_account, familyBlindId);
        assert.equal(gap.end_ms, hookAt, "Signed hookTriggeredAtMs must close env_headless ACP gap at T_hook");
        assert.equal(dbAfter.resolveAccountAtTimestamp(hookAt - 5 * 60_000, familyBlindId), PERSONAL_BYPASS_ACCOUNT);
        assert.equal(dbAfter.resolveAccountAtTimestamp(hookAt + 50, familyBlindId), familyBlindId);
      } finally {
        dbAfter.close();
      }
    } finally {
      rt.close();
      keys.zeroizeMasterKey();
      safeRemoveRecursiveSync(tmpDir);
    }
  });
});
