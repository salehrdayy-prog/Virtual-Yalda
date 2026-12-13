CREATE SCHEMA IF NOT EXISTS virtual_yalda;

CREATE TABLE IF NOT EXISTS virtual_yalda.schema_migrations (
  version VARCHAR(32) PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS virtual_yalda.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name VARCHAR(32) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_display_name_length CHECK (char_length(display_name) BETWEEN 2 AND 32),
  CONSTRAINT users_email_lowercase CHECK (email = lower(email))
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON virtual_yalda.users (email);
CREATE INDEX IF NOT EXISTS users_created_at_idx ON virtual_yalda.users (created_at DESC);

INSERT INTO virtual_yalda.schema_migrations (version, description)
VALUES ('0002-users-auth', 'Add user accounts for email/password authentication.')
ON CONFLICT (version) DO NOTHING;
