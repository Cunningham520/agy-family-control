-- ============================================================================
-- agy-family-control Cloudflare D1 v0.5.0 Upgrade Migration (0004_v5_roster_integrity_fairness.sql)
-- Strictly additive migration layered cleanly on top of 0001 + 0002 + 0003.
-- Privacy invariants:
--   1. ZERO plaintext email columns, ZERO plaintext masked email columns.
--   2. ZERO client IP address, hostname, hardware ID, prompt, or code columns.
--   3. Family-level trusted clientBuildHash whitelist for official & self-hosted builds.
--   4. Device-level anti-tamper integrity status, version, manifest hash, and hook seq.
--   5. Public family-wide fair policy violation alerts ledger (including restricted admin alerts).
-- ============================================================================

-- 1. Family-level trusted clientBuildHash whitelist JSON array (official + self-hosted builds)
ALTER TABLE families ADD COLUMN expected_client_hashes_json TEXT;

-- 2. Device-level anti-tamper integrity telemetry (strictly enums, SHA-256 hashes & counters)
ALTER TABLE devices ADD COLUMN integrity_status TEXT NOT NULL DEFAULT 'unknown' CHECK (integrity_status IN ('verified', 'mismatch', 'hook_suspect', 'state_tampered', 'unknown'));
ALTER TABLE devices ADD COLUMN client_version TEXT;
ALTER TABLE devices ADD COLUMN last_manifest_hash TEXT;
ALTER TABLE devices ADD COLUMN last_hook_seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE devices ADD COLUMN last_integrity_at_ms INTEGER;

-- 3. Public family-wide fair policy violation & anti-tamper alerts ledger (read-only to members & admins)
CREATE TABLE IF NOT EXISTS policy_violation_alerts (
  alert_id          TEXT PRIMARY KEY,
  family_id         TEXT NOT NULL,
  account_blind_id  TEXT NOT NULL,
  actor_role        TEXT NOT NULL CHECK (actor_role IN ('admin', 'member')),
  violation_kind    TEXT NOT NULL CHECK (violation_kind IN (
    'restricted_usage_attempt',
    'restricted_usage_recorded',
    'integrity_mismatch',
    'state_tamper_detected',
    'hook_bypass_suspect'
  )),
  bucket_id         TEXT,
  detail_code       TEXT,
  occurred_at_ms    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_policy_violations_family_time
  ON policy_violation_alerts (family_id, occurred_at_ms DESC);
