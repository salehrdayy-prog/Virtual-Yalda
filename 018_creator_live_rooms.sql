
-- =========================================================
-- Virtual Yalda - Database Phase 8
-- Creator Live Audio / Video Rooms
-- PostgreSQL
--
-- Prerequisites:
-- users.id must be BIGINT (phase 1).
-- uploaded_files.id must be BIGINT (phase 2).
--
-- This migration does NOT create a main celebration hall.
-- =========================================================

BEGIN;

-- ---------------------------------------------------------
-- 1. Creator live rooms
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    creator_user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    room_type VARCHAR(10) NOT NULL
        CHECK (room_type IN ('audio', 'video')),

    title VARCHAR(120) NOT NULL,
    description VARCHAR(1000),

    cover_file_id BIGINT REFERENCES uploaded_files(id) ON DELETE SET NULL,

    capacity SMALLINT NOT NULL DEFAULT 10
        CHECK (capacity BETWEEN 3 AND 30),

    status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
        CHECK (
            status IN (
                'scheduled',
                'live',
                'paused',
                'ended',
                'cancelled'
            )
        ),

    scheduled_start_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,

    guest_entry_open BOOLEAN NOT NULL DEFAULT TRUE,

    chat_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    chat_stage_only BOOLEAN NOT NULL DEFAULT FALSE,

    welcome_message VARCHAR(500),
    pinned_message_id UUID,

    screen_sharing_enabled BOOLEAN NOT NULL DEFAULT FALSE,

    host_disconnected_at TIMESTAMPTZ,
    host_return_deadline TIMESTAMPTZ,

    paused_message VARCHAR(500),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT creator_live_room_host_deadline_check
        CHECK (
            (
                host_disconnected_at IS NULL
                AND host_return_deadline IS NULL
            )
            OR
            (
                host_disconnected_at IS NOT NULL
                AND host_return_deadline IS NOT NULL
                AND host_return_deadline >= host_disconnected_at
            )
        ),

    CONSTRAINT creator_live_room_end_check
        CHECK (
            ended_at IS NULL
            OR status IN ('ended', 'cancelled')
        )
);

-- Each creator can have only one scheduled/live/paused room.
CREATE UNIQUE INDEX IF NOT EXISTS
    creator_live_one_open_room_per_creator
ON creator_live_rooms (creator_user_id)
WHERE status IN ('scheduled', 'live', 'paused');

CREATE INDEX IF NOT EXISTS
    creator_live_rooms_public_listing_idx
ON creator_live_rooms (
    room_type,
    status,
    scheduled_start_at
);

-- ---------------------------------------------------------
-- 2. Room participants
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_room_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    room_id UUID NOT NULL
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,

    user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    participant_role VARCHAR(12) NOT NULL DEFAULT 'guest'
        CHECK (
            participant_role IN (
                'host',
                'guest',
                'assistant'
            )
        ),

    stage_status VARCHAR(16) NOT NULL DEFAULT 'audience'
        CHECK (
            stage_status IN (
                'audience',
                'requested',
                'invited',
                'on_stage',
                'declined'
            )
        ),

    microphone_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    microphone_enabled BOOLEAN NOT NULL DEFAULT FALSE,

    camera_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    camera_enabled BOOLEAN NOT NULL DEFAULT FALSE,

    chat_restricted BOOLEAN NOT NULL DEFAULT FALSE,

    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (room_id, user_id),

    CHECK (
        microphone_enabled = FALSE
        OR microphone_allowed = TRUE
    ),

    CHECK (
        camera_enabled = FALSE
        OR camera_allowed = TRUE
    )
);

CREATE INDEX IF NOT EXISTS
    creator_live_participants_room_idx
ON creator_live_room_participants (
    room_id,
    left_at
);

-- ---------------------------------------------------------
-- 3. Requests to speak
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_stage_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    room_id UUID NOT NULL
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,

    user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    status VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'accepted',
                'rejected',
                'withdrawn',
                'expired'
            )
        ),

    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    handled_at TIMESTAMPTZ,

    handled_by BIGINT
        REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS
    creator_live_stage_queue_idx
ON creator_live_stage_requests (
    room_id,
    requested_at,
    id
)
WHERE status = 'pending';

-- ---------------------------------------------------------
-- 4. Direct invitations to stage
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_stage_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    room_id UUID NOT NULL
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,

    invited_user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    invited_by_user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    status VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'accepted',
                'declined',
                'cancelled',
                'expired'
            )
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    responded_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS
    creator_live_invitations_pending_idx
ON creator_live_stage_invitations (
    invited_user_id,
    created_at DESC
)
WHERE status = 'pending';

-- ---------------------------------------------------------
-- 5. Room assistant / co-manager
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_room_assistants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    room_id UUID NOT NULL UNIQUE
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,

    assistant_user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    can_mute_guests BOOLEAN NOT NULL DEFAULT FALSE,

    can_invite_to_stage BOOLEAN NOT NULL DEFAULT FALSE,

    can_manage_speech_requests BOOLEAN NOT NULL DEFAULT FALSE,

    can_restrict_chat BOOLEAN NOT NULL DEFAULT FALSE,

    can_manage_during_host_absence BOOLEAN NOT NULL DEFAULT FALSE,

    appointed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (room_id, assistant_user_id)
);

-- ---------------------------------------------------------
-- 6. Room chat messages
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    room_id UUID NOT NULL
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,

    user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    message_text VARCHAR(2000) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    edited_at TIMESTAMPTZ,

    is_hidden BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS
    creator_live_chat_room_time_idx
ON creator_live_chat_messages (
    room_id,
    created_at,
    id
);

-- Add pinned-message relation after chat table creation.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'creator_live_rooms_pinned_message_fk'
    ) THEN
        ALTER TABLE creator_live_rooms
        ADD CONSTRAINT creator_live_rooms_pinned_message_fk
        FOREIGN KEY (pinned_message_id)
        REFERENCES creator_live_chat_messages(id)
        ON DELETE SET NULL;
    END IF;
END $$;

-- ---------------------------------------------------------
-- 7. Room polls
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_room_polls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    room_id UUID NOT NULL
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,

    created_by_user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    question VARCHAR(500) NOT NULL,

    options JSONB NOT NULL,

    results_visible_to_guests BOOLEAN NOT NULL DEFAULT TRUE,

    status VARCHAR(12) NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'closed')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,

    CHECK (
        jsonb_typeof(options) = 'array'
        AND jsonb_array_length(options) BETWEEN 2 AND 10
    )
);

CREATE TABLE IF NOT EXISTS creator_live_poll_votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    poll_id UUID NOT NULL
        REFERENCES creator_live_room_polls(id) ON DELETE CASCADE,

    user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    option_index SMALLINT NOT NULL
        CHECK (option_index BETWEEN 0 AND 9),

    voted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (poll_id, user_id)
);

-- ---------------------------------------------------------
-- 8. Room event history
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_room_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    room_id UUID NOT NULL
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,

    actor_user_id BIGINT
        REFERENCES users(id) ON DELETE SET NULL,

    event_type VARCHAR(50) NOT NULL,

    event_data JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS
    creator_live_room_events_room_time_idx
ON creator_live_room_events (
    room_id,
    created_at DESC
);

-- ---------------------------------------------------------
-- 9. Guest feedback for creator
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_room_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    room_id UUID NOT NULL
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,

    guest_user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    creator_user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    rating SMALLINT NOT NULL
        CHECK (rating BETWEEN 1 AND 5),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (room_id, guest_user_id)
);

-- ---------------------------------------------------------
-- 10. Room reports
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS creator_live_room_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    room_id UUID NOT NULL
        REFERENCES creator_live_rooms(id) ON DELETE CASCADE,

    reporter_user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    reported_user_id BIGINT
        REFERENCES users(id) ON DELETE SET NULL,

    category VARCHAR(40) NOT NULL,

    details VARCHAR(2000),

    status VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'reviewing',
                'resolved',
                'dismissed'
            )
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    reviewed_at TIMESTAMPTZ,

    reviewed_by BIGINT
        REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS
    creator_live_reports_review_idx
ON creator_live_room_reports (
    status,
    created_at
);

COMMIT;

-- =========================================================
-- END OF PHASE 8
-- =========================================================
