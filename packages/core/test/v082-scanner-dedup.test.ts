import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  calibrateSessionFromSqlite,
  compareCandidateSessionSources,
  computeAccountBlindId,
  computeMetadataBlobDigest,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  discoverAntigravityUsageRoots,
  encodeCompactionCheckpointBlob,
  encodeStepDirectUsageMetadataBlob,
  extractStepsFromConversationSqlite,
  formatStepFingerprint,
  generateFamilyPasskey,
  LocalStateDatabase,
  openReadOnlyDatabase,
  safeRemoveRecursiveSync,
  scanBrainDirectoryIncremental,
  scanConversationDbIncremental,
  scanTranscriptIncremental,
  SQLITE_READ_BUSY_TIMEOUT_MS,
  SyncCoverageReportSchema,
  type AntigravityUsageRoot,
} from "../src/index.ts";

/**
 * Appends an opaque protobuf string field (tag 25, wireType 2) to a valid direct-usage
 * metadata blob so tests can simulate real Antigravity step metadata carrying distinct
 * request/turn provenance even when model, timestamp, and token counts are similar.
 */
function encodeStepMetaWithNonce(input: {
  modelEnum?: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  thinkingTokens?: number;
  timestampMs: number;
  nonce?: string;
}): Uint8Array {
  const base = encodeStepDirectUsageMetadataBlob({
    modelEnum: input.modelEnum ?? 1026,
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    cacheReadTokens: input.cacheReadTokens ?? 0,
    thinkingTokens: input.thinkingTokens ?? 0,
    timestampMs: input.timestampMs,
  });
  if (!input.nonce) return base;
  const nonceBytes = Buffer.from(input.nonce, "utf8");
  // Tag 25, wireType 2 => (25 << 3) | 2 = 202 = 0xCA 0x01
  const extra = Buffer.allocUnsafe(3 + nonceBytes.length);
  extra[0] = 0xca;
  extra[1] = 0x01;
  extra[2] = nonceBytes.length;
  nonceBytes.copy(extra, 3);
  const out = new Uint8Array(base.byteLength + extra.byteLength);
  out.set(base, 0);
  out.set(extra, base.byteLength);
  return out;
}

interface SqliteStepRowSpec {
  idx: number;
  stepType?: number;
  status?: number | null;
  createdAtMs: number;
  metadata: Uint8Array;
}

function writeConversationDb(
  dbPath: string,
  steps: readonly SqliteStepRowSpec[],
  opts?: { walMode?: boolean },
): void {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath, { open: true });
  try {
    if (opts?.walMode) {
      db.exec("PRAGMA journal_mode = WAL;");
    }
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
    const stmt = db.prepare(
      "INSERT OR REPLACE INTO steps (idx, step_type, status, created_at_ms, metadata) VALUES (?, ?, ?, ?, ?)",
    );
    for (const st of steps) {
      stmt.run(
        st.idx,
        st.stepType ?? 15,
        st.status === undefined ? 3 : st.status,
        st.createdAtMs,
        st.metadata,
      );
    }
    if (opts?.walMode) {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    }
  } finally {
    db.close();
  }
}

async function createTestCryptoContext() {
  const familyId = "00000000-0000-4000-8000-000000000820";
  const deviceId = "11111111-2222-4333-8444-555555550820";
  const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 5_000);
  const familyBlindId = await computeAccountBlindId(
    keys.kBlind,
    "family.member@example.com",
  );
  const devKey = await deriveDevicePseudonymKey(keys.kSess, deviceId);
  return {
    familyId,
    deviceId,
    familyBlindId,
    devKey,
    kE2ee: keys.kE2ee,
    zeroize: () => keys.zeroizeMasterKey(),
  };
}

function makeSurfaceRoot(
  baseTmp: string,
  surface: "desktop" | "ide" | "cli",
): AntigravityUsageRoot {
  const folder =
    surface === "desktop"
      ? "antigravity"
      : surface === "ide"
        ? "antigravity-ide"
        : "antigravity-cli";
  const baseDir = path.join(baseTmp, ".gemini", folder);
  const brainDir = path.join(baseDir, "brain");
  const conversationsDir = path.join(baseDir, "conversations");
  fs.mkdirSync(brainDir, { recursive: true });
  fs.mkdirSync(conversationsDir, { recursive: true });
  return {
    source: surface,
    surface,
    rootId: surface === "desktop" ? "default" : surface,
    baseDir,
    brainDir,
    conversationsDir,
  };
}

describe("1. SQLite Step Fingerprinting, step_type=23 Billed Compaction & Read-Only Safety", () => {
  it("computes deterministic sha256(rawMetadataBlob).base64url.slice(0,22):ordinal and preserves repeated identical turns", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-fp-"));
    try {
      const dbPath = path.join(tmpDir, "session-repeat.db");
      const t0 = Date.parse("2026-12-18T10:00:00Z");
      const blobA = encodeStepMetaWithNonce({
        modelEnum: 1026,
        inputTokens: 12_000,
        outputTokens: 600,
        cacheReadTokens: 4_000,
        timestampMs: t0 + 1_000,
        nonce: "turn-A",
      });
      const blobB = encodeStepMetaWithNonce({
        modelEnum: 1018,
        inputTokens: 5_000,
        outputTokens: 300,
        timestampMs: t0 + 2_000,
        nonce: "turn-B",
      });
      const expectedDigestA = createHash("sha256")
        .update(blobA)
        .digest("base64url")
        .slice(0, 22);
      const expectedDigestB = createHash("sha256")
        .update(blobB)
        .digest("base64url")
        .slice(0, 22);
      assert.equal(computeMetadataBlobDigest(blobA), expectedDigestA);
      assert.equal(expectedDigestA.length, 22);

      // Insert TWO genuinely identical turns (`blobA` at idx=1 and idx=2) + distinct `blobB` at idx=3
      writeConversationDb(dbPath, [
        { idx: 1, stepType: 15, status: 3, createdAtMs: t0 + 1_000, metadata: blobA },
        { idx: 2, stepType: 15, status: 3, createdAtMs: t0 + 1_000, metadata: blobA },
        { idx: 3, stepType: 15, status: 5, createdAtMs: t0 + 2_000, metadata: blobB },
      ]);

      const extracted = extractStepsFromConversationSqlite(dbPath);
      assert.equal(extracted.ok, true);
      assert.equal(extracted.steps.length, 3);
      assert.equal(extracted.steps[0]?.stepBlobDigest, expectedDigestA);
      assert.equal(
        extracted.steps[0]?.stepFingerprint,
        formatStepFingerprint(expectedDigestA, 0),
      );
      assert.equal(
        extracted.steps[1]?.stepFingerprint,
        formatStepFingerprint(expectedDigestA, 1),
      );
      assert.equal(
        extracted.steps[2]?.stepFingerprint,
        formatStepFingerprint(expectedDigestB, 0),
      );

      // Verify Tier-B `calibrateSessionFromSqlite` matches the exact same fingerprints
      const cal = calibrateSessionFromSqlite(dbPath);
      assert.equal(cal.calibrated, true);
      assert.equal(cal.stepFingerprints?.get(1), `${expectedDigestA}:0`);
      assert.equal(cal.stepFingerprints?.get(2), `${expectedDigestA}:1`);
      assert.equal(cal.stepFingerprints?.get(3), `${expectedDigestB}:0`);
    } finally {
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("extracts billed step_type=23 compaction LLM steps alongside legacy checkpoint compactionTokensTotal", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-s23-"));
    try {
      const dbPath = path.join(tmpDir, "session-compact.db");
      const t0 = Date.parse("2026-12-18T10:05:00Z");
      const mainBlob = encodeStepMetaWithNonce({
        modelEnum: 1035,
        inputTokens: 15_000,
        outputTokens: 900,
        timestampMs: t0 + 1_000,
        nonce: "main-1",
      });
      const billedCompactionBlob = encodeStepMetaWithNonce({
        modelEnum: 1018,
        inputTokens: 40_000,
        outputTokens: 1_200,
        cacheReadTokens: 10_000,
        timestampMs: t0 + 2_000,
        nonce: "compact-llm-23",
      });
      const legacyCheckpointBlob = encodeCompactionCheckpointBlob(6_400);

      writeConversationDb(dbPath, [
        { idx: 1, stepType: 15, status: 3, createdAtMs: t0 + 1_000, metadata: mainBlob },
        { idx: 2, stepType: 23, status: 3, createdAtMs: t0 + 2_000, metadata: billedCompactionBlob },
        { idx: 3, stepType: 23, status: 3, createdAtMs: t0 + 3_000, metadata: legacyCheckpointBlob },
      ]);

      const extracted = extractStepsFromConversationSqlite(dbPath);
      assert.equal(extracted.ok, true);
      assert.equal(extracted.steps.length, 2, "Expected step_type=15 AND billed step_type=23");
      assert.equal(extracted.steps[0]?.stepType, 15);
      assert.equal(extracted.steps[1]?.stepType, 23);
      assert.equal(extracted.steps[1]?.inputTokens, 40_000);
      assert.equal(extracted.steps[1]?.outputTokens, 1_200);
      assert.equal(
        extracted.steps[1]?.stepFingerprint,
        `${computeMetadataBlobDigest(billedCompactionBlob)}:0`,
      );
      assert.equal(extracted.compactionTokensTotal, 6_400);
    } finally {
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("opens SQLite strictly read-only with busy_timeout=5000 and NEVER creates -wal/-shm files on cold DBs", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-ro-"));
    try {
      const dbPath = path.join(tmpDir, "cold-wal-header.db");
      const t0 = Date.parse("2026-12-18T10:10:00Z");
      const blob = encodeStepMetaWithNonce({
        modelEnum: 1026,
        inputTokens: 9_000,
        outputTokens: 500,
        timestampMs: t0,
        nonce: "ro-check",
      });
      // Create a DB with WAL mode persisted in its header, then cleanly closed (so no -wal/-shm on disk)
      writeConversationDb(
        dbPath,
        [{ idx: 1, stepType: 15, status: 3, createdAtMs: t0, metadata: blob }],
        { walMode: true },
      );
      assert.deepEqual(fs.readdirSync(tmpDir), ["cold-wal-header.db"]);

      const timeoutSeen = openReadOnlyDatabase(dbPath, (db) => {
        const row = db.prepare("PRAGMA busy_timeout").get() as { timeout?: number } | undefined;
        const rows = db.prepare("SELECT idx FROM steps").all();
        assert.equal(rows.length, 1);
        return Number(row?.timeout ?? 0);
      });
      assert.equal(timeoutSeen, SQLITE_READ_BUSY_TIMEOUT_MS);
      assert.equal(SQLITE_READ_BUSY_TIMEOUT_MS, 5_000);

      const extracted = extractStepsFromConversationSqlite(dbPath);
      assert.equal(extracted.ok, true);
      assert.equal(extracted.steps.length, 1);

      // Verify ZERO `-wal` or `-shm` sidecar files were created on disk!
      const filesAfter = fs.readdirSync(tmpDir);
      assert.deepEqual(filesAfter, ["cold-wal-header.db"]);
    } finally {
      safeRemoveRecursiveSync(tmpDir);
    }
  });
});

describe("2. Deterministic OS-Independent Candidate Sorting (including Linux birthtimeMs === 0)", () => {
  it("enforces exact 6-tuple order: knownOwner -> birthtime(>0) -> earliestStepTs -> stepCount -> mtime -> canonicalKey", () => {
    const items = [
      {
        label: "cli-copy-5-steps",
        alreadyKnownOwner: false,
        birthtimeMs: 0, // Linux birthtimeMs === 0
        earliestStepTsMs: 1_000,
        stepCount: 5,
        mtimeMs: 2_000,
        canonicalKey: "cli:cli:s1",
      },
      {
        label: "desktop-parent-3-steps",
        alreadyKnownOwner: false,
        birthtimeMs: 0, // Linux birthtimeMs === 0
        earliestStepTsMs: 1_000,
        stepCount: 3,
        mtimeMs: 3_000,
        canonicalKey: "desktop:default:s1",
      },
      {
        label: "known-owner-first",
        alreadyKnownOwner: true,
        birthtimeMs: 0,
        earliestStepTsMs: 9_000,
        stepCount: 10,
        mtimeMs: 9_000,
        canonicalKey: "z:known",
      },
      {
        label: "positive-birthtime-beats-zero",
        alreadyKnownOwner: false,
        birthtimeMs: 5_000,
        earliestStepTsMs: 5_000,
        stepCount: 8,
        mtimeMs: 5_000,
        canonicalKey: "ide:ide:s2",
      },
    ];

    const sorted = [...items].sort(compareCandidateSessionSources);
    assert.deepEqual(
      sorted.map((x) => x.label),
      [
        "known-owner-first",
        "positive-birthtime-beats-zero",
        "desktop-parent-3-steps",
        "cli-copy-5-steps",
      ],
    );

    // Verify tie-breaking down to mtime and canonicalKey when all earlier fields tie
    const tied = [
      {
        alreadyKnownOwner: false,
        birthtimeMs: 0,
        earliestStepTsMs: 1_000,
        stepCount: 3,
        mtimeMs: 5_000,
        canonicalKey: "b-key",
      },
      {
        alreadyKnownOwner: false,
        birthtimeMs: 0,
        earliestStepTsMs: 1_000,
        stepCount: 3,
        mtimeMs: 5_000,
        canonicalKey: "a-key",
      },
      {
        alreadyKnownOwner: false,
        birthtimeMs: 0,
        earliestStepTsMs: 1_000,
        stepCount: 3,
        mtimeMs: 4_000,
        canonicalKey: "z-key",
      },
    ];
    tied.sort(compareCandidateSessionSources);
    assert.deepEqual(
      tied.map((x) => x.canonicalKey),
      ["z-key", "a-key", "b-key"],
    );
  });
});

describe("3. Unified Cross-Surface Fork + Cross-Endpoint Copy Dedup Matrix (Exact 7 / 3 / 5 / 5)", () => {
  it("Case 1 (Fork 3 -> 5 -> 7): counts exact 7 steps on Desktop, IDE, CLI, and cross-surface forks regardless of scan order or Linux birthtime=0", async () => {
    const ctx = await createTestCryptoContext();
    try {
      const t0 = Date.parse("2026-12-18T11:00:00Z");
      const all7Steps: SqliteStepRowSpec[] = Array.from({ length: 7 }, (_, i) => ({
        idx: i + 1,
        stepType: 15,
        status: 3,
        createdAtMs: t0 + (i + 1) * 1_000,
        metadata: encodeStepMetaWithNonce({
          modelEnum: 1026,
          inputTokens: 10_000 + i * 500,
          outputTokens: 500 + i * 50,
          cacheReadTokens: 2_000,
          timestampMs: t0 + (i + 1) * 1_000,
          nonce: `fork-step-${i + 1}`,
        }),
      }));

      // Test single-surface forks on Desktop, IDE, and CLI PLUS cross-surface fork chain (Desktop -> IDE -> CLI)
      const scenarios: Array<{
        name: string;
        surfaces: ["desktop" | "ide" | "cli", "desktop" | "ide" | "cli", "desktop" | "ide" | "cli"];
        order: readonly ("desktop" | "ide" | "cli")[];
        simulateZeroBirthtime: boolean;
      }> = [
        { name: "desktop-only-fork", surfaces: ["desktop", "desktop", "desktop"], order: ["desktop", "ide", "cli"], simulateZeroBirthtime: true },
        { name: "ide-only-fork", surfaces: ["ide", "ide", "ide"], order: ["ide", "desktop", "cli"], simulateZeroBirthtime: true },
        { name: "cli-only-fork", surfaces: ["cli", "cli", "cli"], order: ["cli", "desktop", "ide"], simulateZeroBirthtime: true },
        { name: "cross-surface-forward", surfaces: ["desktop", "ide", "cli"], order: ["desktop", "ide", "cli"], simulateZeroBirthtime: true },
        { name: "cross-surface-reversed", surfaces: ["desktop", "ide", "cli"], order: ["cli", "ide", "desktop"], simulateZeroBirthtime: true },
        { name: "cross-surface-native-birthtime", surfaces: ["desktop", "ide", "cli"], order: ["cli", "desktop", "ide"], simulateZeroBirthtime: false },
      ];

      for (const sc of scenarios) {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `agy-v082-c1-${sc.name}-`));
        const stateDb = new LocalStateDatabase(path.join(tmpDir, "plugin-data"));
        try {
          stateDb.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);
          const rootsBySurface = {
            desktop: makeSurfaceRoot(tmpDir, "desktop"),
            ide: makeSurfaceRoot(tmpDir, "ide"),
            cli: makeSurfaceRoot(tmpDir, "cli"),
          };

          // Write fork7 FIRST on disk to prove sorting doesn't depend on filesystem creation order under Linux birthtime=0!
          writeConversationDb(
            path.join(rootsBySurface[sc.surfaces[2]].conversationsDir, "sess-fork-7.db"),
            all7Steps.slice(0, 7),
          );
          writeConversationDb(
            path.join(rootsBySurface[sc.surfaces[1]].conversationsDir, "sess-fork-5.db"),
            all7Steps.slice(0, 5),
          );
          writeConversationDb(
            path.join(rootsBySurface[sc.surfaces[0]].conversationsDir, "sess-parent-3.db"),
            all7Steps.slice(0, 3),
          );

          const orderedRoots = sc.order.map((s) => rootsBySurface[s]);
          const res = await scanBrainDirectoryIncremental({
            stateDb,
            brainRootDirs: orderedRoots.map((r) => r.brainDir),
            usageRoots: orderedRoots,
            fallbackAccountOrBypass: ctx.familyBlindId,
            familyId: ctx.familyId,
            devicePseudonymKey: ctx.devKey,
            kE2ee: ctx.kE2ee,
            nowMs: t0 + 60_000,
            simulateZeroBirthtime: sc.simulateZeroBirthtime,
          });

          assert.equal(res.scanCompleted, true, sc.name);
          assert.equal(res.usageThroughAtMs, t0 + 60_000, sc.name);
          assert.deepEqual(res.scannedSurfaces, ["desktop", "ide", "cli"], sc.name);
          assert.equal(res.newScannedStepsCount, 7, `${sc.name}: expected 7 new steps`);
          assert.equal(
            stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount,
            7,
            `${sc.name}: expected 7 rollup steps`,
          );
          assert.equal(
            stateDb.countPendingOutboundEvents(ctx.familyBlindId),
            7,
            `${sc.name}: expected 7 outbound events`,
          );
          assert.equal(res.deduplicatedStepsCount, 8, `${sc.name}: 3 + 5 inherited steps deduplicated`);

          // Under simulated Linux birthtimeMs=0, verify parent-first ownership (`sess-parent-3` owns steps 1..3!)
          if (sc.simulateZeroBirthtime) {
            const fp1 = `blob:${computeMetadataBlobDigest(all7Steps[0]!.metadata)}:0`;
            const fp4 = `blob:${computeMetadataBlobDigest(all7Steps[3]!.metadata)}:0`;
            const fp6 = `blob:${computeMetadataBlobDigest(all7Steps[5]!.metadata)}:0`;
            const owners = stateDb.queryStepFingerprintOwners([fp1, fp4, fp6]);
            assert.equal(owners.get(fp1)?.ownerSessionId, "sess-parent-3", sc.name);
            assert.equal(owners.get(fp4)?.ownerSessionId, "sess-fork-5", sc.name);
            assert.equal(owners.get(fp6)?.ownerSessionId, "sess-fork-7", sc.name);
          }

          // Rescan idempotency (O(1) skip AND forced mtime touch!)
          const res2 = await scanBrainDirectoryIncremental({
            stateDb,
            brainRootDirs: orderedRoots.map((r) => r.brainDir),
            usageRoots: orderedRoots,
            fallbackAccountOrBypass: ctx.familyBlindId,
            familyId: ctx.familyId,
            devicePseudonymKey: ctx.devKey,
            kE2ee: ctx.kE2ee,
            nowMs: t0 + 70_000,
            simulateZeroBirthtime: sc.simulateZeroBirthtime,
          });
          assert.equal(res2.skippedO1Count, 3, sc.name);
          assert.equal(res2.newScannedStepsCount, 0, sc.name);
          assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 7, sc.name);

          // Touch mtime on all 3 DBs to bypass O(1) cache -> still 0 new steps!
          const futureSec = (t0 + 120_000) / 1000;
          fs.utimesSync(path.join(rootsBySurface[sc.surfaces[0]].conversationsDir, "sess-parent-3.db"), futureSec, futureSec);
          fs.utimesSync(path.join(rootsBySurface[sc.surfaces[1]].conversationsDir, "sess-fork-5.db"), futureSec, futureSec);
          fs.utimesSync(path.join(rootsBySurface[sc.surfaces[2]].conversationsDir, "sess-fork-7.db"), futureSec, futureSec);
          const res3 = await scanBrainDirectoryIncremental({
            stateDb,
            brainRootDirs: orderedRoots.map((r) => r.brainDir),
            usageRoots: orderedRoots,
            fallbackAccountOrBypass: ctx.familyBlindId,
            familyId: ctx.familyId,
            devicePseudonymKey: ctx.devKey,
            kE2ee: ctx.kE2ee,
            nowMs: t0 + 130_000,
            simulateZeroBirthtime: sc.simulateZeroBirthtime,
          });
          assert.equal(res3.newScannedStepsCount, 0, `${sc.name}: forced rescan must be idempotent`);
          assert.equal(res3.upsertedQueueEvents, 0, sc.name);
          assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 7, sc.name);
        } finally {
          stateDb.close();
          safeRemoveRecursiveSync(tmpDir);
        }
      }
    } finally {
      ctx.zeroize();
    }
  });

  it("Case 2 (Desktop 3 full-copied to CLI) & Case 3 (Desktop 3 copied to CLI + 2 new CLI): exact 3 and 5 steps across BOTH scan orders", async () => {
    const ctx = await createTestCryptoContext();
    try {
      const t0 = Date.parse("2026-12-18T12:00:00Z");
      const base3: SqliteStepRowSpec[] = Array.from({ length: 3 }, (_, i) => ({
        idx: i + 1,
        stepType: 15,
        status: 3,
        createdAtMs: t0 + (i + 1) * 1_000,
        metadata: encodeStepMetaWithNonce({
          modelEnum: 1035,
          inputTokens: 8_000 + i * 200,
          outputTokens: 400 + i * 40,
          timestampMs: t0 + (i + 1) * 1_000,
          nonce: `desktop-origin-${i + 1}`,
        }),
      }));
      const cliExtra2: SqliteStepRowSpec[] = Array.from({ length: 2 }, (_, j) => ({
        idx: 4 + j,
        stepType: 15,
        status: 3,
        createdAtMs: t0 + (4 + j) * 1_000,
        metadata: encodeStepMetaWithNonce({
          modelEnum: 1035,
          inputTokens: 9_000 + j * 300,
          outputTokens: 500 + j * 60,
          timestampMs: t0 + (4 + j) * 1_000,
          nonce: `cli-added-${j + 1}`,
        }),
      }));

      for (const order of [["desktop", "cli"], ["cli", "desktop"]] as const) {
        for (const simulateZeroBirthtime of [false, true]) {
          // Case 2: Desktop 3 full-copied to CLI (same sessionId) -> exact 3 steps!
          const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-c2-"));
          const db2 = new LocalStateDatabase(path.join(tmp2, "plugin-data"));
          try {
            db2.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);
            const desktop = makeSurfaceRoot(tmp2, "desktop");
            const cli = makeSurfaceRoot(tmp2, "cli");
            writeConversationDb(path.join(desktop.conversationsDir, "sess-copied.db"), base3);
            writeConversationDb(path.join(cli.conversationsDir, "sess-copied.db"), base3);

            const roots = order[0] === "desktop" ? [desktop, cli] : [cli, desktop];
            const res = await scanBrainDirectoryIncremental({
              stateDb: db2,
              brainRootDirs: roots.map((r) => r.brainDir),
              usageRoots: roots,
              fallbackAccountOrBypass: ctx.familyBlindId,
              familyId: ctx.familyId,
              devicePseudonymKey: ctx.devKey,
              kE2ee: ctx.kE2ee,
              nowMs: t0 + 30_000,
              simulateZeroBirthtime,
            });
            assert.equal(res.newScannedStepsCount, 3, `Case 2 (${order.join(",")}, zeroBirth=${simulateZeroBirthtime})`);
            assert.equal(res.deduplicatedStepsCount, 3);
            assert.equal(db2.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 3);
            assert.equal(db2.countPendingOutboundEvents(ctx.familyBlindId), 3);
          } finally {
            db2.close();
            safeRemoveRecursiveSync(tmp2);
          }

          // Case 3: Desktop 3 copied to CLI + 2 new CLI steps (same sessionId) -> exact 5 steps!
          const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-c3-"));
          const db3 = new LocalStateDatabase(path.join(tmp3, "plugin-data"));
          try {
            db3.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);
            const desktop = makeSurfaceRoot(tmp3, "desktop");
            const cli = makeSurfaceRoot(tmp3, "cli");
            // Create CLI (5 steps) BEFORE Desktop (3 steps) to also stress reversed NTFS birthtimes!
            writeConversationDb(
              path.join(cli.conversationsDir, "sess-continued.db"),
              [...base3, ...cliExtra2],
            );
            writeConversationDb(
              path.join(desktop.conversationsDir, "sess-continued.db"),
              base3,
            );

            const roots = order[0] === "desktop" ? [desktop, cli] : [cli, desktop];
            const res = await scanBrainDirectoryIncremental({
              stateDb: db3,
              brainRootDirs: roots.map((r) => r.brainDir),
              usageRoots: roots,
              fallbackAccountOrBypass: ctx.familyBlindId,
              familyId: ctx.familyId,
              devicePseudonymKey: ctx.devKey,
              kE2ee: ctx.kE2ee,
              nowMs: t0 + 40_000,
              simulateZeroBirthtime,
            });
            assert.equal(res.newScannedStepsCount, 5, `Case 3 (${order.join(",")}, zeroBirth=${simulateZeroBirthtime})`);
            assert.equal(res.deduplicatedStepsCount, 3);
            assert.equal(db3.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 5);
            assert.equal(db3.countPendingOutboundEvents(ctx.familyBlindId), 5);

            // Also verify divergence safety: if Desktop NOW adds its OWN distinct step at idx=4,
            // it MUST NOT overwrite CLI's idx=4 outbound event (immutable event_id_seed prevents collision)!
            const desktopDivergedStep4: SqliteStepRowSpec = {
              idx: 4,
              stepType: 15,
              status: 3,
              createdAtMs: t0 + 50_000,
              metadata: encodeStepMetaWithNonce({
                modelEnum: 1026,
                inputTokens: 11_111,
                outputTokens: 777,
                timestampMs: t0 + 50_000,
                nonce: "desktop-diverged-step-4",
              }),
            };
            const desktopDbPath = path.join(desktop.conversationsDir, "sess-continued.db");
            writeConversationDb(desktopDbPath, [desktopDivergedStep4]);
            const bumpSec = (Date.now() + 2_000) / 1000;
            fs.utimesSync(desktopDbPath, bumpSec, bumpSec);
            const resDiv = await scanBrainDirectoryIncremental({
              stateDb: db3,
              brainRootDirs: roots.map((r) => r.brainDir),
              usageRoots: roots,
              fallbackAccountOrBypass: ctx.familyBlindId,
              familyId: ctx.familyId,
              devicePseudonymKey: ctx.devKey,
              kE2ee: ctx.kE2ee,
              nowMs: t0 + 60_000,
              simulateZeroBirthtime,
            });
            assert.equal(resDiv.newScannedStepsCount, 1);
            assert.equal(db3.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 6);
            assert.equal(db3.countPendingOutboundEvents(ctx.familyBlindId), 6);
          } finally {
            db3.close();
            safeRemoveRecursiveSync(tmp3);
          }
        }
      }

      // Incremental Case 3 (Scan 1 Desktop 3 -> copy to CLI + 2 new -> Scan 2 = 5, AND reversed Scan 1 CLI 5 -> Desktop 3 appears -> Scan 2 = 5)
      for (const seq of ["desktop-then-cli", "cli-then-desktop"] as const) {
        const tmpInc = fs.mkdtempSync(path.join(os.tmpdir(), `agy-v082-c3-${seq}-`));
        const dbInc = new LocalStateDatabase(path.join(tmpInc, "plugin-data"));
        try {
          dbInc.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);
          const desktop = makeSurfaceRoot(tmpInc, "desktop");
          const cli = makeSurfaceRoot(tmpInc, "cli");
          if (seq === "desktop-then-cli") {
            writeConversationDb(path.join(desktop.conversationsDir, "sess-inc.db"), base3);
            const s1 = await scanBrainDirectoryIncremental({
              stateDb: dbInc,
              brainRootDirs: [desktop.brainDir, cli.brainDir],
              usageRoots: [desktop, cli],
              fallbackAccountOrBypass: ctx.familyBlindId,
              familyId: ctx.familyId,
              devicePseudonymKey: ctx.devKey,
              kE2ee: ctx.kE2ee,
              nowMs: t0 + 10_000,
              simulateZeroBirthtime: true,
            });
            assert.equal(s1.newScannedStepsCount, 3);
            writeConversationDb(
              path.join(cli.conversationsDir, "sess-inc.db"),
              [...base3, ...cliExtra2],
            );
            const s2 = await scanBrainDirectoryIncremental({
              stateDb: dbInc,
              brainRootDirs: [desktop.brainDir, cli.brainDir],
              usageRoots: [desktop, cli],
              fallbackAccountOrBypass: ctx.familyBlindId,
              familyId: ctx.familyId,
              devicePseudonymKey: ctx.devKey,
              kE2ee: ctx.kE2ee,
              nowMs: t0 + 20_000,
              simulateZeroBirthtime: true,
            });
            assert.equal(s2.skippedO1Count, 1);
            assert.equal(s2.newScannedStepsCount, 2);
            assert.equal(s2.deduplicatedStepsCount, 3);
          } else {
            writeConversationDb(
              path.join(cli.conversationsDir, "sess-inc.db"),
              [...base3, ...cliExtra2],
            );
            const s1 = await scanBrainDirectoryIncremental({
              stateDb: dbInc,
              brainRootDirs: [cli.brainDir, desktop.brainDir],
              usageRoots: [cli, desktop],
              fallbackAccountOrBypass: ctx.familyBlindId,
              familyId: ctx.familyId,
              devicePseudonymKey: ctx.devKey,
              kE2ee: ctx.kE2ee,
              nowMs: t0 + 10_000,
              simulateZeroBirthtime: true,
            });
            assert.equal(s1.newScannedStepsCount, 5);
            writeConversationDb(path.join(desktop.conversationsDir, "sess-inc.db"), base3);
            const s2 = await scanBrainDirectoryIncremental({
              stateDb: dbInc,
              brainRootDirs: [cli.brainDir, desktop.brainDir],
              usageRoots: [cli, desktop],
              fallbackAccountOrBypass: ctx.familyBlindId,
              familyId: ctx.familyId,
              devicePseudonymKey: ctx.devKey,
              kE2ee: ctx.kE2ee,
              nowMs: t0 + 20_000,
              simulateZeroBirthtime: true,
            });
            assert.equal(s2.skippedO1Count, 1);
            assert.equal(s2.newScannedStepsCount, 0);
            assert.equal(s2.deduplicatedStepsCount, 3);
          }
          assert.equal(dbInc.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 5);
          assert.equal(dbInc.countPendingOutboundEvents(ctx.familyBlindId), 5);
        } finally {
          dbInc.close();
          safeRemoveRecursiveSync(tmpInc);
        }
      }
    } finally {
      ctx.zeroize();
    }
  });

  it("Case 3 (JSONL cross-endpoint copy + JSONL-on-Desktop vs DB-only-on-CLI): exact 5 steps in both scan orders", async () => {
    const ctx = await createTestCryptoContext();
    try {
      const t0 = Date.parse("2026-12-18T12:30:00Z");

      // Part A: Pure JSONL Desktop (3 steps) copied to CLI (3 + 2 steps) with same sessionId -> 5 steps in BOTH orders!
      for (const order of [["desktop", "cli"], ["cli", "desktop"]] as const) {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-c3-jsonl-"));
        const stateDb = new LocalStateDatabase(path.join(tmp, "plugin-data"));
        try {
          stateDb.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);
          const desktop = makeSurfaceRoot(tmp, "desktop");
          const cli = makeSurfaceRoot(tmp, "cli");

          const desktopLines = Array.from({ length: 3 }, (_, i) =>
            JSON.stringify({
              type: "PLANNER_RESPONSE",
              status: "DONE",
              step_index: i + 1,
              created_at: new Date(t0 + (i + 1) * 1_000).toISOString(),
              model: "claude-opus-4-6",
              input_tokens: 10_000 + i * 100,
              outputTokens: 500 + i * 20,
            }),
          );
          const cliExtraLines = Array.from({ length: 2 }, (_, j) =>
            JSON.stringify({
              type: "PLANNER_RESPONSE",
              status: "DONE",
              step_index: 4 + j,
              created_at: new Date(t0 + (4 + j) * 1_000).toISOString(),
              model: "claude-opus-4-6",
              input_tokens: 12_000 + j * 100,
              outputTokens: 600 + j * 20,
            }),
          );

          const desktopLogs = path.join(desktop.brainDir, "sess-jcopy", ".system_generated", "logs");
          const cliLogs = path.join(cli.brainDir, "sess-jcopy", ".system_generated", "logs");
          fs.mkdirSync(desktopLogs, { recursive: true });
          fs.mkdirSync(cliLogs, { recursive: true });
          fs.writeFileSync(path.join(desktopLogs, "transcript_full.jsonl"), `${desktopLines.join("\n")}\n`);
          fs.writeFileSync(
            path.join(cliLogs, "transcript_full.jsonl"),
            `${[...desktopLines, ...cliExtraLines].join("\n")}\n`,
          );

          const roots = order[0] === "desktop" ? [desktop, cli] : [cli, desktop];
          const res = await scanBrainDirectoryIncremental({
            stateDb,
            brainRootDirs: roots.map((r) => r.brainDir),
            usageRoots: roots,
            fallbackAccountOrBypass: ctx.familyBlindId,
            familyId: ctx.familyId,
            devicePseudonymKey: ctx.devKey,
            kE2ee: ctx.kE2ee,
            nowMs: t0 + 30_000,
            simulateZeroBirthtime: true,
          });
          assert.equal(res.newScannedStepsCount, 5, `JSONL Case 3 (${order.join(",")})`);
          assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 5);
          assert.equal(stateDb.countPendingOutboundEvents(ctx.familyBlindId), 5);
        } finally {
          stateDb.close();
          safeRemoveRecursiveSync(tmp);
        }
      }

      // Part B: Cross-format! Desktop has JSONL + paired DB (3 steps), CLI has DB-only copy (3 + 2 steps) -> exact 5 steps!
      const tmpCross = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-c3-xformat-"));
      const dbCross = new LocalStateDatabase(path.join(tmpCross, "plugin-data"));
      try {
        dbCross.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);
        const desktop = makeSurfaceRoot(tmpCross, "desktop");
        const cli = makeSurfaceRoot(tmpCross, "cli");

        const blobs5 = Array.from({ length: 5 }, (_, i) => ({
          idx: i + 1,
          stepType: 15,
          status: 3,
          createdAtMs: t0 + (i + 1) * 1_000,
          metadata: encodeStepMetaWithNonce({
            modelEnum: 1026,
            inputTokens: 7_000 + i * 100,
            outputTokens: 350 + i * 10,
            timestampMs: t0 + (i + 1) * 1_000,
            nonce: `xformat-${i + 1}`,
          }),
        }));

        const desktopLogs = path.join(desktop.brainDir, "sess-xformat", ".system_generated", "logs");
        fs.mkdirSync(desktopLogs, { recursive: true });
        const desktopJsonl = blobs5
          .slice(0, 3)
          .map((s) =>
            JSON.stringify({
              type: "PLANNER_RESPONSE",
              status: "DONE",
              step_index: s.idx,
              created_at: new Date(s.createdAtMs).toISOString(),
              model: "claude-opus-4-6",
              input_tokens: 7_000 + (s.idx - 1) * 100,
              output_tokens: 350 + (s.idx - 1) * 10,
            }),
          )
          .join("\n") + "\n";
        fs.writeFileSync(path.join(desktopLogs, "transcript_full.jsonl"), desktopJsonl);
        writeConversationDb(path.join(desktop.conversationsDir, "sess-xformat.db"), blobs5.slice(0, 3));
        writeConversationDb(path.join(cli.conversationsDir, "sess-xformat.db"), blobs5);

        const res = await scanBrainDirectoryIncremental({
          stateDb: dbCross,
          brainRootDirs: [cli.brainDir, desktop.brainDir],
          usageRoots: [cli, desktop],
          fallbackAccountOrBypass: ctx.familyBlindId,
          familyId: ctx.familyId,
          devicePseudonymKey: ctx.devKey,
          kE2ee: ctx.kE2ee,
          nowMs: t0 + 30_000,
          simulateZeroBirthtime: true,
        });
        assert.equal(res.newScannedStepsCount, 5);
        assert.equal(dbCross.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 5);
        assert.equal(dbCross.countPendingOutboundEvents(ctx.familyBlindId), 5);
      } finally {
        dbCross.close();
        safeRemoveRecursiveSync(tmpCross);
      }
    } finally {
      ctx.zeroize();
    }
  });

  it("Case 4 (Two independent sessions 3 + 2 with identical model/timestamp/tokens but distinct origin/fingerprint): exact 5 steps (NEVER falsely deduped!)", async () => {
    const ctx = await createTestCryptoContext();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-c4-"));
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "plugin-data"));
    try {
      const t0 = Date.parse("2026-12-18T13:00:00Z");
      stateDb.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);
      const desktop = makeSurfaceRoot(tmpDir, "desktop");
      const cli = makeSurfaceRoot(tmpDir, "cli");

      // Identical model, exact same timestamps, exact same token counts — ONLY distinct metadata blobs (nonces)!
      const indepA: SqliteStepRowSpec[] = [1, 2, 3].map((idx) => ({
        idx,
        stepType: 15,
        status: 3,
        createdAtMs: t0 + idx * 1_000,
        metadata: encodeStepMetaWithNonce({
          modelEnum: 1026,
          inputTokens: 10_000,
          outputTokens: 500,
          cacheReadTokens: 2_000,
          timestampMs: t0 + idx * 1_000,
          nonce: `indep-A-step-${idx}`,
        }),
      }));
      const indepB: SqliteStepRowSpec[] = [1, 2].map((idx) => ({
        idx,
        stepType: 15,
        status: 3,
        createdAtMs: t0 + idx * 1_000,
        metadata: encodeStepMetaWithNonce({
          modelEnum: 1026,
          inputTokens: 10_000,
          outputTokens: 500,
          cacheReadTokens: 2_000,
          timestampMs: t0 + idx * 1_000,
          nonce: `indep-B-step-${idx}`,
        }),
      }));

      writeConversationDb(path.join(desktop.conversationsDir, "indep-sess-A.db"), indepA);
      writeConversationDb(path.join(cli.conversationsDir, "indep-sess-B.db"), indepB);

      const res = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: [desktop.brainDir, cli.brainDir],
        usageRoots: [desktop, cli],
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 30_000,
        simulateZeroBirthtime: true,
      });

      assert.equal(res.newScannedStepsCount, 5);
      assert.equal(res.deduplicatedStepsCount, 0);
      assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 5);
      assert.equal(stateDb.countPendingOutboundEvents(ctx.familyBlindId), 5);

      // Also verify pure coarse JSONL with two independent sessions having identical model/time/tokens is NEVER falsely merged!
      const jLogsA = path.join(desktop.brainDir, "jsonl-indep-A", ".system_generated", "logs");
      const jLogsB = path.join(cli.brainDir, "jsonl-indep-B", ".system_generated", "logs");
      fs.mkdirSync(jLogsA, { recursive: true });
      fs.mkdirSync(jLogsB, { recursive: true });
      const coarseLine = (idx: number) =>
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: idx,
          created_at: new Date(t0 + 20_000 + idx * 1_000).toISOString(),
          model: "gemini-3-pro",
          input_tokens: 5_000,
          output_tokens: 300,
        });
      fs.writeFileSync(
        path.join(jLogsA, "transcript_full.jsonl"),
        `${[coarseLine(1), coarseLine(2), coarseLine(3)].join("\n")}\n`,
      );
      fs.writeFileSync(
        path.join(jLogsB, "transcript_full.jsonl"),
        `${[coarseLine(1), coarseLine(2)].join("\n")}\n`,
      );

      const res2 = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: [desktop.brainDir, cli.brainDir],
        usageRoots: [desktop, cli],
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 40_000,
        simulateZeroBirthtime: true,
      });
      assert.equal(res2.newScannedStepsCount, 5);
      assert.equal(res2.deduplicatedStepsCount, 0);
      assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 10);
    } finally {
      stateDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("preserves repeated identical turns inside one session AND deduplicates them accurately when forked", async () => {
    const ctx = await createTestCryptoContext();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-repeat-fork-"));
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "plugin-data"));
    try {
      const t0 = Date.parse("2026-12-18T14:00:00Z");
      stateDb.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);
      const desktop = makeSurfaceRoot(tmpDir, "desktop");
      const ide = makeSurfaceRoot(tmpDir, "ide");

      const repeatBlob = encodeStepMetaWithNonce({
        modelEnum: 1026,
        inputTokens: 4_000,
        outputTokens: 200,
        timestampMs: t0 + 1_000,
        nonce: "same-turn",
      });
      const newBlob = encodeStepMetaWithNonce({
        modelEnum: 1026,
        inputTokens: 6_000,
        outputTokens: 300,
        timestampMs: t0 + 5_000,
        nonce: "fork-new-turn",
      });

      // Parent on Desktop has 2 genuinely repeated identical turns -> `:0` and `:1` (both MUST count!)
      writeConversationDb(path.join(desktop.conversationsDir, "parent-rep.db"), [
        { idx: 1, stepType: 15, status: 3, createdAtMs: t0 + 1_000, metadata: repeatBlob },
        { idx: 2, stepType: 15, status: 3, createdAtMs: t0 + 1_000, metadata: repeatBlob },
      ]);
      // Fork on IDE inherits both repeated turns AND adds 1 new turn -> total MUST be 3!
      writeConversationDb(path.join(ide.conversationsDir, "fork-rep.db"), [
        { idx: 1, stepType: 15, status: 3, createdAtMs: t0 + 1_000, metadata: repeatBlob },
        { idx: 2, stepType: 15, status: 3, createdAtMs: t0 + 1_000, metadata: repeatBlob },
        { idx: 3, stepType: 15, status: 3, createdAtMs: t0 + 5_000, metadata: newBlob },
      ]);

      const res = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: [ide.brainDir, desktop.brainDir],
        usageRoots: [ide, desktop],
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 20_000,
        simulateZeroBirthtime: true,
      });

      assert.equal(res.newScannedStepsCount, 3);
      assert.equal(res.deduplicatedStepsCount, 2);
      assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 3);
      assert.equal(stateDb.countPendingOutboundEvents(ctx.familyBlindId), 3);

      // Incremental JSONL: two identical turns appended across TWO separate scans -> both MUST count (`:0` and `:1`)!
      const jPath = path.join(tmpDir, "inc-repeat.jsonl");
      const sameJsonLine = (idx: number) =>
        `${JSON.stringify({
          type: "PLANNER_RESPONSE",
          status: "DONE",
          step_index: idx,
          request_id: "same-req-payload",
          created_at: new Date(t0 + 10_000).toISOString(),
          model: "claude-sonnet-4-6",
          input_tokens: 3_000,
          output_tokens: 150,
        })}\n`;
      fs.writeFileSync(jPath, sameJsonLine(1), "utf8");
      const j1 = await scanTranscriptIncremental({
        stateDb,
        transcriptPath: jPath,
        sessionId: "inc-rep-sess",
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 25_000,
      });
      assert.equal(j1.newScannedStepsCount, 1);

      fs.appendFileSync(jPath, sameJsonLine(2), "utf8");
      const j2 = await scanTranscriptIncremental({
        stateDb,
        transcriptPath: jPath,
        sessionId: "inc-rep-sess",
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 26_000,
      });
      assert.equal(j2.newScannedStepsCount, 1, "Second identical turn appended incrementally must get :1 and count!");
      assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 5);
    } finally {
      stateDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });
});

describe("4. Oversized JSONL Line/Tail Cap (P17), Cross-Account Isolation & Scan Coverage Contract", () => {
  it("skips oversized embedded-base64 JSONL lines without OOM/stall, still captures following valid steps, and flags capped unterminated tails", async () => {
    const ctx = await createTestCryptoContext();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-p17-"));
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "plugin-data"));
    try {
      const t0 = Date.parse("2026-12-18T15:00:00Z");
      stateDb.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);

      // 1. Terminated 1.5 MiB line (e.g. embedded base64 screenshot) followed by a valid PLANNER_RESPONSE line
      const bigFile = path.join(tmpDir, "with-big-line.jsonl");
      const hugePayload = "A".repeat(1_500_000);
      const bigLine = `{"type":"TOOL_RESPONSE","image_b64":"${hugePayload}"}\n`;
      const validLine = `${JSON.stringify({
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: 1,
        created_at: new Date(t0 + 1_000).toISOString(),
        model: "claude-opus-4-6",
        input_tokens: 8_000,
        output_tokens: 400,
      })}\n`;
      fs.writeFileSync(bigFile, bigLine + validLine, "utf8");

      const res1 = await scanTranscriptIncremental({
        stateDb,
        transcriptPath: bigFile,
        sessionId: "p17-terminated",
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 10_000,
      });
      assert.equal(res1.scanCompleted, true);
      assert.equal(res1.usageThroughAtMs, t0 + 10_000);
      assert.equal(res1.oversizedLinesSkipped, 1);
      assert.equal(res1.newScannedStepsCount, 1);
      assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 1);

      // 2. Unterminated oversized tail (no `\n`) exceeding bounded cap -> fails safe without OOM, marks scanCompleted=false!
      const runawayFile = path.join(tmpDir, "runaway-tail.jsonl");
      fs.writeFileSync(runawayFile, `{"type":"TOOL_RESPONSE","b64":"${"B".repeat(20_000)}`, "utf8");
      const res2 = await scanTranscriptIncremental({
        stateDb,
        transcriptPath: runawayFile,
        sessionId: "p17-runaway",
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 12_000,
        maxLineBytes: 4_096,
        maxTailBytes: 8_192,
      });
      assert.equal(res2.scanCompleted, false);
      assert.equal(res2.usageThroughAtMs, 0);
      assert.equal(res2.safeNewlineOffset, 0);
      assert.equal(res2.newScannedStepsCount, 0);
    } finally {
      stateDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("enforces strict account_timeline & identity_gaps isolation even when personal or gap steps are copied/forked across surfaces", async () => {
    const ctx = await createTestCryptoContext();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-iso-"));
    const stateDb = new LocalStateDatabase(path.join(tmpDir, "plugin-data"));
    try {
      const t0 = Date.parse("2026-12-18T16:00:00Z");
      // Timeline:
      // [t0 .. t0 + 10s): personal_bypass
      // [t0 + 10s .. t0 + 20s): family account (confirmed)
      // [t0 + 20s + 1 .. t0 + 900s): uncertain identity_gaps (e.g. host storage changed during >10m gap)
      // [t0 + 900s .. ): family account resumed
      stateDb.recordAccountTimelineTransition("personal_bypass", t0);
      stateDb.recordAccountTimelineTransition(ctx.familyBlindId, t0 + 10_000, t0 + 9_000);
      // Simulate >10m gap with changed app_storage.json mtime -> inserts `identity_gaps` row!
      stateDb.recordAccountTimelineTransition(ctx.familyBlindId, t0 + 900_000, t0 + 899_000);

      const desktop = makeSurfaceRoot(tmpDir, "desktop");
      const cli = makeSurfaceRoot(tmpDir, "cli");

      const personalStep1: SqliteStepRowSpec = {
        idx: 1,
        stepType: 15,
        status: 3,
        createdAtMs: t0 + 2_000, // Personal interval!
        metadata: encodeStepMetaWithNonce({
          modelEnum: 1026,
          inputTokens: 30_000,
          outputTokens: 3_000,
          timestampMs: t0 + 2_000,
          nonce: "personal-step-1",
        }),
      };
      const gapStep2: SqliteStepRowSpec = {
        idx: 2,
        stepType: 15,
        status: 3,
        createdAtMs: t0 + 500_000, // Inside uncertain identity_gaps!
        metadata: encodeStepMetaWithNonce({
          modelEnum: 1026,
          inputTokens: 40_000,
          outputTokens: 4_000,
          timestampMs: t0 + 500_000,
          nonce: "gap-step-2",
        }),
      };
      const familyStep3: SqliteStepRowSpec = {
        idx: 3,
        stepType: 15,
        status: 3,
        createdAtMs: t0 + 905_000, // Confirmed family interval!
        metadata: encodeStepMetaWithNonce({
          modelEnum: 1026,
          inputTokens: 10_000,
          outputTokens: 500,
          timestampMs: t0 + 905_000,
          nonce: "family-step-3",
        }),
      };
      const familyStep4: SqliteStepRowSpec = {
        idx: 4,
        stepType: 15,
        status: 3,
        createdAtMs: t0 + 910_000, // Confirmed family interval on CLI fork!
        metadata: encodeStepMetaWithNonce({
          modelEnum: 1026,
          inputTokens: 12_000,
          outputTokens: 600,
          timestampMs: t0 + 910_000,
          nonce: "family-step-4",
        }),
      };

      // Desktop DB has personal + gap + familyStep3; CLI forks/copies it AFTER switching to family and adds familyStep4!
      writeConversationDb(path.join(desktop.conversationsDir, "sess-mixed.db"), [
        personalStep1,
        gapStep2,
        familyStep3,
      ]);
      writeConversationDb(path.join(cli.conversationsDir, "sess-mixed-fork.db"), [
        personalStep1,
        gapStep2,
        familyStep3,
        familyStep4,
      ]);

      const res = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: [cli.brainDir, desktop.brainDir],
        usageRoots: [cli, desktop],
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 920_000,
        simulateZeroBirthtime: true,
      });

      // ONLY familyStep3 and familyStep4 may be attributed to familyBlindId (0 personal & 0 gap leakage!)
      assert.equal(res.newScannedStepsCount, 2);
      assert.equal(res.bypassDroppedSteps, 4, "2 dropped in desktop + 2 dropped in cli copy");
      assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).stepsCount, 2);
      assert.equal(stateDb.queryLocalTotalSummary(ctx.familyBlindId).inputTokens, 22_000);
      assert.equal(stateDb.countPendingOutboundEvents(ctx.familyBlindId), 2);
    } finally {
      stateDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpDir);
    }
  });

  it("tags discovered desktop/ide/cli roots with canonical surfaces, validates SyncCoverageReportSchema, and reports scanCompleted=false on corrupt DB", async () => {
    const ctx = await createTestCryptoContext();
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v082-cov-"));
    const stateDb = new LocalStateDatabase(path.join(tmpHome, "plugin-data"));
    try {
      const t0 = Date.parse("2026-12-18T17:00:00Z");
      stateDb.recordAccountTimelineTransition(ctx.familyBlindId, t0 - 60_000);

      fs.mkdirSync(path.join(tmpHome, ".gemini", "antigravity", "conversations"), { recursive: true });
      fs.mkdirSync(path.join(tmpHome, ".gemini", "antigravity-ide", "conversations"), { recursive: true });
      fs.mkdirSync(path.join(tmpHome, ".gemini", "antigravity-cli", "conversations"), { recursive: true });

      const roots = discoverAntigravityUsageRoots({ userHomeDir: tmpHome, env: {} });
      const desktopRoot = roots.find((r) => r.source === "desktop");
      const ideRoot = roots.find((r) => r.source === "ide");
      const cliRoot = roots.find((r) => r.source === "cli");
      assert.equal(desktopRoot?.surface, "desktop");
      assert.equal(ideRoot?.surface, "ide");
      assert.equal(cliRoot?.surface, "cli");

      const validBlob = encodeStepMetaWithNonce({
        modelEnum: 1026,
        inputTokens: 5_000,
        outputTokens: 250,
        timestampMs: t0 + 1_000,
        nonce: "cov-valid-1",
      });
      writeConversationDb(
        path.join(ideRoot!.conversationsDir, "ide-conv-1.db"),
        [{ idx: 1, stepType: 15, status: 3, createdAtMs: t0 + 1_000, metadata: validBlob }],
      );

      const okRes = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: roots.map((r) => r.brainDir),
        usageRoots: roots,
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 10_000,
      });

      assert.equal(okRes.scanCompleted, true);
      assert.equal(okRes.usageThroughAtMs, t0 + 10_000);
      assert.deepEqual(okRes.scannedSurfaces, ["desktop", "ide", "cli"]);
      assert.equal(okRes.newScannedStepsCount, 1);
      assert.ok(okRes.newScannedCostMicroUsd > 0);
      assert.ok((okRes.newScannedStepsByBucket?.["3p-5h"]?.stepsCount ?? 0) === 1);

      // Verify exact Wave 0 SyncCoverageReportSchema wire compatibility
      const coverage = SyncCoverageReportSchema.parse({
        scanCompleted: okRes.scanCompleted,
        usageThroughAtMs: okRes.usageThroughAtMs,
        batchComplete: true,
        scannedSurfaces: [...okRes.scannedSurfaces],
      });
      assert.equal(coverage.scanCompleted, true);
      assert.equal(coverage.usageThroughAtMs, t0 + 10_000);

      // Corrupt SQLite DB in CLI root -> scanCompleted MUST drop to false and usageThroughAtMs MUST stay 0!
      fs.writeFileSync(
        path.join(cliRoot!.conversationsDir, "corrupt-session.db"),
        "this is not a valid sqlite database file",
        "utf8",
      );
      const failRes = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: roots.map((r) => r.brainDir),
        usageRoots: roots,
        fallbackAccountOrBypass: ctx.familyBlindId,
        familyId: ctx.familyId,
        devicePseudonymKey: ctx.devKey,
        kE2ee: ctx.kE2ee,
        nowMs: t0 + 20_000,
      });
      assert.equal(failRes.scanCompleted, false);
      assert.equal(failRes.usageThroughAtMs, 0);

      // Single-file DB scan directly also returns scanCompleted=false on corrupt DB
      const singleFail = await scanConversationDbIncremental({
        stateDb,
        sessionDbPath: path.join(cliRoot!.conversationsDir, "corrupt-session.db"),
        sessionId: "corrupt-session",
        fallbackAccountOrBypass: ctx.familyBlindId,
        devicePseudonymKey: ctx.devKey,
        nowMs: t0 + 20_000,
      });
      assert.equal(singleFail.scanCompleted, false);
      assert.equal(singleFail.usageThroughAtMs, 0);
    } finally {
      stateDb.close();
      ctx.zeroize();
      safeRemoveRecursiveSync(tmpHome);
    }
  });
});
