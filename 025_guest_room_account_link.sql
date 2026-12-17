-- 025_guest_room_account_link.sql
-- Link temporary guest room sessions to persistent guest accounts.
BEGIN;

ALTER TABLE creator_live_guest_participants
  ADD COLUMN IF NOT EXISTS account_id BIGINT
  REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS creator_live_guest_account_room_idx
  ON creator_live_guest_participants (account_id, room_id)
  WHERE account_id IS NOT NULL;

COMMIT;
