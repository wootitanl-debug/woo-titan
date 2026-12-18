BEGIN;
ALTER TABLE security.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_actor_type_check;
ALTER TABLE security.audit_logs ADD CONSTRAINT audit_logs_actor_type_check
 CHECK (actor_type IN ('PLAYER','AGENT','EMPLOYEE','ADMIN','MAIN_ADMIN','SYSTEM','DEMO'));
CREATE TABLE IF NOT EXISTS operations.admin_player_notes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 player_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 note_text text NOT NULL CHECK(length(trim(note_text)) BETWEEN 1 AND 2000),
 created_by uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_player_notes_player_time_idx
 ON operations.admin_player_notes(player_account_id,created_at DESC);
COMMENT ON TABLE operations.admin_player_notes IS
'Internal Admin-only notes about player accounts. Never expose these notes to player-facing APIs.';
COMMIT;
