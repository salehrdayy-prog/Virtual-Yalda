-- Virtual Yalda database setup, part 1 of 3.
-- Source migrations 001-007, in the documented order.
-- Run this file only against the fresh project database.


-- ===== SOURCE: 001_users.sql =====
-- Virtual Yalda Database
-- Migration: 001_users.sql
-- PostgreSQL 14+
-- Creates the central user identity, roles, and role-specific profiles.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid(),
    username VARCHAR(32) NOT NULL,
    password_hash TEXT NOT NULL,
    display_name VARCHAR(60) NOT NULL,
    account_status VARCHAR(20) NOT NULL DEFAULT 'active',
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login_at TIMESTAMPTZ,
    last_activity_at TIMESTAMPTZ,

    CONSTRAINT users_public_id_unique UNIQUE (public_id),
    CONSTRAINT users_username_format CHECK (
        username ~ '^@?[A-Za-z0-9_]{3,31}$'
        AND CHAR_LENGTH(username) >= 4
    ),
    CONSTRAINT users_display_name_not_empty CHECK (
        CHAR_LENGTH(BTRIM(display_name)) BETWEEN 1 AND 60
    ),
    CONSTRAINT users_password_hash_not_empty CHECK (
        CHAR_LENGTH(BTRIM(password_hash)) > 0
    ),
    CONSTRAINT users_account_status_valid CHECK (
        account_status IN ('active', 'inactive', 'suspended', 'blocked', 'pending_deletion')
    )
);

-- Username uniqueness is case-insensitive.
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_unique
    ON users (LOWER(username));

CREATE INDEX IF NOT EXISTS users_status_created_idx
    ON users (account_status, created_at DESC);

CREATE INDEX IF NOT EXISTS users_last_activity_idx
    ON users (last_activity_at DESC);

CREATE TABLE IF NOT EXISTS user_roles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    role VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_roles_role_valid CHECK (
        role IN ('guest', 'blogger', 'advertiser')
    ),
    CONSTRAINT user_roles_status_valid CHECK (
        status IN ('active', 'inactive', 'revoked')
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS user_roles_one_active_role
    ON user_roles (user_id, role)
    WHERE status = 'active';

CREATE INDEX IF NOT EXISTS user_roles_user_status_idx
    ON user_roles (user_id, status);

CREATE TABLE IF NOT EXISTS user_profiles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    bio VARCHAR(500),
    interests JSONB NOT NULL DEFAULT '[]'::JSONB,
    is_private BOOLEAN NOT NULL DEFAULT FALSE,
    comments_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    profile_visible BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_profiles_interests_array CHECK (
        JSONB_TYPEOF(interests) = 'array'
    )
);

CREATE TABLE IF NOT EXISTS blogger_profiles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    description VARCHAR(1000),
    social_links JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT blogger_profiles_social_links_object CHECK (
        JSONB_TYPEOF(social_links) = 'object'
    )
);

-- Deliberately does not contain a follower/favorite counter.
CREATE TABLE IF NOT EXISTS advertiser_profiles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    brand_name VARCHAR(120) NOT NULL,
    brand_description VARCHAR(1000),
    contact_info JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT advertiser_profiles_brand_name_not_empty CHECK (
        CHAR_LENGTH(BTRIM(brand_name)) > 0
    ),
    CONSTRAINT advertiser_profiles_contact_info_object CHECK (
        JSONB_TYPEOF(contact_info) = 'object'
    )
);

CREATE TABLE IF NOT EXISTS user_status_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    previous_status VARCHAR(20),
    new_status VARCHAR(20) NOT NULL,
    changed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_status_history_new_status_valid CHECK (
        new_status IN ('active', 'inactive', 'suspended', 'blocked', 'pending_deletion')
    ),
    CONSTRAINT user_status_history_previous_status_valid CHECK (
        previous_status IS NULL OR previous_status IN
        ('active', 'inactive', 'suspended', 'blocked', 'pending_deletion')
    )
);

CREATE TABLE IF NOT EXISTS user_role_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    role VARCHAR(20) NOT NULL,
    action VARCHAR(20) NOT NULL,
    changed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_role_history_role_valid CHECK (
        role IN ('guest', 'blogger', 'advertiser')
    ),
    CONSTRAINT user_role_history_action_valid CHECK (
        action IN ('assigned', 'deactivated', 'reactivated', 'revoked')
    )
);

DROP TRIGGER IF EXISTS users_set_updated_at ON users;
CREATE TRIGGER users_set_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS user_roles_set_updated_at ON user_roles;
CREATE TRIGGER user_roles_set_updated_at
BEFORE UPDATE ON user_roles
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS user_profiles_set_updated_at ON user_profiles;
CREATE TRIGGER user_profiles_set_updated_at
BEFORE UPDATE ON user_profiles
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS blogger_profiles_set_updated_at ON blogger_profiles;
CREATE TRIGGER blogger_profiles_set_updated_at
BEFORE UPDATE ON blogger_profiles
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS advertiser_profiles_set_updated_at ON advertiser_profiles;
CREATE TRIGGER advertiser_profiles_set_updated_at
BEFORE UPDATE ON advertiser_profiles
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;


-- ===== SOURCE: 002_events.sql =====
-- Virtual Yalda Database
-- Migration: 002_events.sql
-- PostgreSQL 14+
-- Creates reusable cultural events and per-event module configuration.

BEGIN;

CREATE TABLE IF NOT EXISTS events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid(),
    event_name VARCHAR(150) NOT NULL,
    event_slug VARCHAR(100) NOT NULL,
    description TEXT,
    primary_language VARCHAR(10) NOT NULL DEFAULT 'fa',
    supported_languages JSONB NOT NULL DEFAULT '["fa","en"]'::JSONB,
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'draft',
    created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT events_public_id_unique UNIQUE (public_id),
    CONSTRAINT events_slug_unique UNIQUE (event_slug),
    CONSTRAINT events_name_not_empty CHECK (
        CHAR_LENGTH(BTRIM(event_name)) > 0
    ),
    CONSTRAINT events_slug_format CHECK (
        event_slug ~ '^[a-z0-9]+([_-][a-z0-9]+)*$'
    ),
    CONSTRAINT events_primary_language_valid CHECK (
        primary_language ~ '^[a-z]{2}(-[A-Z]{2})?$'
    ),
    CONSTRAINT events_supported_languages_array CHECK (
        JSONB_TYPEOF(supported_languages) = 'array'
    ),
    CONSTRAINT events_status_valid CHECK (
        status IN ('draft', 'scheduled', 'active', 'paused', 'completed', 'archived')
    ),
    CONSTRAINT events_date_range_valid CHECK (
        starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at
    )
);

CREATE INDEX IF NOT EXISTS events_status_dates_idx
    ON events (status, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS event_modules (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    module_code VARCHAR(60) NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    settings JSONB NOT NULL DEFAULT '{}'::JSONB,
    updated_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT event_modules_unique_code UNIQUE (event_id, module_code),
    CONSTRAINT event_modules_code_format CHECK (
        module_code ~ '^[a-z][a-z0-9_]{1,59}$'
    ),
    CONSTRAINT event_modules_settings_object CHECK (
        JSONB_TYPEOF(settings) = 'object'
    )
);

CREATE INDEX IF NOT EXISTS event_modules_enabled_idx
    ON event_modules (event_id, is_enabled);

CREATE TABLE IF NOT EXISTS event_translations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    language_code VARCHAR(10) NOT NULL,
    title VARCHAR(150) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT event_translations_unique_language UNIQUE (event_id, language_code),
    CONSTRAINT event_translations_language_valid CHECK (
        language_code ~ '^[a-z]{2}(-[A-Z]{2})?$'
    ),
    CONSTRAINT event_translations_title_not_empty CHECK (
        CHAR_LENGTH(BTRIM(title)) > 0
    )
);

CREATE INDEX IF NOT EXISTS event_translations_language_idx
    ON event_translations (language_code);

DROP TRIGGER IF EXISTS events_set_updated_at ON events;
CREATE TRIGGER events_set_updated_at
BEFORE UPDATE ON events
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS event_modules_set_updated_at ON event_modules;
CREATE TRIGGER event_modules_set_updated_at
BEFORE UPDATE ON event_modules
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS event_translations_set_updated_at ON event_translations;
CREATE TRIGGER event_translations_set_updated_at
BEFORE UPDATE ON event_translations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;


-- ===== SOURCE: 003_security.sql =====
-- Virtual Yalda Database
-- Migration: 003_security.sql
-- Requires: 001_users.sql
-- PostgreSQL 14+

BEGIN;

CREATE TABLE IF NOT EXISTS user_devices (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    device_fingerprint_hash TEXT,
    device_name VARCHAR(120),
    device_type VARCHAR(30),
    browser_name VARCHAR(100),
    operating_system VARCHAR(100),
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_trusted BOOLEAN NOT NULL DEFAULT FALSE,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT user_devices_type_valid CHECK (
        device_type IS NULL OR device_type IN ('desktop', 'mobile', 'tablet', 'unknown')
    )
);

CREATE INDEX IF NOT EXISTS user_devices_user_last_seen_idx
    ON user_devices (user_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS user_sessions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    device_id BIGINT REFERENCES user_devices(id) ON DELETE SET NULL,
    session_token_hash TEXT NOT NULL UNIQUE,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    revoked_reason VARCHAR(200),
    CONSTRAINT user_sessions_expiry_valid CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS user_sessions_user_active_idx
    ON user_sessions (user_id, expires_at DESC)
    WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS user_sessions_expiry_idx
    ON user_sessions (expires_at)
    WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS login_attempts (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    username_entered VARCHAR(32),
    ip_address INET,
    success BOOLEAN NOT NULL,
    failure_reason VARCHAR(120),
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS login_attempts_username_time_idx
    ON login_attempts (LOWER(username_entered), attempted_at DESC);

CREATE INDEX IF NOT EXISTS login_attempts_ip_time_idx
    ON login_attempts (ip_address, attempted_at DESC);

CREATE INDEX IF NOT EXISTS login_attempts_user_time_idx
    ON login_attempts (user_id, attempted_at DESC);

CREATE TABLE IF NOT EXISTS security_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    device_id BIGINT REFERENCES user_devices(id) ON DELETE SET NULL,
    event_type VARCHAR(60) NOT NULL,
    description TEXT,
    ip_address INET,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT security_events_metadata_object CHECK (
        JSONB_TYPEOF(metadata) = 'object'
    )
);

CREATE INDEX IF NOT EXISTS security_events_user_time_idx
    ON security_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS security_events_type_time_idx
    ON security_events (event_type, created_at DESC);

COMMIT;


-- ===== SOURCE: 004_files.sql =====
-- Virtual Yalda Database
-- Migration: 004_files.sql
-- Requires: 001_users.sql
-- File bytes are stored in external object storage, never in PostgreSQL.

BEGIN;

CREATE TABLE IF NOT EXISTS uploaded_files (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid(),
    owner_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    original_name VARCHAR(255) NOT NULL,
    storage_provider VARCHAR(40) NOT NULL,
    storage_key TEXT NOT NULL,
    mime_type VARCHAR(150) NOT NULL,
    file_size BIGINT NOT NULL,
    file_hash VARCHAR(128),
    scan_status VARCHAR(20) NOT NULL DEFAULT 'pending',
    file_status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,

    CONSTRAINT uploaded_files_public_id_unique UNIQUE (public_id),
    CONSTRAINT uploaded_files_storage_unique UNIQUE (storage_provider, storage_key),
    CONSTRAINT uploaded_files_size_nonnegative CHECK (file_size >= 0),
    CONSTRAINT uploaded_files_scan_status_valid CHECK (
        scan_status IN ('pending', 'clean', 'suspicious', 'rejected', 'failed')
    ),
    CONSTRAINT uploaded_files_file_status_valid CHECK (
        file_status IN ('active', 'quarantined', 'deleted', 'archived')
    ),
    CONSTRAINT uploaded_files_delete_consistency CHECK (
        (file_status = 'deleted' AND deleted_at IS NOT NULL)
        OR (file_status <> 'deleted')
    )
);

CREATE INDEX IF NOT EXISTS uploaded_files_owner_created_idx
    ON uploaded_files (owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS uploaded_files_scan_status_idx
    ON uploaded_files (scan_status, created_at);

CREATE INDEX IF NOT EXISTS uploaded_files_status_idx
    ON uploaded_files (file_status, created_at DESC);

CREATE TABLE IF NOT EXISTS file_status_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    file_id BIGINT NOT NULL REFERENCES uploaded_files(id) ON DELETE RESTRICT,
    previous_status VARCHAR(20),
    new_status VARCHAR(20) NOT NULL,
    changed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT file_history_new_status_valid CHECK (
        new_status IN ('active', 'quarantined', 'deleted', 'archived')
    ),
    CONSTRAINT file_history_previous_status_valid CHECK (
        previous_status IS NULL OR previous_status IN
        ('active', 'quarantined', 'deleted', 'archived')
    )
);

CREATE TABLE IF NOT EXISTS file_access_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    file_id BIGINT NOT NULL REFERENCES uploaded_files(id) ON DELETE RESTRICT,
    actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(30) NOT NULL,
    ip_address INET,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT file_access_action_valid CHECK (
        action IN ('upload', 'view', 'download', 'scan', 'quarantine', 'restore', 'delete')
    )
);

CREATE INDEX IF NOT EXISTS file_access_logs_file_time_idx
    ON file_access_logs (file_id, created_at DESC);

DROP TRIGGER IF EXISTS uploaded_files_set_updated_at ON uploaded_files;
CREATE TRIGGER uploaded_files_set_updated_at
BEFORE UPDATE ON uploaded_files
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;


-- ===== SOURCE: 005_rooms.sql =====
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


-- ===== SOURCE: 006_room_controls.sql =====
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


-- ===== SOURCE: 007_games.sql =====
-- Virtual Yalda Database
-- Migration: 007_games.sql
-- Requires: 001_users.sql, 002_events.sql
-- PostgreSQL 14+

BEGIN;

CREATE TABLE IF NOT EXISTS games (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid(),
    event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    game_code VARCHAR(60) NOT NULL,
    game_name VARCHAR(120) NOT NULL,
    description TEXT,
    game_category VARCHAR(60) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    supports_single_player BOOLEAN NOT NULL DEFAULT TRUE,
    supports_multiplayer BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT games_public_id_unique UNIQUE (public_id),
    CONSTRAINT games_event_code_unique UNIQUE (event_id, game_code),
    CONSTRAINT games_code_format CHECK (game_code ~ '^[a-z][a-z0-9_]{1,59}$'),
    CONSTRAINT games_name_not_empty CHECK (CHAR_LENGTH(BTRIM(game_name)) > 0),
    CONSTRAINT games_category_not_empty CHECK (CHAR_LENGTH(BTRIM(game_category)) > 0),
    CONSTRAINT games_mode_supported CHECK (
        supports_single_player OR supports_multiplayer
    )
);

CREATE INDEX IF NOT EXISTS games_event_active_idx
    ON games (event_id, is_active, game_category);

CREATE TABLE IF NOT EXISTS game_rooms (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid(),
    game_id BIGINT NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
    event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    room_name VARCHAR(100) NOT NULL,
    difficulty VARCHAR(20) NOT NULL DEFAULT 'medium',
    game_mode VARCHAR(20) NOT NULL,
    max_players SMALLINT NOT NULL DEFAULT 2,
    status VARCHAR(20) NOT NULL DEFAULT 'waiting',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,

    CONSTRAINT game_rooms_public_id_unique UNIQUE (public_id),
    CONSTRAINT game_rooms_name_not_empty CHECK (CHAR_LENGTH(BTRIM(room_name)) > 0),
    CONSTRAINT game_rooms_difficulty_valid CHECK (
        difficulty IN ('easy', 'medium', 'hard')
    ),
    CONSTRAINT game_rooms_mode_valid CHECK (
        game_mode IN ('single', 'duo', 'group')
    ),
    CONSTRAINT game_rooms_players_valid CHECK (
        max_players BETWEEN 1 AND 100
    ),
    CONSTRAINT game_rooms_status_valid CHECK (
        status IN ('waiting', 'active', 'completed', 'cancelled')
    ),
    CONSTRAINT game_rooms_time_order_valid CHECK (
        ended_at IS NULL OR started_at IS NULL OR ended_at >= started_at
    )
);

CREATE INDEX IF NOT EXISTS game_rooms_game_status_idx
    ON game_rooms (game_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS game_rooms_event_status_idx
    ON game_rooms (event_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS game_rooms_owner_idx
    ON game_rooms (owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS game_players (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game_room_id BIGINT NOT NULL REFERENCES game_rooms(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    player_status VARCHAR(20) NOT NULL DEFAULT 'joined',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at TIMESTAMPTZ,
    final_score NUMERIC(14, 3),
    final_rank INTEGER,

    CONSTRAINT game_players_status_valid CHECK (
        player_status IN ('joined', 'ready', 'playing', 'finished', 'left', 'disconnected')
    ),
    CONSTRAINT game_players_score_nonnegative CHECK (
        final_score IS NULL OR final_score >= 0
    ),
    CONSTRAINT game_players_rank_positive CHECK (
        final_rank IS NULL OR final_rank > 0
    ),
    CONSTRAINT game_players_time_valid CHECK (
        left_at IS NULL OR left_at >= joined_at
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS game_players_one_active_membership
    ON game_players (game_room_id, user_id)
    WHERE player_status IN ('joined', 'ready', 'playing');

CREATE INDEX IF NOT EXISTS game_players_user_idx
    ON game_players (user_id, joined_at DESC);

CREATE TABLE IF NOT EXISTS game_results (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game_id BIGINT NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
    game_room_id BIGINT REFERENCES game_rooms(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    score NUMERIC(14, 3) NOT NULL DEFAULT 0,
    duration_seconds INTEGER,
    difficulty VARCHAR(20) NOT NULL,
    result_data JSONB NOT NULL DEFAULT '{}'::JSONB,
    is_suspicious BOOLEAN NOT NULL DEFAULT FALSE,
    review_status VARCHAR(20) NOT NULL DEFAULT 'not_required',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT game_results_score_nonnegative CHECK (score >= 0),
    CONSTRAINT game_results_duration_nonnegative CHECK (
        duration_seconds IS NULL OR duration_seconds >= 0
    ),
    CONSTRAINT game_results_difficulty_valid CHECK (
        difficulty IN ('easy', 'medium', 'hard')
    ),
    CONSTRAINT game_results_review_status_valid CHECK (
        review_status IN ('not_required', 'flagged', 'under_review', 'confirmed', 'cleared')
    ),
    CONSTRAINT game_results_data_object CHECK (
        JSONB_TYPEOF(result_data) = 'object'
    )
);

CREATE INDEX IF NOT EXISTS game_results_user_game_date_idx
    ON game_results (user_id, game_id, created_at DESC);

CREATE INDEX IF NOT EXISTS game_results_leaderboard_idx
    ON game_results (game_id, difficulty, score DESC, created_at);

CREATE INDEX IF NOT EXISTS game_results_suspicious_idx
    ON game_results (review_status, created_at DESC)
    WHERE is_suspicious = TRUE;

CREATE TABLE IF NOT EXISTS game_invitations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game_room_id BIGINT NOT NULL REFERENCES game_rooms(id) ON DELETE RESTRICT,
    inviter_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    invited_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    responded_at TIMESTAMPTZ,

    CONSTRAINT game_invitations_not_self CHECK (inviter_user_id <> invited_user_id),
    CONSTRAINT game_invitations_status_valid CHECK (
        status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')
    ),
    CONSTRAINT game_invitations_expiry_valid CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS game_invitations_invited_pending_idx
    ON game_invitations (invited_user_id, created_at DESC)
    WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS game_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    game_id BIGINT NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
    game_result_id BIGINT NOT NULL UNIQUE REFERENCES game_results(id) ON DELETE RESTRICT,
    played_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS game_history_user_date_idx
    ON game_history (user_id, played_at DESC);

CREATE TABLE IF NOT EXISTS game_chat_messages (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game_room_id BIGINT NOT NULL REFERENCES game_rooms(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    message_text VARCHAR(1000) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT game_chat_message_not_empty CHECK (
        CHAR_LENGTH(BTRIM(message_text)) > 0
    )
);

CREATE INDEX IF NOT EXISTS game_chat_room_date_idx
    ON game_chat_messages (game_room_id, created_at);

COMMIT;
