-- 020_guest_public_chat.sql
-- Public chat for temporary display-name guest sessions.
-- Safe to run once; does not alter existing user/profile/chat tables.

CREATE SCHEMA IF NOT EXISTS virtual_yalda;

CREATE TABLE IF NOT EXISTS virtual_yalda.guest_chat_messages (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    guest_id UUID NOT NULL,
    display_name VARCHAR(32) NOT NULL,
    message_text VARCHAR(1000) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'visible'
        CHECK (status IN ('visible', 'hidden', 'removed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT guest_chat_display_name_nonempty
        CHECK (CHAR_LENGTH(BTRIM(display_name)) BETWEEN 2 AND 32),
    CONSTRAINT guest_chat_message_nonempty
        CHECK (CHAR_LENGTH(BTRIM(message_text)) BETWEEN 1 AND 1000)
);

CREATE INDEX IF NOT EXISTS guest_chat_messages_visible_id_idx
    ON virtual_yalda.guest_chat_messages (id DESC)
    WHERE status = 'visible';

CREATE INDEX IF NOT EXISTS guest_chat_messages_guest_time_idx
    ON virtual_yalda.guest_chat_messages (guest_id, created_at DESC);
