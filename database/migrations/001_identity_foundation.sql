-- Woo Titan identity foundation draft.
-- Review and harden before any production use.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS identity;

CREATE TABLE IF NOT EXISTS identity.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL UNIQUE,
  account_type text NOT NULL CHECK (account_type IN ('PLAYER','EMPLOYEE','ADMIN','PROMOTIONAL_DEMO')),
  status text NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','TEMPORARILY_SUSPENDED','PERMANENTLY_BLOCKED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity.account_roles (
  account_id uuid NOT NULL REFERENCES identity.accounts(id),
  role_code text NOT NULL CHECK (role_code IN ('PLAYER','AGENT','EMPLOYEE','MAIN_ADMIN','PROMOTIONAL_DEMO')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, role_code)
);

CREATE TABLE IF NOT EXISTS identity.account_credentials (
  account_id uuid PRIMARY KEY REFERENCES identity.accounts(id),
  password_hash text NOT NULL,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  must_change_password boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS identity.account_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES identity.accounts(id),
  mobile_e164 text NOT NULL UNIQUE,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity.player_profiles (
  account_id uuid PRIMARY KEY REFERENCES identity.accounts(id),
  display_name text,
  referral_code text UNIQUE
);

CREATE TABLE IF NOT EXISTS identity.agent_profiles (
  account_id uuid PRIMARY KEY REFERENCES identity.accounts(id),
  agent_status text NOT NULL DEFAULT 'PENDING'
    CHECK (agent_status IN ('PENDING','ACTIVE','SUSPENDED','DEACTIVATED')),
  activated_at timestamptz
);

CREATE TABLE IF NOT EXISTS identity.employee_profiles (
  account_id uuid PRIMARY KEY REFERENCES identity.accounts(id),
  employee_code text NOT NULL UNIQUE,
  department_code text NOT NULL
);

CREATE TABLE IF NOT EXISTS identity.admin_profiles (
  account_id uuid PRIMARY KEY REFERENCES identity.accounts(id),
  is_main_admin boolean NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX IF NOT EXISTS one_main_admin_profile
  ON identity.admin_profiles (is_main_admin) WHERE is_main_admin = true;

CREATE TABLE IF NOT EXISTS identity.user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES identity.accounts(id),
  session_token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS identity.login_history (
  id bigserial PRIMARY KEY,
  account_id uuid REFERENCES identity.accounts(id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  success boolean NOT NULL,
  source_ip inet,
  user_agent text
);
