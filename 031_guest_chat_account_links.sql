-- 031_guest_chat_account_links.sql
-- Link new public-chat messages to registered accounts so participants can
-- open public profiles and use the existing report/favorite features.
BEGIN;

ALTER TABLE virtual_yalda.guest_chat_messages
    ADD COLUMN IF NOT EXISTS account_id BIGINT
        REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS guest_chat_messages_account_time_idx
    ON virtual_yalda.guest_chat_messages (account_id, created_at DESC)
    WHERE account_id IS NOT NULL;

COMMIT;
