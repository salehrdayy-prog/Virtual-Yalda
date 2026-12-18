-- 029_registered_presence.sql
-- Count active registered accounts instead of anonymous browser visitors.
BEGIN;

ALTER TABLE virtual_yalda.presence_sessions
  ADD COLUMN IF NOT EXISTS account_id BIGINT
  REFERENCES users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS presence_sessions_account_last_seen_idx
  ON virtual_yalda.presence_sessions (account_id, last_seen DESC)
  WHERE account_id IS NOT NULL;

COMMIT;
