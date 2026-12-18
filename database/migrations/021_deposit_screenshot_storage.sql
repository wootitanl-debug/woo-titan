-- Woo Titan Deposit Screenshot Storage (migration 021)
-- Screenshot bytes are stored temporarily in Neon; request and review records remain permanent.
BEGIN;

ALTER TABLE finance.deposit_requests
  ADD COLUMN IF NOT EXISTS screenshot_data bytea,
  ADD COLUMN IF NOT EXISTS screenshot_content_type text,
  ADD COLUMN IF NOT EXISTS screenshot_filename text,
  ADD COLUMN IF NOT EXISTS screenshot_expires_at timestamptz;

ALTER TABLE finance.deposit_requests
  ADD CONSTRAINT deposit_requests_screenshot_metadata_check CHECK (
    (screenshot_data IS NULL AND screenshot_content_type IS NULL AND screenshot_filename IS NULL AND screenshot_expires_at IS NULL)
    OR
    (screenshot_data IS NOT NULL
      AND octet_length(screenshot_data) BETWEEN 1 AND 5242880
      AND screenshot_content_type IN ('image/jpeg', 'image/png', 'image/webp')
      AND screenshot_filename IS NOT NULL
      AND length(screenshot_filename) BETWEEN 1 AND 180
      AND screenshot_expires_at IS NOT NULL)
  );

CREATE INDEX IF NOT EXISTS deposit_requests_screenshot_expiry_idx
  ON finance.deposit_requests(screenshot_expires_at)
  WHERE screenshot_data IS NOT NULL;

COMMENT ON COLUMN finance.deposit_requests.screenshot_data IS
  'Temporary player-uploaded image; application cleanup removes bytes after screenshot_expires_at while preserving request history.';
COMMENT ON COLUMN finance.deposit_requests.screenshot_expires_at IS
  'Screenshot expiry timestamp, set to seven days after submission.';

COMMIT;
