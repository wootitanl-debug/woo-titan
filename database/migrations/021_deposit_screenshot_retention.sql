-- Woo Titan deposit screenshot storage (migration 021)
-- Screenshots are stored in Neon for seven days; request records remain permanent.
BEGIN;

ALTER TABLE finance.deposit_requests
  ADD COLUMN screenshot_data bytea,
  ADD COLUMN screenshot_mime_type text,
  ADD COLUMN screenshot_expires_at timestamptz;

ALTER TABLE finance.deposit_requests
  ADD CONSTRAINT deposit_requests_screenshot_data_check CHECK (
    (screenshot_data IS NULL AND screenshot_mime_type IS NULL AND screenshot_expires_at IS NULL)
    OR
    (screenshot_data IS NOT NULL
      AND octet_length(screenshot_data) BETWEEN 1 AND 5242880
      AND screenshot_mime_type IS NOT NULL
      AND screenshot_mime_type IN ('image/jpeg', 'image/png', 'image/webp')
      AND screenshot_expires_at IS NOT NULL)
  );

CREATE INDEX deposit_requests_screenshot_expiry_idx
  ON finance.deposit_requests(screenshot_expires_at)
  WHERE screenshot_data IS NOT NULL;

COMMENT ON COLUMN finance.deposit_requests.screenshot_data IS
  'Optional image bytes stored in Neon; application deletes after seven days.';
COMMENT ON COLUMN finance.deposit_requests.screenshot_expires_at IS
  'Seven-day expiry timestamp for optional screenshot data; deposit request metadata is retained.';

COMMIT;
