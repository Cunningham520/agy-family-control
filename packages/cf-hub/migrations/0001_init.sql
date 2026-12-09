-- ============================================================================
-- agy-family-control Cloudflare D1 Initial Schema (0001_init.sql)
-- Privacy invariants:
--   1. Zero plaintext email columns, zero masked email columns
--   2. Zero client IP address columns, zero hostname / hardware ID columns
--   3. Minimal secondary indexes to prevent D1 write amplification
--   4. Pre-aggregated usage_rollups_daily table for <1,000 rows_read dashboards
-- ============================================================================

-- 1. Family / small-team metadata
CREATE TABLE IF NOT EXISTS families (
  family_id            TEXT PRIMARY KEY,
  privacy_mode         TEXT NOT NULL DEFAULT 'e2ee_strict' CHECK (privacy_mode IN ('e2ee_strict', 'pseudonymous_standard')),
  policy_revision      INTEGER NOT NULL DEFAULT 1,
  created_at_ms        INTEGER NOT NULL
);

-- 2. Family members & blinded account mapping (ZERO plaintext/masked email!)
CREATE TABLE IF NOT EXISTS family_accounts (
  account_blind_id     TEXT PRIMARY KEY,           -- Client HMAC-SHA256(K_blind, normalized_email)
  family_id            TEXT NOT NULL,
  role                 TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  access_policy        TEXT NOT NULL DEFAULT 'authorized' CHECK (access_policy IN ('authorized', 'restricted')),
  access_login_hash    TEXT UNIQUE,                -- HMAC-SHA256(SERVER_ACCESS_PEPPER, email) for Web dashboard login; NULL for restricted 0-quota slots
  e2ee_profile_blob    TEXT,                       -- AES-256-GCM encrypted nickname & note (record_type = 'member_profile')
  updated_at_ms        INTEGER NOT NULL
);

-- 3. Enrolled device Ed25519 public keys (ZERO shared secret, ZERO hostname, ZERO IP)
CREATE TABLE IF NOT EXISTS devices (
  device_id            TEXT PRIMARY KEY,
  family_id            TEXT NOT NULL,
  public_key_spki_b64  TEXT NOT NULL,
  e2ee_device_label    TEXT,                       -- AES-256-GCM encrypted friendly label (record_type = 'device_label')
  status               TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at_ms        INTEGER NOT NULL,
  last_flushed_at_ms   INTEGER NOT NULL            -- Low-frequency (>=15m threshold) update during DO batch flush
);

-- 4. 15-minute one-time device enrollment codes (stores SHA-256 hash only)
CREATE TABLE IF NOT EXISTS enrollment_codes (
  code_sha256           TEXT PRIMARY KEY,
  family_id             TEXT NOT NULL,
  expires_at_ms         INTEGER NOT NULL,
  consumed_at_ms        INTEGER,
  consumed_by_device_id TEXT,
  created_at_ms         INTEGER NOT NULL
);

-- 5. "6-choose-N" guaranteed floor + shared elastic burst pool quota policies
CREATE TABLE IF NOT EXISTS member_quota_policies (
  family_id                TEXT NOT NULL,
  account_blind_id         TEXT NOT NULL,
  bucket_id                TEXT NOT NULL,
  allocated_ppm            INTEGER NOT NULL DEFAULT 250000 CHECK (allocated_ppm BETWEEN 0 AND 1000000),
  burst_max_ppm            INTEGER NOT NULL DEFAULT 500000 CHECK (burst_max_ppm BETWEEN 0 AND 1000000),
  elastic_freeze_floor_ppm INTEGER NOT NULL DEFAULT 200000, -- Freeze elastic burst borrowing when official pool remaining < 20%
  hard_block_enabled       INTEGER NOT NULL DEFAULT 1 CHECK (hard_block_enabled IN (0, 1)),
  updated_at_ms            INTEGER NOT NULL,
  PRIMARY KEY (family_id, account_blind_id, bucket_id)
);

-- 6. Window-scoped temporary quota override grants (auto-expire on window_reset_at_ms)
CREATE TABLE IF NOT EXISTS quota_override_grants (
  grant_id             TEXT PRIMARY KEY,
  family_id            TEXT NOT NULL,
  account_blind_id     TEXT NOT NULL,
  bucket_id            TEXT NOT NULL,
  window_reset_at_ms   INTEGER NOT NULL,
  extra_ppm            INTEGER NOT NULL CHECK (extra_ppm BETWEEN 10000 AND 1000000),
  status               TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  e2ee_reason_blob     TEXT,                       -- AES-256-GCM encrypted reason (record_type = 'grant_note')
  created_at_ms        INTEGER NOT NULL,
  decided_at_ms        INTEGER
);

-- 7. Idempotent event detail table (queried ONLY by paginated LIMIT 25 audit endpoint)
CREATE TABLE IF NOT EXISTS usage_events (
  family_id            TEXT NOT NULL,
  device_id            TEXT NOT NULL,
  event_id             TEXT NOT NULL,
  account_blind_id     TEXT NOT NULL,
  bucket_id            TEXT NOT NULL,
  occurred_minute_ms   INTEGER NOT NULL,
  window_reset_at_ms   INTEGER NOT NULL,
  total_tokens         INTEGER NOT NULL,
  cost_micro_usd       INTEGER NOT NULL,
  pricing_status       TEXT NOT NULL,
  e2ee_detail_blob     TEXT,                       -- AES-256-GCM encrypted model & 4-token split (record_type = 'event_detail')
  payload_hash         TEXT NOT NULL,
  PRIMARY KEY (device_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_events_family_time ON usage_events (family_id, occurred_minute_ms DESC);

-- 8. Pre-aggregated daily rollups (30-day trends & member rankings read 100% from here!)
CREATE TABLE IF NOT EXISTS usage_rollups_daily (
  family_id            TEXT NOT NULL,
  day_key              TEXT NOT NULL,              -- UTC 'YYYY-MM-DD'
  account_blind_id     TEXT NOT NULL,
  bucket_id            TEXT NOT NULL,
  steps_count          INTEGER NOT NULL DEFAULT 0,
  total_tokens         INTEGER NOT NULL DEFAULT 0,
  cost_micro_usd       INTEGER NOT NULL DEFAULT 0,
  provisional_count    INTEGER NOT NULL DEFAULT 0,
  e2ee_model_breakdown TEXT,                       -- AES-256-GCM encrypted daily per-model breakdown (record_type = 'rollup_detail')
  updated_at_ms        INTEGER NOT NULL,
  PRIMARY KEY (family_id, day_key, account_blind_id, bucket_id)
);

-- 9. Versioned micro-USD model price catalog (with per-pool flagship fallback rows)
CREATE TABLE IF NOT EXISTS price_catalog (
  model_pattern            TEXT NOT NULL,
  effective_from_ms        INTEGER NOT NULL,
  bucket_group             TEXT NOT NULL,          -- 'gemini' | '3p' | 'argon'
  is_flagship_fallback     INTEGER NOT NULL DEFAULT 0,
  in_micro_per_1m          INTEGER NOT NULL,
  out_micro_per_1m         INTEGER NOT NULL,
  cache_read_micro_per_1m  INTEGER NOT NULL,
  cache_write_micro_per_1m INTEGER NOT NULL,
  PRIMARY KEY (model_pattern, effective_from_ms)
);

-- 10. Dynamic shared pool micro-USD capacity calibration & neutral drift tracker
CREATE TABLE IF NOT EXISTS pool_calibrations (
  family_id                 TEXT NOT NULL,
  bucket_id                 TEXT NOT NULL,
  median_full_pool_micro_usd INTEGER NOT NULL,
  sample_count              INTEGER NOT NULL DEFAULT 0,
  unattributed_drift_streak INTEGER NOT NULL DEFAULT 0,
  updated_at_ms             INTEGER NOT NULL,
  PRIMARY KEY (family_id, bucket_id)
);

-- ============================================================================
-- Seed default versioned micro-USD pricing catalog (1 USD = 1,000,000 micro_usd)
-- Includes flagship fallback rows (is_flagship_fallback = 1) for each bucket_group
-- so unknown newly launched models are conservatively reserved rather than $0.
-- ============================================================================
INSERT OR IGNORE INTO price_catalog (
  model_pattern, effective_from_ms, bucket_group, is_flagship_fallback,
  in_micro_per_1m, out_micro_per_1m, cache_read_micro_per_1m, cache_write_micro_per_1m
) VALUES
  -- Gemini pool models + flagship fallback
  ('gemini-2.5-pro',      1735689600000, 'gemini', 1,  1250000, 10000000,  312500,  1250000),
  ('gemini-2.5-flash',    1735689600000, 'gemini', 0,   300000,  2500000,   75000,   300000),
  ('gemini-2.0-flash',    1735689600000, 'gemini', 0,   100000,   400000,   25000,   100000),

  -- Third-party (3p) Claude & GPT pool models + flagship fallback
  ('claude-opus-4-6',     1735689600000, '3p',     1, 15000000, 75000000, 1500000, 18750000),
  ('claude-sonnet-4-6',   1735689600000, '3p',     0,  3000000, 15000000,  300000,  3750000),
  ('claude-3-7-sonnet',   1735689600000, '3p',     0,  3000000, 15000000,  300000,  3750000),
  ('claude-3-5-haiku',    1735689600000, '3p',     0,   800000,  4000000,   80000,  1000000),
  ('gpt-4.1',             1735689600000, '3p',     0,  2000000,  8000000,  500000,  2000000),
  ('gpt-4o',              1735689600000, '3p',     0,  2500000, 10000000, 1250000,  2500000),
  ('o3',                  1735689600000, '3p',     0, 10000000, 40000000, 2500000, 10000000),

  -- Experimental Argon pool flagship fallback
  ('argon-flagship',      1735689600000, 'argon',  1,  5000000, 20000000, 1250000,  5000000);
