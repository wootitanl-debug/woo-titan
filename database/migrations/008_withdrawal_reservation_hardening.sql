-- Woo Titan Migration 008: Withdrawal Reservation State Hardening
-- Development safeguard migration. Does NOT implement the full atomic BC
-- reservation/approval/release workflow; that requires backend procedures.
BEGIN;

-- A reservation must be unresolved while RESERVED and must point to a
-- posted, matching ledger transaction once CONSUMED or RELEASED.
ALTER TABLE finance.withdrawal_reservations
    DROP CONSTRAINT IF EXISTS withdrawal_reservations_check;

ALTER TABLE finance.withdrawal_reservations
    ADD CONSTRAINT withdrawal_reservations_resolution_state_check
    CHECK (
        (
            status = 'RESERVED'
            AND resolved_at IS NULL
            AND resolution_transaction_id IS NULL
        )
        OR
        (
            status IN ('CONSUMED', 'RELEASED')
            AND resolved_at IS NOT NULL
            AND resolution_transaction_id IS NOT NULL
        )
    );

-- One resolution ledger transaction may resolve only one reservation.
CREATE UNIQUE INDEX IF NOT EXISTS withdrawal_reservations_resolution_tx_uidx
ON finance.withdrawal_reservations(resolution_transaction_id)
WHERE resolution_transaction_id IS NOT NULL;

CREATE OR REPLACE FUNCTION finance.guard_withdrawal_reservation_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_transaction_type text;
    v_transaction_status text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Withdrawal reservations cannot be deleted';
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'RESERVED'
           OR NEW.resolved_at IS NOT NULL
           OR NEW.resolution_transaction_id IS NOT NULL THEN
            RAISE EXCEPTION 'New withdrawal reservations must start in RESERVED state';
        END IF;
        RETURN NEW;
    END IF;

    -- Identity, amount and reservation timestamp are immutable.
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.wallet_id IS DISTINCT FROM OLD.wallet_id
       OR NEW.request_reference IS DISTINCT FROM OLD.request_reference
       OR NEW.amount_units IS DISTINCT FROM OLD.amount_units
       OR NEW.reserved_at IS DISTINCT FROM OLD.reserved_at THEN
        RAISE EXCEPTION 'Withdrawal reservation details are immutable';
    END IF;

    -- A resolved reservation can never be changed again.
    IF OLD.status IN ('CONSUMED', 'RELEASED') THEN
        RAISE EXCEPTION 'Resolved withdrawal reservations are immutable';
    END IF;

    IF OLD.status <> 'RESERVED'
       OR NEW.status NOT IN ('CONSUMED', 'RELEASED') THEN
        RAISE EXCEPTION 'Invalid withdrawal reservation state transition';
    END IF;

    IF NEW.resolved_at IS NULL OR NEW.resolution_transaction_id IS NULL THEN
        RAISE EXCEPTION 'Resolution timestamp and ledger transaction are required';
    END IF;

    SELECT transaction_type, status
      INTO v_transaction_type, v_transaction_status
      FROM finance.ledger_transactions
     WHERE id = NEW.resolution_transaction_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Resolution ledger transaction does not exist';
    END IF;

    IF v_transaction_status <> 'POSTED' THEN
        RAISE EXCEPTION 'Resolution ledger transaction must be POSTED';
    END IF;

    IF NEW.status = 'CONSUMED'
       AND v_transaction_type <> 'WITHDRAWAL_APPROVAL' THEN
        RAISE EXCEPTION 'CONSUMED reservation requires WITHDRAWAL_APPROVAL transaction';
    END IF;

    IF NEW.status = 'RELEASED'
       AND v_transaction_type <> 'WITHDRAWAL_RELEASE' THEN
        RAISE EXCEPTION 'RELEASED reservation requires WITHDRAWAL_RELEASE transaction';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS withdrawal_reservations_lifecycle_guard
ON finance.withdrawal_reservations;

CREATE TRIGGER withdrawal_reservations_lifecycle_guard
BEFORE INSERT OR UPDATE OR DELETE
ON finance.withdrawal_reservations
FOR EACH ROW
EXECUTE FUNCTION finance.guard_withdrawal_reservation_lifecycle();

COMMIT;

-- Verification: expect one lifecycle trigger and one partial unique index.
SELECT
    (SELECT COUNT(*)
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'finance'
        AND c.relname = 'withdrawal_reservations'
        AND t.tgname = 'withdrawal_reservations_lifecycle_guard'
        AND NOT t.tgisinternal) AS lifecycle_triggers,
    (SELECT COUNT(*)
       FROM pg_indexes
      WHERE schemaname = 'finance'
        AND tablename = 'withdrawal_reservations'
        AND indexname = 'withdrawal_reservations_resolution_tx_uidx') AS resolution_unique_indexes;
