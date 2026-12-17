-- 028_advertising_review_payment_fields.sql
-- Track approved amounts and payment state; no payment is requested before approval.
BEGIN;

ALTER TABLE virtual_yalda.advertising_requests
  ADD COLUMN IF NOT EXISTS approved_amount_toman BIGINT,
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(120),
  ADD COLUMN IF NOT EXISTS payment_due_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'advertising_requests_payment_status_valid'
  ) THEN
    ALTER TABLE virtual_yalda.advertising_requests
      ADD CONSTRAINT advertising_requests_payment_status_valid
      CHECK (payment_status IN ('not_required', 'pending', 'paid', 'failed', 'refunded'));
  END IF;
END $$;

COMMIT;
