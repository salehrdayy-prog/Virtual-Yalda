-- 032_challenge_participants.sql
-- Tracks registered guest participation in individual and team challenges.
BEGIN;

CREATE TABLE IF NOT EXISTS challenge_participants (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    challenge_id BIGINT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id BIGINT REFERENCES challenge_teams(id) ON DELETE SET NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'joined'
        CHECK (status IN ('joined', 'submitted', 'withdrawn')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    submitted_at TIMESTAMPTZ,
    UNIQUE (challenge_id, user_id)
);

CREATE INDEX IF NOT EXISTS challenge_participants_user_idx
    ON challenge_participants (user_id, joined_at DESC);
CREATE INDEX IF NOT EXISTS challenge_participants_challenge_idx
    ON challenge_participants (challenge_id, status, joined_at);

COMMIT;
