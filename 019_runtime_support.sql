-- 019_runtime_support.sql
-- Runtime tables required by the currently implemented Express API.
-- Safe to apply after migrations 001-018 on a fresh database.

BEGIN;

CREATE SCHEMA IF NOT EXISTS virtual_yalda;

CREATE TABLE IF NOT EXISTS virtual_yalda.presence_sessions (
    visitor_id UUID PRIMARY KEY,
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS presence_sessions_last_seen_idx
    ON virtual_yalda.presence_sessions (last_seen DESC);

CREATE TABLE IF NOT EXISTS virtual_yalda.advertising_requests (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    contact_name VARCHAR(80) NOT NULL,
    contact VARCHAR(120) NOT NULL,
    details VARCHAR(1200) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'under_review', 'approved', 'rejected', 'closed')),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT advertising_requests_contact_name_nonempty
        CHECK (CHAR_LENGTH(BTRIM(contact_name)) >= 2),
    CONSTRAINT advertising_requests_contact_nonempty
        CHECK (CHAR_LENGTH(BTRIM(contact)) >= 3),
    CONSTRAINT advertising_requests_details_nonempty
        CHECK (CHAR_LENGTH(BTRIM(details)) >= 10)
);

CREATE INDEX IF NOT EXISTS advertising_requests_status_created_idx
    ON virtual_yalda.advertising_requests (status, created_at DESC);

COMMIT;
