import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";

import {
  assertZeroForbiddenOutboundData, PrivacyPolicyViolationError,
  deriveDevicePseudonymKey, deriveFamilyKeys, generateFamilyPasskey,
  encodeStepDirectUsageMetadataBlob, LocalStateDatabase,
  safeRemoveRecursiveSync, scanConversationDbIncremental, scanTranscriptIncremental,
  resolvePriceCatalogEntry, type PriceCatalogEntry,
  hasCliOauthTokenMarkerSync, resolveAntigravityCliRootDirs, resolveLocalCliDaemonCandidatesSync,
} from "../src/index.ts";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("Cross-surface usage and privacy", () => {
  it("scanner applies clockOffsetMs before resolveStepWindowResetAtMs for both JSONL and SQLite paths", async (t) => {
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
        windowResetByBucketId: new Map([["gemini-5h", serverResetMs], ["gemini-weekly", serverResetMs]]),
        nowMs: stepLocalMs + 1000,
        clockOffsetMs,
      });

      const jsonlEvents = db.dequeuePendingOutboundEvents({
        limit: 10,
        nowMs: stepLocalMs + 2000,
      });
      assert.equal(jsonlEvents.length, 2);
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
        windowResetByBucketId: new Map([["gemini-5h", serverResetMs], ["gemini-weekly", serverResetMs]]),
        nowMs: stepLocalMs + 1000,
        clockOffsetMs,
      });

      const allEvents = db.dequeuePendingOutboundEvents({
        limit: 10,
        nowMs: stepLocalMs + 2000,
      });
      assert.equal(allEvents.length, 4);
      for (const ev of allEvents) {
        assert.equal(ev.event.windowResetAtMs, serverResetMs);
        assert.equal(ev.event.occurredMinuteMs, serverResetMs - 60_000);
      }
    } finally {
      db.close();
    }
  });

  it("resolves hyphenated model versions without overriding later effective dates", () => {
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

    const later = { ...dottedCatalog[0]!, effectiveFromMs: 1_750_000_000_000, inMicroPer1M: 1_100_000 };
    const history = [...dottedCatalog, later];
    assert.equal(resolvePriceCatalogEntry("claude-sonnet-4-6", later.effectiveFromMs - 1, history).entry.inMicroPer1M, 3_000_000);
    assert.equal(resolvePriceCatalogEntry("claude-sonnet-4-6", later.effectiveFromMs, history).entry.inMicroPer1M, 1_100_000);
  });

  it("an explicit empty T3 slot never borrows a sibling or the shared daemon", (t) => {
    const home = makeTempDir("agy-selected-slot-");
    t.after(() => safeRemoveRecursiveSync(home));
    const base = path.join(home, ".t3", "userdata", "providers", "antigravity");
    const chosen = path.join(base, "a".repeat(64));
    const other = path.join(base, "b".repeat(64), "antigravity-cli");
    const shared = path.join(home, ".gemini", "antigravity-cli");
    fs.mkdirSync(chosen, { recursive: true });
    for (const dir of [other, shared]) {
      fs.mkdirSync(path.join(dir, "daemon"), { recursive: true });
      fs.writeFileSync(path.join(dir, "daemon", "cli-server.json"), "{}", { mode: 0o600 });
      fs.writeFileSync(path.join(dir, "antigravity-oauth-token-unified"), "fixture", { mode: 0o600 });
    }
    assert.ok(resolveAntigravityCliRootDirs({userHomeDir: home, env: {}}).includes(other));
    for (const root of [chosen, path.join(chosen, "antigravity-acp"), path.join(home, "agy-sessions", "d".repeat(32))]) {
      const opts = {userHomeDir: home, env: { GEMINI_HOME: root }};
      assert.equal(hasCliOauthTokenMarkerSync(opts), false);
      assert.deepEqual(resolveLocalCliDaemonCandidatesSync(opts), []);
    }
  });
  it("assertZeroForbiddenOutboundData rejects /root/ paths and internal agy-* opaque session tokens", () => {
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
