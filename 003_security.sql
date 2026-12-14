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
