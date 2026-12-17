-- 022_creator_host_presence.sql
-- Tracks host heartbeats and enforces the five-minute return window.
BEGIN;

ALTER TABLE creator_live_rooms
  ADD COLUMN IF NOT EXISTS host_last_seen_at TIMESTAMPTZ;

UPDATE creator_live_rooms
SET host_last_seen_at = COALESCE(host_last_seen_at, started_at, created_at)
WHERE status = 'live' AND host_last_seen_at IS NULL;

CREATE INDEX IF NOT EXISTS creator_live_host_deadline_idx
  ON creator_live_rooms (host_return_deadline)
  WHERE status = 'live' AND host_return_deadline IS NOT NULL;

COMMIT;
