-- Virtual Yalda Database
-- Migration: 006_room_controls.sql
-- Requires: 005_rooms.sql
-- PostgreSQL 14+

BEGIN;

CREATE TABLE IF NOT EXISTS room_permissions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_member_id BIGINT NOT NULL UNIQUE REFERENCES room_members(id) ON DELETE RESTRICT,
    microphone_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    camera_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    chat_allowed BOOLEAN NOT NULL DEFAULT TRUE,
    stage_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_requests (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id BIGINT NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    processed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ,
    CONSTRAINT room_requests_status_valid CHECK (
        status IN ('pending', 'accepted', 'rejected', 'withdrawn', 'expired')
    )
);

CREATE INDEX IF NOT EXISTS room_requests_queue_idx
    ON room_requests (room_id, requested_at)
    WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS room_moderators (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id BIGINT NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    assigned_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    CONSTRAINT room_moderators_status_valid CHECK (
        status IN ('active', 'revoked')
    ),
    CONSTRAINT room_moderators_revocation_consistency CHECK (
        (status = 'revoked' AND revoked_at IS NOT NULL)
        OR status = 'active'
    )
);

-- At most one active assistant moderator per room.
CREATE UNIQUE INDEX IF NOT EXISTS room_one_active_moderator
    ON room_moderators (room_id)
    WHERE status = 'active';

CREATE TABLE IF NOT EXISTS room_moderator_permissions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    moderator_id BIGINT NOT NULL REFERENCES room_moderators(id) ON DELETE RESTRICT,
    permission_key VARCHAR(60) NOT NULL,
    is_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT room_moderator_permission_unique UNIQUE (moderator_id, permission_key),
    CONSTRAINT room_moderator_permission_key_valid CHECK (
        permission_key IN (
            'mute_guests',
            'invite_to_stage',
            'restrict_chat',
            'manage_speaker_requests',
            'pause_room_temporarily'
        )
    )
);

CREATE TABLE IF NOT EXISTS room_polls (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id BIGINT NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    question VARCHAR(500) NOT NULL,
    results_visibility VARCHAR(20) NOT NULL DEFAULT 'everyone',
    status VARCHAR(20) NOT NULL DEFAULT 'open',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    CONSTRAINT room_polls_visibility_valid CHECK (
        results_visibility IN ('everyone', 'creator_only')
    ),
    CONSTRAINT room_polls_status_valid CHECK (
        status IN ('open', 'closed')
    ),
    CONSTRAINT room_polls_question_not_empty CHECK (
        CHAR_LENGTH(BTRIM(question)) > 0
    ),
    CONSTRAINT room_polls_close_consistency CHECK (
        (status = 'closed' AND closed_at IS NOT NULL)
        OR status = 'open'
    )
);

CREATE INDEX IF NOT EXISTS room_polls_room_created_idx
    ON room_polls (room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS room_poll_options (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    poll_id BIGINT NOT NULL REFERENCES room_polls(id) ON DELETE RESTRICT,
    option_text VARCHAR(250) NOT NULL,
    display_order SMALLINT NOT NULL,
    CONSTRAINT room_poll_options_order_unique UNIQUE (poll_id, display_order),
    CONSTRAINT room_poll_options_order_nonnegative CHECK (display_order >= 0),
    CONSTRAINT room_poll_options_text_not_empty CHECK (
        CHAR_LENGTH(BTRIM(option_text)) > 0
    )
);

CREATE TABLE IF NOT EXISTS room_poll_votes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    poll_id BIGINT NOT NULL REFERENCES room_polls(id) ON DELETE RESTRICT,
    option_id BIGINT NOT NULL REFERENCES room_poll_options(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    voted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT room_poll_one_vote_per_user UNIQUE (poll_id, user_id)
);

CREATE INDEX IF NOT EXISTS room_poll_votes_option_idx
    ON room_poll_votes (option_id);

COMMIT;
