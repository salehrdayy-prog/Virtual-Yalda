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
