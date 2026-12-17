-- 023_guest_seat_reservation.sql
-- Keep a guest's room capacity seat reserved for one minute after a normal leave.
BEGIN;

ALTER TABLE creator_live_guest_participants
  ADD COLUMN IF NOT EXISTS seat_reserved_until TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS creator_live_guest_seat_reservation_idx
  ON creator_live_guest_participants (room_id, seat_reserved_until)
  WHERE seat_reserved_until IS NOT NULL;

COMMIT;
