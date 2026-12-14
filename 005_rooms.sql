-- Virtual Yalda Database
-- Migration: 005_rooms.sql
-- Requires: 001_users.sql, 002_events.sql, 004_files.sql
-- PostgreSQL 14+

BEGIN;

CREATE TABLE IF NOT EXISTS rooms (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid(),
    owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    room_name VARCHAR(100) NOT NULL,
    description VARCHAR(1000),
    cover_file_id BIGINT REFERENCES uploaded_files(id) ON DELETE SET NULL,
    room_type VARCHAR(20) NOT NULL,
    capacity SMALLINT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
    chat_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    stage_chat_only BOOLEAN NOT NULL DEFAULT FALSE,
    guest_join_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    welcome_message VARCHAR(500),
    pinned_message_id BIGINT,
    scheduled_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT rooms_public_id_unique UNIQUE (public_id),
    CONSTRAINT rooms_name_not_empty CHECK (CHAR_LENGTH(BTRIM(room_name)) > 0),
    CONSTRAINT rooms_type_valid CHECK (room_type IN ('audio', 'video')),
    CONSTRAINT rooms_capacity_valid CHECK (capacity BETWEEN 3 AND 30),
    CONSTRAINT rooms_status_valid CHECK (
        status IN ('scheduled', 'active', 'paused', 'ended', 'cancelled')
    ),
    CONSTRAINT rooms_time_order_valid CHECK (
        ended_at IS NULL OR started_at IS NULL OR ended_at >= started_at
    )
);

-- A blogger may own at most one scheduled/active/paused room at a time.
CREATE UNIQUE INDEX IF NOT EXISTS rooms_one_open_room_per_owner
    ON rooms (owner_user_id)
    WHERE status IN ('scheduled', 'active', 'paused');

CREATE INDEX IF NOT EXISTS rooms_event_status_type_idx
    ON rooms (event_id, status, room_type, scheduled_at);

CREATE INDEX IF NOT EXISTS rooms_owner_created_idx
    ON rooms (owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS room_members (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id BIGINT NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    member_role VARCHAR(20) NOT NULL DEFAULT 'guest',
    member_status VARCHAR(20) NOT NULL DEFAULT 'active',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at TIMESTAMPTZ,
    is_on_stage BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT room_members_role_valid CHECK (
        member_role IN ('host', 'guest', 'moderator')
    ),
    CONSTRAINT room_members_status_valid CHECK (
        member_status IN ('active', 'left', 'removed', 'disconnected')
    ),
    CONSTRAINT room_members_time_valid CHECK (
        left_at IS NULL OR left_at >= joined_at
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS room_members_one_active_user
    ON room_members (room_id, user_id)
    WHERE member_status = 'active';

CREATE INDEX IF NOT EXISTS room_members_room_status_idx
    ON room_members (room_id, member_status);

CREATE INDEX IF NOT EXISTS room_members_user_joined_idx
    ON room_members (user_id, joined_at DESC);

CREATE TABLE IF NOT EXISTS room_attendance (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id BIGINT NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    joined_at TIMESTAMPTZ NOT NULL,
    left_at TIMESTAMPTZ,
    duration_seconds INTEGER,
    leave_reason VARCHAR(40),
    CONSTRAINT room_attendance_time_valid CHECK (
        left_at IS NULL OR left_at >= joined_at
    ),
    CONSTRAINT room_attendance_duration_valid CHECK (
        duration_seconds IS NULL OR duration_seconds >= 0
    )
);

CREATE INDEX IF NOT EXISTS room_attendance_room_joined_idx
    ON room_attendance (room_id, joined_at);

CREATE INDEX IF NOT EXISTS room_attendance_user_joined_idx
    ON room_attendance (user_id, joined_at DESC);

CREATE TABLE IF NOT EXISTS room_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id BIGINT NOT NULL UNIQUE REFERENCES rooms(id) ON DELETE RESTRICT,
    owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    room_name VARCHAR(100) NOT NULL,
    room_type VARCHAR(20) NOT NULL,
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    total_attendees INTEGER NOT NULL DEFAULT 0,
    duration_seconds INTEGER,
    ending_reason VARCHAR(50),
    archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT room_history_type_valid CHECK (room_type IN ('audio', 'video')),
    CONSTRAINT room_history_attendees_nonnegative CHECK (total_attendees >= 0),
    CONSTRAINT room_history_duration_nonnegative CHECK (
        duration_seconds IS NULL OR duration_seconds >= 0
    )
);

CREATE TABLE IF NOT EXISTS room_runtime_state (
    room_id BIGINT PRIMARY KEY REFERENCES rooms(id) ON DELETE RESTRICT,
    host_connected BOOLEAN NOT NULL DEFAULT FALSE,
    disconnected_at TIMESTAMPTZ,
    auto_close_at TIMESTAMPTZ,
    connection_generation BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT room_runtime_generation_nonnegative CHECK (connection_generation >= 0)
);

CREATE TABLE IF NOT EXISTS room_stage_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id BIGINT NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    action VARCHAR(30) NOT NULL,
    changed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT room_stage_action_valid CHECK (
        action IN ('invited', 'accepted', 'declined', 'joined_stage', 'left_stage', 'removed_from_stage')
    )
);

CREATE INDEX IF NOT EXISTS room_stage_history_room_time_idx
    ON room_stage_history (room_id, created_at DESC);

DROP TRIGGER IF EXISTS rooms_set_updated_at ON rooms;
CREATE TRIGGER rooms_set_updated_at
BEFORE UPDATE ON rooms
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
