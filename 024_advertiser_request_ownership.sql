-- 024_advertiser_request_ownership.sql
-- Attach advertising submissions to the signed-in advertiser account.
BEGIN;

ALTER TABLE virtual_yalda.advertising_requests
  ADD COLUMN IF NOT EXISTS advertiser_user_id BIGINT
  REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS advertising_requests_owner_created_idx
  ON virtual_yalda.advertising_requests (advertiser_user_id, created_at DESC)
  WHERE advertiser_user_id IS NOT NULL;

COMMIT;
