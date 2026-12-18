BEGIN;

-- Admin-configurable operating windows for each existing WinGo mode.
-- The round scheduler must enforce these settings before they affect live play.
CREATE TABLE IF NOT EXISTS game.game_mode_schedules (
    game_mode_id SMALLINT PRIMARY KEY REFERENCES game.game_modes(id) ON DELETE RESTRICT,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    days_of_week SMALLINT[] NOT NULL DEFAULT ARRAY[0,1,2,3,4,5,6]::SMALLINT[],
    start_time TIME NOT NULL DEFAULT TIME '00:00',
    end_time TIME NOT NULL DEFAULT TIME '23:59',
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by UUID REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    CONSTRAINT game_mode_schedules_days_valid CHECK (cardinality(days_of_week) BETWEEN 1 AND 7 AND NOT (days_of_week && ARRAY[7,8,9,-1]::SMALLINT[])),
    CONSTRAINT game_mode_schedules_time_valid CHECK (start_time < end_time),
    CONSTRAINT game_mode_schedules_timezone_valid CHECK (length(trim(timezone)) BETWEEN 1 AND 80)
);

INSERT INTO game.game_mode_schedules(game_mode_id)
SELECT id FROM game.game_modes
ON CONFLICT(game_mode_id) DO NOTHING;

COMMENT ON TABLE game.game_mode_schedules IS
'Admin-configured operating windows. The round scheduler must enforce these settings before they affect live game availability.';

COMMIT;
