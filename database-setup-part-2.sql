-- Virtual Yalda database setup, part 2 of 3.
-- Source migrations 008-013, in the documented order.
-- 009a intentionally follows 004_files.sql and precedes 009_chat_profiles.sql.
-- Run this file only after part 1 completed successfully.


-- ===== SOURCE: 008_challenges.sql =====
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


-- ===== SOURCE: 009a_user_profiles_compatibility.sql =====
-- 009a_user_profiles_compatibility.sql
-- Compatibility migration for the existing user_profiles table created in 001_users.sql.
-- Canonical user key: BIGINT. This migration preserves the original profile row id,
-- user_id, JSONB interests, privacy flags, and existing data.
-- Run after 001_users.sql and before application code relies on phase-4 profile fields.

BEGIN;

ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS avatar_file_id BIGINT,
    ADD COLUMN IF NOT EXISTS biography VARCHAR(500),
    ADD COLUMN IF NOT EXISTS profile_slug VARCHAR(80),
    ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS show_avatar BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS show_biography BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS show_interests BOOLEAN NOT NULL DEFAULT TRUE;

-- Keep the phase-1 JSONB interests column unchanged to avoid destructive type conversion.
-- Link avatar files to the BIGINT primary key in uploaded_files (phase 2).
DO $$
BEGIN
    IF to_regclass('public.uploaded_files') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM pg_constraint
           WHERE conname = 'fk_user_profiles_avatar_file'
             AND conrelid = 'public.user_profiles'::regclass
       ) THEN
        ALTER TABLE user_profiles
            ADD CONSTRAINT fk_user_profiles_avatar_file
            FOREIGN KEY (avatar_file_id) REFERENCES uploaded_files(id) ON DELETE SET NULL;
    END IF;
END $$;

-- Add a unique slug index safely for existing installations.
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_profiles_profile_slug
    ON user_profiles(profile_slug)
    WHERE profile_slug IS NOT NULL;

-- Preserve both legacy and phase-4 privacy controls while making their intent consistent.
-- These updates only tighten visibility when the legacy profile was already hidden.
UPDATE user_profiles
SET is_hidden = TRUE
WHERE profile_visible = FALSE AND is_hidden = FALSE;

UPDATE user_profiles
SET show_biography = FALSE
WHERE is_private = TRUE AND show_biography = TRUE;

UPDATE user_profiles
SET show_interests = FALSE
WHERE is_private = TRUE AND show_interests = TRUE;

COMMIT;


-- ===== SOURCE: 009_chat_profiles.sql =====
-- 009_chat_profiles.sql
-- PostgreSQL migration for public chat, profiles, comments, reactions and moderation.
-- Prerequisites: migrations 001-008; users(id) must be a primary/unique key.

BEGIN;

CREATE TABLE IF NOT EXISTS chat_user_preferences (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    message_color VARCHAR(24) NOT NULL DEFAULT '#6B7280',
    notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chat_message_color_format CHECK (message_color ~ '^#[0-9A-Fa-f]{6}$')
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    parent_message_id BIGINT REFERENCES chat_messages(id) ON DELETE SET NULL,
    message_text VARCHAR(2000) NOT NULL,
    message_color VARCHAR(24) NOT NULL DEFAULT '#6B7280',
    status VARCHAR(20) NOT NULL DEFAULT 'visible'
        CHECK (status IN ('visible', 'hidden', 'removed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    edited_at TIMESTAMPTZ,
    moderated_at TIMESTAMPTZ,
    CONSTRAINT chat_message_text_nonempty CHECK (length(trim(message_text)) > 0),
    CONSTRAINT chat_message_color_format CHECK (message_color ~ '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT chat_no_self_reply CHECK (parent_message_id IS NULL OR parent_message_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_created
    ON chat_messages(created_at DESC) WHERE status = 'visible';
CREATE INDEX IF NOT EXISTS idx_chat_messages_user_created
    ON chat_messages(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_parent
    ON chat_messages(parent_message_id) WHERE parent_message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS chat_message_edit_history (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    message_id BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    editor_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    previous_text VARCHAR(2000) NOT NULL,
    edited_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chat_edit_history_message
    ON chat_message_edit_history(message_id, edited_at DESC);

CREATE TABLE IF NOT EXISTS chat_message_reactions (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    message_id BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chat_reaction_nonempty CHECK (length(trim(reaction)) BETWEEN 1 AND 32),
    CONSTRAINT uq_chat_message_user_reaction UNIQUE (message_id, user_id, reaction)
);
CREATE INDEX IF NOT EXISTS idx_chat_reactions_message
    ON chat_message_reactions(message_id);

CREATE TABLE IF NOT EXISTS chat_message_reports (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    message_id BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    reporter_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    reason VARCHAR(40) NOT NULL
        CHECK (reason IN ('harassment', 'hate', 'spam', 'sexual_content', 'personal_data', 'other')),
    details VARCHAR(1000),
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'reviewing', 'resolved', 'dismissed')),
    reviewed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_message_reporter UNIQUE (message_id, reporter_user_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_reports_status
    ON chat_message_reports(status, created_at DESC);

CREATE TABLE IF NOT EXISTS chat_user_restrictions (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restriction_type VARCHAR(24) NOT NULL
        CHECK (restriction_type IN ('chat_read_only', 'chat_suspended')),
    reason TEXT,
    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ends_at TIMESTAMPTZ,
    created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chat_restriction_dates CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS idx_chat_restrictions_active
    ON chat_user_restrictions(user_id, starts_at, ends_at)
    WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS chat_moderation_logs (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    message_id BIGINT REFERENCES chat_messages(id) ON DELETE SET NULL,
    target_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    moderator_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(32) NOT NULL
        CHECK (action IN ('hide_message', 'remove_message', 'restore_message',
                          'restrict_user', 'revoke_restriction', 'dismiss_report')),
    reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chat_moderation_logs_created
    ON chat_moderation_logs(created_at DESC);

-- Public profile fields are optional; privacy flags are explicit.
CREATE TABLE IF NOT EXISTS user_profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    avatar_file_id BIGINT,
    biography VARCHAR(500),
    interests TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    profile_slug VARCHAR(80) UNIQUE,
    is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
    show_avatar BOOLEAN NOT NULL DEFAULT TRUE,
    show_biography BOOLEAN NOT NULL DEFAULT TRUE,
    show_interests BOOLEAN NOT NULL DEFAULT TRUE,
    comments_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profile_comments (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    profile_owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    parent_comment_id BIGINT REFERENCES profile_comments(id) ON DELETE CASCADE,
    body VARCHAR(1200) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'visible'
        CHECK (status IN ('visible', 'hidden', 'removed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    moderated_at TIMESTAMPTZ,
    CONSTRAINT profile_comment_body_nonempty CHECK (length(trim(body)) > 0),
    CONSTRAINT profile_comment_not_self_parent
        CHECK (parent_comment_id IS NULL OR parent_comment_id <> id)
);
CREATE INDEX IF NOT EXISTS idx_profile_comments_owner
    ON profile_comments(profile_owner_user_id, created_at DESC)
    WHERE status = 'visible';
CREATE INDEX IF NOT EXISTS idx_profile_comments_parent
    ON profile_comments(parent_comment_id) WHERE parent_comment_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS profile_reactions (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    profile_owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_profile_reaction_user UNIQUE (profile_owner_user_id, user_id),
    CONSTRAINT profile_reaction_nonempty CHECK (length(trim(reaction)) BETWEEN 1 AND 32)
);

CREATE TABLE IF NOT EXISTS profile_favorites (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_profile_favorite UNIQUE (user_id, target_user_id),
    CONSTRAINT profile_favorite_not_self CHECK (user_id <> target_user_id)
);
CREATE INDEX IF NOT EXISTS idx_profile_favorites_user
    ON profile_favorites(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS profile_reports (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    target_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reporter_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    reason VARCHAR(40) NOT NULL
        CHECK (reason IN ('impersonation', 'harassment', 'inappropriate_content',
                          'personal_data', 'spam', 'other')),
    details VARCHAR(1000),
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'reviewing', 'resolved', 'dismissed')),
    reviewed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_profile_reporter UNIQUE (target_user_id, reporter_user_id)
);
CREATE INDEX IF NOT EXISTS idx_profile_reports_status
    ON profile_reports(status, created_at DESC);

COMMIT;


-- ===== SOURCE: 010_advertising.sql =====
-- 010_advertising.sql
-- Advertisement submissions, placements, pricing, review history and renewal requests.
-- Prerequisites: migrations 001-008; users(id), events(id), uploaded_files(id).

BEGIN;

CREATE TABLE IF NOT EXISTS advertising_profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    brand_name VARCHAR(180) NOT NULL,
    description VARCHAR(1500),
    contact_method VARCHAR(40) NOT NULL
        CHECK (contact_method IN ('phone', 'website', 'social', 'other')),
    contact_value VARCHAR(500) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS advertisements (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    advertiser_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    event_id BIGINT REFERENCES events(id) ON DELETE SET NULL,
    title VARCHAR(180) NOT NULL,
    description VARCHAR(2000),
    media_type VARCHAR(20) NOT NULL
        CHECK (media_type IN ('image', 'video', 'carousel')),
    destination_url TEXT,
    status VARCHAR(24) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'submitted', 'under_review', 'approved',
                          'rejected', 'scheduled', 'active', 'paused',
                          'completed', 'cancelled')),
    submitted_at TIMESTAMPTZ,
    approved_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT advertisement_dates CHECK (
        starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at
    )
);
CREATE INDEX IF NOT EXISTS idx_advertisements_advertiser
    ON advertisements(advertiser_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_advertisements_status_dates
    ON advertisements(status, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS advertisement_media (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    advertisement_id BIGINT NOT NULL REFERENCES advertisements(id) ON DELETE CASCADE,
    file_id BIGINT NOT NULL REFERENCES uploaded_files(id) ON DELETE RESTRICT,
    media_type VARCHAR(20) NOT NULL CHECK (media_type IN ('image', 'video')),
    display_order SMALLINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_advertisement_file UNIQUE (advertisement_id, file_id)
);
CREATE INDEX IF NOT EXISTS idx_ad_media_order
    ON advertisement_media(advertisement_id, display_order);

CREATE TABLE IF NOT EXISTS advertising_pricing (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    placement_code VARCHAR(24) NOT NULL
        CHECK (placement_code IN ('home', 'games', 'public_chat', 'audio_rooms', 'video_rooms')),
    duration_days SMALLINT NOT NULL CHECK (duration_days > 0),
    amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
    currency_code CHAR(3) NOT NULL DEFAULT 'IRR',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    effective_until TIMESTAMPTZ,
    created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT advertising_pricing_dates CHECK (
        effective_until IS NULL OR effective_until > effective_from
    )
);
CREATE INDEX IF NOT EXISTS idx_ad_pricing_lookup
    ON advertising_pricing(placement_code, duration_days, effective_from DESC)
    WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS advertisement_placements (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    advertisement_id BIGINT NOT NULL REFERENCES advertisements(id) ON DELETE CASCADE,
    placement_code VARCHAR(24) NOT NULL
        CHECK (placement_code IN ('home', 'games', 'public_chat', 'audio_rooms', 'video_rooms')),
    display_priority SMALLINT NOT NULL DEFAULT 100,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT advertisement_placement_dates CHECK (ends_at > starts_at),
    CONSTRAINT uq_ad_placement_window UNIQUE (advertisement_id, placement_code, starts_at)
);
CREATE INDEX IF NOT EXISTS idx_ad_placements_live
    ON advertisement_placements(placement_code, starts_at, ends_at, display_priority)
    WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS advertisement_status_history (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    advertisement_id BIGINT NOT NULL REFERENCES advertisements(id) ON DELETE CASCADE,
    previous_status VARCHAR(24),
    new_status VARCHAR(24) NOT NULL,
    changed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ad_status_history
    ON advertisement_status_history(advertisement_id, created_at DESC);

CREATE TABLE IF NOT EXISTS advertisement_extension_requests (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    advertisement_id BIGINT NOT NULL REFERENCES advertisements(id) ON DELETE CASCADE,
    advertiser_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    requested_days SMALLINT NOT NULL CHECK (requested_days > 0),
    pricing_id BIGINT REFERENCES advertising_pricing(id) ON DELETE SET NULL,
    quoted_amount_minor BIGINT CHECK (quoted_amount_minor >= 0),
    currency_code CHAR(3) NOT NULL DEFAULT 'IRR',
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn', 'ordered')),
    reviewed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ad_extension_requests_status
    ON advertisement_extension_requests(status, created_at DESC);

COMMIT;


-- ===== SOURCE: 011_payments.sql =====
-- 011_payments.sql
-- Advertising orders, line items, payment attempts, receipts (uploaded_files) and gateway callback ledger.
-- Amounts are stored in the smallest currency unit; IRR is the default currency.
-- Never store card numbers, CVV, PIN, or gateway secrets in these tables.

BEGIN;

CREATE TABLE IF NOT EXISTS advertising_orders (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    advertiser_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    total_amount_minor BIGINT NOT NULL CHECK (total_amount_minor >= 0),
    currency_code CHAR(3) NOT NULL DEFAULT 'IRR',
    status VARCHAR(20) NOT NULL DEFAULT 'awaiting_payment'
        CHECK (status IN ('draft', 'awaiting_payment', 'paid', 'cancelled',
                          'expired', 'refunded', 'partially_refunded')),
    invoice_number VARCHAR(64) UNIQUE,
    invoice_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    confirmed_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_ad_orders_advertiser
    ON advertising_orders(advertiser_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_orders_status
    ON advertising_orders(status, created_at DESC);

CREATE TABLE IF NOT EXISTS advertising_order_items (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    order_id BIGINT NOT NULL REFERENCES advertising_orders(id) ON DELETE CASCADE,
    advertisement_id BIGINT REFERENCES advertisements(id) ON DELETE SET NULL,
    extension_request_id BIGINT REFERENCES advertisement_extension_requests(id) ON DELETE SET NULL,
    pricing_id BIGINT REFERENCES advertising_pricing(id) ON DELETE SET NULL,
    placement_code VARCHAR(24) NOT NULL
        CHECK (placement_code IN ('home', 'games', 'public_chat', 'audio_rooms', 'video_rooms')),
    duration_days SMALLINT NOT NULL CHECK (duration_days > 0),
    quantity SMALLINT NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_amount_minor BIGINT NOT NULL CHECK (unit_amount_minor >= 0),
    line_total_minor BIGINT NOT NULL CHECK (line_total_minor >= 0),
    currency_code CHAR(3) NOT NULL DEFAULT 'IRR',
    item_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT order_item_has_target CHECK (
        advertisement_id IS NOT NULL OR extension_request_id IS NOT NULL
    )
);
CREATE INDEX IF NOT EXISTS idx_ad_order_items_order
    ON advertising_order_items(order_id);

CREATE TABLE IF NOT EXISTS advertising_payments (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    order_id BIGINT NOT NULL REFERENCES advertising_orders(id) ON DELETE RESTRICT,
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    currency_code CHAR(3) NOT NULL DEFAULT 'IRR',
    gateway_name VARCHAR(50) NOT NULL,
    gateway_transaction_id VARCHAR(180),
    gateway_authority VARCHAR(180),
    tracking_code VARCHAR(100),
    idempotency_key VARCHAR(120) NOT NULL UNIQUE,
    status VARCHAR(20) NOT NULL DEFAULT 'created'
        CHECK (status IN ('created', 'redirected', 'pending', 'succeeded',
                          'failed', 'cancelled', 'refunded')),
    gateway_response JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_gateway_transaction UNIQUE (gateway_name, gateway_transaction_id)
);
CREATE INDEX IF NOT EXISTS idx_ad_payments_order
    ON advertising_payments(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_payments_status
    ON advertising_payments(status, created_at DESC);

CREATE TABLE IF NOT EXISTS advertising_payment_receipts (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    payment_id BIGINT NOT NULL REFERENCES advertising_payments(id) ON DELETE CASCADE,
    file_id BIGINT NOT NULL REFERENCES uploaded_files(id) ON DELETE RESTRICT,
    uploaded_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    verification_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (verification_status IN ('pending', 'accepted', 'rejected')),
    reviewed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    review_note TEXT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_status
    ON advertising_payment_receipts(verification_status, uploaded_at DESC);

CREATE TABLE IF NOT EXISTS payment_gateway_events (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    payment_id BIGINT REFERENCES advertising_payments(id) ON DELETE SET NULL,
    gateway_name VARCHAR(50) NOT NULL,
    gateway_event_id VARCHAR(180),
    event_type VARCHAR(80) NOT NULL,
    response_code VARCHAR(80),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
    processed_at TIMESTAMPTZ,
    processing_status VARCHAR(20) NOT NULL DEFAULT 'received'
        CHECK (processing_status IN ('received', 'processed', 'ignored', 'failed')),
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_gateway_event UNIQUE (gateway_name, gateway_event_id)
);
CREATE INDEX IF NOT EXISTS idx_gateway_events_unprocessed
    ON payment_gateway_events(processing_status, received_at)
    WHERE processing_status = 'received';

CREATE TABLE IF NOT EXISTS advertising_payment_audit (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    payment_id BIGINT REFERENCES advertising_payments(id) ON DELETE SET NULL,
    order_id BIGINT REFERENCES advertising_orders(id) ON DELETE SET NULL,
    actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(40) NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ad_payment_audit_created
    ON advertising_payment_audit(created_at DESC);

COMMIT;


-- ===== SOURCE: 012_admin_management.sql =====
BEGIN;

-- Assumption: public.users(id) exists. BIGINT is used for user IDs, matching phase 1 public.users(id).
-- If your users.id uses another type, align these FK column types before execution.

CREATE TABLE IF NOT EXISTS admin_roles (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    role_key VARCHAR(60) NOT NULL UNIQUE,
    title VARCHAR(120) NOT NULL,
    description TEXT,
    is_system_role BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_permissions (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    permission_key VARCHAR(100) NOT NULL UNIQUE,
    title VARCHAR(160) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_role_permissions (
    role_id BIGINT NOT NULL REFERENCES admin_roles(id) ON DELETE CASCADE,
    permission_id BIGINT NOT NULL REFERENCES admin_permissions(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS admin_accounts (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    role_id BIGINT NOT NULL REFERENCES admin_roles(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'revoked')),
    created_by_admin_id BIGINT REFERENCES admin_accounts(id) ON DELETE SET NULL,
    suspended_until TIMESTAMPTZ,
    suspension_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id)
);

CREATE TABLE IF NOT EXISTS admin_permission_overrides (
    admin_id BIGINT NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
    permission_id BIGINT NOT NULL REFERENCES admin_permissions(id) ON DELETE CASCADE,
    effect VARCHAR(10) NOT NULL CHECK (effect IN ('allow', 'deny')),
    granted_by_admin_id BIGINT REFERENCES admin_accounts(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (admin_id, permission_id)
);

CREATE TABLE IF NOT EXISTS admin_sessions (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    admin_id BIGINT NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
    session_token_hash TEXT NOT NULL UNIQUE,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS admin_two_factor_settings (
    admin_id BIGINT PRIMARY KEY REFERENCES admin_accounts(id) ON DELETE CASCADE,
    method VARCHAR(30) NOT NULL CHECK (method IN ('authenticator', 'passkey', 'email_code', 'other')),
    secret_ciphertext TEXT,
    recovery_codes_hashes JSONB NOT NULL DEFAULT '[]'::jsonb,
    enabled_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (jsonb_typeof(recovery_codes_hashes) = 'array')
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    actor_admin_id BIGINT REFERENCES admin_accounts(id) ON DELETE SET NULL,
    action_key VARCHAR(120) NOT NULL,
    target_type VARCHAR(80),
    target_id TEXT,
    outcome VARCHAR(20) NOT NULL DEFAULT 'success'
        CHECK (outcome IN ('success', 'failure', 'blocked')),
    reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_admin_accounts_role_status
    ON admin_accounts(role_id, status);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin_expiry
    ON admin_sessions(admin_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created
    ON admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_actor
    ON admin_audit_logs(actor_admin_id, created_at DESC);

COMMIT;


-- ===== SOURCE: 013_notifications.sql =====
BEGIN;

-- Assumption: public.users(id) exists and uses BIGINT, matching phase 1.
-- This migration uses the dedicated app_notifications name to reduce collision risk.

CREATE TABLE IF NOT EXISTS app_notifications (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category VARCHAR(50) NOT NULL,
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    importance VARCHAR(15) NOT NULL DEFAULT 'normal'
        CHECK (importance IN ('normal', 'important', 'critical')),
    action_url TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    scheduled_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    read_at TIMESTAMPTZ,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (jsonb_typeof(payload) = 'object')
);

CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    room_updates_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    profile_activity_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    advertising_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    system_announcements_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_delivery_attempts (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    notification_id BIGINT NOT NULL REFERENCES app_notifications(id) ON DELETE CASCADE,
    channel VARCHAR(30) NOT NULL DEFAULT 'in_app',
    status VARCHAR(20) NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'sent', 'failed', 'skipped')),
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    last_error_code VARCHAR(80),
    attempted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_notifications_user_unread
    ON app_notifications(user_id, created_at DESC)
    WHERE read_at IS NULL AND archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_app_notifications_delivery
    ON app_notifications(scheduled_at, created_at)
    WHERE delivered_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_notification_attempts_status
    ON notification_delivery_attempts(status, created_at);

COMMIT;
