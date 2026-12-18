-- Woo Titan: system ledger accounts for Admin BC adjustments.
-- Creates only SYSTEM accounts; existing PLAYER wallets/accounts are untouched.
BEGIN;

INSERT INTO finance.accounting_accounts (
    account_code,
    account_name,
    account_scope,
    account_class,
    normal_balance_side,
    wallet_id,
    enforce_nonnegative,
    is_active
)
VALUES
    (
        'SYSTEM-ADMIN-BC-ISSUANCE-EXPENSE',
        'Admin BC issuance expense',
        'SYSTEM',
        'EXPENSE',
        'DEBIT',
        NULL,
        false,
        true
    ),
    (
        'SYSTEM-ADMIN-BC-ADJUSTMENT-CONTROL',
        'Admin BC adjustment control',
        'SYSTEM',
        'CONTROL',
        'CREDIT',
        NULL,
        false,
        true
    )
ON CONFLICT (account_code) DO NOTHING;

-- Fail safely if either code already exists with an unexpected configuration.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM finance.accounting_accounts
        WHERE account_code = 'SYSTEM-ADMIN-BC-ISSUANCE-EXPENSE'
          AND account_name = 'Admin BC issuance expense'
          AND account_scope = 'SYSTEM'
          AND account_class = 'EXPENSE'
          AND normal_balance_side = 'DEBIT'
          AND wallet_id IS NULL
          AND enforce_nonnegative = false
          AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Admin BC issuance system account is missing or has an unexpected configuration';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM finance.accounting_accounts
        WHERE account_code = 'SYSTEM-ADMIN-BC-ADJUSTMENT-CONTROL'
          AND account_name = 'Admin BC adjustment control'
          AND account_scope = 'SYSTEM'
          AND account_class = 'CONTROL'
          AND normal_balance_side = 'CREDIT'
          AND wallet_id IS NULL
          AND enforce_nonnegative = false
          AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Admin BC adjustment system account is missing or has an unexpected configuration';
    END IF;
END $$;

-- Initialize zero snapshots; the ledger posting procedure updates them thereafter.
INSERT INTO finance.wallet_balance_snapshots (
    accounting_account_id,
    total_debits,
    total_credits,
    balance_units,
    calculated_at
)
SELECT
    id,
    0,
    0,
    0,
    now()
FROM finance.accounting_accounts
WHERE account_code IN (
    'SYSTEM-ADMIN-BC-ISSUANCE-EXPENSE',
    'SYSTEM-ADMIN-BC-ADJUSTMENT-CONTROL'
)
ON CONFLICT (accounting_account_id) DO NOTHING;

COMMIT;
