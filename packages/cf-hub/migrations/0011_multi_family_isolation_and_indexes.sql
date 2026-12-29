-- ============================================================================
-- agy-family-control Multi-Family Isolation & Scale Indexes (0011)
-- Strictly additive, non-destructive index migration layered on top of 0001..0010.
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_family_accounts_family
  ON family_accounts (family_id);
CREATE INDEX IF NOT EXISTS idx_devices_family_status
  ON devices (family_id, status);
CREATE INDEX IF NOT EXISTS idx_quota_override_grants_family_status_reset
  ON quota_override_grants (family_id, status, window_reset_at_ms);
CREATE INDEX IF NOT EXISTS idx_quota_grant_votes_family_grant
  ON quota_grant_votes (family_id, grant_id);
CREATE INDEX IF NOT EXISTS idx_enrollment_codes_family_expires
  ON enrollment_codes (family_id, expires_at_ms);
CREATE INDEX IF NOT EXISTS idx_web_member_sessions_family_expires
  ON web_member_sessions (family_id, expires_at_ms);
CREATE INDEX IF NOT EXISTS idx_web_handoff_tokens_family_expires
  ON web_handoff_tokens (family_id, expires_at_ms);
CREATE INDEX IF NOT EXISTS idx_chat_rooms_family
  ON chat_rooms (family_id);
