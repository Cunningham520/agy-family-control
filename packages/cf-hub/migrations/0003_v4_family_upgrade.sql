-- ============================================================================
-- agy-family-control Cloudflare D1 v0.4.0 Upgrade Migration (0003_v4_family_upgrade.sql)
-- Strictly additive migration layered cleanly on top of 0001_init.sql + 0002_v2_family_upgrade.sql.
-- Privacy invariants:
--   1. ZERO plaintext email, masked email, IP address, hostname, prompt, or code columns.
--   2. Device <-> Account principal binding (single-seat + explicit shared-PC multi-seat table).
--   3. Member lifecycle (active | paused | expired), stable owner anchor, voting quorum & TTL.
--   4. Key version history, private chat room key wraps, PIN lockout, multi-device sealed models.
--   5. Zero-PII notification webhooks (generic + telegram) and admin audit trail.
-- ============================================================================

-- 1. Enrollment codes: optional account binding + explicit revocation timestamp
ALTER TABLE enrollment_codes ADD COLUMN bound_account_blind_id TEXT;
ALTER TABLE enrollment_codes ADD COLUMN revoked_at_ms INTEGER;

-- 2. Devices: primary bound account blind ID + explicit shared-PC multi-seat bindings
ALTER TABLE devices ADD COLUMN bound_account_blind_id TEXT;

CREATE TABLE IF NOT EXISTS device_bound_accounts (
  device_id        TEXT NOT NULL,
  family_id        TEXT NOT NULL,
  account_blind_id TEXT NOT NULL,
  bound_at_ms      INTEGER NOT NULL,
  PRIMARY KEY (device_id, account_blind_id)
);
CREATE INDEX IF NOT EXISTS idx_device_bound_accounts_family
  ON device_bound_accounts (family_id, account_blind_id);

-- 3. Family accounts: soft-pause & expiration lifecycle
ALTER TABLE family_accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'expired'));
ALTER TABLE family_accounts ADD COLUMN expires_at_ms INTEGER;
ALTER TABLE family_accounts ADD COLUMN paused_at_ms INTEGER;

-- 4. Families: stable owner anchor, configurable voting quorum/TTL, dynamic price catalog version, E2EE lifecycle ledger & covenant
ALTER TABLE families ADD COLUMN owner_account_blind_id TEXT;
ALTER TABLE families ADD COLUMN voting_quorum_mode TEXT NOT NULL DEFAULT 'all' CHECK (voting_quorum_mode IN ('all', 'active_24h', 'online'));
ALTER TABLE families ADD COLUMN voting_ttl_minutes INTEGER NOT NULL DEFAULT 30;
ALTER TABLE families ADD COLUMN price_catalog_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE families ADD COLUMN e2ee_ledger_blob TEXT;
ALTER TABLE families ADD COLUMN e2ee_covenant_blob TEXT;
ALTER TABLE families ADD COLUMN e2ee_family_name_blob TEXT;

-- 5. Grants metadata additions (withdrawal marker & per-grant quorum snapshot; preserves 0001 CHECK constraint)
ALTER TABLE quota_override_grants ADD COLUMN withdrawn_at_ms INTEGER;
ALTER TABLE quota_grant_meta ADD COLUMN quorum_mode TEXT NOT NULL DEFAULT 'all';

-- 6. Key version history ring (supports Dual-Key rotation without losing historical metadata)
CREATE TABLE IF NOT EXISTS family_key_versions (
  family_id            TEXT NOT NULL,
  key_version          INTEGER NOT NULL,
  family_key_verifier  TEXT NOT NULL,
  owner_key_verifier   TEXT NOT NULL,
  owner_ecdh_public_jwk TEXT NOT NULL,
  created_at_ms        INTEGER NOT NULL,
  PRIMARY KEY (family_id, key_version)
);

-- 7. Per-member ECDH public key & private chat room wrapped keys
ALTER TABLE family_member_identities ADD COLUMN member_ecdh_public_jwk TEXT;

CREATE TABLE IF NOT EXISTS chat_room_key_wraps (
  room_id          TEXT NOT NULL,
  family_id        TEXT NOT NULL,
  key_version      INTEGER NOT NULL,
  account_blind_id TEXT NOT NULL,
  wrapped_key_blob TEXT NOT NULL,
  created_at_ms    INTEGER NOT NULL,
  PRIMARY KEY (room_id, key_version, account_blind_id)
);

-- 8. Multi-device Owner Sealed-Box model usage (fixes B-27 multi-device overwrite; legacy table kept readable)
CREATE TABLE IF NOT EXISTS owner_sealed_model_usage_v2 (
  family_id          TEXT NOT NULL,
  account_blind_id   TEXT NOT NULL,
  device_id          TEXT NOT NULL,
  bucket_id          TEXT NOT NULL,
  window_reset_at_ms INTEGER NOT NULL,
  sealed_blob        TEXT NOT NULL,
  scope_type         TEXT NOT NULL DEFAULT 'window' CHECK (scope_type IN ('window', 'daily')),
  scope_key          TEXT NOT NULL DEFAULT '',
  updated_at_ms      INTEGER NOT NULL,
  PRIMARY KEY (family_id, account_blind_id, device_id, bucket_id, window_reset_at_ms)
);
CREATE INDEX IF NOT EXISTS idx_owner_sealed_v2_family_updated
  ON owner_sealed_model_usage_v2 (family_id, updated_at_ms DESC);

-- 9. Per-member 6-digit Web PIN brute-force lockout state (5 failures -> 15-min lockout)
CREATE TABLE IF NOT EXISTS pin_lockouts (
  family_id        TEXT NOT NULL,
  account_blind_id TEXT NOT NULL,
  failed_attempts  INTEGER NOT NULL DEFAULT 0,
  locked_until_ms  INTEGER,
  updated_at_ms    INTEGER NOT NULL,
  PRIMARY KEY (family_id, account_blind_id)
);

-- 10. Zero-PII external notification webhooks (scoped strictly to generic + telegram)
CREATE TABLE IF NOT EXISTS family_notification_webhooks (
  webhook_id      TEXT PRIMARY KEY,
  family_id       TEXT NOT NULL,
  channel_type    TEXT NOT NULL CHECK (channel_type IN ('generic', 'telegram')),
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
CREATE INDEX IF NOT EXISTS idx_webhooks_family_enabled
  ON family_notification_webhooks (family_id, enabled);

-- 11. Zero-PII Admin Audit Log (enums, opaque IDs, and timestamps ONLY)
CREATE TABLE IF NOT EXISTS admin_audit_events (
  event_id        TEXT PRIMARY KEY,
  family_id       TEXT NOT NULL,
  actor_blind_id  TEXT,
  action_enum     TEXT NOT NULL,
  target_id       TEXT,
  policy_revision INTEGER,
  occurred_at_ms  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_family_time
  ON admin_audit_events (family_id, occurred_at_ms DESC);

-- 12. Seed verified 2026-12 official micro-USD pricing rows into price_catalog
INSERT OR REPLACE INTO price_catalog (
  model_pattern, effective_from_ms, bucket_group, is_flagship_fallback,
  in_micro_per_1m, out_micro_per_1m, cache_read_micro_per_1m, cache_write_micro_per_1m
) VALUES
  ('claude-opus-5-5',   1735689600000, '3p',     0,  4000000, 20000000,  400000,  5000000),
  ('claude-sonnet-5-5', 1735689600000, '3p',     0,  2000000, 10000000,  200000,  2500000),
  ('claude-opus-4-6',   1735689600000, '3p',     1,  5000000, 25000000,  500000,  6250000),
  ('claude-sonnet-4-6', 1735689600000, '3p',     0,  3000000, 15000000,  300000,  3750000),
  ('gemini-3-8-flash',  1735689600000, 'gemini', 0,   750000,  3750000,   75000,   750000),
  ('gemini-4-carbon',   1735689600000, 'gemini', 0,  4000000, 20000000,  200000,  4000000),
  ('gemini-4-hydrogen', 1735689600000, 'gemini', 0,  1500000,  7500000,   75000,  1500000),
  ('gemini-4-argon',    1735689600000, 'argon',  0,  4000000, 20000000,  200000,  4000000),
  ('gemini-4-neon',     1735689600000, 'gemini', 0,  3000000, 15000000,  150000,  3000000),
  ('o3',                1735689600000, '3p',     0,  2000000,  8000000,  500000,  2000000),
  ('gpt-5',             1735689600000, '3p',     0,  1250000, 10000000,  125000,  1250000),
  ('gpt-oss-120b',      1735689600000, '3p',     0,  1000000,  4000000,  250000,  1000000);
