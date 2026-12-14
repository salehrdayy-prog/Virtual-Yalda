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
