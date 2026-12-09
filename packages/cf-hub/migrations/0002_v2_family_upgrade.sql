-- ============================================================================
-- agy-family-control Cloudflare D1 v2.0 Upgrade Migration (0002_v2_family_upgrade.sql)
-- Strictly additive migration preserving 0001_init.sql compatibility.
-- Privacy invariants:
--   1. ZERO plaintext email, masked email, IP address, hostname, prompt, or code columns.
--   2. Dual-Key zero-knowledge authentication: Family Shared Key (member snapshot) vs
--      Owner Master Key (asymmetric ECDH P-256 Sealed-Box model summaries).
--   3. Democratic majority voting (1-person-1-vote PK) & standalone <=6-member E2EE chat.
-- ============================================================================

-- 1. Dual-Key zero-knowledge family key registry (Family Shared Key + Owner Master Key)
CREATE TABLE IF NOT EXISTS family_v2_keys (
  family_id                         TEXT PRIMARY KEY,
  member_auth_hash                  TEXT NOT NULL,          -- Salted HMAC of client-derived memberAuthProofHex
  owner_auth_hash                   TEXT NOT NULL,          -- Salted HMAC of client-derived ownerAuthProofHex
  admin_public_key_spki_b64         TEXT NOT NULL,          -- ECDH P-256 SPKI public key for Owner Sealed-Box
  wrapped_admin_private_key_blob    TEXT NOT NULL,          -- AES-256-GCM wrapped ECDH PKCS#8 private key (Owner-only)
  wrapped_family_key_for_owner_blob TEXT NOT NULL,          -- AES-256-GCM wrapped Family Key string (Owner-only convenience)
  key_version                       INTEGER NOT NULL DEFAULT 1,
  updated_at_ms                     INTEGER NOT NULL
);

-- 2. Family seat plugin-installation status & optional personal Member PIN hash
CREATE TABLE IF NOT EXISTS family_member_identities (
  family_id            TEXT NOT NULL,
  account_blind_id     TEXT NOT NULL,
  pin_hash             TEXT,                                -- Optional salted HMAC of 6-digit personal Web PIN
  plugin_installed     INTEGER NOT NULL DEFAULT 0 CHECK (plugin_installed IN (0, 1)),
  last_device_id       TEXT,
  last_seen_window_ms  INTEGER,
  active_status        TEXT NOT NULL DEFAULT 'not_installed' CHECK (active_status IN ('installed_active', 'installed_idle', 'not_installed')),
  updated_at_ms        INTEGER NOT NULL,
  PRIMARY KEY (family_id, account_blind_id)
);

-- 3. Owner-only asymmetric Sealed-Box model usage summaries (s1.* ECDH P-256 + AES-256-GCM)
CREATE TABLE IF NOT EXISTS owner_sealed_model_usage (
  family_id            TEXT NOT NULL,
  scope_type           TEXT NOT NULL CHECK (scope_type IN ('window', 'daily')),
  scope_key            TEXT NOT NULL,
  account_blind_id     TEXT NOT NULL,
  bucket_id            TEXT NOT NULL,
  sealed_model_blob    TEXT NOT NULL,                       -- s1.<ephPub>.<iv>.<ct_tag> (ONLY Owner Master Key decrypts)
  updated_at_ms        INTEGER NOT NULL,
  PRIMARY KEY (family_id, scope_type, scope_key, account_blind_id, bucket_id)
);

-- 4. Democratic majority-vote metadata for window-scoped temporary quota override grants
CREATE TABLE IF NOT EXISTS quota_grant_meta (
  grant_id             TEXT PRIMARY KEY,
  family_id            TEXT NOT NULL,
  eligible_voter_count INTEGER NOT NULL DEFAULT 1,
  required_approvals   INTEGER NOT NULL DEFAULT 1,
  expires_at_ms        INTEGER NOT NULL,
  approve_count        INTEGER NOT NULL DEFAULT 0,
  reject_count         INTEGER NOT NULL DEFAULT 0,
  updated_at_ms        INTEGER NOT NULL
);

-- 5. Strict 1-person-1-vote ledger (enforced by PK (grant_id, voter_account_blind_id))
CREATE TABLE IF NOT EXISTS quota_grant_votes (
  grant_id               TEXT NOT NULL,
  family_id              TEXT NOT NULL,
  voter_account_blind_id TEXT NOT NULL,
  vote                   TEXT NOT NULL CHECK (vote IN ('approve', 'reject')),
  voted_at_ms            INTEGER NOT NULL,
  PRIMARY KEY (grant_id, voter_account_blind_id)
);

-- 6. Standalone E2EE Family Group Chat rooms (hard cap <= 6 members per room)
CREATE TABLE IF NOT EXISTS chat_rooms (
  room_id                  TEXT PRIMARY KEY,
  family_id                TEXT NOT NULL,
  e2ee_room_name_blob      TEXT NOT NULL,                   -- AES-256-GCM encrypted room title (record_type = 'chat_room_name')
  creator_account_blind_id TEXT NOT NULL,
  key_version              INTEGER NOT NULL DEFAULT 1,
  is_default_family_room   INTEGER NOT NULL DEFAULT 0 CHECK (is_default_family_room IN (0, 1)),
  created_at_ms            INTEGER NOT NULL
);

-- 7. Group chat room membership (<= 6 members enforced in Worker)
CREATE TABLE IF NOT EXISTS chat_room_members (
  room_id              TEXT NOT NULL,
  family_id            TEXT NOT NULL,
  account_blind_id     TEXT NOT NULL,
  joined_at_ms         INTEGER NOT NULL,
  PRIMARY KEY (room_id, account_blind_id)
);

-- 8. E2EE Group Chat messages (ciphertext only; auto-pruned to <= 200 messages / 14 days per room)
CREATE TABLE IF NOT EXISTS chat_messages (
  msg_id                  TEXT PRIMARY KEY,
  room_id                 TEXT NOT NULL,
  family_id               TEXT NOT NULL,
  sender_account_blind_id TEXT NOT NULL,
  msg_kind                TEXT NOT NULL DEFAULT 'text' CHECK (msg_kind IN ('text', 'quota_card', 'grant_ref')),
  e2ee_body_blob          TEXT NOT NULL,                    -- AES-256-GCM encrypted message body (record_type = 'chat_msg')
  sent_at_ms              INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_room_time ON chat_messages (room_id, sent_at_ms DESC);

-- 9. Single-use 5-minute Plugin -> Web Dashboard member handoff tokens (hashed only)
CREATE TABLE IF NOT EXISTS web_handoff_tokens (
  token_hash           TEXT PRIMARY KEY,
  family_id            TEXT NOT NULL,
  account_blind_id     TEXT NOT NULL,
  expires_at_ms        INTEGER NOT NULL,
  consumed_at_ms       INTEGER,
  created_at_ms        INTEGER NOT NULL
);

-- 10. Short-lived Web member seat-claim sessions (for 1-person-1-vote & E2EE chat identity)
CREATE TABLE IF NOT EXISTS web_member_sessions (
  session_hash         TEXT PRIMARY KEY,
  family_id            TEXT NOT NULL,
  account_blind_id     TEXT NOT NULL,
  expires_at_ms        INTEGER NOT NULL,
  created_at_ms        INTEGER NOT NULL
);
