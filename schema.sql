-- Virtual Yalda Phase 2.1
-- Name-only guest entry uses signed short-lived tokens; no email/password table is needed.
CREATE SCHEMA IF NOT EXISTS virtual_yalda;

CREATE TABLE IF NOT EXISTS virtual_yalda.schema_migrations (
  version VARCHAR(32) PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO virtual_yalda.schema_migrations (version, description)
VALUES ('0003-name-only-guest-entry', 'Use display-name-only guest sessions; no email or password registration.')
ON CONFLICT (version) DO NOTHING;


-- Lightweight presence heartbeat: one browser identity shared across tabs.
CREATE TABLE IF NOT EXISTS virtual_yalda.presence_sessions (
  visitor_id UUID PRIMARY KEY,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presence_sessions_last_seen_idx ON virtual_yalda.presence_sessions (last_seen);

-- Advertising requests are queued for manual review; they are never published automatically.
CREATE TABLE IF NOT EXISTS virtual_yalda.advertising_requests (
  id BIGSERIAL PRIMARY KEY,
  contact_name VARCHAR(80) NOT NULL,
  contact VARCHAR(120) NOT NULL,
  details VARCHAR(1200) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO virtual_yalda.schema_migrations (version, description)
VALUES ('0004-entry-page-presence-ads', 'Add visitor presence heartbeat and advertising request queue.')
ON CONFLICT (version) DO NOTHING;
