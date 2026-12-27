-- ============================================================================
-- agy-family-control Multi-Family Single-Hub Migration (0010_multi_family.sql)
-- Strictly additive, non-destructive migration layered on top of 0001..0009.
-- Privacy invariants:
--   1. ZERO plaintext email columns, ZERO masked email columns.
--   2. ZERO client IP address, hostname, hardware ID, or prompt columns.
--   3. Preserves atomic P1-13 bootstrap race guard via partial unique index on
--      `singleton_key = 1` while allowing unlimited additional families with
--      `singleton_key IS NULL` on the same Hub.
--   4. Adds O(1) lookup indexes on `family_v2_keys(member_auth_hash)` and
--      `family_v2_keys(owner_auth_hash)` for fast multi-family zero-knowledge login.
-- ============================================================================

-- 1. Replace unconditional singleton index with partial unique index scoped to
--    initial bootstrap (`singleton_key = 1`) so secondary families (`singleton_key = NULL`)
--    can coexist in the same Hub without breaking P1-13 concurrent bootstrap safety.
DROP INDEX IF EXISTS idx_families_singleton;
CREATE UNIQUE INDEX IF NOT EXISTS idx_families_bootstrap_singleton
  ON families (singleton_key)
  WHERE singleton_key = 1;

-- 2. O(1) zero-knowledge proof lookup indexes across multiple hosted families
CREATE INDEX IF NOT EXISTS idx_family_v2_keys_member_auth
  ON family_v2_keys (member_auth_hash);
CREATE INDEX IF NOT EXISTS idx_family_v2_keys_owner_auth
  ON family_v2_keys (owner_auth_hash);
