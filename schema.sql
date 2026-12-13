-- Virtual Yalda database foundation.
-- This phase intentionally creates no user or chat tables yet.
-- Later migrations will add accounts, guest sessions, rooms, messages,
-- moderation records, games, and event data with appropriate constraints.

CREATE SCHEMA IF NOT EXISTS virtual_yalda;

CREATE TABLE IF NOT EXISTS virtual_yalda.schema_migrations (
  version VARCHAR(32) PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO virtual_yalda.schema_migrations (version, description)
VALUES ('0001-foundation', 'Create the initial application schema namespace and migration ledger.')
ON CONFLICT (version) DO NOTHING;