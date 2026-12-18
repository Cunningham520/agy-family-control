-- ============================================================================
-- agy-family-control Cloudflare D1 / Node SQLite v0.8.2 Experience & Reliability Migration
-- File: 0008_v082_experience_reliability.sql
-- Strictly append-only, non-destructive migration layered cleanly on top of 0001..0007.
-- Privacy invariants:
--   1. ZERO plaintext email columns, ZERO masked email columns.
--   2. ZERO client IP address, hostname, hardware ID, workspace path, or prompt columns.
--   3. Portable SQLite DDL compatible with both Cloudflare D1 and Node `node:sqlite`.
-- ============================================================================

-- 1. Devices: explicit scan-complete usage coverage watermark (distinct from heartbeat),
--    per-device confirmed policy revision receipt (`已同步 X/Y 台设备`), and manual offline retire marker.
ALTER TABLE devices ADD COLUMN usage_through_at_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE devices ADD COLUMN synced_policy_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE devices ADD COLUMN retired_at_ms INTEGER;

-- 2. Member quota policies: per-seat allocation mode (`auto` | `fixed` | `excluded`) and
--    next-window staged policy columns (avoiding abrupt mid-window quota drops by default).
ALTER TABLE member_quota_policies ADD COLUMN allocation_mode TEXT NOT NULL DEFAULT 'auto' CHECK (allocation_mode IN ('auto', 'fixed', 'excluded'));
ALTER TABLE member_quota_policies ADD COLUMN pending_allocated_ppm INTEGER;
ALTER TABLE member_quota_policies ADD COLUMN pending_burst_max_ppm INTEGER;
ALTER TABLE member_quota_policies ADD COLUMN pending_allocation_mode TEXT;
ALTER TABLE member_quota_policies ADD COLUMN pending_effective_after_reset_ms INTEGER;

-- Backfill allocation_mode for existing 0%-share (non-participating) seats so upgrading
-- from v0.8.1 never silently promotes 0%/0% admin/observer seats into 'auto' and cuts members!
UPDATE member_quota_policies
SET allocation_mode = 'excluded'
WHERE allocated_ppm = 0
  AND burst_max_ppm = 0
  AND allocation_mode = 'auto';

-- 3. Pool calibrations: prior-cycle trusted baseline retention, calibration confidence mode,
--    full-coverage watermark timestamp, and price catalog version anchor.
ALTER TABLE pool_calibrations ADD COLUMN prior_cycle_usd_per_pct REAL;
ALTER TABLE pool_calibrations ADD COLUMN calibration_mode TEXT NOT NULL DEFAULT 'provisional_default' CHECK (calibration_mode IN ('solo_verified', 'full_coverage_verified', 'prior_cycle_baseline', 'manual_override', 'provisional_default'));
ALTER TABLE pool_calibrations ADD COLUMN last_verified_through_at_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pool_calibrations ADD COLUMN price_catalog_version INTEGER NOT NULL DEFAULT 0;

-- Backfill calibration_mode for existing manual overrides
UPDATE pool_calibrations
SET calibration_mode = 'manual_override'
WHERE manual_override = 1
  AND calibration_mode = 'provisional_default';

-- 4. Durable cross-transport (Cloudflare WS + Node HTTP pull/claim) remote refresh job queue
CREATE TABLE IF NOT EXISTS device_refresh_jobs (
  job_id                TEXT PRIMARY KEY,
  family_id             TEXT NOT NULL,
  device_id             TEXT NOT NULL,
  requested_by_blind_id TEXT,
  target_bucket_id      TEXT,
  status                TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'expired')),
  claim_id              TEXT,
  requested_at_ms       INTEGER NOT NULL,
  claimed_at_ms         INTEGER,
  lease_expires_at_ms   INTEGER,
  expires_at_ms         INTEGER NOT NULL,
  completed_at_ms       INTEGER,
  sample_observed_at_ms INTEGER,
  failure_reason        TEXT,
  updated_at_ms         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_device_refresh_jobs_device_status
  ON device_refresh_jobs (family_id, device_id, status, requested_at_ms DESC);

-- 5. Idempotent historical adjustment batches (stores pre-correction snapshot; never deducts twice)
CREATE TABLE IF NOT EXISTS historical_adjustment_batches (
  batch_id               TEXT PRIMARY KEY,
  family_id              TEXT NOT NULL,
  actor_blind_id         TEXT,
  preview_hash           TEXT NOT NULL,
  reason_kind            TEXT NOT NULL DEFAULT 'fork_dedup_and_pricing' CHECK (reason_kind IN ('fork_dedup', 'pricing_revaluation', 'fork_dedup_and_pricing', 'manual_backfill')),
  affected_windows_count INTEGER NOT NULL DEFAULT 0,
  pre_snapshot_json      TEXT NOT NULL,
  post_summary_json      TEXT NOT NULL,
  applied_at_ms          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hist_adj_family_time
  ON historical_adjustment_batches (family_id, applied_at_ms DESC);

-- 6. Non-destructive Q39 & live-LS price catalog seed (missing models via INSERT OR IGNORE;
--    untouched legacy 0001/0003 cache-read rates updated only when exact old defaults match).
INSERT OR IGNORE INTO price_catalog (
  model_pattern, effective_from_ms, bucket_group, is_flagship_fallback,
  in_micro_per_1m, out_micro_per_1m, cache_read_micro_per_1m, cache_write_micro_per_1m
) VALUES
  ('gemini-3.1-pro',          1735689600000, 'gemini', 0,  2000000, 12000000,  200000,  2000000),
  ('gemini-3-1-pro',          1735689600000, 'gemini', 0,  2000000, 12000000,  200000,  2000000),
  ('gemini-3.1-pro-preview',  1735689600000, 'gemini', 0,  2000000, 12000000,  200000,  2000000),
  ('gemini-3.1-flash-lite',   1735689600000, 'gemini', 0,   250000,  1500000,   25000,   250000),
  ('gemini-3.1-flash-image',  1735689600000, 'gemini', 0,   300000,  2500000,   30000,   300000),
  ('gemini-3.5-flash',        1735689600000, 'gemini', 0,  1500000,  9000000,  150000,  1500000),
  ('gemini-3.5-flash-lite',   1735689600000, 'gemini', 0,   300000,  2500000,   30000,   300000),
  ('gemini-3.6-flash',        1735689600000, 'gemini', 0,   750000,  3750000,   75000,   750000),
  ('gemini-3.7-flash',        1735689600000, 'gemini', 0,   750000,  3750000,   75000,   750000),
  ('gemini-3.8-flash',        1735689600000, 'gemini', 0,   750000,  3750000,   75000,   750000),
  ('gemini-3-pro',            1735689600000, 'gemini', 0,  2000000, 12000000,  200000,  2000000),
  ('gemini-3-flash',          1735689600000, 'gemini', 0,   500000,  3000000,   50000,   500000),
  ('gemini-3-flash-preview',  1735689600000, 'gemini', 0,   500000,  3000000,   50000,   500000),
  ('gemini-2.5-flash-lite',   1735689600000, 'gemini', 0,   100000,   400000,   10000,   100000),
  ('orchestrator-neon',       1735689600000, 'gemini', 0,  3000000, 15000000,  150000,  3000000),
  ('m537',                    1735689600000, 'gemini', 0,  3000000, 15000000,  150000,  3000000),
  ('orchestrator-carbon',     1735689600000, 'gemini', 0,  4000000, 20000000,  200000,  4000000),
  ('m667',                    1735689600000, 'gemini', 0,  4000000, 20000000,  200000,  4000000),
  ('orchestrator-argon',      1735689600000, 'argon',  0,  4000000, 20000000,  200000,  4000000),
  ('claude-opus-5',           1735689600000, '3p',     0,  5000000, 25000000,  500000,  6250000),
  ('claude-opus-4-8',         1735689600000, '3p',     0,  5000000, 25000000,  500000,  6250000),
  ('claude-opus-4-7',         1735689600000, '3p',     0,  5000000, 25000000,  500000,  6250000),
  ('claude-opus-4-5',         1735689600000, '3p',     0,  5000000, 25000000,  500000,  6250000),
  ('claude-sonnet-5',         1735689600000, '3p',     0,  2000000, 10000000,  200000,  2500000),
  ('claude-sonnet-4-5',       1735689600000, '3p',     0,  3000000, 15000000,  300000,  3750000),
  ('claude-haiku-5-5',        1735689600000, '3p',     0,   100000,   500000,   10000,   125000),
  ('claude-haiku-4-5',        1735689600000, '3p',     0,  1000000,  5000000,  100000,  1250000),
  ('claude-fable-5-2',        1735689600000, '3p',     0,  8000000, 40000000,  200000, 10000000),
  ('claude-fable-5-1',        1735689600000, '3p',     0, 10000000, 50000000,  250000, 12500000),
  ('claude-fable-5',          1735689600000, '3p',     0, 10000000, 50000000, 1000000, 12500000);

-- Surgically update untouched legacy 0001/0003 cache-read defaults (never touches manual overrides)
UPDATE price_catalog
SET cache_read_micro_per_1m = 125000
WHERE model_pattern = 'gemini-2.5-pro'
  AND effective_from_ms = 1735689600000
  AND in_micro_per_1m = 1250000
  AND out_micro_per_1m = 10000000
  AND cache_read_micro_per_1m = 312500;

UPDATE price_catalog
SET cache_read_micro_per_1m = 30000
WHERE model_pattern = 'gemini-2.5-flash'
  AND effective_from_ms = 1735689600000
  AND in_micro_per_1m = 300000
  AND out_micro_per_1m = 2500000
  AND cache_read_micro_per_1m = 75000;

UPDATE price_catalog
SET cache_read_micro_per_1m = 200000
WHERE model_pattern = 'claude-opus-5-5'
  AND effective_from_ms = 1735689600000
  AND in_micro_per_1m = 4000000
  AND out_micro_per_1m = 20000000
  AND cache_read_micro_per_1m = 400000;

UPDATE price_catalog
SET cache_read_micro_per_1m = 100000
WHERE model_pattern = 'claude-sonnet-5-5'
  AND effective_from_ms = 1735689600000
  AND in_micro_per_1m = 2000000
  AND out_micro_per_1m = 10000000
  AND cache_read_micro_per_1m = 200000;

UPDATE price_catalog
SET in_micro_per_1m = 150000,
    out_micro_per_1m = 600000,
    cache_read_micro_per_1m = 15000,
    cache_write_micro_per_1m = 150000
WHERE model_pattern = 'gpt-oss-120b'
  AND effective_from_ms = 1735689600000
  AND in_micro_per_1m = 1000000
  AND out_micro_per_1m = 4000000
  AND cache_read_micro_per_1m = 250000;
