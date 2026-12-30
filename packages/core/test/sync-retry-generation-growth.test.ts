import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";

import {
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  encodeGenMetadataBlob,
  generateDeviceEd25519KeyPair,
  generateFamilyPasskey,
  LocalStateDatabase,
  OutboundUsageEventSchema,
  scanConversationDbIncremental,
  sendStatelessSyncPulse,
  SyncHttpError,
  SyncPulseRequestSchema,
  type SyncTransportContext,
} from "../src/index.ts";

const account = "c".repeat(64);
const day = 86_400_000;

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "agy-usage-retry-"));
  const stateDb = new LocalStateDatabase(dir);
  t.after(() => {
    stateDb.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  function enqueue(id: number, at: number, syncedHash: string | null = null) {
    const event = OutboundUsageEventSchema.parse({
      eventId: id.toString(16).padStart(64, "0"), accountBlindId: account,
      bucketId: "gemini-5h", occurredMinuteMs: at, windowResetAtMs: at + 3_600_000,
      totalTokens: 100, costMicroUsd: 10, pricingStatus: "priced",
      payloadHash: "a".repeat(64), e2eeDetailBlob: null,
    });
    stateDb.db.prepare(`
      INSERT INTO outbound_events_queue (
        event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json,
        payload_hash, synced_hash, retry_count, next_retry_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)
    `).run(event.eventId, account, event.bucketId, at, JSON.stringify(event), event.payloadHash, syncedHash);
    return event;
  }
  return { dir, stateDb, now, enqueue };
}

test("A quota-sample HTTP 400 leaves the valid event queued for a successful retry", async t => {
  const { stateDb, now, enqueue } = fixture(t);
  const event = enqueue(1, now - 60_000);
  const row = () => stateDb.db.prepare(`
    SELECT retry_count, next_retry_at_ms, dead_letter, synced_hash
    FROM outbound_events_queue WHERE event_id=?
  `).get(event.eventId);
  const signing = await generateDeviceEd25519KeyPair();
  t.after(() => signing.zeroizePrivateKey());
  const batches: string[][] = [];
  const ctx: SyncTransportContext = {
    hubApiBaseUrl: "https://hub.example.test",
    familyId: randomUUID(), deviceId: randomUUID(), ed25519PrivateKey: signing.privateKey,
    detectSystemProxy: false,
    fetchImpl: async (_url, init) => {
      const body = SyncPulseRequestSchema.parse(JSON.parse(String(init?.body)));
      batches.push(body.eventsBatch.map(e => e.eventId));
      const badSample = body.quotaSample?.buckets.some(b => (b.resetAtMs ?? 0) > now + 8 * day);
      if (badSample) {
        return Response.json({ error: "invalid_reset_at_ms", serverTimeMs: now }, { status: 400 });
      }
      return Response.json({
        serverTimeMs: now + 600_000, accountMatched: true, accessPolicy: "authorized",
        policyRevision: 1, ack: { inserted: body.eventsBatch.length, updated: 0, unchanged: 0 },
        myBucketBudgets: [], peerActiveLeases: [],
      });
    },
  };
  const send = (nowMs: number, resetAtMs: number) => sendStatelessSyncPulse({
    ctx, stateDb, nowMs, mode: "authorized_family", activeAccountBlindId: account, knownPolicyRevision: 1,
    buckets: [{
      bucketId: "gemini-weekly", displayName: "Gemini weekly", groupName: "Gemini", window: "7d",
      remainingPpm: 500_000, remainingFraction: 0.5, resetAtMs,
      resetTimeIso: new Date(resetAtMs).toISOString(), untouched: false, likelyReset: false,
    }],
  });

  await assert.rejects(send(now, now + 9 * day), (error: unknown) =>
    error instanceof SyncHttpError && error.statusCode === 400 && error.errorCode === "invalid_reset_at_ms");
  const pending = row();
  assert.equal(pending?.dead_letter, 0);
  assert.equal(pending?.synced_hash, null);
  assert.equal(pending?.retry_count, 1);
  assert.ok(Number(pending?.next_retry_at_ms) > now);
  assert.equal(stateDb.countPendingOutboundEvents(account), 1);
  assert.deepEqual(stateDb.dequeuePendingOutboundEvents({ accountBlindId: account, nowMs: now }), []);

  const recovered = await send(now + 600_000, now + 6 * day);
  assert.deepEqual(batches, [[event.eventId], [event.eventId]]);
  assert.equal(recovered.syncedEventsCount, 1);
  assert.equal(recovered.deadLetteredCount, 0);
  assert.equal(row()?.synced_hash, event.payloadHash);
  assert.equal(stateDb.countPendingOutboundEvents(account), 0);
});

test("Queue maintenance retains unconfirmed events and pending price revisions past 30 days", t => {
  const { stateDb, now, enqueue } = fixture(t);
  const old = now - 31 * day;
  const unsent = enqueue(1, old);
  const revised = enqueue(2, old, "b".repeat(64));
  enqueue(3, old, unsent.payloadHash);
  const recent = enqueue(4, now - 60_000, unsent.payloadHash);
  // Cover both the current pruning API and the periodic maintenance entry point
  // on builds that provide one.
  if ("runDailyMaintenance" in stateDb && typeof stateDb.runDailyMaintenance === "function") {
    stateDb.runDailyMaintenance(now);
  }
  stateDb.pruneSyncedOutboundQueue(now);
  const ids = stateDb.db.prepare("SELECT event_id FROM outbound_events_queue ORDER BY event_id").all();
  assert.deepEqual(ids.map(row => row.event_id), [unsent.eventId, revised.eventId, recent.eventId]);
  assert.equal(stateDb.countPendingOutboundEvents(account), 2);
});

test("Generation metadata growth without step timestamps updates one event per quota window", async t => {
  const { dir, stateDb, now } = fixture(t);
  const start = now - 120_000;
  const familyId = randomUUID();
  const keys = await deriveFamilyKeys(generateFamilyPasskey(), familyId, 10_000);
  t.after(() => keys.zeroizeMasterKey());
  const devicePseudonymKey = await deriveDevicePseudonymKey(keys.kSess, randomUUID());
  const sessionDbPath = join(dir, "generation.db");
  const sessionId = randomUUID();
  const windowResetByBucketId = new Map([
    ["gemini-5h", start + 3_600_000], ["gemini-weekly", start + day],
  ]);
  stateDb.recordAccountTimelineTransition(account, start - 600_000);
  const scan = async (offset: number, outputTokens: number) => {
    const db = new DatabaseSync(sessionDbPath);
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS steps(idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB);
        CREATE TABLE IF NOT EXISTS gen_metadata(idx INTEGER PRIMARY KEY, data BLOB);
      `);
      db.prepare("INSERT OR REPLACE INTO gen_metadata VALUES (1, ?)").run(encodeGenMetadataBlob({
        baseModel: "gemini-3-pro", inputTokens: 10, outputTokens, thinkingTokens: 0, responseTokens: outputTokens,
      }));
    } finally {
      db.close();
    }
    const nowMs = start + offset;
    const mtime = new Date(nowMs);
    utimesSync(sessionDbPath, mtime, mtime);
    await scanConversationDbIncremental({
      stateDb, sessionDbPath, sessionId, fallbackAccountOrBypass: account, familyId,
      devicePseudonymKey, kE2ee: keys.kE2ee, nowMs, emitWeeklyBucket: true, windowResetByBucketId,
    });
    const queued = stateDb.dequeuePendingOutboundEvents({ accountBlindId: account, nowMs });
    assert.equal(queued.length, 2);
    const ids = new Map<string, string>();
    for (const bucketId of windowResetByBucketId.keys()) {
      const matches = queued.filter(q => q.bucketId === bucketId);
      assert.equal(matches.length, 1, bucketId);
      assert.equal(matches[0].event.totalTokens, 10 + outputTokens, bucketId);
      ids.set(bucketId, matches[0].eventId);
    }
    const totals = stateDb.queryLocalTotalSummary(account);
    assert.equal(totals.stepsCount, 1);
    assert.equal(totals.totalTokens, 10 + outputTokens);
    return ids;
  };
  const original = await scan(0, 100);
  assert.deepEqual(await scan(3_000, 150), original);
  assert.deepEqual(await scan(6_000, 150), original);
});
