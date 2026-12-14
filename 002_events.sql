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
