-- Woo Titan: independent admin-managed payment QR per fixed deposit amount.
BEGIN;
CREATE TABLE IF NOT EXISTS finance.deposit_payment_qrs (
    amount_inr INTEGER PRIMARY KEY CHECK (amount_inr IN (100, 200, 500, 1000, 5000)),
    qr_image_data BYTEA NOT NULL,
    qr_content_type TEXT NOT NULL CHECK (qr_content_type IN ('image/jpeg','image/png','image/webp')),
    qr_filename TEXT NOT NULL CHECK (length(qr_filename) BETWEEN 1 AND 180),
    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by_account_id UUID REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    CONSTRAINT deposit_qr_image_size CHECK (octet_length(qr_image_data) BETWEEN 1 AND 2097152)
);
COMMENT ON TABLE finance.deposit_payment_qrs IS
'One independently managed payment QR per supported fixed INR deposit amount. Does not process or verify payments.';
COMMIT;
