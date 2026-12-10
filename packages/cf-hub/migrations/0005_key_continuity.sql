-- Encrypted data-key envelope; prior installations derive data keys directly.
ALTER TABLE family_v2_keys ADD COLUMN wrapped_data_key_blob TEXT;
-- NULL identifies history written before per-message key versions existed.
ALTER TABLE chat_messages ADD COLUMN key_version INTEGER;
ALTER TABLE chat_rooms ADD COLUMN membership_change_id TEXT;
