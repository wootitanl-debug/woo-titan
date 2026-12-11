-- Woo Titan Game Foundation (development migration 003)
-- Creates game modes, configuration, rounds, bets, result/fairness records,
-- settlement/refund records and processing idempotency.
-- This migration does not implement the game worker or production fairness protocol.
BEGIN;

CREATE SCHEMA IF NOT EXISTS game;

CREATE TABLE game.game_modes (
    id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    mode_code text NOT NULL UNIQUE CHECK (mode_code IN ('30S','1M','3M','5M')),
    display_name text NOT NULL,
    duration_seconds integer NOT NULL CHECK (duration_seconds > 0),
    betting_window_seconds integer,
    is_enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        betting_window_seconds IS NULL
        OR (betting_window_seconds > 0 AND betting_window_seconds < duration_seconds)
    )
);

INSERT INTO game.game_modes
    (mode_code, display_name, duration_seconds, betting_window_seconds)
VALUES
    ('30S', '30 Seconds', 30, 25),
    ('1M',  '1 Minute',   60, NULL),
    ('3M',  '3 Minutes', 180, NULL),
    ('5M',  '5 Minutes', 300, NULL);

CREATE FUNCTION game.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END $$;

CREATE TRIGGER game_modes_updated_at
BEFORE UPDATE ON game.game_modes
FOR EACH ROW EXECUTE FUNCTION game.set_updated_at();

CREATE TABLE game.game_settings (
    setting_key text PRIMARY KEY,
    setting_value jsonb NOT NULL,
    description text,
    is_public boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT
);

INSERT INTO game.game_settings (setting_key, setting_value, description, is_public)
VALUES
    ('service_fee_percent', '0'::jsonb, 'Default service fee percentage; configurable by authorized Admin.', true),
    ('minimum_bet_units', '1'::jsonb, 'Minimum stake in BC units.', true),
    ('maximum_selection_stake_units', '10000'::jsonb, 'Maximum stake per selection in BC units.', true),
    ('maximum_player_round_stake_units', '20000'::jsonb, 'Maximum total stake per player per round in BC units.', true),
    ('rounds_enabled', 'true'::jsonb, 'Global game round creation switch.', true);

CREATE TABLE game.game_mode_settings (
    game_mode_id smallint PRIMARY KEY REFERENCES game.game_modes(id) ON DELETE RESTRICT,
    betting_window_seconds integer,
    draw_wait_seconds integer NOT NULL DEFAULT 5 CHECK (draw_wait_seconds > 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    CHECK (betting_window_seconds IS NULL OR betting_window_seconds > 0)
);

INSERT INTO game.game_mode_settings (game_mode_id, betting_window_seconds, draw_wait_seconds)
SELECT id, betting_window_seconds, 5 FROM game.game_modes;

CREATE TABLE game.game_payout_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    selection_type text NOT NULL CHECK (selection_type IN ('COLOR','NUMBER','SIZE')),
    selection_code text NOT NULL,
    winning_result_number smallint NOT NULL CHECK (winning_result_number BETWEEN 0 AND 9),
    payout_multiplier numeric(10,4) NOT NULL CHECK (payout_multiplier > 0),
    is_enabled boolean NOT NULL DEFAULT true,
    effective_from timestamptz NOT NULL DEFAULT now(),
    effective_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    CHECK (effective_until IS NULL OR effective_until > effective_from),
    UNIQUE (selection_type, selection_code, winning_result_number, effective_from)
);

-- Store result-specific rules so special cases (Green/Red on 0 or 5)
-- are represented exactly and can be snapshotted for each accepted selection.
INSERT INTO game.game_payout_rules
    (selection_type, selection_code, winning_result_number, payout_multiplier)
VALUES
    ('COLOR','GREEN',1,2.0),
    ('COLOR','GREEN',3,2.0),
    ('COLOR','GREEN',5,1.5),
    ('COLOR','GREEN',7,2.0),
    ('COLOR','GREEN',9,2.0),
    ('COLOR','VIOLET',0,4.5),
    ('COLOR','VIOLET',5,4.5),
    ('COLOR','RED',0,1.5),
    ('COLOR','RED',2,2.0),
    ('COLOR','RED',4,2.0),
    ('COLOR','RED',6,2.0),
    ('COLOR','RED',8,2.0),
    ('NUMBER','0',0,9.0),
    ('NUMBER','1',1,9.0),
    ('NUMBER','2',2,9.0),
    ('NUMBER','3',3,9.0),
    ('NUMBER','4',4,9.0),
    ('NUMBER','5',5,9.0),
    ('NUMBER','6',6,9.0),
    ('NUMBER','7',7,9.0),
    ('NUMBER','8',8,9.0),
    ('NUMBER','9',9,9.0),
    ('SIZE','BIG',5,2.0),
    ('SIZE','BIG',6,2.0),
    ('SIZE','BIG',7,2.0),
    ('SIZE','BIG',8,2.0),
    ('SIZE','BIG',9,2.0),
    ('SIZE','SMALL',0,2.0),
    ('SIZE','SMALL',1,2.0),
    ('SIZE','SMALL',2,2.0),
    ('SIZE','SMALL',3,2.0),
    ('SIZE','SMALL',4,2.0);

-- The actual number-dependent color payouts are snapshotted on each accepted bet.
-- Green: 1,3,7,9 => 2x; 5 => 1.5x. Red: 2,4,6,8 => 2x; 0 => 1.5x.
-- Violet: 0 or 5 => 4.5x. Number: any exact digit => 9x.
-- Big: 5-9 => 2x. Small: 0-4 => 2x.
CREATE TABLE game.game_betting_limits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    game_mode_id smallint REFERENCES game.game_modes(id) ON DELETE RESTRICT,
    minimum_bet_units bigint NOT NULL CHECK (minimum_bet_units > 0),
    maximum_selection_stake_units bigint NOT NULL CHECK (maximum_selection_stake_units >= minimum_bet_units),
    maximum_player_round_stake_units bigint NOT NULL CHECK (maximum_player_round_stake_units >= maximum_selection_stake_units),
    effective_from timestamptz NOT NULL DEFAULT now(),
    effective_until timestamptz,
    created_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    CHECK (effective_until IS NULL OR effective_until > effective_from)
);

CREATE TABLE game.game_service_fees (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    game_mode_id smallint REFERENCES game.game_modes(id) ON DELETE RESTRICT,
    fee_percent numeric(7,4) NOT NULL DEFAULT 0 CHECK (fee_percent >= 0 AND fee_percent < 100),
    effective_from timestamptz NOT NULL DEFAULT now(),
    effective_until timestamptz,
    created_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    CHECK (effective_until IS NULL OR effective_until > effective_from)
);

CREATE TABLE game.game_control_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    control_action text NOT NULL CHECK (control_action IN ('PAUSE_REQUESTED','PAUSED','RESUMED','EMERGENCY_STOP','CONFIGURATION_CHANGED')),
    scope text NOT NULL CHECK (scope IN ('GLOBAL','MODE')),
    game_mode_id smallint REFERENCES game.game_modes(id) ON DELETE RESTRICT,
    reason text NOT NULL,
    initiated_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    CHECK ((scope = 'GLOBAL' AND game_mode_id IS NULL) OR (scope = 'MODE' AND game_mode_id IS NOT NULL))
);

CREATE TABLE game.game_rounds (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    game_mode_id smallint NOT NULL REFERENCES game.game_modes(id) ON DELETE RESTRICT,
    period_id text NOT NULL,
    status text NOT NULL DEFAULT 'SCHEDULED'
        CHECK (status IN ('SCHEDULED','BETTING_OPEN','BETTING_CLOSED','DRAWING','SETTLED','CANCELLED','SUSPENDED')),
    scheduled_at timestamptz NOT NULL,
    betting_opens_at timestamptz NOT NULL,
    betting_closes_at timestamptz NOT NULL,
    draw_at timestamptz NOT NULL,
    published_at timestamptz,
    cancellation_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (game_mode_id, period_id),
    CHECK (betting_closes_at > betting_opens_at),
    CHECK (draw_at >= betting_closes_at),
    CHECK (published_at IS NULL OR published_at >= draw_at),
    CHECK ((status = 'CANCELLED' AND cancellation_reason IS NOT NULL) OR status <> 'CANCELLED')
);

CREATE INDEX game_rounds_mode_status_idx
ON game.game_rounds(game_mode_id, status, betting_opens_at);

CREATE INDEX game_rounds_period_time_idx
ON game.game_rounds(betting_opens_at DESC);

CREATE TRIGGER game_rounds_updated_at
BEFORE UPDATE ON game.game_rounds
FOR EACH ROW EXECUTE FUNCTION game.set_updated_at();

CREATE TABLE game.game_round_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    round_id uuid NOT NULL REFERENCES game.game_rounds(id) ON DELETE RESTRICT,
    event_type text NOT NULL,
    old_status text,
    new_status text,
    actor_type text NOT NULL CHECK (actor_type IN ('SYSTEM','WORKER','ADMIN')),
    actor_account_id uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    reason text,
    event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX game_round_events_round_time_idx
ON game.game_round_events(round_id, created_at);

CREATE TABLE game.game_round_seeds (
    round_id uuid PRIMARY KEY REFERENCES game.game_rounds(id) ON DELETE RESTRICT,
    commitment_algorithm text NOT NULL DEFAULT 'SHA-256',
    commitment_hash text NOT NULL CHECK (commitment_hash ~ '^[0-9a-fA-F]{64}$'),
    encrypted_seed text,
    revealed_seed text,
    committed_at timestamptz NOT NULL DEFAULT now(),
    revealed_at timestamptz,
    CHECK ((revealed_seed IS NULL AND revealed_at IS NULL) OR (revealed_seed IS NOT NULL AND revealed_at IS NOT NULL))
);

CREATE TABLE game.game_round_results (
    round_id uuid PRIMARY KEY REFERENCES game.game_rounds(id) ON DELETE RESTRICT,
    result_number smallint NOT NULL CHECK (result_number BETWEEN 0 AND 9),
    result_color text NOT NULL CHECK (result_color IN ('GREEN','VIOLET','RED')),
    result_size text NOT NULL CHECK (result_size IN ('BIG','SMALL')),
    derivation_version text NOT NULL,
    generated_at timestamptz NOT NULL DEFAULT now(),
    finalized_at timestamptz,
    result_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    CHECK ((result_number BETWEEN 5 AND 9 AND result_size = 'BIG') OR
           (result_number BETWEEN 0 AND 4 AND result_size = 'SMALL'))
);

CREATE TABLE game.game_fairness_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    round_id uuid NOT NULL REFERENCES game.game_rounds(id) ON DELETE RESTRICT,
    verification_status text NOT NULL CHECK (verification_status IN ('PENDING','PASSED','FAILED','INCONCLUSIVE')),
    commitment_valid boolean,
    derivation_valid boolean,
    verification_details jsonb NOT NULL DEFAULT '{}'::jsonb,
    verified_at timestamptz,
    verifier_version text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX game_fairness_round_time_idx
ON game.game_fairness_verifications(round_id, created_at DESC);

CREATE TABLE game.bets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    round_id uuid NOT NULL REFERENCES game.game_rounds(id) ON DELETE RESTRICT,
    total_stake_units bigint NOT NULL CHECK (total_stake_units > 0),
    total_fee_units bigint NOT NULL CHECK (total_fee_units >= 0),
    total_contract_units bigint NOT NULL CHECK (total_contract_units >= 0),
    status text NOT NULL DEFAULT 'ACCEPTED'
        CHECK (status IN ('ACCEPTED','SETTLED','WON','LOST','REFUNDED','CANCELLED')),
    accepted_at timestamptz NOT NULL DEFAULT now(),
    settled_at timestamptz,
    CHECK (total_contract_units = total_stake_units - total_fee_units),
    CHECK ((status IN ('SETTLED','WON','LOST','REFUNDED','CANCELLED') AND settled_at IS NOT NULL)
        OR (status = 'ACCEPTED' AND settled_at IS NULL))
);

CREATE INDEX bets_player_time_idx ON game.bets(player_account_id, accepted_at DESC);
CREATE INDEX bets_round_status_idx ON game.bets(round_id, status);

CREATE TABLE game.bet_selections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bet_id uuid NOT NULL REFERENCES game.bets(id) ON DELETE RESTRICT,
    selection_type text NOT NULL CHECK (selection_type IN ('COLOR','NUMBER','SIZE')),
    selection_code text NOT NULL,
    stake_units bigint NOT NULL CHECK (stake_units > 0),
    service_fee_units bigint NOT NULL CHECK (service_fee_units >= 0),
    contract_units bigint NOT NULL CHECK (contract_units >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (contract_units = stake_units - service_fee_units),
    CHECK (selection_type <> 'NUMBER' OR selection_code ~ '^[0-9]$'),
    CHECK (selection_type <> 'COLOR' OR selection_code IN ('GREEN','VIOLET','RED')),
    CHECK (selection_type <> 'SIZE' OR selection_code IN ('BIG','SMALL'))
);

CREATE INDEX bet_selections_bet_idx ON game.bet_selections(bet_id);

-- Snapshot every possible result-specific multiplier at bet acceptance.
-- This prevents later Admin configuration changes from altering accepted bets.
CREATE TABLE game.bet_selection_payout_snapshots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bet_selection_id uuid NOT NULL REFERENCES game.bet_selections(id) ON DELETE RESTRICT,
    result_number smallint NOT NULL CHECK (result_number BETWEEN 0 AND 9),
    payout_multiplier numeric(10,4) NOT NULL CHECK (payout_multiplier > 0),
    source_rule_id uuid REFERENCES game.game_payout_rules(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (bet_selection_id, result_number)
);

CREATE INDEX bet_selection_payout_snapshots_selection_idx
ON game.bet_selection_payout_snapshots(bet_selection_id);

CREATE TABLE game.bet_settlements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bet_selection_id uuid NOT NULL UNIQUE REFERENCES game.bet_selections(id) ON DELETE RESTRICT,
    round_id uuid NOT NULL REFERENCES game.game_rounds(id) ON DELETE RESTRICT,
    outcome text NOT NULL CHECK (outcome IN ('WON','LOST','REFUNDED')),
    stake_units bigint NOT NULL CHECK (stake_units > 0),
    payout_units bigint NOT NULL DEFAULT 0 CHECK (payout_units >= 0),
    ledger_transaction_id uuid NOT NULL UNIQUE REFERENCES finance.ledger_transactions(id) ON DELETE RESTRICT,
    settled_at timestamptz NOT NULL DEFAULT now(),
    settlement_version text NOT NULL
);

CREATE INDEX bet_settlements_round_time_idx
ON game.bet_settlements(round_id, settled_at);

CREATE TABLE game.bet_refunds (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bet_id uuid NOT NULL UNIQUE REFERENCES game.bets(id) ON DELETE RESTRICT,
    refund_reason text NOT NULL CHECK (refund_reason IN ('ROUND_CANCELLED','NO_RESULT','FAIRNESS_FAILURE','SYSTEM_INTERRUPTION')),
    explanation text NOT NULL,
    refund_units bigint NOT NULL CHECK (refund_units > 0),
    ledger_transaction_id uuid NOT NULL UNIQUE REFERENCES finance.ledger_transactions(id) ON DELETE RESTRICT,
    approved_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE game.bet_status_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bet_id uuid NOT NULL REFERENCES game.bets(id) ON DELETE RESTRICT,
    old_status text,
    new_status text NOT NULL,
    changed_by_type text NOT NULL CHECK (changed_by_type IN ('SYSTEM','WORKER','ADMIN')),
    changed_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    reason text,
    changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX bet_status_history_bet_time_idx
ON game.bet_status_history(bet_id, changed_at);

CREATE TABLE game.bet_idempotency (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    idempotency_key text NOT NULL,
    request_fingerprint text NOT NULL,
    bet_id uuid REFERENCES game.bets(id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS','ACCEPTED','REJECTED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    UNIQUE (player_account_id, idempotency_key),
    CHECK ((status = 'ACCEPTED' AND bet_id IS NOT NULL AND completed_at IS NOT NULL)
        OR status <> 'ACCEPTED')
);

CREATE INDEX bet_idempotency_created_idx ON game.bet_idempotency(created_at);

COMMIT;

-- Production implementation still required:
-- * Server-side round scheduler, authoritative bet acceptance and separate workers.
-- * Atomic bet + BC ledger posting + wallet snapshot + wagering contribution.
-- * Full selection-total validation, per-player/per-round locking and idempotency handling.
-- * Secure CSPRNG seed generation, protected seed storage, commitment/reveal protocol,
--   independent verification and anti-withholding controls.
-- * Result-to-color mapping must be explicitly configured and tested before live play.
-- * Payout, fee rounding and settlement rules must be implemented and tested server-side.
-- * Enforce all status transitions and prevent modification of finalized results/bets.
-- * Apply least-privilege DB roles, audit integration, monitoring and recovery testing.
-- Never expose privileged database functions or credentials to the browser.
