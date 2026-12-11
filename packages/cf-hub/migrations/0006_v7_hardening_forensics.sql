-- ============================================================================
-- agy-family-control Cloudflare D1 v0.7.0 Hardening & Forensics Migration
-- File: 0006_v7_hardening_forensics.sql
-- Strictly append-only migration layered cleanly on top of 0001..0005.
-- Privacy invariants:
--   1. ZERO plaintext email columns, ZERO masked email columns.
--   2. ZERO client IP address, city, country, hostname, hardware ID, or prompt columns.
--   3. All forensics & rollups operate exclusively on opaque account_blind_id,
--      K_blind-salted session_digest, device_id, bucket_id, and numeric aggregates.
-- ============================================================================

-- 1. Singleton family guard, minClientVersion (HTTP 426 gate) & optional hooks hash allowlist
ALTER TABLE families ADD COLUMN singleton_key INTEGER DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_families_singleton ON families (singleton_key);
ALTER TABLE families ADD COLUMN min_client_version TEXT;
ALTER TABLE families ADD COLUMN expected_hooks_hashes_json TEXT;

-- 2. Forward-secret Key Epoch chain (post-revocation cryptographic eviction while retaining history)
CREATE TABLE IF NOT EXISTS family_key_epochs (
  family_id                  TEXT NOT NULL,
  epoch                      INTEGER NOT NULL,
  wrapped_epoch_key_blob     TEXT NOT NULL,
  wrapped_prev_epoch_blob    TEXT,
  rotated_by_blind_id        TEXT,
  reason                     TEXT NOT NULL DEFAULT 'member_revocation',
  created_at_ms              INTEGER NOT NULL,
  PRIMARY KEY (family_id, epoch)
);

-- 3. Expand Zero-PII notification webhooks to 6 channels (generic, telegram, feishu, dingtalk, wecom, discord)
CREATE TABLE IF NOT EXISTS family_notification_webhooks_v7 (
  webhook_id      TEXT PRIMARY KEY,
  family_id       TEXT NOT NULL,
  channel_type    TEXT NOT NULL CHECK (channel_type IN ('generic', 'telegram', 'feishu', 'dingtalk', 'wecom', 'discord')),
  label           TEXT NOT NULL,
  target_url      TEXT NOT NULL,
  secret_token    TEXT,
  events_json     TEXT NOT NULL,
  enabled         INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  cooldown_sec    INTEGER NOT NULL DEFAULT 300,
  last_sent_at_ms INTEGER,
  created_at_ms   INTEGER NOT NULL,
  updated_at_ms   INTEGER NOT NULL
);
INSERT OR IGNORE INTO family_notification_webhooks_v7 (
  webhook_id, family_id, channel_type, label, target_url, secret_token,
  events_json, enabled, cooldown_sec, last_sent_at_ms, created_at_ms, updated_at_ms
)
SELECT
  webhook_id, family_id, channel_type, label, target_url, secret_token,
  events_json, enabled, cooldown_sec, last_sent_at_ms, created_at_ms, updated_at_ms
FROM family_notification_webhooks;
DROP TABLE family_notification_webhooks;
ALTER TABLE family_notification_webhooks_v7 RENAME TO family_notification_webhooks;
CREATE INDEX IF NOT EXISTS idx_webhooks_family_enabled
  ON family_notification_webhooks (family_id, enabled);

-- 4. Zero-PII server-side forensics events ledger
CREATE TABLE IF NOT EXISTS forensics_events (
  event_id          TEXT PRIMARY KEY,
  family_id         TEXT NOT NULL,
  account_blind_id  TEXT NOT NULL,
  device_id         TEXT,
  kind              TEXT NOT NULL CHECK (kind IN (
    'bucket.rollback',
    'session.wipe',
    'payload.anomaly',
    'lock.bypassed',
    'version.downgrade',
    'solo.underreport',
    'drop.suspect',
    'attest.nonce_mismatch',
    'hooks.hash_mismatch',
    'integrity.omitted'
  )),
  severity          TEXT NOT NULL DEFAULT 'warn' CHECK (severity IN ('info', 'warn', 'high', 'critical')),
  bucket_id         TEXT,
  detail_code       TEXT,
  metric_num        REAL,
  occurred_at_ms    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_forensics_events_family_time
  ON forensics_events (family_id, occurred_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_forensics_events_member
  ON forensics_events (family_id, account_blind_id, occurred_at_ms DESC);

-- 5. Monotonic MAX() bucket high-water marks (prevents local DB wipe from shrinking billed totals)
CREATE TABLE IF NOT EXISTS usage_bucket_high_water (
  family_id          TEXT NOT NULL,
  account_blind_id   TEXT NOT NULL,
  bucket_id          TEXT NOT NULL,
  window_reset_at_ms INTEGER NOT NULL,
  max_total_tokens   INTEGER NOT NULL DEFAULT 0,
  max_cost_micro_usd INTEGER NOT NULL DEFAULT 0,
  max_steps_count    INTEGER NOT NULL DEFAULT 0,
  updated_at_ms      INTEGER NOT NULL,
  PRIMARY KEY (family_id, account_blind_id, bucket_id, window_reset_at_ms)
);

-- 6. Anonymous K_blind-salted session watermarks (detects session.wipe without storing session IDs)
CREATE TABLE IF NOT EXISTS session_watermarks (
  family_id          TEXT NOT NULL,
  account_blind_id   TEXT NOT NULL,
  session_digest     TEXT NOT NULL,
  max_total_tokens   INTEGER NOT NULL DEFAULT 0,
  last_seen_at_ms    INTEGER NOT NULL,
  PRIMARY KEY (family_id, account_blind_id, session_digest)
);

-- 7. 30-day solo-active-window $/1% & tokens/1% peer calibration samples (catches proportional scaling)
CREATE TABLE IF NOT EXISTS forensics_solo_samples (
  sample_id          TEXT PRIMARY KEY,
  family_id          TEXT NOT NULL,
  account_blind_id   TEXT NOT NULL,
  pool_group         TEXT NOT NULL CHECK (pool_group IN ('gemini', '3p', 'argon')),
  bucket_id          TEXT NOT NULL,
  drop_pct           REAL NOT NULL,
  delta_micro_usd    INTEGER NOT NULL,
  delta_tokens       INTEGER NOT NULL,
  usd_per_pct        REAL NOT NULL,
  tokens_per_pct     REAL NOT NULL,
  invalidated        INTEGER NOT NULL DEFAULT 0 CHECK (invalidated IN (0, 1)),
  detected_at_ms     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_forensics_solo_family_time
  ON forensics_solo_samples (family_id, detected_at_ms DESC);

-- 8. 14-day multi-drop intersection suspect snapshots (Zero-PII account_blind_id vectors ONLY)
CREATE TABLE IF NOT EXISTS forensics_drop_snapshots (
  snapshot_id        TEXT PRIMARY KEY,
  family_id          TEXT NOT NULL,
  bucket_id          TEXT NOT NULL,
  drop_pct           REAL NOT NULL,
  remaining_pct      REAL NOT NULL,
  unattributed_pct   REAL NOT NULL,
  member_states_json TEXT NOT NULL,
  detected_at_ms     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_forensics_drops_family_time
  ON forensics_drop_snapshots (family_id, detected_at_ms DESC);

-- 9. Per-device minClientVersion HTTP 426 recovery tracking
CREATE TABLE IF NOT EXISTS device_version_recovery (
  family_id           TEXT NOT NULL,
  device_id           TEXT NOT NULL,
  account_blind_id    TEXT NOT NULL,
  last_client_version TEXT,
  required_version    TEXT NOT NULL,
  blocked_count       INTEGER NOT NULL DEFAULT 0,
  first_blocked_at_ms INTEGER NOT NULL,
  last_blocked_at_ms  INTEGER NOT NULL,
  recovered_at_ms     INTEGER,
  PRIMARY KEY (family_id, device_id)
);

-- 10. 3-tier ETag live pricing sync metadata & manual override list
CREATE TABLE IF NOT EXISTS price_catalog_sync_meta (
  singleton_key         INTEGER PRIMARY KEY CHECK (singleton_key = 1),
  source_name           TEXT,
  etag                  TEXT,
  last_synced_at_ms     INTEGER,
  last_attempt_at_ms    INTEGER,
  last_error            TEXT,
  synced_models_count   INTEGER NOT NULL DEFAULT 0,
  manual_overrides_json TEXT NOT NULL DEFAULT '[]'
);

-- 11. Pre-aggregated hourly rollups for fast Member Detail Drill-Down (hourly24h)
CREATE TABLE IF NOT EXISTS usage_rollups_hourly (
  family_id        TEXT NOT NULL,
  hour_ms          INTEGER NOT NULL,
  account_blind_id TEXT NOT NULL,
  bucket_id        TEXT NOT NULL,
  steps_count      INTEGER NOT NULL DEFAULT 0,
  total_tokens     INTEGER NOT NULL DEFAULT 0,
  cost_micro_usd   INTEGER NOT NULL DEFAULT 0,
  updated_at_ms    INTEGER NOT NULL,
  PRIMARY KEY (family_id, hour_ms, account_blind_id, bucket_id)
);
CREATE INDEX IF NOT EXISTS idx_rollups_hourly_family_member
  ON usage_rollups_hourly (family_id, account_blind_id, hour_ms DESC);
