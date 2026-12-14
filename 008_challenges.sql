-- Virtual Yalda Database
-- Migration: 008_challenges.sql
-- Requires: 001_users.sql, 002_events.sql, 004_files.sql
-- PostgreSQL 14+

BEGIN;

CREATE TABLE IF NOT EXISTS challenges (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid(),
    blogger_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    title VARCHAR(180) NOT NULL,
    description TEXT,
    category VARCHAR(60) NOT NULL,
    challenge_type VARCHAR(20) NOT NULL,
    difficulty VARCHAR(20) NOT NULL DEFAULT 'medium',
    status VARCHAR(20) NOT NULL DEFAULT 'draft',
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT challenges_public_id_unique UNIQUE (public_id),
    CONSTRAINT challenges_title_not_empty CHECK (CHAR_LENGTH(BTRIM(title)) > 0),
    CONSTRAINT challenges_category_not_empty CHECK (CHAR_LENGTH(BTRIM(category)) > 0),
    CONSTRAINT challenges_type_valid CHECK (
        challenge_type IN ('individual', 'team')
    ),
    CONSTRAINT challenges_difficulty_valid CHECK (
        difficulty IN ('easy', 'medium', 'hard')
    ),
    CONSTRAINT challenges_status_valid CHECK (
        status IN ('draft', 'scheduled', 'published', 'active', 'closed', 'completed', 'cancelled')
    ),
    CONSTRAINT challenges_date_range_valid CHECK (
        starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at
    )
);

CREATE INDEX IF NOT EXISTS challenges_event_status_dates_idx
    ON challenges (event_id, status, starts_at, ends_at);

CREATE INDEX IF NOT EXISTS challenges_blogger_created_idx
    ON challenges (blogger_id, created_at DESC);

CREATE TABLE IF NOT EXISTS challenge_questions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    challenge_id BIGINT NOT NULL REFERENCES challenges(id) ON DELETE RESTRICT,
    question_text TEXT NOT NULL,
    question_type VARCHAR(20) NOT NULL,
    points NUMERIC(10, 2) NOT NULL DEFAULT 1,
    display_order INTEGER NOT NULL,
    attachment_file_id BIGINT REFERENCES uploaded_files(id) ON DELETE SET NULL,
    correct_answer_visibility VARCHAR(20) NOT NULL DEFAULT 'after_close',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT challenge_questions_type_valid CHECK (
        question_type IN ('multiple_choice', 'written')
    ),
    CONSTRAINT challenge_questions_points_nonnegative CHECK (points >= 0),
    CONSTRAINT challenge_questions_order_nonnegative CHECK (display_order >= 0),
    CONSTRAINT challenge_questions_visibility_valid CHECK (
        correct_answer_visibility IN ('never', 'after_close', 'always')
    ),
    CONSTRAINT challenge_questions_text_not_empty CHECK (
        CHAR_LENGTH(BTRIM(question_text)) > 0
    ),
    CONSTRAINT challenge_questions_order_unique UNIQUE (challenge_id, display_order)
);

CREATE TABLE IF NOT EXISTS challenge_question_options (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    question_id BIGINT NOT NULL REFERENCES challenge_questions(id) ON DELETE RESTRICT,
    option_text VARCHAR(500) NOT NULL,
    display_order SMALLINT NOT NULL,
    is_correct BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT challenge_options_order_unique UNIQUE (question_id, display_order),
    CONSTRAINT challenge_options_order_nonnegative CHECK (display_order >= 0),
    CONSTRAINT challenge_options_text_not_empty CHECK (
        CHAR_LENGTH(BTRIM(option_text)) > 0
    )
);

CREATE TABLE IF NOT EXISTS challenge_teams (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    challenge_id BIGINT NOT NULL REFERENCES challenges(id) ON DELETE RESTRICT,
    team_name VARCHAR(100) NOT NULL,
    captain_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT challenge_teams_name_not_empty CHECK (
        CHAR_LENGTH(BTRIM(team_name)) > 0
    ),
    CONSTRAINT challenge_teams_name_unique UNIQUE (challenge_id, team_name)
);

CREATE TABLE IF NOT EXISTS challenge_team_members (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    team_id BIGINT NOT NULL REFERENCES challenge_teams(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT challenge_team_member_unique UNIQUE (team_id, user_id)
);

CREATE INDEX IF NOT EXISTS challenge_team_members_user_idx
    ON challenge_team_members (user_id, joined_at DESC);

CREATE TABLE IF NOT EXISTS challenge_answers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    challenge_id BIGINT NOT NULL REFERENCES challenges(id) ON DELETE RESTRICT,
    question_id BIGINT NOT NULL REFERENCES challenge_questions(id) ON DELETE RESTRICT,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    selected_option_id BIGINT REFERENCES challenge_question_options(id) ON DELETE RESTRICT,
    answer_text TEXT,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_final BOOLEAN NOT NULL DEFAULT FALSE,

    CONSTRAINT challenge_answers_question_user_unique UNIQUE (question_id, user_id),
    CONSTRAINT challenge_answers_has_content CHECK (
        selected_option_id IS NOT NULL OR
        (answer_text IS NOT NULL AND CHAR_LENGTH(BTRIM(answer_text)) > 0)
    )
);

CREATE INDEX IF NOT EXISTS challenge_answers_challenge_user_idx
    ON challenge_answers (challenge_id, user_id);

CREATE TABLE IF NOT EXISTS challenge_results (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    challenge_id BIGINT NOT NULL REFERENCES challenges(id) ON DELETE RESTRICT,
    user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
    team_id BIGINT REFERENCES challenge_teams(id) ON DELETE RESTRICT,
    total_score NUMERIC(12, 2) NOT NULL DEFAULT 0,
    final_rank INTEGER,
    is_winner BOOLEAN NOT NULL DEFAULT FALSE,
    evaluated_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    finalized_at TIMESTAMPTZ,
    CONSTRAINT challenge_results_subject_exactly_one CHECK (
        (user_id IS NOT NULL AND team_id IS NULL)
        OR (user_id IS NULL AND team_id IS NOT NULL)
    ),
    CONSTRAINT challenge_results_score_nonnegative CHECK (total_score >= 0),
    CONSTRAINT challenge_results_rank_positive CHECK (
        final_rank IS NULL OR final_rank > 0
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS challenge_results_one_user_result
    ON challenge_results (challenge_id, user_id)
    WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS challenge_results_one_team_result
    ON challenge_results (challenge_id, team_id)
    WHERE team_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS challenge_results_leaderboard_idx
    ON challenge_results (challenge_id, total_score DESC, final_rank);

CREATE TABLE IF NOT EXISTS challenge_prizes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    challenge_id BIGINT NOT NULL REFERENCES challenges(id) ON DELETE RESTRICT,
    title VARCHAR(150) NOT NULL,
    description TEXT,
    winner_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    winner_team_id BIGINT REFERENCES challenge_teams(id) ON DELETE SET NULL,
    delivery_status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    delivered_at TIMESTAMPTZ,

    CONSTRAINT challenge_prizes_title_not_empty CHECK (
        CHAR_LENGTH(BTRIM(title)) > 0
    ),
    CONSTRAINT challenge_prizes_winner_exactly_one CHECK (
        NOT (winner_user_id IS NOT NULL AND winner_team_id IS NOT NULL)
    ),
    CONSTRAINT challenge_prizes_delivery_status_valid CHECK (
        delivery_status IN ('pending', 'in_progress', 'delivered', 'cancelled')
    )
);

DROP TRIGGER IF EXISTS challenges_set_updated_at ON challenges;
CREATE TRIGGER challenges_set_updated_at
BEFORE UPDATE ON challenges
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
