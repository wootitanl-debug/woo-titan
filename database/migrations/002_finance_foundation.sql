-- Woo Titan Finance Foundation (development migration 002)
-- Creates BC wallets, accounting accounts, a balanced double-entry ledger,
-- posting controls, snapshots, reversals, idempotency and reconciliation records.
-- This is a development foundation, not a production-ready financial system.
BEGIN;

CREATE SCHEMA IF NOT EXISTS finance;

CREATE TABLE finance.wallets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    wallet_type text NOT NULL CHECK (wallet_type IN ('PLAYER','AGENT','DEMO')),
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','FROZEN','CLOSED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (owner_account_id, wallet_type)
);

CREATE FUNCTION finance.validate_wallet_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_account_type text;
    v_has_role boolean;
    v_agent_status text;
BEGIN
    SELECT account_type INTO v_account_type
    FROM identity.accounts
    WHERE id = NEW.owner_account_id
    FOR KEY SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Wallet owner account does not exist';
    END IF;

    IF NEW.wallet_type = 'PLAYER' THEN
        SELECT EXISTS (
            SELECT 1 FROM identity.account_roles
            WHERE account_id = NEW.owner_account_id AND role_code = 'PLAYER'
        ) INTO v_has_role;
        IF v_account_type <> 'PLAYER' OR NOT v_has_role THEN
            RAISE EXCEPTION 'PLAYER wallet requires a PLAYER identity and role';
        END IF;
    ELSIF NEW.wallet_type = 'AGENT' THEN
        SELECT agent_status INTO v_agent_status
        FROM identity.agent_profiles
        WHERE account_id = NEW.owner_account_id;
        IF v_account_type <> 'PLAYER' OR v_agent_status IS DISTINCT FROM 'ACTIVE' THEN
            RAISE EXCEPTION 'AGENT wallet requires an active Agent profile';
        END IF;
    ELSIF NEW.wallet_type = 'DEMO' THEN
        IF v_account_type <> 'PROMOTIONAL_DEMO' THEN
            RAISE EXCEPTION 'DEMO wallet requires a PROMOTIONAL_DEMO identity';
        END IF;
    END IF;

    RETURN NEW;
END $$;

CREATE TRIGGER wallets_validate_owner
BEFORE INSERT OR UPDATE OF owner_account_id, wallet_type
ON finance.wallets
FOR EACH ROW EXECUTE FUNCTION finance.validate_wallet_owner();

CREATE FUNCTION finance.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END $$;

CREATE TRIGGER wallets_updated_at
BEFORE UPDATE ON finance.wallets
FOR EACH ROW EXECUTE FUNCTION finance.set_updated_at();

CREATE TABLE finance.accounting_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_code text NOT NULL UNIQUE,
    account_name text NOT NULL,
    account_scope text NOT NULL CHECK (account_scope IN ('PLAYER','AGENT','DEMO','SYSTEM')),
    account_class text NOT NULL CHECK (
        account_class IN (
            'PLAYABLE','WITHDRAWABLE','WITHDRAWAL_RESERVED','WAGERING_LOCKED',
            'ESCROW','FUNDING','CLEARING','CONTROL','LIABILITY','EXPENSE'
        )
    ),
    normal_balance_side text NOT NULL CHECK (normal_balance_side IN ('DEBIT','CREDIT')),
    wallet_id uuid REFERENCES finance.wallets(id) ON DELETE RESTRICT,
    enforce_nonnegative boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        (account_scope = 'SYSTEM' AND wallet_id IS NULL)
        OR
        (account_scope IN ('PLAYER','AGENT','DEMO') AND wallet_id IS NOT NULL)
    )
);

CREATE UNIQUE INDEX one_account_class_per_wallet
ON finance.accounting_accounts(wallet_id, account_class)
WHERE wallet_id IS NOT NULL;

CREATE INDEX accounting_accounts_scope_class_idx
ON finance.accounting_accounts(account_scope, account_class);

CREATE FUNCTION finance.validate_accounting_account() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_wallet_type text;
BEGIN
    IF NEW.wallet_id IS NOT NULL THEN
        SELECT wallet_type INTO v_wallet_type
        FROM finance.wallets
        WHERE id = NEW.wallet_id
        FOR KEY SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Wallet does not exist';
        END IF;

        IF NEW.account_scope <> v_wallet_type THEN
            RAISE EXCEPTION 'Accounting account scope must match wallet type';
        END IF;

        IF NEW.account_class NOT IN (
            'PLAYABLE','WITHDRAWABLE','WITHDRAWAL_RESERVED','WAGERING_LOCKED','ESCROW'
        ) THEN
            RAISE EXCEPTION 'Wallet accounting account has an invalid class';
        END IF;
    ELSIF NEW.account_scope <> 'SYSTEM' THEN
        RAISE EXCEPTION 'Non-system accounting accounts must belong to a wallet';
    END IF;

    RETURN NEW;
END $$;

CREATE TRIGGER accounting_accounts_validate
BEFORE INSERT OR UPDATE OF account_scope, account_class, wallet_id
ON finance.accounting_accounts
FOR EACH ROW EXECUTE FUNCTION finance.validate_accounting_account();

CREATE TABLE finance.ledger_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_type text NOT NULL CHECK (
        transaction_type IN (
            'DEPOSIT_CREDIT','DEPOSIT_REVERSAL','DEPOSIT_BONUS',
            'ATTENDANCE_BONUS','ADMIN_BONUS','BET_STAKE','WINNING_PAYOUT',
            'LOSING_SETTLEMENT','BET_REFUND','SETTLEMENT_REVERSAL',
            'REFERRAL_COMMISSION','REFERRAL_COMMISSION_REVERSAL',
            'AGENT_COMMISSION','AGENT_COMMISSION_REVERSAL',
            'WITHDRAWAL_RESERVATION','WITHDRAWAL_APPROVAL','WITHDRAWAL_RELEASE',
            'ADMIN_MANUAL_CREDIT','ADMIN_MANUAL_DEBIT',
            'DEMO_CREDIT','DEMO_DEBIT','RECONCILIATION_ADJUSTMENT',
            'CORRECTION'
        )
    ),
    status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','VOID')),
    description text,
    reference_type text,
    reference_id text,
    initiated_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    posted_at timestamptz,
    posting_number bigint UNIQUE,
    CHECK (
        (status = 'POSTED' AND posted_at IS NOT NULL AND posting_number IS NOT NULL)
        OR
        (status <> 'POSTED' AND posted_at IS NULL AND posting_number IS NULL)
    )
);

CREATE SEQUENCE finance.ledger_posting_number_seq AS bigint START WITH 1;

CREATE INDEX ledger_transactions_type_time_idx
ON finance.ledger_transactions(transaction_type, created_at DESC);

CREATE INDEX ledger_transactions_status_time_idx
ON finance.ledger_transactions(status, created_at);

CREATE TABLE finance.ledger_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id uuid NOT NULL REFERENCES finance.ledger_transactions(id) ON DELETE RESTRICT,
    line_number smallint NOT NULL CHECK (line_number > 0),
    accounting_account_id uuid NOT NULL REFERENCES finance.accounting_accounts(id) ON DELETE RESTRICT,
    entry_side text NOT NULL CHECK (entry_side IN ('DEBIT','CREDIT')),
    amount_units bigint NOT NULL CHECK (amount_units > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (transaction_id, line_number)
);

CREATE INDEX ledger_entries_account_idx
ON finance.ledger_entries(accounting_account_id, transaction_id);

CREATE INDEX ledger_entries_transaction_idx
ON finance.ledger_entries(transaction_id);

CREATE TABLE finance.wallet_balance_snapshots (
    accounting_account_id uuid PRIMARY KEY REFERENCES finance.accounting_accounts(id) ON DELETE RESTRICT,
    total_debits bigint NOT NULL DEFAULT 0 CHECK (total_debits >= 0),
    total_credits bigint NOT NULL DEFAULT 0 CHECK (total_credits >= 0),
    balance_units bigint NOT NULL DEFAULT 0,
    last_posting_number bigint,
    calculated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE finance.transaction_reversals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    original_transaction_id uuid NOT NULL UNIQUE REFERENCES finance.ledger_transactions(id) ON DELETE RESTRICT,
    reversal_transaction_id uuid NOT NULL UNIQUE REFERENCES finance.ledger_transactions(id) ON DELETE RESTRICT,
    reason text NOT NULL,
    created_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (original_transaction_id <> reversal_transaction_id)
);

CREATE TABLE finance.idempotency_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    operation_scope text NOT NULL,
    idempotency_key text NOT NULL,
    request_fingerprint text NOT NULL,
    transaction_id uuid REFERENCES finance.ledger_transactions(id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'IN_PROGRESS'
        CHECK (status IN ('IN_PROGRESS','COMPLETED','FAILED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    UNIQUE (operation_scope, idempotency_key),
    CHECK (
        (status = 'COMPLETED' AND transaction_id IS NOT NULL AND completed_at IS NOT NULL)
        OR status <> 'COMPLETED'
    )
);

CREATE INDEX idempotency_records_created_idx
ON finance.idempotency_records(created_at);

CREATE TABLE finance.wallet_freezes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id uuid NOT NULL REFERENCES finance.wallets(id) ON DELETE RESTRICT,
    freeze_scope text NOT NULL CHECK (freeze_scope IN ('ALL','WITHDRAWALS','BETTING')),
    reason text NOT NULL,
    created_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    released_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    released_at timestamptz,
    release_reason text,
    CHECK (
        (released_at IS NULL AND released_by IS NULL)
        OR
        (released_at IS NOT NULL AND released_by IS NOT NULL)
    )
);

CREATE UNIQUE INDEX one_active_freeze_per_scope
ON finance.wallet_freezes(wallet_id, freeze_scope)
WHERE released_at IS NULL;

CREATE TABLE finance.withdrawal_reservations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id uuid NOT NULL REFERENCES finance.wallets(id) ON DELETE RESTRICT,
    request_reference text NOT NULL UNIQUE,
    amount_units bigint NOT NULL CHECK (amount_units > 0),
    status text NOT NULL DEFAULT 'RESERVED'
        CHECK (status IN ('RESERVED','CONSUMED','RELEASED')),
    reserved_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolution_transaction_id uuid REFERENCES finance.ledger_transactions(id) ON DELETE RESTRICT,
    CHECK (
        (status = 'RESERVED' AND resolved_at IS NULL)
        OR
        (status IN ('CONSUMED','RELEASED') AND resolved_at IS NOT NULL)
    )
);

CREATE INDEX withdrawal_reservations_wallet_status_idx
ON finance.withdrawal_reservations(wallet_id, status);

CREATE TABLE finance.reconciliation_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    run_type text NOT NULL CHECK (run_type IN ('CONTINUOUS','SCHEDULED','MANUAL')),
    status text NOT NULL DEFAULT 'RUNNING'
        CHECK (status IN ('RUNNING','COMPLETED','COMPLETED_WITH_DISCREPANCIES','FAILED')),
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    initiated_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    notes text,
    CHECK (
        (status = 'RUNNING' AND completed_at IS NULL)
        OR
        (status <> 'RUNNING' AND completed_at IS NOT NULL)
    )
);

CREATE TABLE finance.reconciliation_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id uuid NOT NULL REFERENCES finance.reconciliation_runs(id) ON DELETE RESTRICT,
    accounting_account_id uuid NOT NULL REFERENCES finance.accounting_accounts(id) ON DELETE RESTRICT,
    ledger_balance_units bigint NOT NULL,
    snapshot_balance_units bigint NOT NULL,
    discrepancy_units bigint NOT NULL,
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','INVESTIGATING','RESOLVED')),
    resolution_note text,
    resolved_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    resolved_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (run_id, accounting_account_id),
    CHECK (discrepancy_units = ledger_balance_units - snapshot_balance_units),
    CHECK (
        (status = 'RESOLVED' AND resolved_by IS NOT NULL AND resolved_at IS NOT NULL)
        OR
        (status <> 'RESOLVED' AND resolved_at IS NULL)
    )
);

CREATE FUNCTION finance.guard_posted_ledger_transaction() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status = 'POSTED' THEN
        RAISE EXCEPTION 'Posted ledger transactions are immutable';
    END IF;
    IF OLD.status = 'VOID' THEN
        RAISE EXCEPTION 'Void ledger transactions are immutable';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER ledger_transactions_immutable
BEFORE UPDATE OR DELETE ON finance.ledger_transactions
FOR EACH ROW EXECUTE FUNCTION finance.guard_posted_ledger_transaction();

CREATE FUNCTION finance.guard_ledger_entry_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_transaction_id uuid;
    v_status text;
BEGIN
    IF TG_OP IN ('UPDATE','DELETE') THEN
        SELECT status INTO v_status
        FROM finance.ledger_transactions
        WHERE id = OLD.transaction_id
        FOR KEY SHARE;

        IF v_status IS DISTINCT FROM 'DRAFT' THEN
            RAISE EXCEPTION 'Entries belonging to a non-DRAFT transaction are immutable';
        END IF;
    END IF;

    IF TG_OP IN ('INSERT','UPDATE') THEN
        SELECT status INTO v_status
        FROM finance.ledger_transactions
        WHERE id = NEW.transaction_id
        FOR KEY SHARE;

        IF v_status IS DISTINCT FROM 'DRAFT' THEN
            RAISE EXCEPTION 'Ledger entries can only be added to a DRAFT transaction';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER ledger_entries_mutation_guard
BEFORE INSERT OR UPDATE OR DELETE ON finance.ledger_entries
FOR EACH ROW EXECUTE FUNCTION finance.guard_ledger_entry_mutation();

CREATE FUNCTION finance.post_ledger_transaction(p_transaction_id uuid)
RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
    v_status text;
    v_debits numeric;
    v_credits numeric;
    v_entry_count bigint;
    v_distinct_account_count bigint;
    v_posting_number bigint;
    v_account record;
    v_current_balance numeric;
    v_delta numeric;
BEGIN
    SELECT status INTO v_status
    FROM finance.ledger_transactions
    WHERE id = p_transaction_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger transaction % does not exist', p_transaction_id;
    END IF;
    IF v_status <> 'DRAFT' THEN
        RAISE EXCEPTION 'Only DRAFT transactions can be posted';
    END IF;

    SELECT
        COUNT(*),
        COUNT(DISTINCT accounting_account_id),
        COALESCE(SUM(amount_units) FILTER (WHERE entry_side = 'DEBIT'), 0),
        COALESCE(SUM(amount_units) FILTER (WHERE entry_side = 'CREDIT'), 0)
    INTO v_entry_count, v_distinct_account_count, v_debits, v_credits
    FROM finance.ledger_entries
    WHERE transaction_id = p_transaction_id;

    IF v_entry_count < 2 OR v_distinct_account_count < 2
       OR v_debits <= 0 OR v_credits <= 0 OR v_debits <> v_credits THEN
        RAISE EXCEPTION 'Transaction must contain at least two entries with equal non-zero debits and credits';
    END IF;

    -- Lock every touched account in a consistent order to serialize competing postings.
    FOR v_account IN
        SELECT aa.id, aa.normal_balance_side, aa.enforce_nonnegative,
               aa.wallet_id, aa.is_active
        FROM finance.accounting_accounts aa
        WHERE EXISTS (
            SELECT 1
            FROM finance.ledger_entries le
            WHERE le.accounting_account_id = aa.id
              AND le.transaction_id = p_transaction_id
        )
        ORDER BY aa.id
        FOR UPDATE OF aa
    LOOP
        IF NOT v_account.is_active THEN
            RAISE EXCEPTION 'Inactive accounting account cannot receive postings';
        END IF;

        IF v_account.enforce_nonnegative THEN
            SELECT
                COALESCE(wbs.balance_units, 0),
                COALESCE(SUM(
                    CASE
                        WHEN le.entry_side = v_account.normal_balance_side THEN le.amount_units
                        ELSE -le.amount_units
                    END
                ), 0)
            INTO v_current_balance, v_delta
            FROM finance.ledger_entries le
            LEFT JOIN finance.wallet_balance_snapshots wbs
                ON wbs.accounting_account_id = v_account.id
            WHERE le.transaction_id = p_transaction_id
              AND le.accounting_account_id = v_account.id
            GROUP BY wbs.balance_units;

            IF v_current_balance + v_delta < 0 THEN
                RAISE EXCEPTION 'Posting would make wallet accounting balance negative';
            END IF;
        END IF;
    END LOOP;

    v_posting_number := nextval('finance.ledger_posting_number_seq');

    UPDATE finance.ledger_transactions
    SET status = 'POSTED',
        posted_at = now(),
        posting_number = v_posting_number
    WHERE id = p_transaction_id;

    INSERT INTO finance.wallet_balance_snapshots (
        accounting_account_id, total_debits, total_credits, balance_units,
        last_posting_number, calculated_at
    )
    SELECT
        aa.id,
        COALESCE(SUM(le.amount_units) FILTER (WHERE le.entry_side = 'DEBIT'), 0),
        COALESCE(SUM(le.amount_units) FILTER (WHERE le.entry_side = 'CREDIT'), 0),
        CASE
            WHEN aa.normal_balance_side = 'DEBIT'
                THEN COALESCE(SUM(le.amount_units) FILTER (WHERE le.entry_side = 'DEBIT'), 0)
                   - COALESCE(SUM(le.amount_units) FILTER (WHERE le.entry_side = 'CREDIT'), 0)
            ELSE COALESCE(SUM(le.amount_units) FILTER (WHERE le.entry_side = 'CREDIT'), 0)
               - COALESCE(SUM(le.amount_units) FILTER (WHERE le.entry_side = 'DEBIT'), 0)
        END,
        v_posting_number,
        now()
    FROM finance.ledger_entries le
    JOIN finance.accounting_accounts aa ON aa.id = le.accounting_account_id
    WHERE le.transaction_id = p_transaction_id
    GROUP BY aa.id, aa.normal_balance_side
    ON CONFLICT (accounting_account_id) DO UPDATE
    SET total_debits = finance.wallet_balance_snapshots.total_debits + EXCLUDED.total_debits,
        total_credits = finance.wallet_balance_snapshots.total_credits + EXCLUDED.total_credits,
        balance_units = CASE
            WHEN (SELECT normal_balance_side FROM finance.accounting_accounts
                  WHERE id = EXCLUDED.accounting_account_id) = 'DEBIT'
            THEN finance.wallet_balance_snapshots.total_debits + EXCLUDED.total_debits
               - finance.wallet_balance_snapshots.total_credits - EXCLUDED.total_credits
            ELSE finance.wallet_balance_snapshots.total_credits + EXCLUDED.total_credits
               - finance.wallet_balance_snapshots.total_debits - EXCLUDED.total_debits
        END,
        last_posting_number = EXCLUDED.last_posting_number,
        calculated_at = now();

    RETURN v_posting_number;
END $$;

COMMIT;

-- Important implementation notes:
-- 1. Create accounting account templates and secure wallet/account provisioning
--    through backend-only procedures in a later migration.
-- 2. The backend must create balanced entries and call post_ledger_transaction
--    within the same database transaction as the related business operation.
-- 3. Apply least-privilege database roles before any public deployment.
-- 4. Implement and test transaction reversal, reservation workflows, reconciliation
--    jobs, authorization, concurrency, and audit integration before production.
-- 5. Never expose database credentials or privileged posting functions to the browser.
