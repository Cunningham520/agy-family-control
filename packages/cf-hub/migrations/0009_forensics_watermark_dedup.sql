-- ============================================================================
-- agy-family-control Cloudflare D1 / Node SQLite Forensics Watermark Dedup Migration
-- File: 0009_forensics_watermark_dedup.sql
-- Strictly append-only, non-destructive migration layered cleanly on top of 0001..0008.
-- Privacy invariants:
--   1. ZERO plaintext email columns, ZERO masked email columns.
--   2. ZERO client IP address, hostname, hardware ID, workspace path, or prompt columns.
--   3. Portable SQLite DDL compatible with both Cloudflare D1 and Node `node:sqlite`.
-- ============================================================================

-- 1. Track last observed session token count on anonymous K_blind-salted session_watermarks
--    so repeated unchanged or partially recovering pulses below max_total_tokens never spam
--    duplicate HIGH `session.wipe` alerts while genuine further drops still re-alert.
ALTER TABLE session_watermarks ADD COLUMN last_seen_tokens INTEGER;

UPDATE session_watermarks
SET last_seen_tokens = max_total_tokens
WHERE last_seen_tokens IS NULL;

-- 2. Track last observed token and micro-USD totals on usage_bucket_high_water so
--    `bucket.rollback` (`monotonic_floor_breach` / `cost_floor_breach`) alerts fire once per
--    new downward drop without spamming unchanged or recovering intermediate pulses.
ALTER TABLE usage_bucket_high_water ADD COLUMN last_seen_tokens INTEGER;
ALTER TABLE usage_bucket_high_water ADD COLUMN last_seen_cost_micro_usd INTEGER;

UPDATE usage_bucket_high_water
SET last_seen_tokens = max_total_tokens,
    last_seen_cost_micro_usd = max_cost_micro_usd
WHERE last_seen_tokens IS NULL
   OR last_seen_cost_micro_usd IS NULL;
