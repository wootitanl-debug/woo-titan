-- Woo Titan WinGo betting and settlement accounting.
-- Adds the system ledger accounts and the stake-posting reference required
-- for atomic bet acceptance and retry-safe settlement.
BEGIN;

INSERT INTO finance.accounting_accounts (
    account_code, account_name, account_scope, account_class,
    normal_balance_side, wallet_id, enforce_nonnegative, is_active
)
VALUES
    ('SYSTEM-WINGO-BET-ESCROW', 'WinGo accepted stakes held for settlement', 'SYSTEM', 'LIABILITY', 'CREDIT', NULL, false, true),
    ('SYSTEM-WINGO-GAME-REVENUE', 'WinGo game revenue and retained stakes', 'SYSTEM', 'CONTROL', 'CREDIT', NULL, false, true),
    ('SYSTEM-WINGO-PAYOUT-EXPENSE', 'WinGo winning payout expense', 'SYSTEM', 'EXPENSE', 'DEBIT', NULL, false, true)
ON CONFLICT (account_code) DO NOTHING;

DO $$
DECLARE
    v_bad_count integer;
BEGIN
    SELECT count(*) INTO v_bad_count
      FROM (VALUES
        ('SYSTEM-WINGO-BET-ESCROW', 'WinGo accepted stakes held for settlement', 'LIABILITY', 'CREDIT'),
        ('SYSTEM-WINGO-GAME-REVENUE', 'WinGo game revenue and retained stakes', 'CONTROL', 'CREDIT'),
        ('SYSTEM-WINGO-PAYOUT-EXPENSE', 'WinGo winning payout expense', 'EXPENSE', 'DEBIT')
      ) AS expected(code, name, class, side)
      LEFT JOIN finance.accounting_accounts aa ON aa.account_code = expected.code
     WHERE aa.id IS NULL OR aa.account_name <> expected.name
        OR aa.account_scope <> 'SYSTEM' OR aa.account_class <> expected.class
        OR aa.normal_balance_side <> expected.side OR aa.wallet_id IS NOT NULL
        OR aa.enforce_nonnegative <> false OR aa.is_active <> true;
    IF v_bad_count <> 0 THEN
        RAISE EXCEPTION 'WinGo system accounting accounts are missing or have unexpected configurations';
    END IF;
END $$;

INSERT INTO finance.wallet_balance_snapshots (
    accounting_account_id, total_debits, total_credits, balance_units, calculated_at
)
SELECT id, 0, 0, 0, now()
  FROM finance.accounting_accounts
 WHERE account_code IN (
    'SYSTEM-WINGO-BET-ESCROW',
    'SYSTEM-WINGO-GAME-REVENUE',
    'SYSTEM-WINGO-PAYOUT-EXPENSE'
 )
ON CONFLICT (accounting_account_id) DO NOTHING;

ALTER TABLE game.bets
    ADD COLUMN IF NOT EXISTS stake_ledger_transaction_id uuid
        REFERENCES finance.ledger_transactions(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS bets_stake_ledger_transaction_uidx
    ON game.bets(stake_ledger_transaction_id)
    WHERE stake_ledger_transaction_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS game_rounds_settlement_queue_idx
    ON game.game_rounds(status, draw_at)
    WHERE status = 'DRAWING';

COMMIT;
