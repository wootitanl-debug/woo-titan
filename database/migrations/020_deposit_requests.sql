-- Woo Titan Deposit Requests foundation (migration 020)
-- Stores player-submitted deposit requests for admin review.
-- This migration does not process payments or credit BC.
BEGIN;

CREATE SCHEMA IF NOT EXISTS finance;

CREATE TABLE finance.deposit_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    wallet_id uuid NOT NULL REFERENCES finance.wallets(id) ON DELETE RESTRICT,
    amount_inr integer NOT NULL CHECK (amount_inr IN (100, 200, 500, 1000, 5000)),
    reference_id text NOT NULL CHECK (length(trim(reference_id)) BETWEEN 4 AND 100),
    reference_id_normalized text GENERATED ALWAYS AS (upper(regexp_replace(trim(reference_id), '\s+', '', 'g'))) STORED,
    screenshot_storage_key text,
    status text NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    submitted_at timestamptz NOT NULL DEFAULT now(),
    reviewed_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    reviewed_at timestamptz,
    review_reason text,
    ledger_transaction_id uuid REFERENCES finance.ledger_transactions(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT deposit_requests_review_state_check CHECK (
        (status = 'PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL AND ledger_transaction_id IS NULL)
        OR
        (status = 'APPROVED' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND ledger_transaction_id IS NOT NULL)
        OR
        (status = 'REJECTED' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND ledger_transaction_id IS NULL)
    ),
    CONSTRAINT deposit_requests_review_reason_check CHECK (
        review_reason IS NULL OR length(trim(review_reason)) BETWEEN 3 AND 500
    ),
    CONSTRAINT deposit_requests_screenshot_key_check CHECK (
        screenshot_storage_key IS NULL OR length(trim(screenshot_storage_key)) BETWEEN 1 AND 500
    )
);


CREATE FUNCTION finance.validate_deposit_request_wallet_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_owner uuid;
    v_wallet_type text;
BEGIN
    SELECT owner_account_id, wallet_type INTO v_owner, v_wallet_type
    FROM finance.wallets WHERE id = NEW.wallet_id FOR KEY SHARE;
    IF NOT FOUND OR v_owner IS DISTINCT FROM NEW.player_account_id OR v_wallet_type <> 'PLAYER' THEN
        RAISE EXCEPTION 'Deposit request must reference the submitting player's PLAYER wallet';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER deposit_requests_wallet_owner_check
BEFORE INSERT OR UPDATE OF player_account_id, wallet_id
ON finance.deposit_requests
FOR EACH ROW EXECUTE FUNCTION finance.validate_deposit_request_wallet_owner();

-- A reference/UTR can be submitted only once, regardless of request status.
CREATE UNIQUE INDEX deposit_requests_reference_unique
    ON finance.deposit_requests(reference_id_normalized);

-- Multiple pending requests per player are intentionally allowed.
CREATE INDEX deposit_requests_player_submitted_idx
    ON finance.deposit_requests(player_account_id, submitted_at DESC);
CREATE INDEX deposit_requests_status_submitted_idx
    ON finance.deposit_requests(status, submitted_at ASC);
CREATE INDEX deposit_requests_wallet_idx
    ON finance.deposit_requests(wallet_id, submitted_at DESC);

CREATE FUNCTION finance.set_deposit_request_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END $$;

CREATE TRIGGER deposit_requests_updated_at
BEFORE UPDATE ON finance.deposit_requests
FOR EACH ROW EXECUTE FUNCTION finance.set_deposit_request_updated_at();

-- Prevent changing ownership, amount, or reference after submission; review state
-- and screenshot metadata remain available to the controlled API workflow.
CREATE FUNCTION finance.guard_deposit_request_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.player_account_id IS DISTINCT FROM OLD.player_account_id
       OR NEW.wallet_id IS DISTINCT FROM OLD.wallet_id
       OR NEW.amount_inr IS DISTINCT FROM OLD.amount_inr
       OR NEW.reference_id IS DISTINCT FROM OLD.reference_id
       OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
        RAISE EXCEPTION 'Deposit request submission details are immutable';
    END IF;
    IF OLD.status <> 'PENDING' AND NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'A reviewed deposit request cannot change status';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER deposit_requests_identity_guard
BEFORE UPDATE ON finance.deposit_requests
FOR EACH ROW EXECUTE FUNCTION finance.guard_deposit_request_identity();

COMMIT;
