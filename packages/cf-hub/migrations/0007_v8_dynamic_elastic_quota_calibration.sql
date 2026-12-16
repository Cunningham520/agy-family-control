-- ============================================================================
-- agy-family-control Cloudflare D1 v0.8.1 Dynamic Elastic Quota & Pool Calibration Migration
-- File: 0007_v8_dynamic_elastic_quota_calibration.sql
-- Strictly append-only, non-destructive migration layered cleanly on top of 0001..0006.
-- Privacy invariants:
--   1. ZERO plaintext email columns, ZERO masked email columns.
--   2. ZERO client IP address, hostname, hardware ID, workspace path, or prompt columns.
--   3. Adds admin-configurable dynamic tail-window elastic quota columns & manual pool
--      calibration override flag, and upgrades untouched legacy default policies to
--      the v0.8.1 25% base / 35% elastic (>=60% pool) / 40% tail (>50% pool) defaults.
-- ============================================================================

-- 1. Dynamic tail-window elastic quota policy columns (NULL = use bucket-aware defaults:
--    tail_burst_max_ppm = 400000 [40%], tail_pool_floor_ppm = 500000 [50%],
--    tail_window_minutes = 45 for -5h / 1440 [24h] for -weekly/-7d)
ALTER TABLE member_quota_policies ADD COLUMN tail_burst_max_ppm INTEGER;
ALTER TABLE member_quota_policies ADD COLUMN tail_pool_floor_ppm INTEGER;
ALTER TABLE member_quota_policies ADD COLUMN tail_window_minutes INTEGER;

-- 2. Upgrade untouched legacy default member_quota_policies rows (from old fixed-25% UI
--    saves [250000, 250000, 200000] and untouched initial bootstrap [250000, 500000, 200000])
--    to the v0.8.1 dynamic elastic defaults (25% base / 35% elastic / 60% freeze floor).
UPDATE member_quota_policies
SET burst_max_ppm = 350000,
    elastic_freeze_floor_ppm = 600000
WHERE allocated_ppm = 250000
  AND burst_max_ppm IN (250000, 500000)
  AND elastic_freeze_floor_ppm = 200000;

-- 3. Manual admin pool baseline override flag (1 = pinned by admin in Web Console so
--    automatic rolling-median samples will not overwrite until admin resets to Auto).
ALTER TABLE pool_calibrations ADD COLUMN manual_override INTEGER NOT NULL DEFAULT 0 CHECK (manual_override IN (0, 1));
