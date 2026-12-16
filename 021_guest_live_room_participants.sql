-- 021_guest_live_room_participants.sql
-- Guest participants use temporary UUID sessions, not registered BIGINT user IDs.
-- Safe additive migration; does not alter existing participant tables.

CREATE TABLE IF NOT EXISTS creator_live_guest_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,
    guest_id UUID NOT NULL,
    display_name VARCHAR(32) NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at TIMESTAMPTZ,
    CONSTRAINT creator_live_guest_name_nonempty
        CHECK (CHAR_LENGTH(BTRIM(display_name)) BETWEEN 2 AND 32),
    CONSTRAINT creator_live_guest_room_identity_unique
        UNIQUE (room_id, guest_id)
);

CREATE INDEX IF NOT EXISTS creator_live_guest_room_active_idx
    ON creator_live_guest_participants (room_id, last_seen_at DESC)
    WHERE left_at IS NULL;

CREATE INDEX IF NOT EXISTS creator_live_guest_identity_idx
    ON creator_live_guest_participants (guest_id, last_seen_at DESC);
