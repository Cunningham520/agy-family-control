import assert from "node:assert/strict";
import { it } from "node:test";
import { compareWindow } from "../../cf-hub/web/comparison.mjs";

const now = 2_000_000_000_000;
const hour = 3600000;
const id = "3p-5h";
const current = { officialRemPpm: 220000, windowResetAtMs: now + 183 * 60000 };
const recon = {
  bucketId: id,
  officialUsedPct: 78,
  reportedTotalUsedPct: 68,
  unattributedGapPct: 10,
};
it("compares used quota to the elapsed part of that specific window", () => {
  const row = compareWindow(id, current, recon, now);
  assert.equal(row.rem, 22);
  assert.equal(row.used, 78);
  assert.equal(row.reported, 68);
  assert.equal(row.gap, 10);
  assert.equal(row.elapsed, 39);
  const week = compareWindow(
    "3p-weekly",
    { ...current, windowResetAtMs: now + 84 * hour },
    recon,
    now
  );
  assert.equal(week.elapsed, 50);
  assert.equal(week.gap, null);
});
it("never draws a fabricated gap for missing or out-of-sync reconciliation", () => {
  for (const record of [
    undefined,
    { ...recon, officialUsedPct: 40 },
    { ...recon, unattributedGapPct: 50 },
    { ...recon, bucketId: "gemini-5h" },
  ]) {
    const row = compareWindow(id, current, record, now);
    assert.equal(row.used, 78);
    assert.equal(row.gap, null);
    assert.equal(row.reported, null);
  }
  const excess = compareWindow(
    id,
    current,
    { ...recon, reportedTotalUsedPct: 110, unattributedGapPct: 0 },
    now
  );
  assert.equal(excess.reported, 110);
  assert.equal(excess.gap, 0);
  assert.equal(excess.rem, 22);
});
it("suppresses expired values, distinguishes estimates, and omits invalid time references", () => {
  for (const sample of [
    undefined,
    { ...current, unsampled: true },
    { ...current, officialRemPpm: -1 },
    { ...current, windowResetAtMs: now },
  ]) {
    const row = compareWindow(id, sample, recon, now);
    assert.equal(row.used, null);
    assert.equal(row.rem, null);
    assert.equal(row.elapsed, null);
    assert.equal(row.gap, null);
  }
  const estimate = compareWindow(id, { usedEstimatedPpm: 780000 }, recon, now);
  assert.equal(estimate.estimated, true);
  assert.equal(estimate.rem, 22);
  assert.equal(estimate.gap, null);
  assert.equal(estimate.elapsed, null);
  assert.equal(
    compareWindow(
      id,
      { ...current, windowResetAtMs: now + 6 * hour },
      recon,
      now
    ).elapsed,
    null
  );
});
