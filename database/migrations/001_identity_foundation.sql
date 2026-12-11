-- Woo Titan identity foundation (development migration 001)
-- Draft only: application security, permissions, tests and production review remain required.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS identity;

CREATE TABLE identity.accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 public_id text NOT NULL UNIQUE CHECK (length(trim(public_id)) BETWEEN 3 AND 64),
 account_type text NOT NULL CHECK (account_type IN ('PLAYER','EMPLOYEE','ADMIN','PROMOTIONAL_DEMO')),
 status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','TEMPORARILY_SUSPENDED','PERMANENTLY_BLOCKED')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE identity.account_roles (
 account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 role_code text NOT NULL CHECK (role_code IN ('PLAYER','AGENT','EMPLOYEE','MAIN_ADMIN','PROMOTIONAL_DEMO')),
 granted_at timestamptz NOT NULL DEFAULT now(),
 granted_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 PRIMARY KEY (account_id, role_code)
);

-- AGENT is an additional role on a PLAYER identity, never a second player identity.
CREATE FUNCTION identity.validate_account_role() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_type text;
BEGIN
 SELECT account_type INTO v_type FROM identity.accounts WHERE id=NEW.account_id FOR KEY SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account does not exist'; END IF;
 IF NOT ((NEW.role_code IN ('PLAYER','AGENT') AND v_type='PLAYER')
      OR (NEW.role_code='EMPLOYEE' AND v_type='EMPLOYEE')
      OR (NEW.role_code='MAIN_ADMIN' AND v_type='ADMIN')
      OR (NEW.role_code='PROMOTIONAL_DEMO' AND v_type='PROMOTIONAL_DEMO')) THEN
   RAISE EXCEPTION 'Role % is incompatible with account type %', NEW.role_code, v_type;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER account_roles_validate_type BEFORE INSERT OR UPDATE OF account_id,role_code
ON identity.account_roles FOR EACH ROW EXECUTE FUNCTION identity.validate_account_role();

CREATE TABLE identity.account_credentials (
 account_id uuid PRIMARY KEY REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 password_hash text NOT NULL CHECK (length(password_hash)>=20),
 password_changed_at timestamptz NOT NULL DEFAULT now(),
 must_change_password boolean NOT NULL DEFAULT false
);

CREATE TABLE identity.account_contacts (
 account_id uuid PRIMARY KEY REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 mobile_e164 text NOT NULL UNIQUE CHECK (mobile_e164 ~ '^\+[1-9][0-9]{7,14}$'),
 verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);

-- Composite foreign keys ensure a profile cannot exist without its matching role.
CREATE TABLE identity.player_profiles (
 account_id uuid PRIMARY KEY,
 role_code text NOT NULL DEFAULT 'PLAYER' CHECK (role_code='PLAYER'),
 display_name text,
 referral_code text UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (account_id,role_code) REFERENCES identity.account_roles(account_id,role_code) ON DELETE RESTRICT
);
CREATE TABLE identity.agent_profiles (
 account_id uuid PRIMARY KEY,
 role_code text NOT NULL DEFAULT 'AGENT' CHECK (role_code='AGENT'),
 agent_status text NOT NULL DEFAULT 'PENDING' CHECK (agent_status IN ('PENDING','ACTIVE','SUSPENDED','DEACTIVATED')),
 activated_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (account_id,role_code) REFERENCES identity.account_roles(account_id,role_code) ON DELETE RESTRICT
);
CREATE TABLE identity.employee_profiles (
 account_id uuid PRIMARY KEY,
 role_code text NOT NULL DEFAULT 'EMPLOYEE' CHECK (role_code='EMPLOYEE'),
 employee_code text NOT NULL UNIQUE,
 department_code text NOT NULL CHECK (department_code IN ('ACCOUNTS','MAINTENANCE','PROMOTIONS','CUSTOMER_SUPPORT','AGENT_MANAGEMENT')),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (account_id,role_code) REFERENCES identity.account_roles(account_id,role_code) ON DELETE RESTRICT
);
CREATE TABLE identity.admin_profiles (
 account_id uuid PRIMARY KEY,
 role_code text NOT NULL DEFAULT 'MAIN_ADMIN' CHECK (role_code='MAIN_ADMIN'),
 is_main_admin boolean NOT NULL DEFAULT true CHECK (is_main_admin),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (account_id,role_code) REFERENCES identity.account_roles(account_id,role_code) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX one_main_admin_profile ON identity.admin_profiles(is_main_admin) WHERE is_main_admin;

CREATE TABLE identity.user_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 session_token_hash text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 last_seen_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 user_agent text,
 source_ip inet,
 CHECK (expires_at>created_at),
 CHECK (revoked_at IS NULL OR revoked_at>=created_at)
);
CREATE INDEX user_sessions_active_idx ON identity.user_sessions(account_id,expires_at) WHERE revoked_at IS NULL;

CREATE TABLE identity.login_history (
 id bigserial PRIMARY KEY,
 account_id uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 success boolean NOT NULL,
 source_ip inet,
 user_agent text,
 failure_reason_code text
);
CREATE INDEX login_history_account_time_idx ON identity.login_history(account_id,occurred_at DESC);

CREATE TABLE identity.account_status_history (
 id bigserial PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 old_status text,
 new_status text NOT NULL CHECK (new_status IN ('ACTIVE','TEMPORARILY_SUSPENDED','PERMANENTLY_BLOCKED')),
 reason text NOT NULL,
 changed_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_status_history_account_time_idx ON identity.account_status_history(account_id,changed_at DESC);

CREATE TABLE identity.password_recovery_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 requested_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','VERIFIED','COMPLETED','REJECTED','EXPIRED')),
 reviewed_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 reviewed_at timestamptz,
 completed_at timestamptz
);
CREATE INDEX password_recovery_pending_idx ON identity.password_recovery_requests(requested_at) WHERE status='PENDING';

-- Store a hash, never the six-digit recovery key itself.
CREATE TABLE identity.password_recovery_keys (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES identity.password_recovery_requests(id) ON DELETE RESTRICT,
 key_hash text NOT NULL,
 created_by uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 failed_attempts smallint NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5),
 consumed_at timestamptz,
 invalidated_at timestamptz,
 CHECK (expires_at>created_at),
 CHECK (NOT (consumed_at IS NOT NULL AND invalidated_at IS NOT NULL))
);
CREATE INDEX recovery_keys_request_idx ON identity.password_recovery_keys(request_id,created_at DESC);

CREATE TABLE identity.mobile_change_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 old_mobile_e164 text NOT NULL,
 new_mobile_e164 text NOT NULL,
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
 requested_at timestamptz NOT NULL DEFAULT now(),
 reviewed_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
 reviewed_at timestamptz,
 review_reason text,
 CHECK (old_mobile_e164<>new_mobile_e164)
);
CREATE UNIQUE INDEX one_pending_mobile_change_per_account ON identity.mobile_change_requests(account_id) WHERE status='PENDING';
CREATE INDEX mobile_change_status_time_idx ON identity.mobile_change_requests(status,requested_at);

CREATE FUNCTION identity.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
CREATE TRIGGER accounts_updated_at BEFORE UPDATE ON identity.accounts
FOR EACH ROW EXECUTE FUNCTION identity.set_updated_at();
CREATE TRIGGER contacts_updated_at BEFORE UPDATE ON identity.account_contacts
FOR EACH ROW EXECUTE FUNCTION identity.set_updated_at();

COMMIT;

-- Before production: create least-privilege DB roles; implement one-time Main Admin
-- bootstrap; enforce audited status/role changes; implement Argon2id password hashing,
-- rate limits, session rotation, CSRF protection, recovery-key verification and mobile
-- approval; add tests. Never expose DB credentials in frontend code or commit them.
